import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,chmodSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CircuitTransport,CircuitTransportError,CIRCUIT_MAX_RESPONSE_BYTES} from '../src/circuit/transport.ts';

const NOW = 1796472000000;
const PERMIT = 'controlled-transport-test-credential-never-live';
const AGENT = '01010101-0101-4101-8101-010101010101';
const SESSION = '02020202-0202-4202-8202-020202020202';
const SESSION2 = '03030303-0303-4303-8303-030303030303';
const LINK = {permitExpiresAt:'2026-12-20T12:00:00Z',wallets:[],sessions:[]};
const reply = (value,status=200,headers={}) => new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','x-circuit-request-id':'controlled-provider-request',...headers}});
function fixture(t,implementation,extra={}) {
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-circuit-transport-'));
  const ledgerPath=join(directory,'qualification.sqlite');
  const calls=[];
  const fetchImpl=async(url,init)=>{calls.push({url,init});return implementation?implementation(url,init):reply(LINK);};
  const transport=new CircuitTransport({ledgerPath,fetchImpl,now:()=>NOW,...extra});
  t.after(async()=>{try{await transport.close();}catch{}rmSync(directory,{recursive:true,force:true});});
  return {directory,ledgerPath,calls,transport,fetchImpl};
}
const expectCode = (code) => error => {assert.ok(error instanceof CircuitTransportError);assert.equal(error.code,code);return true;};

test('CI-04/14 transport fixes official origin and encodes bounded read selectors without exposing the permit',async t=>{
  const f=fixture(t);
  const result=await f.transport.read(PERMIT,{includeAgents:true,sessionId:SESSION,cursor:'opaque&cursor=1'});
  const url=new URL(f.calls[0].url);
  assert.equal(url.origin,'https://api.circuit.org');assert.equal(url.pathname,'/partner/v0.1');
  assert.equal(url.searchParams.get('include'),'agents');assert.equal(url.searchParams.get('cursor'),'opaque&cursor=1');
  assert.equal(f.calls[0].init.headers.authorization,'Bearer '+PERMIT);
  for(const [key,value] of Object.entries({method:'GET',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})) assert.equal(f.calls[0].init[key],value);
  assert.equal(result.observedAt,NOW/1000);assert.equal(result.requestId,'controlled-provider-request');assert.equal(result.requestNumber,1);
  assert.equal(result.data.wallets.length,0);
  assert.equal(JSON.stringify((await f.transport.summary())).includes(PERMIT),false);
  assert.equal(readFileSync(f.ledgerPath).includes(Buffer.from(PERMIT)),false);
  assert.equal(f.calls[0].url.includes(PERMIT),false);
  for(const query of [{sessionId:'not-a-uuid'},{cursor:'orphan'},{sessionId:SESSION,cursor:'x'.repeat(1025)},{includeAgents:'true'}]) await assert.rejects(f.transport.read(PERMIT,query),/CIRCUIT_INVALID_/);
  assert.equal((await f.transport.summary()).requestsUsed,1,'Local rejections consume no provider requests');
});

test('CI-03 authorization code exchange is exact form data and retains no code, verifier or permit in its ledger',async t=>{
  const f=fixture(t,()=>reply({access_token:PERMIT,token_type:'bearer',expires_in:2592000,refresh_token:'discarded-unrequested-field'}));
  const input={code:'controlled-one-use-code',codeVerifier:'v'.repeat(64),redirectUri:'http://127.0.0.1:4173/circuit/linked',clientId:'control-tower'};
  const result=await f.transport.exchangeCode(input);
  assert.equal(f.calls[0].url,'https://api.circuit.org/oauth/token');
  assert.equal(f.calls[0].init.headers['content-type'],'application/x-www-form-urlencoded');
  const body=new URLSearchParams(f.calls[0].init.body);
  assert.deepEqual([...body.keys()].sort(),['client_id','code','code_verifier','grant_type','redirect_uri']);
  assert.equal(body.get('redirect_uri'),input.redirectUri);assert.equal(body.get('grant_type'),'authorization_code');
  assert.equal(result.data.access_token,PERMIT);assert.equal(result.data.token_type,'Bearer');assert.equal('refresh_token' in result.data,false);
  for(const value of [PERMIT,input.code,input.codeVerifier,'discarded-unrequested-field']) assert.equal(readFileSync(f.ledgerPath).includes(Buffer.from(value)),false);
  for(const change of [{clientId:'different-app'},{codeVerifier:'short'},{redirectUri:'https://example.test/other'},{redirectUri:'http://public.example/circuit/linked'},{redirectUri:'https://user:pass@example.test/circuit/linked'}]) await assert.rejects(f.transport.exchangeCode({...input,...change}),/CIRCUIT_/);
  assert.equal((await f.transport.summary()).requestsUsed,1);
});

