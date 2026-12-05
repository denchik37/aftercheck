import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {CircuitOAuth,circuitConnectionsUrl} from '../src/circuit/oauth.ts';
import {circuitRegistration,CIRCUIT_DEVELOPMENT_REDIRECT as development,CIRCUIT_PRODUCTION_REDIRECT as production} from '../src/circuit/registration.ts';
import {CircuitTransport} from '../src/circuit/transport.ts';
import {createCircuitService} from '../src/circuit/service.mjs';
import {createCircuitServer} from '../src/circuit/server.mjs';
import {syntheticCircuit} from './helpers/circuit-service-fixture.mjs';

const root=resolve(import.meta.dirname,'..'),session='a'.repeat(64),verifier='v'.repeat(64);
const expected=[{redirect:development,id:'control-tower',name:'Control Tower',environment:'DEVELOPMENT'},
  {redirect:production,id:'control-tower-prod1',name:'Control Tower Production-1',environment:'PRODUCTION'}];
const callback=(redirect,state)=>redirect+'?'+new URLSearchParams({code:'controlled-registration-code',state,iss:'https://api.circuit.org'});
function begin(redirect){const oauth=new CircuitOAuth({redirectUri:redirect}),pending=oauth.begin(session,Date.now()+600000);return {oauth,pending,url:new URL(pending.authorizationUrl)};}
function browser(origin){
  const context=vm.createContext({URL,document:{querySelector:()=>null},location:{origin}});
  vm.runInContext(readFileSync(join(root,'web/circuit-panel.js'),'utf8'),context);
  return vm.runInContext('({pageRegistration,authorizationLink,providerLink,apply})',context);
}

test('CI-01/03 both exact registrations bind authorization, immutable OAuth identity and connection management',()=>{
  for(const entry of expected){
    const f=begin(entry.redirect),r=f.oauth.registration;
    assert.equal(r.appId,entry.id);assert.equal(r.displayName,entry.name);assert.equal(r.environment,entry.environment);
    assert.equal(r.callbackRegistered,true);assert.equal(r.registeredRedirectUri,entry.redirect);assert(Object.isFrozen(r));
    assert.equal(f.url.searchParams.get('client_id'),entry.id);assert.equal(f.url.searchParams.get('redirect_uri'),entry.redirect);
    assert.equal(f.url.searchParams.get('scope'),'');assert.equal(f.url.searchParams.get('code_challenge_method'),'S256');
    assert.throws(()=>{f.oauth.clientId='replacement';},TypeError);
    assert.throws(()=>{f.oauth.redirectUri=expected.find(e=>e.id!==entry.id).redirect;},TypeError);
    const consumed=f.oauth.consume(callback(entry.redirect,f.url.searchParams.get('state')),f.pending.cookie,id=>id===session);
    assert.equal(consumed.clientId,entry.id);assert.equal(consumed.redirectUri,entry.redirect);assert.equal(consumed.sessionId,session);
    const settings=new URL(circuitConnectionsUrl(entry.redirect));
    assert.equal(settings.origin,'https://app.circuit.org');assert.equal(settings.pathname,'/');
    assert.equal(settings.searchParams.get('app'),entry.id);assert.equal(settings.searchParams.get('return_url'),entry.redirect);
  }
});

test('CI-03 registration rejects cross-client callbacks and unknown origins; only explicit controlled loopback ports are allowed',()=>{
  for(const entry of expected)for(const id of ['other-app',expected.find(e=>e.id!==entry.id).id]){
    assert.throws(()=>new CircuitOAuth({redirectUri:entry.redirect,clientId:id}),/CIRCUIT_CLIENT_ID/);
    assert.throws(()=>circuitConnectionsUrl(entry.redirect,id),/CIRCUIT_CLIENT_ID/);
  }
  for(const redirect of ['https://aftercheck-g4nsb.ondigitalocean.app/circuit/linked','https://unknown.example/circuit/linked',
    'https://aftercheck-control-tower-p5fhe.ondigitalocean.app:444/circuit/linked','http://localhost:4173/circuit/linked',
    'http://127.0.0.1:49152/circuit/linked',production+'?next=attacker',production+'#secret',production.replace('https://','https://user:pass@')])
    assert.throws(()=>circuitRegistration(redirect),/CIRCUIT_REDIRECT_URI/);
  const controlled='http://127.0.0.1:49152/circuit/linked';
  assert.equal(circuitRegistration(controlled,'control-tower',{allowControlledLoopback:true}).callbackRegistered,false);
  assert.throws(()=>circuitRegistration(controlled,'control-tower-prod1',{allowControlledLoopback:true}),/CIRCUIT_CLIENT_ID/);
  assert.throws(()=>circuitRegistration('https://unknown.example/circuit/linked',undefined,{allowControlledLoopback:true}),/CIRCUIT_REDIRECT_URI/);
  assert.throws(()=>new CircuitTransport({ledgerPath:'/unused',allowControlledLoopback:true}),/CIRCUIT_CONTROLLED_TRANSPORT_REQUIRED/);
});

