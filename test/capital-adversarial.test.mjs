import test from 'node:test';
import assert from 'node:assert/strict';
import {capitalCapacity, capitalLaneIdentity, parseCapitalConfig, createCapitalSnapshot} from '../src/capital-contracts.ts';
import {validateLocalCapitalObservation} from '../src/capital-observer.ts';
import {retained, T, UNIT, H, q, word, environment, config, initialBlock, observation, expectation, fixtureOperation, fixturePolicy, fixtureSnapshot, fixtureCapital} from './helpers/capital-fixture.mjs';
import {createCapitalState, applyCapitalCommand, getCapitalView} from '../src/capital-engine.ts';
import {captureOperationRecord, invalidateOperationObservation, projectOperationJournal} from '../src/outcome-lineage.ts';
import {rewriteRecord, reseal} from './helpers/outcome-record-fixture.mjs';
import {registerExecution} from '../src/outcome-contracts.ts';
import {capitalStateDigest, sealCapitalEvent, sealCapitalPackage, replayCapitalPackage, CAPITAL_EVENT_SCHEMA} from '../src/capital-package.ts';

// Independent financial/security assertions over explicitly synthetic fixtures.

test('CR-07 independent bigint oracle preserves >2^53 units, deficits and hold sums wider than uint256',()=>{
  const raw='9007199254740993000000000000000000000';
  const got=capitalCapacity(raw,'4000000000000000000',[
    {state:'HELD_UNHANDED',requestedDebitRaw:'40000000000000000000'},
    {state:'PENDING',requestedDebitRaw:'35000000000000000000'},
    {state:'CLOSED_SETTLED',requestedDebitRaw:'20000000000000000000'}]);
  assert.equal(got.outstandingRaw,'75000000000000000000');
  assert.equal(got.signedCapacityRaw,'9007199254740992921000000000000000000');
  assert.equal(got.advisoryAvailableRaw,got.signedCapacityRaw);
  assert.equal(got.deficitRaw,'0');
  const max=(1n<<256n)-1n;
  const wide=capitalCapacity('0',max.toString(),[1,2].map(()=>({state:'DISPUTED',requestedDebitRaw:max.toString()})));
  assert.equal(wide.outstandingRaw,(2n*max).toString());
  assert.equal(wide.signedCapacityRaw,(-3n*max).toString());
  assert.equal(wide.deficitRaw,(3n*max).toString());
  assert.equal(wide.advisoryAvailableRaw,'0');
  assert.equal(wide.conservativeDoubleCountingPossible,true);
  assert.throws(()=>capitalCapacity((max+1n).toString(),'0',[]));
  assert.throws(()=>capitalCapacity(100,'0',[]));
});

test('CR-02/03 source namespaces and canonical environment separate equal account/asset addresses',async()=>{
  const a=await capitalLaneIdentity(config), b=await capitalLaneIdentity({...config,environment:{...environment,instanceId:'synthetic-another-instance'}});
  assert.notEqual(a.laneId,b.laneId); assert.notEqual(a.accountKey,b.accountKey);assert.notEqual(a.inputAssetKey,b.inputAssetKey);
  assert.throws(()=>parseCapitalConfig({...config,sourceClass:'LOCAL_EVM'}),/SOURCE_NAMESPACE/);
  assert.throws(()=>parseCapitalConfig({...config,environment:{...environment,kind:'PUBLIC_TESTNET',instanceId:null}}),/LOCAL_ENVIRONMENT/);
  assert.throws(()=>parseCapitalConfig({...config,policyId:'second-budget'}),/field/i);
});