test('CI-14 upstream errors are sanitized, report Retry-After, and never retry automatically',async t=>{
  const f=fixture(t,()=>reply({error:PERMIT,code:PERMIT},429,{'retry-after':'17','x-circuit-request-id':'safe-request-429'}));
  await assert.rejects(f.transport.read(PERMIT),error=>{
    assert.equal(error.code,'CIRCUIT_RATE_LIMITED');assert.equal(error.httpStatus,429);assert.equal(error.retryAfterMs,17000);
    assert.equal(error.requestId,'safe-request-429');assert.equal(String(error).includes(PERMIT),false);return true;
  });
  assert.equal(f.calls.length,1);assert.equal((await f.transport.summary()).requestsUsed,1);
  const badHeader=fixture(t,()=>reply({},401,{'x-circuit-request-id':PERMIT}));
  await assert.rejects(badHeader.transport.read(PERMIT),error=>{assert.equal(error.code,'CIRCUIT_UNAUTHORIZED');assert.equal(error.requestId,null);return true;});
  const network=fixture(t,()=>{throw new Error('network body '+PERMIT);});
  await assert.rejects(network.transport.read(PERMIT),expectCode('CIRCUIT_TRANSPORT_ERROR'));
  assert.equal(network.calls.length,1);
  for(const [status,code] of [[400,'CIRCUIT_BAD_REQUEST'],[403,'CIRCUIT_FORBIDDEN'],[404,'CIRCUIT_NOT_FOUND'],[409,'CIRCUIT_CONFLICT'],[503,'CIRCUIT_PROVIDER_UNAVAILABLE'],[500,'CIRCUIT_PROVIDER_ERROR']]) {
    const each=fixture(t,()=>reply({error:PERMIT},status));await assert.rejects(each.transport.read(PERMIT),expectCode(code));
  }
});

test('CI-03/15 token exchange never persists an echoed returned permit in a response request ID',async t=>{
  const input={code:'controlled-one-use-code',codeVerifier:'v'.repeat(64),redirectUri:'http://127.0.0.1:4173/circuit/linked'};
  for(const [body,status,expectedCode] of [
    [{access_token:PERMIT,token_type:'Bearer'},200,null],
    [{access_token:PERMIT,token_type:'invalid'},200,'CIRCUIT_RESPONSE_SCHEMA'],
    [{error:PERMIT},400,'CIRCUIT_BAD_REQUEST'],
  ]) {
    const f=fixture(t,()=>reply(body,status,{'x-circuit-request-id':PERMIT}));
    if(expectedCode) await assert.rejects(f.transport.exchangeCode(input),error=>{
      assert.equal(error.code,expectedCode);assert.equal(error.requestId,null);return true;
    });
    else assert.equal((await f.transport.exchangeCode(input)).requestId,null);
    assert.equal(readFileSync(f.ledgerPath).includes(Buffer.from(PERMIT)),false);
    assert.equal(JSON.stringify((await f.transport.summary())).includes(PERMIT),false);
  }
});