test('CI-03 pending browser cookie and state cannot be moved between the two registration instances',()=>{
  const dev=begin(development),prod=begin(production),state=dev.url.searchParams.get('state');
  assert.throws(()=>prod.oauth.consume(callback(production,state),dev.pending.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  assert.throws(()=>dev.oauth.consume(callback(production,state),dev.pending.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  assert.equal(dev.oauth.consume(callback(development,state),dev.pending.cookie,id=>id===session).clientId,'control-tower');
  assert.equal(prod.oauth.consume(callback(production,prod.url.searchParams.get('state')),prod.pending.cookie,id=>id===session).clientId,'control-tower-prod1');
});

test('CI-01/03 production service sends the production token client and exposes only public registration metadata',async t=>{
  const f=await syntheticCircuit(t),actual=f.transport.exchangeCode.bind(f.transport),seen=[];
  f.transport.exchangeCode=async(input,...rest)=>{seen.push({clientId:input.clientId,redirectUri:input.redirectUri});return actual(input,...rest);};
  const service=createCircuitService({redirectUri:production,transport:f.transport,provenance:'SYNTHETIC_FIXTURE',sessionAlive:id=>id===session});
  t.after(()=>service.close());const initial=await service.status(session);
  assert.equal(initial.registration.appId,'control-tower-prod1');assert.equal(new URL(initial.connectionsUrl).searchParams.get('app'),'control-tower-prod1');
  const pending=await service.begin(session,Date.now()+600000),url=new URL(pending.authorizationUrl);
  await service.callback(callback(production,url.searchParams.get('state')),pending.cookie);
  assert.deepEqual(seen,[{clientId:'control-tower-prod1',redirectUri:production}]);
  const status=await service.status(session);assert.equal(status.status,'CONNECTED');assert(!JSON.stringify(status).includes(f.permit));
});

test('CI-03/14 token exchange checks exact client/callback pairs before reserving or dispatching and shares one 60/2 grant',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-registration-')),path=join(directory,'qualification.sqlite'),calls=[];
  const agentA='01010101-0101-4101-8101-010101010101',agentB='02020202-0202-4202-8202-020202020202';
  const sessionA='03030303-0303-4303-8303-030303030303',sessionB='04040404-0404-4404-8404-040404040404';
  const fetchImpl=async(url,input)=>{calls.push({url,input});let data={wallets:[],sessions:[]};
    if(url.endsWith('/oauth/token'))data={access_token:'controlled-registration-permit',token_type:'Bearer'};
    else if(input.method==='POST'){
      const body=JSON.parse(input.body),first=body.agentId===agentA||body.sessionId===sessionA;
      data={kind:'session',id:first?sessionA:sessionB,agentId:first?agentA:agentB,walletId:null,status:body.kind==='start'?'running':'stopped'};
    }
    return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
  };
  const dev=new CircuitTransport({ledgerPath:path,fetchImpl}),prod=new CircuitTransport({ledgerPath:path,fetchImpl});
  t.after(async()=>{await dev.close();await prod.close();rmSync(directory,{recursive:true,force:true});});
  for(const [clientId,redirectUri] of [['control-tower',production],['control-tower-prod1',development],['other',production],
    ['control-tower','http://localhost:4173/circuit/linked'],['control-tower','http://127.0.0.1:49152/circuit/linked'],
    ['control-tower-prod1','https://unknown.example/circuit/linked']])
    await assert.rejects(prod.exchangeCode({code:'controlled-code',codeVerifier:verifier,clientId,redirectUri}),/CIRCUIT_/);
  assert.equal(calls.length,0);assert.equal((await dev.summary()).requestsUsed,0);
  for(const [transport,entry]of [[dev,expected[0]],[prod,expected[1]]])await transport.exchangeCode({code:'controlled-code',codeVerifier:verifier,clientId:entry.id,redirectUri:entry.redirect});
  assert.deepEqual(calls.map(c=>new URLSearchParams(c.input.body).get('client_id')),['control-tower','control-tower-prod1']);
  assert.equal((await dev.summary()).requestsUsed,2);assert.equal((await prod.summary()).requestsUsed,2);
  await dev.startPaper('controlled-registration-permit',{agentId:agentA,idempotencyKey:randomUUID()});
  await assert.rejects(prod.startPaper('controlled-registration-permit',{agentId:agentB,idempotencyKey:randomUUID()}),/CIRCUIT_PAPER_SESSION_OUTSTANDING/);
  await dev.stopPaper('controlled-registration-permit',{sessionId:sessionA,idempotencyKey:randomUUID()});
  await prod.startPaper('controlled-registration-permit',{agentId:agentB,idempotencyKey:randomUUID()});
  await assert.rejects(dev.startPaper('controlled-registration-permit',{agentId:agentA,idempotencyKey:randomUUID()}),/CIRCUIT_SESSION_BUDGET_EXHAUSTED/);
  for(let i=0;i<53;i++)await (i%2?prod:dev).read('controlled-registration-permit');
  await assert.rejects(prod.exchangeCode({code:'controlled-code',codeVerifier:verifier,clientId:'control-tower-prod1',redirectUri:production}),/CIRCUIT_REQUEST_BUDGET_EXHAUSTED/);
  await dev.stopPaper('controlled-registration-permit',{sessionId:sessionA,idempotencyKey:randomUUID()});
  await prod.stopPaper('controlled-registration-permit',{sessionId:sessionB,idempotencyKey:randomUUID()});
  assert.equal(calls.length,60);assert.equal((await dev.summary()).requestsUsed,60);assert.equal((await prod.summary()).startAttempts,2);
});

test('CI-03/17 server and production CLI reject unregistered combinations before database or provider access',async t=>{
  let summaryCalls=0;const transport={summary:async()=>{summaryCalls++;},close:async()=>{}};
  const config={port:0,transport,accessCode:'a'.repeat(64),publicOrigin:new URL(production).origin,trustedProxyAddresses:['127.0.0.1']};
  for(const changed of [{clientId:'control-tower'},{publicOrigin:'https://unknown.example'},{publicOrigin:'https://aftercheck-g4nsb.ondigitalocean.app'}])
    await assert.rejects(createCircuitServer({...config,...changed}),/CIRCUIT_(?:CLIENT_ID|REDIRECT_URI)/);
  assert.equal(summaryCalls,0);
  const env={PATH:process.env.PATH,CIRCUIT_OPERATOR_ACCESS_CODE:'a'.repeat(64),CIRCUIT_SOURCE_SHA:'b'.repeat(40),CIRCUIT_APP_ID:'control-tower',CIRCUIT_DATABASE_URL:'not-a-database-url'};
  const child=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','bin/circuit.mjs',
    '--database','postgres','--origin',new URL(production).origin],{cwd:root,env,encoding:'utf8',timeout:10000});
  assert.equal(child.status,1);assert.equal(child.stderr.trim(),'CIRCUIT_CLIENT_ID');assert.equal(child.stdout,'');
});

test('CI-03/15 actual browser URL validation binds both app identities to the current page and exact provider contract',()=>{
  for(const entry of expected){
    const ui=browser(new URL(entry.redirect).origin),f=begin(entry.redirect),registration=f.oauth.registration;
    assert.equal(ui.pageRegistration(registration).appId,entry.id);
    assert.equal(ui.authorizationLink(f.url.href,registration),f.url.href);
    assert.equal(ui.providerLink(circuitConnectionsUrl(entry.redirect),registration),circuitConnectionsUrl(entry.redirect));
    for(const mutate of [u=>u.searchParams.set('client_id',expected.find(e=>e.id!==entry.id).id),
      u=>u.searchParams.set('redirect_uri',expected.find(e=>e.id!==entry.id).redirect),u=>u.searchParams.set('redirect_uri','https://attacker.invalid/circuit/linked'),
      u=>u.searchParams.append('client_id',entry.id),u=>u.searchParams.set('scope','wallet'),u=>u.searchParams.set('code_challenge_method','plain'),
      u=>u.searchParams.set('state','short'),u=>u.searchParams.set('response_type','token'),u=>u.searchParams.set('extra','unexpected'),
      u=>{u.pathname='/elsewhere';},u=>{u.hash='unexpected';}]){
      const url=new URL(f.url);mutate(url);assert.throws(()=>ui.authorizationLink(url.href,registration),/CIRCUIT_AUTHORIZATION_URL_REJECTED/);
    }
    for(const mutate of [u=>u.searchParams.set('app',expected.find(e=>e.id!==entry.id).id),u=>u.searchParams.set('return_url',expected.find(e=>e.id!==entry.id).redirect),
      u=>u.searchParams.append('app',entry.id),u=>u.searchParams.set('connections','false'),u=>{u.pathname='/elsewhere';},u=>{u.hash='secret';}]){
      const url=new URL(circuitConnectionsUrl(entry.redirect));mutate(url);assert.equal(ui.providerLink(url.href,registration),null);
    }
    assert.throws(()=>ui.pageRegistration(circuitRegistration(expected.find(e=>e.id!==entry.id).redirect)),/CIRCUIT_REGISTRATION_REJECTED/);
    assert.throws(()=>ui.pageRegistration({...registration,redirectUri:'https://attacker.invalid/circuit/linked'}),/CIRCUIT_REGISTRATION_REJECTED/);
  }
  assert.throws(()=>browser('https://unknown.example').pageRegistration(circuitRegistration(production)),/CIRCUIT_REGISTRATION_REJECTED/);
  assert.throws(()=>browser('http://localhost:4173').pageRegistration(circuitRegistration(development)),/CIRCUIT_REGISTRATION_REJECTED/);
  const controlled='http://127.0.0.1:49152/circuit/linked',registration=circuitRegistration(controlled,undefined,{allowControlledLoopback:true});
  const f=new CircuitOAuth({redirectUri:controlled,allowControlledLoopback:true}).begin(session,Date.now()+600000);
  assert.equal(browser(new URL(controlled).origin).authorizationLink(f.authorizationUrl,registration),f.authorizationUrl);
});