test('CR-06 synthetic snapshot independently decodes exact hash-bound balance and rejects producer context changes',async()=>{
  const actual=await validateLocalCapitalObservation(observation(),expectation);
  assert.equal(actual.balanceRaw,'100000000000000000000');assert.equal(actual.tokenDecimals,18);
  for(const mutate of [
    o=>{o.calls.find(r=>r.key==='token.balance').params[1]={blockNumber:initialBlock.number};},
    o=>{o.calls.find(r=>r.key==='token.balance').params[1].requireCanonical=false;},
    o=>{o.calls.find(r=>r.key==='token.code').result='0x00';},
    o=>{o.calls.find(r=>r.key==='canonical').result.hash=H('22');},
    o=>{o.calls.find(r=>r.key==='token.decimals').result=word(6);},
    o=>{o.provider='DISPOSABLE_LOOPBACK_ANVIL';},
    o=>{o.calls.push(structuredClone(o.calls[0]));}
  ]) {const changed=structuredClone(observation());mutate(changed);await assert.rejects(validateLocalCapitalObservation(changed,expectation));}
});

test('CR-12 snapshot ancestry requires exact consecutive parent hashes, not just larger heights',async()=>{
  const later={...initialBlock,number:q(BigInt(initialBlock.number)+1n),hash:H('33'),parentHash:initialBlock.hash,transactions:[]};
  const actual=await validateLocalCapitalObservation(observation(60n*UNIT,later,[initialBlock]),expectation);
  assert.equal(actual.headers.length,2);assert.equal(actual.headers[1].hash,initialBlock.hash);
  for(const ancestor of [
    {...initialBlock,hash:H('44')},
    {...initialBlock,number:q(BigInt(initialBlock.number)-1n)},
    {...initialBlock,timestamp:q(T+100)}
  ]) await assert.rejects(validateLocalCapitalObservation(observation(60n*UNIT,later,[ancestor]),expectation),/ANCESTRY/);
});

async function setup({amounts=[UNIT.toString()],captureEvents=false,...options}={}) {
  const f=await fixtureCapital({amounts,...options});
  let state=await createCapitalState(f.config),serial=0;const initialState=state,history=[];
  const run=async(actor,kind,fields={},now=T)=>{
    const command={kind,...fields,idempotencyKey:'review-'+(++serial),expectedLaneRevision:state.revision};
    const context={actorId:actor,role:actor==='operator'?'OPERATOR':'AGENT',now};
    const before=state,out=await applyCapitalCommand(state,command,context);state=out.state;
    if(captureEvents)history.push({command,context,before,after:state,result:out.result,
      commitObservedAt:now,commitValidThrough:out.commitValidThrough});
    return out.result;
  };
  const x={f,run,history,initialState,get state(){return state;}};
  assert.equal((await run('operator','ACTIVATE_POLICY',{policy:f.policy})).decision,'ACCEPTED');
  assert.equal((await run('operator','RECONCILE_SNAPSHOT',{snapshot:f.snapshot,settlementReservationIds:[]})).decision,'ACCEPTED');
  for(const o of f.operations){
    assert.equal((await run('operator','REGISTER_OPERATION',{journal:o.initial})).decision,'ACCEPTED');
    assert.equal((await run(o.actorId,'UPDATE_OPERATION',{journal:o.prepared})).decision,'ACCEPTED');
  }
  return x;
}
async function hold(x,index=0,now=T){
  const o=x.state.operations[index];return x.run(o.actorId,'ASSESS_AND_HOLD',{operationId:o.operationId,expectedJournalHead:o.journal.head},now);
}
async function handoff(x,id,actor='clock',now=T){
  const r=x.state.reservations.find(r=>r.id===id),o=x.state.operations.find(o=>o.operationId===r.operationId);
  return x.run(actor,'HANDOFF',{reservationId:id,expectedJournalHead:o.journal.head,attemptId:actor+'-test-attempt'},now);
}
async function observed(x,id,index=0){
  const full=x.f.operations[index].full;
  assert.ok(full,'Retained one-unit fixture required; resized fixtures have no completed transaction.');
  const time=Math.max(T,full.executionEvidence.acquiredAt);
  let j=x.state.operations[index].journal;
  j=await captureOperationRecord(j,{...full,executionEvidence:null},{expectedHead:j.head,recordedAt:time,idempotencyKey:'reported-transaction'});
  j=await captureOperationRecord(j,full,{expectedHead:j.head,recordedAt:time,idempotencyKey:'observed-execution'});
  return x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
}
async function closeOne(x,id,balance=99n*UNIT){
  const full=x.f.operations[0].full,time=Math.max(T,full.executionEvidence.acquiredAt);
  const s=await fixtureSnapshot(x.state.lane.laneId,balance,x.state.lane.snapshotId,full.executionEvidence.block,[initialBlock],time);
  return x.run('operator','RECONCILE_SNAPSHOT',{snapshot:s,settlementReservationIds:[id]},time);
}