test('CI-14 malformed, ambiguous, redirected and oversized responses fail before normalization',async t=>{
  const cases=[
    [()=>new Response('{"wallets":[],"wallets":[1]}',{headers:{'content-type':'application/json'}}),'CIRCUIT_INVALID_JSON'],
    [()=>new Response('{"amount":1.25}',{headers:{'content-type':'application/json'}}),'CIRCUIT_INVALID_JSON'],
    [()=>new Response(Buffer.from([0x7b,0x22,0xff,0x22,0x3a,0x31,0x7d]),{headers:{'content-type':'application/json'}}),'CIRCUIT_INVALID_JSON'],
    [()=>new Response('{}',{headers:{'content-type':'text/html'}}),'CIRCUIT_RESPONSE_CONTENT_TYPE'],
    [()=>reply({},{},{}),'CIRCUIT_TRANSPORT_ERROR'],
    [()=>new Response('{}',{headers:{'content-type':'application/json','content-length':String(CIRCUIT_MAX_RESPONSE_BYTES+1)}}),'CIRCUIT_RESPONSE_TOO_LARGE'],
    [()=>new Response(' '.repeat(CIRCUIT_MAX_RESPONSE_BYTES+1),{headers:{'content-type':'application/json'}}),'CIRCUIT_RESPONSE_TOO_LARGE'],
    [()=>{const r=reply(LINK);Object.defineProperty(r,'redirected',{value:true});return r;},'CIRCUIT_REDIRECT_REFUSED'],
  ];
  for(const [make,code] of cases) {const f=fixture(t,make);await assert.rejects(f.transport.read(PERMIT),expectCode(code));assert.equal(f.calls.length,1);}
});

test('CI-14 provider Retry-After blocks all callers and persists across restart without consuming requests',async t=>{
  const f=fixture(t,()=>reply({},429,{'retry-after':'17'}));
  await assert.rejects(f.transport.read(PERMIT),expectCode('CIRCUIT_RATE_LIMITED'));
  await assert.rejects(f.transport.read(PERMIT),error=>{assert.equal(error.code,'CIRCUIT_RATE_LIMITED');assert.equal(error.retryAfterMs,17000);return true;});
  assert.equal(f.calls.length,1);assert.equal((await f.transport.summary()).requestsUsed,1);
  const second=new CircuitTransport({ledgerPath:f.ledgerPath,fetchImpl:async()=>reply(LINK),now:()=>NOW+5000});
  await assert.rejects(second.read(PERMIT),error=>{assert.equal(error.retryAfterMs,12000);return true;});await second.close();
  const resumed=new CircuitTransport({ledgerPath:f.ledgerPath,fetchImpl:async()=>reply(LINK),now:()=>NOW+17000});
  await resumed.read(PERMIT);assert.equal((await resumed.summary()).requestsUsed,2);await resumed.close();
});

