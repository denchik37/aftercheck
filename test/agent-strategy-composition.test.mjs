import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile, writeFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {dailyUtcPeriod, runClockComposition} from '../scripts/agent-skill/clock-composition.mjs';

const h = digit => '0x'+digit.repeat(64), a = digit => '0x'+digit.repeat(40);
const at = new Date('2027-01-03T23:59:58Z');
const input = '400000000000000000000000', minimum = '396000000000000000000000';
function fixture() {
  const identity = {actorId:'clock',operationId:'owned-clock',laneId:h('1'),environment:{kind:'LOCAL_EVM',chainId:31337,genesisHash:h('2'),instanceId:'test-only'}};
  const policy={profileId:'qualified-test-profile',chainId:31337,account:a('1'),recipient:a('1'),tokenIn:a('2'),tokenOut:a('3'),maxInputRaw:input,minOutputRaw:minimum};
  const intent={...policy,operationId:'owned-clock',agentId:'clock',policyDigest:h('3'),amountInRaw:input};
  const responses={
    get_capabilities:{scope:'OWNER_REGISTERED_FIXED_SIZE_OPERATION',acquisition:'LOCAL_EVM_QUOTER',supportedProfile:policy.profileId,signing:false,approvals:false,broadcast:false,custody:false},
    get_mandate:{laneStatus:'ACTIVE',policyMutableByAgent:false,sharedPolicy:{id:h('4'),projection:'ASSIGNED_ACTOR_ONLY',permittedActors:[{actorId:'clock'}]},ownerPolicy:policy,intent,policyDigest:h('3'),intentDigest:h('5')},
    get_capacity:{status:'ACTIVE',snapshot:{freshness:'CURRENT'}},
    get_operation_status:{feedback:{references:{operationId:'owned-clock',policyDigest:h('3'),intentDigest:h('5')},reports:{outcome:{binding:'UNAVAILABLE',execution:'NOT_OBSERVED',support:'SUPPORTED',coverage:'PARTIAL',transactionHash:null,verdict:'UNKNOWN'}}},reservations:[],attempt:null,nextActions:['PROPOSE_OR_ASSESS']},
  };
  const calls=[];let consumed=0;
  const invoke=async (_config,request)=>{
    calls.push(structuredClone(request));
    return{request,processId:100+calls.length,response:{...identity,status:'CURRENT',executionAuthorized:false,tool:request.tool,data:structuredClone(responses[request.tool])}};
  };
  const consume=async()=>{
    consumed++;
    responses.get_operation_status.reservations=[{id:h('6'),actorId:'clock',operationId:'owned-clock',state:'HELD_UNHANDED',transactionHashes:[]}];
    return{status:'COMMITTED',policyDigest:h('3'),ownerMinimumRaw:minimum,ownerMinimumChanged:false,executionAuthorized:false,externalExecutionRequested:false};
  };
  return{responses,calls,invoke,consume,consumed:()=>consumed};
}
async function setup(t) {
  const directory=await mkdtemp(join(tmpdir(),'aftercheck-clock-composition-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  return{configFile:join(directory,'owner-assignment-is-not-read-by-client.json'),stateFile:join(directory,'state.json'),now:at};
}

test('daily period is UTC and cannot silently become weekly/monthly scheduling',()=>{
  assert.equal(dailyUtcPeriod(new Date('2027-01-04T01:59:58+02:00')),'2027-01-03');
  assert.equal(dailyUtcPeriod(new Date('2027-01-04T00:00:00Z')),'2027-01-04');
  assert.throws(()=>dailyUtcPeriod(new Date('invalid')),/CLOCK_INVALID_HOST_TIME/);
});

test('a reservation does not record a buy and a second wake preserves the hold',async t=>{
  const options=await setup(t),f=fixture();
  const first=await runClockComposition({...options,...f});
  assert.equal(first.status,'COMMITTED');assert.equal(first.state.lastBuyPeriod,null);assert.equal(first.buyRecorded,false);
  assert.equal(first.scope.ownerPolicy.minOutputRaw,minimum);
  const second=await runClockComposition({...options,...f});
  assert.equal(second.status,'WAITING');assert.equal(second.reasonCode,'EXISTING_OPERATION_REQUIRES_OWNER_LIFECYCLE');
  assert.equal(second.state.lastBuyPeriod,null);assert.equal(f.consumed(),1);
  assert(f.calls.every(c=>Object.keys(c.arguments).length===0),'Wrapper uses only scoped reads; existing consumer owns actual mutations.');
});

test('a new UTC day does not reset an unresolved owner assignment',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  const repeat=await runClockComposition({...options,...f,now:new Date('2027-01-04T00:00:02Z')});
  assert.equal(repeat.status,'WAITING');assert.equal(repeat.state.period,'2027-01-03');assert.equal(f.consumed(),1);
});

test('a genuine coherent settlement is counted without equating execution to policy PASS',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  const s=f.responses.get_operation_status;
  s.reservations[0].state='CLOSED_SETTLED';s.reservations[0].transactionHashes=[h('7')];s.attempt={handoffRecorded:true};
  s.feedback.reports.outcome={binding:'MATCH',execution:'SUCCEEDED',support:'SUPPORTED',coverage:'COMPLETE',transactionHash:h('7'),verdict:'VIOLATION'};
  const settled=await runClockComposition({...options,...f});
  assert.equal(settled.status,'SETTLED');assert.equal(settled.state.lastBuyPeriod,'2027-01-03');
  assert.equal(settled.settlement.policyVerdict,'VIOLATION');assert.equal(settled.financialVerdictFromClientState,false);
  assert.equal(settled.newOperationRequiresOwnerRegistration,true);assert.equal(f.consumed(),1);
});