test('CR-05/IN-03 refreshed quote cannot inherit the original held action and old journal cannot roll back current state',async()=>{
  const x=await setup(),admitted=await hold(x);assert.equal(admitted.decision,'ACCEPTED');
  const old=x.state.operations[0].journal;
  const refreshed=await rewriteRecord(x.f.operations[0].record,{quote:{revision:2},quoteTime:T+1,preparedTime:T+1,evaluatedAt:T+1});
  const newer=await captureOperationRecord(old,refreshed,{expectedHead:old.head,recordedAt:T+1,idempotencyKey:'fresh-quote'});
  assert.equal((await x.run('clock','UPDATE_OPERATION',{journal:newer},T+1)).decision,'ACCEPTED');
  await assert.rejects(x.run('clock','UPDATE_OPERATION',{journal:old},T+1),/JOURNAL_PREFIX_CONFLICT/);
  const no=await handoff(x,admitted.reservationId,'clock',T+1);
  assert.notEqual(no.decision,'ACCEPTED');assert.match(no.reasonCode,/STALE_HELD_ACTION/);
  assert.equal(x.state.reservations[0].state,'HELD_UNHANDED');
  assert.equal((await projectOperationJournal(x.state.operations[0].journal)).attempt,null);
  assert.equal((await x.run('clock','CANCEL_UNUSED',{reservationId:admitted.reservationId},T+1)).decision,'ACCEPTED');
  assert.equal((await hold(x,0,T+1)).decision,'ACCEPTED');
});

test('CR-17 agent cannot activate or approve easier owner requirements; another actor cannot borrow its operation',async()=>{
  const x=await setup({amounts:[UNIT.toString(),UNIT.toString()]});
  await assert.rejects(x.run('clock','ACTIVATE_POLICY',{policy:x.f.policy}),/OPERATOR_REQUIRED/);
  await assert.rejects(x.run('clock','REGISTER_OPERATION',{journal:x.f.operations[0].initial}),/OPERATOR_REQUIRED/);
  const old=x.state.operations[0].journal;
  const changed=await rewriteRecord(x.f.operations[0].record,{policy:{revision:2,minOutputRaw:'1'},intent:{revision:2}});
  const changedJournal=await captureOperationRecord(old,changed,{expectedHead:old.head,recordedAt:T,idempotencyKey:'easier-policy'});
  await assert.rejects(x.run('clock','UPDATE_OPERATION',{journal:changedJournal}),/OWNER_APPROVAL_MISMATCH/);
  await assert.rejects(x.run('echo','ASSESS_AND_HOLD',{operationId:old.operationId,expectedJournalHead:old.head}),/UNAUTHORIZED/);
  assert.equal(x.state.reservations.length,0);assert.equal(x.state.operations[0].journal.head,old.head);
});

test('CR-05 pause and snapshot expiry block a current handoff without canceling its existing hold',async()=>{
  const x=await setup(),admitted=await hold(x);assert.equal(admitted.decision,'ACCEPTED');
  assert.equal((await x.run('operator','PAUSE')).decision,'ACCEPTED');
  const paused=await handoff(x,admitted.reservationId);assert.notEqual(paused.decision,'ACCEPTED');assert.equal(paused.reasonCode,'MANDATE_PAUSED');
  assert.equal(x.state.reservations[0].state,'HELD_UNHANDED');
  assert.equal((await x.run('operator','RESUME')).decision,'ACCEPTED');
  const stale=await handoff(x,admitted.reservationId,'clock',T+301);
  assert.notEqual(stale.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'HELD_UNHANDED');
  const view=await getCapitalView(x.state,T+301);assert.equal(view.capacity.outstandingRaw,UNIT.toString());
  assert.ok(view.attention.some(a=>a.code==='SNAPSHOT_STALE'));
});