test('CI-14 deadline bounds both connection and stalled body reading',async t=>{
  const never=fixture(t,()=>new Promise(()=>{}),{timeoutMs:20});
  const started=Date.now();await assert.rejects(never.transport.read(PERMIT),expectCode('CIRCUIT_TIMEOUT'));
  assert.ok(Date.now()-started<500);
  const stream=fixture(t,()=>new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{'));}}),{headers:{'content-type':'application/json'}}),{timeoutMs:20});
  await assert.rejects(stream.transport.read(PERMIT),expectCode('CIRCUIT_TIMEOUT'));
  assert.equal((await stream.transport.summary()).requestsUsed,1);
});

test('CI-05/14 two-session and sixty-request grants survive restarts and preserve two cleanup calls',async t=>{
  let started=0;
  const f=fixture(t,(url,init)=>{
    if(init.method==='GET') return reply(LINK);
    const body=JSON.parse(init.body);
    assert.ok(['start','stop'].includes(body.kind));
    const id=body.kind==='start'?(++started===1?SESSION:SESSION2):body.sessionId;
    return reply({kind:'session',id,agentId:AGENT,walletId:null,status:body.kind==='start'?'running':'stopped',name:'Controlled fixture',startedAt:'2026-12-05T12:00:00Z'});
  });
  await assert.rejects(f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_SESSION_NOT_OWNED'));
  await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  await f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()});
  await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  assert.deepEqual(JSON.parse(f.calls[0].init.body),{kind:'start',agentId:AGENT,walletId:null,amount:null});
  await assert.rejects(f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_SESSION_BUDGET_EXHAUSTED'));
  for(let i=0;i<55;i++) await f.transport.read(PERMIT);
  await assert.rejects(f.transport.read(PERMIT),expectCode('CIRCUIT_REQUEST_BUDGET_EXHAUSTED'));
  await f.transport.close();
  const restarted=new CircuitTransport({ledgerPath:f.ledgerPath,fetchImpl:f.fetchImpl,now:()=>NOW});t.after(async()=>restarted.close());
  assert.equal((await restarted.summary()).requestsUsed,58);assert.equal((await restarted.summary()).startAttempts,2);
  await restarted.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()});
  await restarted.stopPaper(PERMIT,{sessionId:SESSION2,idempotencyKey:randomUUID()});
  assert.equal((await restarted.summary()).requestsUsed,60);assert.deepEqual((await restarted.summary()).stoppedSessionIds,[SESSION,SESSION2]);
  await assert.rejects(restarted.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_REQUEST_BUDGET_EXHAUSTED'));
  assert.equal(f.calls.length,60);
});

test('CI-05 failed and ambiguous starts consume their grant and never adopt real-money session authority',async t=>{
  const f=fixture(t,()=>reply({kind:'session',id:SESSION,agentId:AGENT,walletId:123,status:'running'}));
  await assert.rejects(f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_PAPER_SESSION_IDENTITY'));
  assert.equal((await f.transport.summary()).startAttempts,1);assert.equal((await f.transport.summary()).unresolvedStartAttempts,1);assert.deepEqual((await f.transport.summary()).startedSessionIds,[]);
  await assert.rejects(f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_SESSION_NOT_OWNED'));
  const missing=fixture(t,()=>reply({kind:'session',id:SESSION,agentId:AGENT,status:'running'}));
  await assert.rejects(missing.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_PAPER_SESSION_IDENTITY'));
});

test('CI-14 a reused idempotency key cannot silently change target or action',async t=>{
  const f=fixture(t,()=>reply({kind:'session',id:SESSION,agentId:AGENT,walletId:null,status:'running'}));
  const key=randomUUID();await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:key});
  await assert.rejects(f.transport.startPaper(PERMIT,{agentId:SESSION2,idempotencyKey:key}),expectCode('CIRCUIT_IDEMPOTENCY_CONFLICT'));
  await assert.rejects(f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:key}),expectCode('CIRCUIT_IDEMPOTENCY_CONFLICT'));
  assert.equal(f.calls.length,1);
});

test('CI-14 a new provider status preserves confirmed Paper identity for cleanup without claiming a stopped session',async t=>{
  const f=fixture(t,()=>reply({kind:'session',id:SESSION,agentId:AGENT,walletId:null,status:'futureProviderStatus'}));
  const started=await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  assert.equal(started.data.status,'futureProviderStatus');assert.deepEqual((await f.transport.summary()).startedSessionIds,[SESSION]);
  await f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()});
  assert.deepEqual((await f.transport.summary()).stoppedSessionIds,[],'Unknown provider status cannot establish stop completion');
  await f.transport.close();await assert.doesNotReject(f.transport.close());
});

test('CI-05/14 stopped status with an error never establishes durable cleanup completion',async t=>{
  let providerError='controlled provider stop error';
  const f=fixture(t,()=>reply({kind:'session',id:SESSION,agentId:AGENT,walletId:null,status:'stopped',error:providerError}));
  await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  assert.deepEqual((await f.transport.summary()).startedSessionIds,[SESSION]);
  assert.deepEqual((await f.transport.summary()).stoppedSessionIds,[],'Start may retain Paper identity but cannot discard a conflicting error');
  const stopKey=randomUUID();
  await f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey});
  assert.deepEqual((await f.transport.summary()).stoppedSessionIds,[],'An unresolved stop must remain unresolved');
  await f.transport.close();
  const restarted=new CircuitTransport({ledgerPath:f.ledgerPath,fetchImpl:f.fetchImpl,now:()=>NOW});
  assert.deepEqual((await restarted.summary()).stoppedSessionIds,[],'Restart must preserve the unresolved cleanup');
  providerError='';
  await restarted.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey});
  assert.deepEqual((await restarted.summary()).stoppedSessionIds,[SESSION]);
  await restarted.close();
});