test('receipt observed before qualified settlement cannot complete the cycle',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  const s=f.responses.get_operation_status;s.reservations[0].state='SETTLED_AWAITING_SNAPSHOT';
  s.feedback.reports.outcome={binding:'MATCH',execution:'SUCCEEDED',support:'SUPPORTED',coverage:'COMPLETE',transactionHash:h('7'),verdict:'PASS'};
  const pending=await runClockComposition({...options,...f});
  assert.equal(pending.status,'WAITING');assert.equal(pending.state.lastBuyPeriod,null);assert.equal(f.consumed(),1);
});

test('closed label with missing or mismatched outcome fails rather than recording a buy',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  f.responses.get_operation_status.reservations[0].state='CLOSED_SETTLED';
  await assert.rejects(runClockComposition({...options,...f}),/CLOCK_SETTLEMENT_EVIDENCE_UNAVAILABLE/);
  assert.equal(JSON.parse(await readFile(options.stateFile,'utf8')).lastBuyPeriod,null);
});

test('an uncertain consumer call is durably held and never retried automatically',async t=>{
  const options=await setup(t),f=fixture();let calls=0;
  const consume=async()=>{calls++;throw new Error('AMBIGUOUS_TRANSPORT');};
  await assert.rejects(runClockComposition({...options,...f,consume}),/AMBIGUOUS_TRANSPORT/);
  const state=JSON.parse(await readFile(options.stateFile,'utf8'));assert.equal(state.phase,'UNCERTAIN');
  const repeated=await runClockComposition({...options,...f,consume});
  assert.equal(repeated.reasonCode,'CLOCK_PREVIOUS_REQUEST_REQUIRES_OPERATOR_REVIEW');assert.equal(calls,1);
});

test('same-day definite refusal is retained and a later wake does not create a new request',async t=>{
  const options=await setup(t),f=fixture();let calls=0;
  const consume=async()=>{calls++;return{status:'WAITING',reasonCode:'INSUFFICIENT_CAPITAL',policyDigest:h('3'),ownerMinimumRaw:minimum,executionAuthorized:false,externalExecutionRequested:false};};
  const first=await runClockComposition({...options,...f,consume});assert.equal(first.reasonCode,'INSUFFICIENT_CAPITAL');
  const second=await runClockComposition({...options,...f,consume});assert.equal(second.reasonCode,'CLOCK_PERIOD_ALREADY_ATTEMPTED');
  assert.equal(calls,1);assert.equal(second.state.lastBuyPeriod,null);
});