test('CR-11/12 exact terminal evidence retains the hold until atomic snapshot adoption, without a second debit',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;
  assert.equal((await handoff(x,id)).decision,'ACCEPTED');
  const terminal=await observed(x,id);assert.equal(terminal.decision,'ACCEPTED');
  assert.equal(x.state.reservations[0].state,'SETTLED_AWAITING_SNAPSHOT');
  assert.equal(terminal.capacityAfter.outstandingRaw,UNIT.toString());
  assert.equal(terminal.capacityAfter.advisoryAvailableRaw,(59n*UNIT).toString());
  const closed=await closeOne(x,id);assert.equal(closed.decision,'ACCEPTED');
  assert.equal(x.state.reservations[0].state,'CLOSED_SETTLED');
  assert.equal(closed.capacityAfter.balanceRaw,(99n*UNIT).toString());
  assert.equal(closed.capacityAfter.outstandingRaw,'0');
  assert.equal(closed.capacityAfter.advisoryAvailableRaw,(59n*UNIT).toString());
  assert.equal(x.state.reservations[0].settlement.releaseInstruction,'NONE');
});

test('CR-11/12 balance refresh without explicit qualified closure conservatively retains already observed exposure',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;
  await handoff(x,id);await observed(x,id);
  const full=x.f.operations[0].full,time=Math.max(T,full.executionEvidence.acquiredAt);
  const first=await fixtureSnapshot(x.state.lane.laneId,99n*UNIT,x.state.lane.snapshotId,full.executionEvidence.block,[initialBlock],time);
  const refreshed=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:first,settlementReservationIds:[]},time);
  assert.equal(refreshed.decision,'ACCEPTED');assert.equal(refreshed.capacityAfter.outstandingRaw,UNIT.toString());
  assert.equal(refreshed.capacityAfter.advisoryAvailableRaw,(58n*UNIT).toString());
  assert.equal(refreshed.capacityAfter.conservativeDoubleCountingPossible,true);
  const second=await fixtureSnapshot(x.state.lane.laneId,99n*UNIT,first.id,full.executionEvidence.block,[],time);
  const closed=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:second,settlementReservationIds:[id]},time);
  assert.equal(closed.decision,'ACCEPTED');assert.equal(closed.capacityAfter.advisoryAvailableRaw,(59n*UNIT).toString());
});

test('CR-12 arithmetic-looking balance alone cannot close a hold with missing ancestry or missing terminal inclusion',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);await observed(x,id);
  const full=x.f.operations[0].full,time=Math.max(T,full.executionEvidence.acquiredAt);
  const unanchored=await fixtureSnapshot(x.state.lane.laneId,99n*UNIT,x.state.lane.snapshotId,full.executionEvidence.block,[],time);
  const missing=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:unanchored,settlementReservationIds:[id]},time);
  assert.notEqual(missing.decision,'ACCEPTED');assert.equal(missing.reasonCode,'SNAPSHOT_ANCESTRY_UNAVAILABLE');
  assert.equal(x.state.reservations[0].state,'SETTLED_AWAITING_SNAPSHOT');
  const falseBlock={...full.executionEvidence.block,transactions:[]};
  const omitted=await fixtureSnapshot(x.state.lane.laneId,99n*UNIT,x.state.lane.snapshotId,falseBlock,[initialBlock],time);
  const no=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:omitted,settlementReservationIds:[id]},time);
  assert.notEqual(no.decision,'ACCEPTED');assert.equal(x.state.lane.status,'FROZEN');
  assert.equal(x.state.reservations[0].state,'DISPUTED');assert.equal(no.capacityAfter.outstandingRaw,UNIT.toString());
});

