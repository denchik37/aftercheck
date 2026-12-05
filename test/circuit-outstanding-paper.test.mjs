import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {SqliteCircuitLedger} from '../src/circuit/sqlite-ledger.ts';
import {CircuitTransport} from '../src/circuit/transport.ts';
import {createCircuitService} from '../src/circuit/service.mjs';
import {syntheticCircuit,agent,agentId,sessionId} from './helpers/circuit-service-fixture.mjs';

const first='a'.repeat(64),second='b'.repeat(64),redirect='http://127.0.0.1:4173/circuit/linked';
const otherSession='33333333-3333-4333-8333-333333333333';
const held=error=>{assert.equal(error.code??error.message,'CIRCUIT_PAPER_SESSION_OUTSTANDING');return true;};
function localLedger(t){
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-circuit-outstanding-')),path=join(directory,'qualification.sqlite');
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  return {directory,path};
}
async function serviceFixture(t){
  const provider=await syntheticCircuit(t),active=new Set([first,second]);
  const service=createCircuitService({redirectUri:redirect,transport:provider.transport,
    provenance:'SYNTHETIC_FIXTURE',sessionAlive:id=>active.has(id)});
  t.after(()=>service.close());
  const link=async(id=first)=>{
    const result=await service.begin(id,Date.now()+600_000),auth=new URL(result.authorizationUrl);
    await service.callback(redirect+'?'+new URLSearchParams({code:'synthetic-code',state:auth.searchParams.get('state'),iss:'https://api.circuit.org'}),result.cookie);
    return service.status(id);
  };
  return {...provider,active,service,link};
}

test('CI-05/14 a known Paper session blocks another start through restart, absence and unresolved stop until confirmed cleanup',async t=>{
  const f=localLedger(t),calls=[];let starts=0,stopStatus='running',stopError=null;
  const fetchImpl=async(_url,init)=>{
    calls.push(init.method);let data;
    if(init.method==='GET')data={wallets:[],sessions:[],permitExpiresAt:'2099-01-01T00:00:00Z'};
    else {
      const body=JSON.parse(init.body),id=body.kind==='start'?(++starts===1?sessionId:otherSession):body.sessionId;
      data={kind:'session',id,agentId,walletId:null,status:body.kind==='start'?'running':stopStatus,
        error:body.kind==='start'?null:stopError};
    }
    return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
  };
  const a=new CircuitTransport({ledgerPath:f.path,fetchImpl});
  await a.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()});await a.close();
  const b=new CircuitTransport({ledgerPath:f.path,fetchImpl});t.after(()=>b.close());
  await assert.rejects(b.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()}),held);
  assert.equal((await b.summary()).outstandingPaperSessions,1);assert.equal(calls.length,1);
  await b.read('synthetic-only-permit');
  await assert.rejects(b.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()}),held);
  assert.equal((await b.summary()).outstandingPaperSessions,1,'An empty provider list is not stop evidence');
  const stopKey=randomUUID();
  await b.stopPaper('synthetic-only-permit',{sessionId,idempotencyKey:stopKey});
  await assert.rejects(b.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()}),held);
  stopStatus='stopped';stopError='Controlled incomplete cleanup';
  await b.stopPaper('synthetic-only-permit',{sessionId,idempotencyKey:stopKey});
  await assert.rejects(b.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()}),held);
  stopError=null;await b.stopPaper('synthetic-only-permit',{sessionId,idempotencyKey:stopKey});
  assert.equal((await b.summary()).outstandingPaperSessions,0);
  await b.startPaper('synthetic-only-permit',{agentId,idempotencyKey:randomUUID()});
  const summary=await b.summary();assert.equal(summary.startAttempts,2);assert.equal(summary.requestsUsed,6);
  assert.equal(summary.outstandingPaperSessions,1);assert.equal(calls.length,6);
});

test('CI-14 SQLite admission cannot pass between durable session observation and attempt completion',t=>{
  const f=localLedger(t),a=new SqliteCircuitLedger(f.path),b=new SqliteCircuitLedger(f.path);
  t.after(()=>a.close());t.after(()=>b.close());
  const key=randomUUID(),id=a.reserve('start',1000,key,agentId);a.rememberSession(id,sessionId,false);
  assert.throws(()=>b.reserve('start',1001,randomUUID(),agentId),held);
  assert.throws(()=>b.reserve('start',1002,key,agentId),held,'An observed active session cannot be resubmitted by an old retry');
  a.finish(id,1003,'succeeded',200,null,null);
  assert.throws(()=>b.reserve('start',1004,randomUUID(),agentId),held);
  assert.equal(b.summary().requestsUsed,1);assert.equal(b.summary().startAttempts,1);
  assert.equal(b.summary().outstandingPaperSessions,1);
});

