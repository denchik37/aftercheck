import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createCircuitService} from '../src/circuit/service.mjs';
import {replayCircuitPackage} from '../src/circuit-package.ts';
import {syntheticCircuit,agentId,sessionId} from './helpers/circuit-service-fixture.mjs';

const first='a'.repeat(64),second='b'.repeat(64),redirect='http://127.0.0.1:4173/circuit/linked';
async function fixture(t,options={}){
  const provider=await syntheticCircuit(t,options),active=new Set([first,second]);
  const service=createCircuitService({redirectUri:redirect,transport:provider.transport,provenance:'SYNTHETIC_FIXTURE',sessionAlive:id=>active.has(id)});
  t.after(()=>service.close());
  const link=async(id=first)=>{
    const result=await service.begin(id,Date.now()+600_000),auth=new URL(result.authorizationUrl);
    const callback=redirect+'?'+new URLSearchParams({code:'synthetic-code',state:auth.searchParams.get('state'),iss:'https://api.circuit.org'});
    await service.callback(callback,result.cookie);return service.status(id);
  };
  return {...provider,active,service,link};
}
test('CI-03/04 controlled OAuth link stores permit server-side and isolates operator sessions',async t=>{
  const f=await fixture(t);assert.equal((await f.service.status(first)).status,'DISCONNECTED');
  const state=await f.link();assert.equal(state.status,'CONNECTED');assert.equal(state.mode,'PAPER_ONLY');
  assert.equal(state.snapshot.agents[0].id,agentId);assert.equal(state.budget.requestsUsed,2);
  assert.equal(state.report.financial.policyVerdict,'UNKNOWN');assert.equal(state.report.financial.decision,'UNSUPPORTED');
  assert.equal(JSON.stringify(state).includes(f.permit),false);assert.equal((await f.service.status(second)).snapshot,null);
  await assert.rejects(f.service.sync(second,{}),/CIRCUIT_NOT_CONNECTED/);
  assert.throws(()=>f.service.export(second),/CIRCUIT_EVIDENCE_UNAVAILABLE/);
  const ledger=await readFile(join(f.directory,'qualification.sqlite'));assert.equal(ledger.includes(Buffer.from(f.permit)),false);
});
test('CI-03/06 nonempty wallets and reflected credentials cannot become a connection',async t=>{
  const f=await fixture(t);f.control.wallets=[{id:1}];
  await assert.rejects(f.link(),/CIRCUIT_/);assert.equal((await f.service.status(first)).status,'ERROR');
  f.control.wallets=[];f.control.echoPermit=true;
  await assert.rejects(f.link(),/CIRCUIT_SECRET_ECHO_REJECTED/);assert.equal((await f.service.status(first)).snapshot,null);
});
test('CI-05 controlled explicit paper start, activity, stop and portable POST evidence remain distinct from GET',async t=>{
  const f=await fixture(t);await f.link();
  await assert.rejects(f.service.start(first,{agentId,confirmed:false,idempotencyKey:randomUUID()}),/CONFIRMATION_REQUIRED/);
  const startId=randomUUID();let state=await f.service.start(first,{agentId,confirmed:true,idempotencyKey:startId});
  assert.equal(state.capabilities.paperStop,true);assert.equal(state.ownedSessions[0].status,'running');
  assert.equal(state.snapshot.sessions.length,0,'POST response is not inserted into a fabricated GET response');
  assert.equal(state.ownedSessions[0].valueUsd,'10000.000000000000000001');
  const afterStart=f.calls.length;await f.service.start(first,{agentId,confirmed:true,idempotencyKey:startId});
  assert.equal(f.calls.length,afterStart,'Identical browser retry does not execute again');
  await f.service.sync(first,{sessionId});assert.equal((await f.service.status(first)).snapshot.activity.length,1);
  state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:randomUUID()});
  assert.equal(state.ownedSessions[0].status,'stopped');assert.equal(state.capabilities.paperStop,false);
  const artifact=f.service.export(first);assert.equal(artifact.actions.length,2);
  assert.equal(artifact.actions[1].context.kind,'stop');assert.equal(artifact.actions[1].session.status,'stopped');
  assert.equal(artifact.report.financial.policyVerdict,'UNKNOWN');assert.equal(JSON.stringify(artifact).includes(f.permit),false);
  assert.equal((await replayCircuitPackage(artifact)).digest,artifact.digest);
  assert(f.calls.every(c=>['/oauth/token','/partner/v0.1'].includes(c.path)));
});
test('CI-06 stop and activity controls cannot affect another operator session or unknown sessions',async t=>{
  const f=await fixture(t);await f.link();await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  await f.link(second);
  await assert.rejects(f.service.stop(second,{sessionId,confirmed:true,idempotencyKey:randomUUID()}),/OWNED_PAPER_SESSION_REQUIRED/);
  await assert.rejects(f.service.sync(first,{sessionId:randomUUID()}),/PAPER_SESSION_REQUIRED/);
  assert.equal((await f.service.status(second)).ownedSessionIds.length,0);
});
test('CI-14 revoked permit retains stale observation, requires relinking and never returns cached green access',async t=>{
  const f=await fixture(t);await f.link();f.control.throwRead=true;
  await assert.rejects(f.service.sync(first,{}),/CIRCUIT_UNAUTHORIZED/);
  const state=(await f.service.status(first));assert.equal(state.status,'EXPIRED');assert.equal(state.observationStatus,'STALE');
  assert.equal(state.capabilities.paperStart,false);assert.notEqual(state.snapshot,null);
  await assert.rejects(f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()}),/NOT_CONNECTED/);
});
test('CI-14 submission uncertainty blocks another start and survives disconnect as explicit state',async t=>{
  const f=await fixture(t);await f.link();f.control.startFailure=new Error('controlled transport lost');
  const id=randomUUID();await assert.rejects(f.service.start(first,{agentId,confirmed:true,idempotencyKey:id}),/CIRCUIT_/);
  let state=(await f.service.status(first));assert.equal(state.pendingAction.status,'SUBMISSION_UNCERTAIN');assert.equal(state.capabilities.paperStart,false);
  await assert.rejects(f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()}),/ACTION_UNCERTAIN/);
  state=await f.service.disconnect(first);assert.equal(state.status,'DISCONNECTED');assert.equal(state.pendingAction.idempotencyKey,id);
  assert.equal(state.budget.sessionStarts,1);
});
test('CI-03 disconnect is local forgetting, not provider revocation or agent termination',async t=>{
  const f=await fixture(t);await f.link();await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  const count=f.calls.length,state=await f.service.disconnect(first);
  assert.equal(state.status,'DISCONNECTED');assert.equal(f.calls.length,count);assert.equal(f.sessions.get(sessionId).status,'running');
  assert.equal(new URL(state.connectionsUrl).origin,'https://app.circuit.org');
  assert.equal(state.observationStatus,'STALE');assert.equal(state.capabilities.paperStart,false);
});
test('CI-14 explicit same-key stop retry preserves the earlier nonterminal observation and later confirmed stop',async t=>{
  const f=await fixture(t);await f.link();await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  f.control.stopStatus='running';const key=randomUUID();
  let state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:key});
  assert.equal(state.pendingAction.status,'STOP_CLEANUP_UNRESOLVED');assert.equal(state.pendingAction.target,sessionId);
  assert.equal(state.capabilities.paperStart,false);
  assert.equal(f.service.export(first).report.actionResults[1].terminalStopObserved,false);
  f.control.stopStatus='stopped';state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:key});
  assert.equal(state.pendingAction,null);assert.equal(state.ownedSessions[0].status,'stopped');
  const artifact=f.service.export(first);assert.equal(artifact.actions.length,3);
  assert.equal(artifact.actions[1].session.status,'running');assert.equal(artifact.actions[2].session.status,'stopped');
  assert.equal(artifact.report.actionResults[2].terminalStopObserved,true);
  assert.equal((await replayCircuitPackage(artifact)).digest,artifact.digest);
});
test('CI-15 opaque permits with JSON escape characters cannot be reflected through provider display strings',async t=>{
  const f=await fixture(t,{permitOverride:'synthetic-quoted-"-and-backslash-\\-permit'});f.control.echoPermit=true;
  await assert.rejects(f.link(),/CIRCUIT_SECRET_ECHO_REJECTED/);
  assert.equal((await f.service.status(first)).snapshot,null);assert.equal((await f.service.status(first)).status,'ERROR');
  const bytes=await readFile(join(f.directory,'qualification.sqlite'));assert.equal(bytes.includes(Buffer.from(f.permit)),false);
});
test('CI-14 stopped plus provider error remains unresolved until explicit error-free same-key recovery',async t=>{
  const f=await fixture(t);await f.link();await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  f.control.stopError='Synthetic open order cancellation failure';const key=randomUUID();
  let state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:key});
  assert.equal(state.pendingAction.status,'STOP_CLEANUP_UNRESOLVED');assert.equal(state.capabilities.paperStop,true);
  assert.equal(f.service.export(first).report.actionResults[1].terminalStopObserved,false);
  f.control.stopError=null;state=await f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:key});
  assert.equal(state.pendingAction,null);assert.equal(state.capabilities.paperStop,false);
  assert.equal(f.service.export(first).report.actionResults[2].terminalStopObserved,true);
});
test('CI-06 stop response cannot replace the original agent identity while preserving its session ID',async t=>{
  const f=await fixture(t);await f.link();await f.service.start(first,{agentId,confirmed:true,idempotencyKey:randomUUID()});
  f.control.stopAgentId='33333333-3333-4333-8333-333333333333';
  await assert.rejects(f.service.stop(first,{sessionId,confirmed:true,idempotencyKey:randomUUID()}),/CIRCUIT_PAPER_SESSION_IDENTITY/);
  const state=(await f.service.status(first));assert.equal(state.pendingAction.status,'SUBMISSION_UNCERTAIN');
  assert.equal(state.ownedSessions[0].agentId,agentId);assert.equal(state.ownedSessions[0].status,'running');
  assert.equal(state.actionHistory.length,1);assert.equal(f.service.export(first).actions.length,1);
  assert.deepEqual((await f.transport.summary()).stoppedSessionIds,[]);
});