test('CR-14 direct post-closure invalidation restores conservative exposure and freezes fresh admissions',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);await observed(x,id);await closeOne(x,id);
  const before=x.state.reservations[0].closedSnapshotId;
  const invalidated=await x.run('operator','INVALIDATE',{reservationId:id,reasonCode:'TEST_REORG'},T+1);
  assert.equal(invalidated.decision,'ACCEPTED');assert.equal(x.state.lane.status,'FROZEN');
  assert.equal(x.state.reservations[0].state,'DISPUTED');assert.equal(x.state.reservations[0].closedSnapshotId,before);
  assert.equal(invalidated.capacityAfter.outstandingRaw,UNIT.toString());
  assert.notEqual((await x.run('operator','RESUME',{},T+1)).decision,'ACCEPTED');
});

test('CR-14 invalidation followed by re-observation in one submitted journal cannot preserve a previously closed hold',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);await observed(x,id);await closeOne(x,id);
  let j=x.state.operations[0].journal;const full=x.f.operations[0].full,time=T+1;
  j=await invalidateOperationObservation(j,{expectedHead:j.head,recordedAt:time,idempotencyKey:'invalidated',reasonCode:'TEST_REORG'});
  j=await captureOperationRecord(j,{...full,executionEvidence:null},{expectedHead:j.head,recordedAt:time,idempotencyKey:'missing-after-invalidation'});
  j=await captureOperationRecord(j,full,{expectedHead:j.head,recordedAt:time,idempotencyKey:'reobserved-after-invalidation'});
  assert.equal((await projectOperationJournal(j)).observationInvalidated,false,'Final F1 projection clears the flag; the intervening event remains material.');
  await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
  assert.equal(x.state.lane.status,'FROZEN');assert.equal(x.state.reservations[0].state,'DISPUTED');
});

test('CR-14 newly observed canonical contradiction freezes the lane even when that replacement block is too old for admission',async()=>{
  const x=await setup();
  const conflict={...initialBlock,hash:H('ab'),timestamp:q(T-1000)};
  const next=await fixtureSnapshot(x.state.lane.laneId,100n*UNIT,x.state.lane.snapshotId,conflict,[],T);
  const out=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:next,settlementReservationIds:[]});
  assert.notEqual(out.decision,'ACCEPTED');assert.equal(x.state.lane.status,'FROZEN');
  assert.equal(x.state.lane.snapshotId,x.f.snapshot.id,'Contradictory balance must not replace the accepted basis.');
});

test('CR-10 transaction association cannot be reused after an earlier commitment was closed',async()=>{
  const x=await setup({amounts:[UNIT.toString(),UNIT.toString()]}),first=await hold(x),id=first.reservationId;
  await handoff(x,id);await observed(x,id);await closeOne(x,id);
  const second=await hold(x,1);assert.equal(second.decision,'ACCEPTED');
  assert.equal((await handoff(x,second.reservationId,'echo')).decision,'ACCEPTED');
  const duplicate=await observed(x,second.reservationId,1);
  assert.notEqual(duplicate.decision,'ACCEPTED');assert.equal(duplicate.reasonCode,'DUPLICATE_EXECUTION_ASSOCIATION');
  assert.equal(x.state.lane.status,'FROZEN');assert.deepEqual(x.state.reservations.map(r=>r.state),['DISPUTED','DISPUTED']);
  assert.equal(duplicate.capacityAfter.outstandingRaw,(2n*UNIT).toString());
});