test('CI-14 independent SQLite processes cannot admit new starts while successful Paper activity is outstanding',async t=>{
  const f=localLedger(t),ledger=new SqliteCircuitLedger(f.path);t.after(()=>ledger.close());
  const id=ledger.reserve('start',1000,randomUUID(),agentId);ledger.rememberSession(id,sessionId,false);ledger.finish(id,1001,'succeeded',200,null,null);
  const moduleUrl=new URL('../src/circuit/sqlite-ledger.ts',import.meta.url).href;
  const code=`import {SqliteCircuitLedger} from ${JSON.stringify(moduleUrl)};
    import {randomUUID} from 'node:crypto';
    const ledger=new SqliteCircuitLedger(process.argv[1]);
    try {ledger.reserve('start',1002,randomUUID(),process.argv[2]);process.stdout.write('accepted');}
    catch(error){process.stdout.write(error.code??'unexpected');}finally{ledger.close();}`;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',code,f.path,agentId],
      {stdio:['ignore','pipe','pipe'],timeout:10000});
    let output='',errors='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>errors+=x);
    child.on('error',reject);child.on('close',status=>status===0?resolve(output):reject(new Error(errors)));
  });
  assert.deepEqual(await Promise.all([run(),run(),run()]),Array(3).fill('CIRCUIT_PAPER_SESSION_OUTSTANDING'));
  assert.equal(ledger.summary().requestsUsed,1);assert.equal(ledger.summary().startAttempts,1);
});

test('CI-03/05/14 aggregate hold does not transfer stop authority and clears only after the actual owner stops Paper activity',async t=>{
  const f=await serviceFixture(t);await f.link();
  await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  let state=await f.link(second);
  assert.equal(state.capabilities.paperStart,false);assert.equal(state.budget.outstandingPaperSessions,1);
  assert.equal(state.capabilities.paperStop,false);assert.deepEqual(state.ownedSessionIds,[]);assert.deepEqual(state.ownedSessions,[]);
  assert.deepEqual(state.cleanupSessionIds,[]);assert.deepEqual((await f.service.status(first)).cleanupSessionIds,[sessionId]);
  assert.equal(JSON.stringify(state.budget).includes(sessionId),false,'The global warning reveals a count, not another operator session identity');
  const before=f.calls.length;
  await assert.rejects(f.service.start(second,{agentId,confirmed:true,idempotencyKey:randomUUID()}),held);
  await assert.rejects(f.service.stop(second,{sessionId,confirmed:true,idempotencyKey:randomUUID()}),/OWNED_PAPER_SESSION_REQUIRED/);
  assert.equal(f.calls.length,before,'Known local holds dispatch no provider request');
  await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:randomUUID()});
  state=await f.service.status(second);assert.equal(state.budget.outstandingPaperSessions,0);assert.equal(state.capabilities.paperStart,true);
  assert.deepEqual((await f.service.status(first)).cleanupSessionIds,[]);
});

test('CI-03/14 forgetting the original operator keeps the durable hold without restoring private ownership',async t=>{
  const f=await serviceFixture(t);await f.link();
  await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  f.service.forget(first);f.active.delete(first);await f.link(second);
  f.sessions.clear();await f.service.sync(second,{});
  const state=await f.service.status(second);
  assert.equal(state.budget.outstandingPaperSessions,1);assert.equal(state.capabilities.paperStart,false);
  assert.equal(state.capabilities.paperStop,false);assert.deepEqual(state.ownedSessionIds,[]);
  assert.deepEqual(state.cleanupSessionIds,[]);
  assert.equal(state.snapshot.sessions.length,0,'Missing provider list entry must not silently release the hold');
  await assert.rejects(f.service.start(second,{agentId,confirmed:true,idempotencyKey:randomUUID()}),held);
});

test('CI-05/14 a terminal GET observation keeps explicit owner cleanup available until the actual stop is durable',async t=>{
  const f=await serviceFixture(t);await f.link();
  await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  f.control.responseOverride={permitExpiresAt:f.control.expiry,wallets:[],
    sessions:[{...f.sessions.get(sessionId),status:'stopped'}],agents:[agent],
    activity:null,activityCursor:null,retryAfterMs:null,chat:null};
  await f.service.sync(first,{});
  let state=await f.service.status(first);
  assert.equal(state.ownedSessions[0].status,'stopped');assert.equal(state.budget.outstandingPaperSessions,1);
  assert.equal(state.capabilities.paperStart,false);assert.equal(state.capabilities.paperStop,true,
    'A terminal provider read must not disable the actual owner-confirmed cleanup request');
  assert.deepEqual(state.cleanupSessionIds,[sessionId]);
  const before=f.calls.length;
  state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:randomUUID()});
  assert.equal(f.calls.length,before+1,'Cleanup must make the explicit bounded stop request rather than return early');
  assert.equal(state.budget.outstandingPaperSessions,0);assert.equal(state.capabilities.paperStop,false);
  assert.deepEqual(state.cleanupSessionIds,[]);
});