test('CI-06/14 a stop response cannot change the original agent identity or mark durable cleanup complete',async t=>{
  let responseAgent=AGENT;
  const f=fixture(t,(url,init)=>reply({kind:'session',id:SESSION,agentId:responseAgent,walletId:null,
    status:JSON.parse(init.body).kind==='start'?'running':'stopped'}));
  await f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  const stopKey=randomUUID();
  responseAgent=SESSION2;
  await assert.rejects(f.transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey}),expectCode('CIRCUIT_PAPER_SESSION_IDENTITY'));
  assert.deepEqual((await f.transport.summary()).stoppedSessionIds,[]);
  await f.transport.close();
  const restarted=new CircuitTransport({ledgerPath:f.ledgerPath,fetchImpl:f.fetchImpl,now:()=>NOW});
  assert.deepEqual((await restarted.summary()).stoppedSessionIds,[],'Identity conflicts remain unresolved after restart');
  responseAgent=AGENT;
  await restarted.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey});
  assert.deepEqual((await restarted.summary()).stoppedSessionIds,[SESSION]);
  await restarted.close();
});

test('CI-14 unresolved start survives relinking and restart; only an explicit identical retry can resolve it',async t=>{
  const f=fixture(t,()=>{throw new Error('lost response');});const key=randomUUID();
  await assert.rejects(f.transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:key}),expectCode('CIRCUIT_TRANSPORT_ERROR'));
  assert.equal((await f.transport.summary()).unresolvedStartAttempts,1);
  await f.transport.close();
  const restarted=new CircuitTransport({ledgerPath:f.ledgerPath,now:()=>NOW,fetchImpl:async()=>reply({kind:'session',id:SESSION,agentId:AGENT,walletId:null,status:'running'})});
  await assert.rejects(restarted.startPaper('new-test-permit',{agentId:AGENT,idempotencyKey:randomUUID()}),expectCode('CIRCUIT_START_UNRESOLVED'));
  assert.equal((await restarted.summary()).requestsUsed,1);
  await restarted.startPaper('new-test-permit',{agentId:AGENT,idempotencyKey:key});
  assert.equal((await restarted.summary()).requestsUsed,2);assert.equal((await restarted.summary()).unresolvedStartAttempts,0);
  assert.deepEqual((await restarted.summary()).startedSessionIds,[SESSION]);await restarted.close();
});

test('CI-14 independent processes cannot overrun the durable provider request grant',async t=>{
  const f=fixture(t);for(let i=0;i<57;i++) await f.transport.read(PERMIT);
  const moduleUrl=new URL('../src/circuit/transport.ts',import.meta.url).href;
  const code=`import {CircuitTransport} from ${JSON.stringify(moduleUrl)};
    const t=new CircuitTransport({ledgerPath:process.argv[1],fetchImpl:async()=>new Response('{"wallets":[],"sessions":[]}',{headers:{'content-type':'application/json'}})});
    try {await t.read('controlled-child-credential');process.stdout.write('accepted');} catch(e) {process.stdout.write(e.code);} finally {await t.close();}`;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',code,f.ledgerPath],{stdio:['ignore','pipe','pipe']});
    let output='',errors='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>errors+=x);child.on('error',reject);child.on('exit',status=>status===0?resolve(output):reject(new Error(errors)));
  });
  const results=await Promise.all([run(),run(),run(),run()]);
  assert.equal(results.filter(x=>x==='accepted').length,1);assert.equal(results.filter(x=>x==='CIRCUIT_REQUEST_BUDGET_EXHAUSTED').length,3);
  assert.equal((await f.transport.summary()).requestsUsed,58);
});

test('CI-15 ledger refuses symlinks and permissive directory access',t=>{
  for(const path of ['../web/unsafe/qualification.sqlite','../src/unsafe/qualification.sqlite','../build/unsafe/qualification.sqlite']) {
    assert.throws(()=>new CircuitTransport({ledgerPath:fileURLToPath(new URL(path,import.meta.url))}),/CIRCUIT_LEDGER_PUBLIC_PATH/);
  }
  if(process.platform==='win32') return;
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-circuit-ledger-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
  chmodSync(directory,0o755);assert.throws(()=>new CircuitTransport({ledgerPath:join(directory,'state.sqlite')}),/CIRCUIT_LEDGER_PERMISSIONS/);
  chmodSync(directory,0o700);symlinkSync('/tmp',join(directory,'alias'));assert.throws(()=>new CircuitTransport({ledgerPath:join(directory,'alias','state.sqlite')}),/CIRCUIT_LEDGER_PATH/);
});