test('CR-08 unused expiry releases only after the actual deadline and policy revisions wait for all holds',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;
  const denied=await x.run('clock','EXPIRE_UNUSED',{reservationId:id});
  assert.notEqual(denied.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'HELD_UNHANDED');
  const revision=await fixturePolicy(x.state.lane.laneId,{revision:2,reserveFloorRaw:(45n*UNIT).toString()});
  const change=await x.run('operator','ACTIVATE_POLICY',{policy:revision});
  assert.equal(change.decision,'DENIED');assert.equal(change.reasonCode,'OUTSTANDING_HOLDS_BLOCK_POLICY_CHANGE');
  const expired=await x.run('clock','EXPIRE_UNUSED',{reservationId:id},T+301);
  assert.equal(expired.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'CLOSED_UNUSED');
  assert.equal(expired.capacityAfter.outstandingRaw,'0');
  assert.equal((await x.run('operator','ACTIVATE_POLICY',{policy:revision},T+301)).decision,'ACCEPTED');
  assert.equal(x.state.policies.length,2,'Old immutable policy remains available.');
});

test('CR-09/14 missing receipt and later replacement ambiguity preserve maximum exposure',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);
  const full=x.f.operations[0].full;let j=x.state.operations[0].journal;
  const pending={...full,executionEvidence:null};
  j=await captureOperationRecord(j,pending,{expectedHead:j.head,recordedAt:T,idempotencyKey:'reported-without-receipt'});
  const unavailable=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j});
  assert.equal(unavailable.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'PENDING');
  assert.equal(unavailable.capacityAfter.outstandingRaw,UNIT.toString());
  const uncertainty=await x.run('clock','MARK_UNCERTAIN',{reservationId:id,reasonCode:'RECEIPT_PROVIDER_TIMEOUT'});
  assert.equal(uncertainty.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'SUBMISSION_UNCERTAIN');
  j=x.state.operations[0].journal;
  const registrations=await registerExecution(pending.operation,pending.prepared,H('ef'),T,pending.registrations,pending.registrations[0].transactionHash);
  const replacement={...pending,registrations};
  j=await captureOperationRecord(j,replacement,{expectedHead:j.head,recordedAt:T,idempotencyKey:'replacement-candidate'});
  const disputed=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j});
  assert.notEqual(disputed.decision,'ACCEPTED');assert.equal(x.state.lane.status,'FROZEN');
  assert.equal(x.state.reservations[0].state,'DISPUTED');assert.equal(disputed.capacityAfter.outstandingRaw,UNIT.toString());
  assert.notEqual((await x.run('clock','EXPIRE_UNUSED',{reservationId:id},T+4000)).decision,'ACCEPTED');
});

test('CR-09 captured matched pending evidence retains the hold and can later settle; missing support never becomes PASS',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);
  const full=x.f.operations[0].full,time=Math.max(T,full.executionEvidence.acquiredAt);
  const pendingEvidence={...structuredClone(full.executionEvidence),transaction:{...full.executionEvidence.transaction,blockHash:null,blockNumber:null,transactionIndex:null},
    receipt:null,block:null,canonicalBlockHash:null,finalizedBlock:null,state:[],collectionErrors:[]};
  const pending={...full,executionEvidence:await reseal(pendingEvidence)};
  let j=x.state.operations[0].journal;
  j=await captureOperationRecord(j,pending,{expectedHead:j.head,recordedAt:time,idempotencyKey:'captured-pending'});
  const observedPending=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
  assert.equal(observedPending.decision,'ACCEPTED');assert.equal(x.state.lane.status,'ACTIVE');
  assert.equal(x.state.reservations[0].state,'PENDING');assert.equal(observedPending.capacityAfter.outstandingRaw,UNIT.toString());
  const pendingFacts=x.state.reservations[0].settlement;
  assert.equal(pendingFacts.binding,'MATCH');assert.equal(pendingFacts.execution,'PENDING');
  assert.equal(pendingFacts.support,'UNSUPPORTED');assert.equal(pendingFacts.coverage,'PARTIAL');
  assert.equal(pendingFacts.financialVerdict,'UNKNOWN');assert.equal(pendingFacts.observedInputDebitRaw,null);
  assert.notEqual((await x.run('clock','CANCEL_UNUSED',{reservationId:id},time)).decision,'ACCEPTED');
  assert.equal(x.state.reservations[0].state,'PENDING');
  j=x.state.operations[0].journal;
  j=await captureOperationRecord(j,full,{expectedHead:j.head,recordedAt:time,idempotencyKey:'included-after-pending'});
  const included=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
  assert.equal(included.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'SETTLED_AWAITING_SNAPSHOT');
  assert.equal(included.capacityAfter.outstandingRaw,UNIT.toString());
  assert.equal((await closeOne(x,id)).decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'CLOSED_SETTLED');
});