test('concurrent client wakes obtain one exclusive local claim',async t=>{
  const options=await setup(t),f=fixture();let release,entered;
  const ready=new Promise(r=>entered=r),barrier=new Promise(r=>release=r);
  const first=runClockComposition({...options,...f,consume:async()=>{entered();await barrier;return f.consume();}});
  await ready;
  const second=await runClockComposition({...options,...f});
  assert.equal(second.reasonCode,'CLOCK_RUN_ALREADY_CLAIMED');assert.equal(second.transcript.length,0);
  release();assert.equal((await first).status,'COMMITTED');assert.equal(f.consumed(),1);
});

test('a crash lock is not deleted or bypassed by a new process invocation',async t=>{
  const options=await setup(t),f=fixture();await writeFile(options.stateFile+'.lock','unresolved prior process',{mode:0o600});
  const result=await runClockComposition({...options,...f});
  assert.equal(result.reasonCode,'CLOCK_RUN_ALREADY_CLAIMED');assert.equal(f.calls.length,0);assert.equal(f.consumed(),0);
  assert.equal(await readFile(options.stateFile+'.lock','utf8'),'unresolved prior process');
});

test('changed owner policy or assignment cannot reuse strategy-local state',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  f.responses.get_mandate.ownerPolicy.minOutputRaw='395000000000000000000000';
  await assert.rejects(runClockComposition({...options,...f}),/CLOCK_STATE_INVALID_OR_DIFFERENT_ASSIGNMENT/);
  assert.equal(f.consumed(),1);
});

test('policy changed by a consumer or widened capability fails closed',async t=>{
  const options=await setup(t),f=fixture();
  f.responses.get_capabilities.broadcast=true;
  await assert.rejects(runClockComposition({...options,...f}),/CLOCK_CAPABILITY_UNSUPPORTED/);assert.equal(f.consumed(),0);
  f.responses.get_capabilities.broadcast=false;
  await assert.rejects(runClockComposition({...options,...f,consume:async()=>({...await f.consume(),ownerMinimumRaw:'1'})}),/CLOCK_CONSUMER_SCOPE_CONFLICT/);
  assert.equal(JSON.parse(await readFile(options.stateFile,'utf8')).phase,'UNCERTAIN');
});

test('stale or absent shared snapshot does not start a financial request',async t=>{
  const options=await setup(t),f=fixture();f.responses.get_capacity.snapshot.freshness='STALE';
  assert.equal((await runClockComposition({...options,...f})).reasonCode,'CLOCK_CAPACITY_UNAVAILABLE');
  f.responses.get_capacity.snapshot=null;
  assert.equal((await runClockComposition({...options,...f})).reasonCode,'CLOCK_CAPACITY_UNAVAILABLE');
  assert.equal(f.consumed(),0);await assert.rejects(readFile(options.stateFile),{code:'ENOENT'});
});

test('duplicate keys, symlink state and a forged completed client label are not financial authority',async t=>{
  const options=await setup(t),f=fixture();await runClockComposition({...options,...f});
  const text=await readFile(options.stateFile,'utf8');
  await writeFile(options.stateFile,text.replace('{','{"phase":"SETTLED",'));
  await assert.rejects(runClockComposition({...options,...f}),/DUPLICATE_JSON_KEY/);
  await rm(options.stateFile);await symlink(join(dirname(options.stateFile),'missing'),options.stateFile);
  await assert.rejects(runClockComposition({...options,...f}));
  await rm(options.stateFile);
  const forged=JSON.parse(text);forged.phase='SETTLED';forged.lastBuyPeriod=forged.period;forged.lastObservedTransactionHash=h('7');
  await writeFile(options.stateFile,JSON.stringify(forged),{mode:0o600});
  const result=await runClockComposition({...options,...f});assert.equal(result.status,'WAITING');assert.equal(result.financialVerdictFromClientState,false);
});
