import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {createCircuitServer} from '../src/circuit/server.mjs';
import {createCircuitService} from '../src/circuit/service.mjs';
import {syntheticCircuit,agentId} from './helpers/circuit-service-fixture.mjs';

const operator='a'.repeat(64),redirect='http://127.0.0.1:4173/circuit/linked';
const deferred=()=>{let resolve;const promise=new Promise(ok=>{resolve=ok;});return {promise,resolve};};
function send(server,path,{method='GET',headers={},body}={}){
  return new Promise((ok,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,method,headers},res=>{
      const parts=[];res.on('data',v=>parts.push(v));res.on('end',()=>ok({status:res.statusCode,headers:res.headers,
        value:JSON.parse(Buffer.concat(parts).toString('utf8'))}));
    });req.setTimeout(4000,()=>req.destroy(new Error('TEST_HTTP_TIMEOUT')));req.on('error',reject);req.end(body);
  });
}
async function link(service){
  const pending=await service.begin(operator,Date.now()+600000),url=new URL(pending.authorizationUrl);
  await service.callback(redirect+'?'+new URLSearchParams({code:'controlled-code',state:url.searchParams.get('state'),iss:'https://api.circuit.org'}),pending.cookie);
}

for(const transition of ['disconnect','logout','expiry'])test(`CI-03/14 ${transition} during durable admission prevents the actual Paper POST`,async t=>{
  const reserved=deferred(),resume=deferred();let alive=true;
  const f=await syntheticCircuit(t,{ledgerFactory:ledger=>new Proxy(ledger,{get(target,key){
    if(key==='reserve')return async(...args)=>{const id=target.reserve(...args);if(args[0]==='start'){reserved.resolve();await resume.promise;}return id;};
    const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
  }})});
  const service=createCircuitService({redirectUri:redirect,transport:f.transport,provenance:'SYNTHETIC_FIXTURE',sessionAlive:()=>alive});
  t.after(()=>service.close());await link(service);
  const action=service.start(operator,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  const failure=assert.rejects(action,/CIRCUIT_CONNECTION_CHANGED/);
  await reserved.promise;
  if(transition==='disconnect')await service.disconnect(operator);
  else {alive=false;if(transition==='logout')service.forget(operator);}
  resume.resolve();await failure;
  assert.equal(f.calls.filter(c=>c.method==='POST'&&c.path==='/partner/v0.1').length,0);
  const budget=await f.transport.summary();assert.equal(budget.requestsUsed,4);assert.equal(budget.startAttempts,1);
  assert.equal(budget.unresolvedStartAttempts,1,'A conservative charged attempt is not erased by session loss');
});

test('CI-14 asynchronous status rechecks operator liveness after the database wait',async t=>{
  const f=await syntheticCircuit(t),resume=deferred(),started=deferred();let alive=true;
  const actual=f.transport.summary.bind(f.transport);
  f.transport.summary=async()=>{started.resolve();await resume.promise;return actual();};
  const service=createCircuitService({redirectUri:redirect,transport:f.transport,sessionAlive:()=>alive});t.after(()=>service.close());
  const pending=service.status(operator),rejected=assert.rejects(pending,/CIRCUIT_SESSION_REQUIRED/);
  await started.promise;alive=false;resume.resolve();await rejected;
});

test('CI-17 readiness checks the ledger, while internal probes cannot reach operational routes',async t=>{
  const f=await syntheticCircuit(t),accessCode=randomBytes(32).toString('hex');
  const running=await createCircuitServer({port:0,probePort:0,transport:f.transport,accessCode,linkingEnabled:false,
    provenance:'SYNTHETIC_FIXTURE'});t.after(()=>running.close());
  assert.equal((await send(running.probeServer,'/readyz')).status,200);
  assert.equal((await send(running.probeServer,'/livez')).value.status,'alive');
  for(const path of ['/api/session','/api/login','/api/circuit/connect','/circuit/linked?code=private-marker','/readyz?code=private-marker']){
    const response=await send(running.probeServer,path);assert.equal(response.status,404);
    assert.equal(JSON.stringify(response.value).includes('private-marker'),false);
  }
  const original=f.transport.summary.bind(f.transport);
  f.transport.summary=async()=>{throw new Error('private-database-url-must-not-leak');};
  const failed=await send(running.probeServer,'/readyz');assert.equal(failed.status,503);
  assert.deepEqual(failed.value,{status:'not_ready',financialAuthority:'NONE'});
  assert.equal((await send(running.probeServer,'/livez')).status,200);
  assert.equal((await send(running.server,'/healthz')).status,503);
  f.transport.summary=original;assert.equal((await send(running.probeServer,'/readyz')).status,200);
  assert.equal(f.calls.length,0,'Database readiness makes no Circuit API requests');
});

test('CI-17 uninitialized authority prevents startup and hosted qualification hold prevents authorization',async t=>{
  let closed=false;
  await assert.rejects(createCircuitServer({port:0,transport:{summary:async()=>{throw new Error('CIRCUIT_LEDGER_NOT_INITIALIZED');},close:async()=>{closed=true;}}}),/CIRCUIT_LEDGER_NOT_INITIALIZED/);
  assert.equal(closed,true);
  const f=await syntheticCircuit(t),accessCode=randomBytes(32).toString('hex');
  const running=await createCircuitServer({port:0,transport:f.transport,accessCode,linkingEnabled:false,provenance:'SYNTHETIC_FIXTURE'});t.after(()=>running.close());
  const login=await send(running.server,'/api/login',{method:'POST',headers:{Origin:running.url,'Content-Type':'application/json'},body:JSON.stringify({accessCode})});
  const headers={Cookie:login.headers['set-cookie'][0].split(';')[0],Origin:running.url,'Content-Type':'application/json','X-Control-Tower-CSRF':login.value.csrfToken};
  const state=await send(running.server,'/api/circuit/status',{headers});assert.equal(state.value.capabilities.accountLinking,false);
  const connect=await send(running.server,'/api/circuit/connect',{method:'POST',headers,body:'{}'});
  assert.equal(connect.status,400);assert.equal(connect.value.error,'CIRCUIT_LINKING_NOT_QUALIFIED');assert.equal(f.calls.length,0);
});

test('CI-03/17 hosted constructors default to held linking and local probes preserve loopback binding',async t=>{
  await assert.rejects(createCircuitServer({port:0,probePort:0,probeHost:'0.0.0.0'}),/CIRCUIT_LOOPBACK_REQUIRED/);
  const f=await syntheticCircuit(t),accessCode=randomBytes(32).toString('hex');
  const running=await createCircuitServer({port:0,probePort:0,transport:f.transport,accessCode,
    publicOrigin:'https://aftercheck-control-tower-p5fhe.ondigitalocean.app',trustedProxyAddresses:['127.0.0.1'],provenance:'SYNTHETIC_FIXTURE'});
  t.after(()=>running.close());
  const readiness=await send(running.probeServer,'/readyz');
  assert.equal(readiness.status,200);assert.equal(readiness.value.linkingEnabled,false);
  assert.equal(readiness.value.registration.appId,'control-tower-prod1');
  assert.equal(readiness.value.registration.displayName,'Control Tower Production-1');
  assert.equal(f.calls.length,0);
});