test('CR-09 the pending exception excludes mismatches, conflicting pending identity, unknown observations and unsupported terminal evidence',async()=>{
  for(const kind of ['mismatched-pending','conflicting-pending','unknown','unsupported-terminal']){
    const x=await setup(),admitted=await hold(x),id=admitted.reservationId;await handoff(x,id);
    const full=x.f.operations[0].full,time=Math.max(T,full.executionEvidence.acquiredAt);
    let evidence=structuredClone(full.executionEvidence);
    if(kind==='unsupported-terminal')evidence.state.find(row=>row.key==='tokenIn.code').result='0x00';
    else {
      evidence={...evidence,transaction:{...evidence.transaction,blockHash:null,blockNumber:null,transactionIndex:null},
        receipt:null,block:null,canonicalBlockHash:null,finalizedBlock:null,state:[],collectionErrors:[]};
      if(kind==='mismatched-pending')evidence.transaction.input='0x';
      if(kind==='conflicting-pending')evidence.transaction.blockNumber='0x1';
      if(kind==='unknown')evidence.transaction=null;
    }
    let j=x.state.operations[0].journal;
    j=await captureOperationRecord(j,{...full,executionEvidence:await reseal(evidence)},{expectedHead:j.head,recordedAt:time,idempotencyKey:kind});
    const result=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
    assert.equal(result.reasonCode,'EXECUTION_EXPOSURE_DISPUTED',kind);assert.notEqual(result.decision,'ACCEPTED',kind);
    assert.equal(x.state.lane.status,'FROZEN',kind);assert.equal(x.state.reservations[0].state,'DISPUTED',kind);
    assert.equal(result.capacityAfter.outstandingRaw,UNIT.toString(),kind);
  }
});

test('IN-05 synthetic delayed successful execution retains its financial VIOLATION and settles the observed debit',async()=>{
  const x=await setup(),admitted=await hold(x),id=admitted.reservationId;assert.equal(admitted.decision,'ACCEPTED');await handoff(x,id);
  // Synthetic delay exceeds the original 300-second owner quote freshness but
  // remains before the encoded deadline. Actual F1 inputs/minimum are unchanged.
  // These constructed RPC bytes are not a claim about a new real transaction.
  const full=x.f.operations[0].full,oldHash=full.executionEvidence.block.hash,newHash=H('bc'),time=T+301;
  const changed=JSON.parse(JSON.stringify(full.executionEvidence).replaceAll(oldHash,newHash));
  changed.acquiredAt=time;changed.block.timestamp=q(time);
  const delayed={...full,executionEvidence:await reseal(changed)};
  let j=x.state.operations[0].journal;
  j=await captureOperationRecord(j,{...full,executionEvidence:null},{expectedHead:j.head,recordedAt:T,idempotencyKey:'reported-before-delay'});
  j=await captureOperationRecord(j,delayed,{expectedHead:j.head,recordedAt:time,idempotencyKey:'delayed-receipt'});
  const observed=await x.run('operator','OBSERVE_OPERATION',{reservationId:id,journal:j},time);
  assert.equal(observed.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'SETTLED_AWAITING_SNAPSHOT');
  const facts=x.state.reservations[0].settlement;
  assert.equal(facts.execution,'SUCCEEDED');assert.equal(facts.binding,'MATCH');assert.equal(facts.financialVerdict,'VIOLATION');
  assert.equal(facts.observedInputDebitRaw,UNIT.toString());assert.equal(observed.capacityAfter.outstandingRaw,UNIT.toString());
  const s=await fixtureSnapshot(x.state.lane.laneId,99n*UNIT,x.state.lane.snapshotId,delayed.executionEvidence.block,[initialBlock],time);
  const closed=await x.run('operator','RECONCILE_SNAPSHOT',{snapshot:s,settlementReservationIds:[id]},time);
  assert.equal(closed.decision,'ACCEPTED');assert.equal(x.state.reservations[0].state,'CLOSED_SETTLED');
  assert.equal(x.state.reservations[0].settlement.financialVerdict,'VIOLATION');
  assert.equal(closed.capacityAfter.advisoryAvailableRaw,(59n*UNIT).toString());
});

async function historicalPackage(x){
  let previousDigest=null;const events=[];
  for(const entry of x.history){
    const event=await sealCapitalEvent({schemaVersion:CAPITAL_EVENT_SCHEMA,sequence:events.length+1,previousDigest,
      context:entry.context,commitObservedAt:entry.commitObservedAt,commitValidThrough:entry.commitValidThrough,
      command:entry.command,beforeStateDigest:await capitalStateDigest(entry.before),
      afterStateDigest:await capitalStateDigest(entry.after),result:entry.result});
    previousDigest=event.digest;events.push(event);
  }
  return sealCapitalPackage({sourceRevision:'UNRECORDED',config:x.f.config,
    actors:[{actorId:'operator',role:'OPERATOR'},...x.f.operations.map(o=>({actorId:o.actorId,role:'AGENT'}))],
    initialStateDigest:await capitalStateDigest(x.initialState),events,finalStateDigest:await capitalStateDigest(x.state),head:previousDigest});
}
async function rehashChangedPackage(input){
  const changed=structuredClone(input);let previousDigest=null;
  for(let i=0;i<changed.events.length;i++){
    const {digest,...payload}=changed.events[i];
    changed.events[i]=await sealCapitalEvent({...payload,sequence:i+1,previousDigest});previousDigest=changed.events[i].digest;
  }
  const {schemaVersion,evaluatorVersion,trust,digest,...payload}=changed;
  return sealCapitalPackage({...payload,head:previousDigest});
}
test('CR-18 rehashed tampering cannot change hold amounts, capacity, snapshot lineage, operation, order or settlement closure', {timeout:90000},async()=>{
  const x=await setup({captureEvents:true}),admitted=await hold(x),id=admitted.reservationId;
  await handoff(x,id);await observed(x,id);await closeOne(x,id);
  const artifact=await historicalPackage(x),replayed=await replayCapitalPackage(artifact);
  assert.equal(replayed.status,'REPRODUCED');assert.equal(replayed.state.reservations[0].state,'CLOSED_SETTLED');
  assert.equal(replayed.trust.currentCapacityEstablished,false);assert.equal(replayed.trust.createsReservation,false);
  const cases=[
    ['hold amount',p=>{p.events.find(e=>e.command.kind==='ASSESS_AND_HOLD').result.requestedDebitRaw='1';}],
    ['capacity',p=>{p.events.find(e=>e.command.kind==='ASSESS_AND_HOLD').result.capacityAfter.advisoryAvailableRaw='1';}],
    ['operation reference',p=>{p.events.find(e=>e.command.kind==='ASSESS_AND_HOLD').command.operationId='unapproved-operation';}],
    ['snapshot lineage',async p=>{const e=p.events.find(e=>e.command.kind==='RECONCILE_SNAPSHOT');const {id,...s}=e.command.snapshot;
      e.command.snapshot=await createCapitalSnapshot({...s,previousSnapshotId:H('de')});}],
    ['event order',p=>{const i=p.events.findIndex(e=>e.command.kind==='HANDOFF');[p.events[i],p.events[i+1]]=[p.events[i+1],p.events[i]];}],
    ['settlement closure',p=>{p.events.at(-1).command.settlementReservationIds=[];}]
  ];
  for(const[label,mutate]of cases){
    const changed=structuredClone(artifact);await mutate(changed);
    await assert.rejects(replayCapitalPackage(await rehashChangedPackage(changed)),undefined,label);
  }
});
