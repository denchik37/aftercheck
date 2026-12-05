/** Pure F3 state transitions. The store calls this while holding its SQLite write
 * transaction; replay calls it with historical time and never opens a store. */
import {canonicalJson} from './json-codec.ts';
import {detach, identifier, immutable, outcomeDigest, timestamp} from './outcome-contracts.ts';
import {positiveAmount, rawAmount} from './values.ts';
import {normalizedOutcomeAction} from './outcome-action-ports.ts';
import {parseOperationJournal, projectOperationJournal, inspectOperationJournal, recordExternalHandoff, recordSubmissionUncertain,
  invalidateOperationObservation, settlementFacingFacts, type OperationJournal, type JournalProjection} from './outcome-lineage.ts';
import {validateLocalCapitalObservation, normalizeCapitalBlock, type CapitalObservationFacts} from './capital-observation.ts';
import {CAPITAL_VERSION, MAX_CAPITAL_EVENTS, parseCapitalConfig, parseCapitalCommand, parseCapitalSnapshot, parseSharedPolicy,
  capitalLaneIdentity, capitalCapacity, countsAgainstCapacity, capitalRevision,
  type CapitalConfig, type CapitalState, type CapitalCommand, type CapitalContext, type CapitalResult,
  type CapitalReservation, type CapitalOperation, type SharedCapitalPolicy, type CapitalCapacity, type CapitalSnapshot} from './capital-contracts.ts';

const same=(a:unknown,b:unknown):boolean=>canonicalJson(a)===canonicalJson(b);
const operatorKinds=new Set(['ACTIVATE_POLICY','REGISTER_OPERATION','RECONCILE_SNAPSHOT','OBSERVE_OPERATION','PAUSE','RESUME','INVALIDATE']);
export async function createCapitalState(configInput: unknown): Promise<CapitalState> {
  const config=parseCapitalConfig(configInput);
  return immutable({schemaVersion:'aftercheck.capital-state.v1',config,revision:0,updatedAt:null,lane:await capitalLaneIdentity(config),
    policies:[],snapshots:[],operations:[],reservations:[],idempotency:[]});
}
function policy(state:CapitalState):SharedCapitalPolicy|null {return state.policies.find(p=>p.id===state.lane.activePolicyId)??null;}
function snapshot(state:CapitalState):CapitalSnapshot|null {return state.snapshots.find(s=>s.id===state.lane.snapshotId)??null;}
async function snapshotFacts(state:CapitalState, s=snapshot(state)):Promise<CapitalObservationFacts|null> {
  return s?validateLocalCapitalObservation(s.observation,state.config):null;
}
async function capacity(state:CapitalState):Promise<CapitalCapacity|null> {
  const p=policy(state),facts=await snapshotFacts(state);
  return p&&facts?capitalCapacity(facts.balanceRaw,p.reserveFloorRaw,state.reservations):null;
}
function freshness(facts:CapitalObservationFacts,p:SharedCapitalPolicy,now:number):string|null {
  if(facts.observedAt>now||facts.block.timestamp>now+30)return 'SNAPSHOT_TIME_CONFLICT';
  if(now-facts.observedAt>p.maxSnapshotAgeSeconds||now-facts.block.timestamp>p.maxSnapshotAgeSeconds)return 'SNAPSHOT_STALE';
  return null;
}
function snapshotFreshThrough(facts:CapitalObservationFacts,p:SharedCapitalPolicy):bigint {
  return BigInt(Math.min(facts.observedAt,facts.block.timestamp))+BigInt(p.maxSnapshotAgeSeconds);
}
async function actionCommitBound(state:CapitalState,f1ValidThrough:string|null,holdExpiry?:number):Promise<string> {
  const facts=await snapshotFacts(state),p=policy(state);
  if(!facts||!p||f1ValidThrough===null)throw new TypeError('CAPITAL_COMMIT_FRESHNESS_UNAVAILABLE');
  const bounds=[BigInt(f1ValidThrough),snapshotFreshThrough(facts,p),...(holdExpiry===undefined?[]:[BigInt(holdExpiry)])];
  return bounds.reduce((a,b)=>a<b?a:b).toString();
}
function freeze(state:CapitalState,reason:string):void {
  state.lane.status='FROZEN';
  if(!state.lane.freezeReasons.includes(reason))state.lane.freezeReasons.push(reason);
}
function reservation(state:CapitalState,id:string):CapitalReservation {
  const r=state.reservations.find(r=>r.id===id);if(!r)throw new TypeError('CAPITAL_RESERVATION_NOT_FOUND');return r;
}
function operation(state:CapitalState,id:string):CapitalOperation {
  const o=state.operations.find(o=>o.operationId===id);if(!o)throw new TypeError('CAPITAL_OPERATION_NOT_FOUND');return o;
}
function assertActor(context:CapitalContext,actorId:string):void {
  if(context.role!=='OPERATOR'&&context.actorId!==actorId)throw new TypeError('CAPITAL_UNAUTHORIZED');
}
function assertPrefix(old:OperationJournal,next:OperationJournal):void {
  if(next.events.length<old.events.length||!same(next.events.slice(0,old.events.length),old.events)||
    !old.snapshots.every(s=>next.snapshots.some(n=>same(n,s))))throw new TypeError('CAPITAL_JOURNAL_PREFIX_CONFLICT');
}
async function journalInScope(state:CapitalState,input:unknown,now:number):Promise<{journal:OperationJournal;projection:JournalProjection}> {
  const inspected=await inspectOperationJournal(input),j=inspected.journal;
  if(j.coordinationDomain!==state.config.coordinationDomain||!same(j.environment,state.config.environment))throw new TypeError('CAPITAL_JOURNAL_SCOPE');
  if(j.events.at(-1)!.recordedAt>now)throw new TypeError('CAPITAL_JOURNAL_FUTURE');
  const p=inspected.projection,r=p.active.record;
  if(p.active.references.accountKey!==state.lane.accountKey||p.active.references.inputAssetKey!==state.lane.inputAssetKey||
    r.operation.policy.account!==state.config.account||r.operation.policy.tokenIn!==state.config.inputAsset)throw new TypeError('CAPITAL_OPERATION_LANE_MISMATCH');
  return inspected;
}
function assertApproved(o:CapitalOperation,j:OperationJournal):void {
  // Every retained revision must keep the owner's exact approved operation.
  if(j.operationId!==o.operationId||j.snapshots.some(s=>s.record.operation.policyDigest!==o.approvedPolicyDigest||
    s.record.operation.intentDigest!==o.approvedIntentDigest||s.record.operation.intent.agentId!==o.actorId))throw new TypeError('CAPITAL_OWNER_APPROVAL_MISMATCH');
}
async function admissibility(state:CapitalState,o:CapitalOperation,now:number):Promise<{
  reason:string|null; ports:Awaited<ReturnType<typeof normalizedOutcomeAction>>;
}> {
  const projected=await projectOperationJournal(o.journal);
  const ports=await normalizedOutcomeAction(projected.active.record,{journal:o.journal,evaluatedAt:now});
  const p=policy(state),facts=await snapshotFacts(state);
  let reason:string|null=null;
  if(state.lane.status==='FROZEN')reason='LANE_FROZEN';
  else if(state.lane.status!=='ACTIVE')reason='MANDATE_PAUSED';
  else if(!p)reason='SHARED_POLICY_UNAVAILABLE';
  else if(!facts)reason='SNAPSHOT_UNAVAILABLE';
  else if(freshness(facts,p,now))reason=freshness(facts,p,now);
  else if(!p.permittedActors.some(a=>a.actorId===o.actorId))reason='ACTOR_NOT_PERMITTED';
  else if(ports.status!=='ESTABLISHED'||!ports.action)reason='ACTION_DEBIT_UNAVAILABLE';
  else if(ports.action.profileRef!==p.profileRef)reason='SHARED_PROFILE_MISMATCH';
  else if(ports.admission.status!=='READY_FOR_COORDINATOR_CHECKS')reason='F1_'+(ports.admission.reasonCodes[0]??'NOT_READY');
  else if(rawAmount(ports.action.maxExecutableDebitRaw)>rawAmount(p.permittedActors.find(a=>a.actorId===o.actorId)!.maxDebitRaw))reason='AGENT_CAP_EXCEEDED';
  else if(rawAmount(ports.action.maxExecutableDebitRaw)>rawAmount(projected.active.record.operation.policy.maxInputRaw))reason='OWNER_CAP_EXCEEDED';
  else if(ports.action.accountKey!==state.lane.accountKey||ports.action.inputAssetKey!==state.lane.inputAssetKey)reason='ACTION_LANE_MISMATCH';
  return {reason,ports};
}
async function assertBase(state:CapitalState):Promise<void> {
  if(state.schemaVersion!=='aftercheck.capital-state.v1')throw new TypeError('CAPITAL_STATE_SCHEMA');
  capitalRevision(state.revision);const config=parseCapitalConfig(state.config),identity=await capitalLaneIdentity(config);
  for(const key of ['laneId','environmentId','accountKey','inputAssetKey'] as const)if(state.lane[key]!==identity[key])throw new TypeError('CAPITAL_STATE_LANE');
  for(const key of ['policies','snapshots','operations','reservations','idempotency'] as const)
    if(!Array.isArray(state[key])||state[key].length>MAX_CAPITAL_EVENTS)throw new TypeError('CAPITAL_STATE_LIMIT');
  if(state.updatedAt!==null)timestamp(state.updatedAt);
  for(const r of state.reservations)positiveAmount(r.requestedDebitRaw);
}

/** No caller-supplied verdict, debit, clock or actor role is accepted by the live
 * store. Context is its authenticated principal and transaction-time clock. */
export interface CapitalTransition {state:CapitalState;result:CapitalResult;commitValidThrough:string|null;}
export async function applyCapitalCommand(stateInput:CapitalState,commandInput:unknown,contextInput:CapitalContext):Promise<CapitalTransition> {
  const state=detach(stateInput),command=parseCapitalCommand(commandInput),context=detach(contextInput);
  identifier(context.actorId);timestamp(context.now);
  if(!['OPERATOR','AGENT'].includes(context.role))throw new TypeError('CAPITAL_UNAUTHORIZED');
  await assertBase(state);
  if(operatorKinds.has(command.kind)&&context.role!=='OPERATOR')throw new TypeError('CAPITAL_OPERATOR_REQUIRED');
  // Resolve ownership before idempotency lookup or sensitive operation results.
  if('reservationId'in command&&command.reservationId)assertActor(context,reservation(state,command.reservationId).actorId);
  if(command.kind==='ASSESS_AND_HOLD')assertActor(context,operation(state,command.operationId).actorId);
  if(command.kind==='UPDATE_OPERATION'){
    const raw=command.journal as OperationJournal;assertActor(context,operation(state,raw.operationId).actorId);
  }
  const before=await capacity(state);
  let r:CapitalReservation|null=null,op:CapitalOperation|null=null,requestedDebitRaw:string|null=null;
  let assessmentRef:string|null=null,decision:CapitalResult['decision']='ACCEPTED',reasonCode='COMMAND_COMMITTED';
  let commitValidThrough:string|null=null;
  const resultFor=async(d:CapitalResult['decision'],reason:string):Promise<CapitalResult>=>({
    schemaVersion:'aftercheck.capital-result.v1',decision:d,reasonCode:reason,revision:state.revision,laneId:state.lane.laneId,
    operationId:op?.operationId??r?.operationId??null,reservationId:r?.id??null,reservationState:r?.state??null,
    requestedDebitRaw:requestedDebitRaw??r?.requestedDebitRaw??null,capacityBefore:before,capacityAfter:await capacity(state),
    references:{sharedPolicyId:state.lane.activePolicyId,snapshotId:state.lane.snapshotId,journalHead:op?.journal.head??r?.journalHead??null,
      intentDigest:op?.approvedIntentDigest??r?.intentDigest??null,preparedRef:r?.preparedRef??null,assessmentRef:assessmentRef??r?.admissionAssessmentRef??null},
    executionAuthorized:false,idempotentReplay:false,historicalResult:null,current:{revision:state.revision,reservationState:r?.state??null}});
  const unchanged=async(reason:string):Promise<CapitalTransition>=>({state:immutable(state),result:immutable(await resultFor('UNAVAILABLE',reason)),commitValidThrough:null});
  const requestDigest=await outcomeDigest({domain:'aftercheck.capital-request.v1',value:{actorId:context.actorId,laneId:state.lane.laneId,command}});
  const previous=state.idempotency.find(i=>i.actorId===context.actorId&&i.key===command.idempotencyKey);
  if(previous){
    if(previous.requestDigest!==requestDigest)throw new TypeError('CAPITAL_IDEMPOTENCY_CONFLICT');
    r=previous.result.reservationId?reservation(state,previous.result.reservationId):null;
    const result=await resultFor('UNAVAILABLE','IDEMPOTENT_RESULT_HISTORICAL_ONLY');
    result.idempotentReplay=true;result.historicalResult=previous.result;
    return {state:immutable(state),result:immutable(result),commitValidThrough:null};
  }
  if(command.expectedLaneRevision!==state.revision)return unchanged('STALE_LANE_REVISION');
  if(state.updatedAt!==null&&context.now<state.updatedAt)return unchanged('COORDINATOR_TIME_REVERSED');
  if(state.idempotency.length>=MAX_CAPITAL_EVENTS)return unchanged('HISTORY_LIMIT_REACHED');
  const refuse=(reason:string,known=false):void=>{decision=known?'DENIED':'UNAVAILABLE';reasonCode=reason;};
  const p=policy(state);
  switch(command.kind){
    case 'ACTIVATE_POLICY': {
      const next=await parseSharedPolicy(command.policy);
      if(next.laneId!==state.lane.laneId)throw new TypeError('CAPITAL_POLICY_LANE');
      if(next.ownerActorId!==context.actorId)throw new TypeError('CAPITAL_POLICY_OWNER');
      if(next.finalityRule!==(state.config.sourceClass==='LOCAL_EVM'?'LOCAL_CANONICAL':'SYNTHETIC'))throw new TypeError('CAPITAL_POLICY_SOURCE');
      if(next.createdAt>context.now)throw new TypeError('CAPITAL_POLICY_FUTURE');
      if(state.lane.status==='FROZEN')refuse('LANE_FROZEN');
      else if(state.reservations.some(r=>countsAgainstCapacity(r.state)))refuse('OUTSTANDING_HOLDS_BLOCK_POLICY_CHANGE',true);
      else if(next.revision!==(p?.revision??0)+1||state.policies.some(p=>p.id===next.id))refuse('POLICY_REVISION_CONFLICT',true);
      else {state.policies.push(next);state.lane.activePolicyId=next.id;state.lane.status='ACTIVE';reasonCode='SHARED_POLICY_ACTIVATED';}
      break;
    }
    case 'PAUSE':
      if(state.lane.status==='FROZEN')refuse('LANE_FROZEN');
      else {state.lane.status='PAUSED';reasonCode='MANDATE_PAUSED';}break;
    case 'RESUME':
      if(state.lane.status==='FROZEN')refuse('FROZEN_RECONSTRUCTION_UNSUPPORTED');
      else if(!p)refuse('SHARED_POLICY_UNAVAILABLE');
      else {state.lane.status='ACTIVE';reasonCode='MANDATE_RESUMED';}break;
    case 'REGISTER_OPERATION': {
      const {journal:j,projection}=await journalInScope(state,command.journal,context.now),record=projection.active.record;
      if(!p)refuse('SHARED_POLICY_UNAVAILABLE');
      else if(j.events.length!==1||j.events[0].kind!=='INTENT_RECORDED'||record.quote||record.prepared||record.executionEvidence||record.registrations.length)
        refuse('OWNER_APPROVAL_REQUIRES_FROZEN_INTENT_ONLY',true);
      else if(state.operations.some(o=>o.operationId===j.operationId))refuse('OPERATION_ALREADY_REGISTERED',true);
      else if(record.operation.policy.provenance!=='RECORDED_PROSPECTIVELY_LOCAL')refuse('PROSPECTIVE_LOCAL_POLICY_REQUIRED',true);
      else if(!p.permittedActors.some(a=>a.actorId===record.operation.intent.agentId))refuse('ACTOR_NOT_PERMITTED',true);
      else if(projection.active.references.profile.digest!==p.profileRef)refuse('SHARED_PROFILE_MISMATCH',true);
      else {op={operationId:j.operationId,actorId:record.operation.intent.agentId,approvedPolicyDigest:record.operation.policyDigest,
        approvedIntentDigest:record.operation.intentDigest,journal:j};state.operations.push(op);reasonCode='OWNER_OPERATION_APPROVED';}
      break;
    }
    case 'UPDATE_OPERATION': {
      const {journal:j,projection}=await journalInScope(state,command.journal,context.now);op=operation(state,j.operationId);assertApproved(op,j);assertPrefix(op.journal,j);
      if(projection.attempt||projection.active.record.registrations.length||projection.active.record.executionEvidence||projection.observationInvalidated)
        refuse('ATTEMPTS_REQUIRE_COORDINATOR_PROTOCOL',true);
      else if(state.reservations.some(r=>r.operationId===op!.operationId&&countsAgainstCapacity(r.state)&&r.state!=='HELD_UNHANDED'))
        refuse('HANDED_ACTION_IS_FROZEN',true);
      else {op.journal=j;reasonCode='OPERATION_REVISION_RECORDED';}
      break;
    }
    case 'ASSESS_AND_HOLD': {
      op=operation(state,command.operationId);
      if(command.expectedJournalHead!==op.journal.head){refuse('STALE_OPERATION_REVISION');break;}
      const check=await admissibility(state,op,context.now),a=check.ports.action;
      requestedDebitRaw=a?.maxExecutableDebitRaw??null;assessmentRef=check.ports.assessmentRef;
      if(check.reason){refuse(check.reason,check.ports.feedback.assessment.preflight.decision==='DENY');break;}
      const cap=await capacity(state);
      if(!cap||!a||!p||!state.lane.snapshotId||!check.ports.assessmentRef){refuse('CAPACITY_UNAVAILABLE');break;}
      if(state.reservations.some(r=>r.operationId===op!.operationId&&countsAgainstCapacity(r.state))){refuse('OPERATION_ALREADY_HELD',true);break;}
      if(state.reservations.filter(r=>countsAgainstCapacity(r.state)).length>=state.config.maxOutstanding){refuse('OUTSTANDING_LIMIT');break;}
      if(BigInt(cap.deficitRaw)>0n){refuse('CAPITAL_DEFICIT',true);break;}
      if(positiveAmount(a.maxExecutableDebitRaw)>BigInt(cap.advisoryAvailableRaw)){refuse('INSUFFICIENT_CAPITAL',true);break;}
      const record=(await projectOperationJournal(op.journal)).active.record;
      const expiresAt=Math.min(record.operation.policy.expiresAt,record.operation.intent.expiresAt,
        record.quote!.acquiredAt+record.operation.policy.quoteMaxAgeSeconds,
        Number(BigInt(a.deadline)<BigInt(Number.MAX_SAFE_INTEGER)?BigInt(a.deadline):BigInt(Number.MAX_SAFE_INTEGER)));
      r={id:await outcomeDigest({domain:'aftercheck.capital-reservation.v1',value:{laneId:state.lane.laneId,operationId:op.operationId,
        preparedRef:a.preparedRef,admissionRevision:state.revision+1,actorId:context.actorId,idempotencyKey:command.idempotencyKey}}),
        laneId:state.lane.laneId,operationId:op.operationId,actorId:op.actorId,state:'HELD_UNHANDED',sharedPolicyId:p.id,snapshotId:state.lane.snapshotId,
        requestedDebitRaw:a.maxExecutableDebitRaw,createdAt:context.now,expiresAt,intentDigest:a.intentDigest,policyDigest:a.policyRef.digest,
        quoteRef:a.quoteRef,preparedRef:a.preparedRef,profileRef:a.profileRef,admissionAssessmentRef:check.ports.assessmentRef,handoffAssessmentRef:null,
        journalHead:op.journal.head,attemptId:null,transactionHashes:[],settlement:null,closedSnapshotId:null,reasonCode:'CAPITAL_HELD'};
      state.reservations.push(r);reasonCode='CAPITAL_HELD';
      commitValidThrough=await actionCommitBound(state,check.ports.feedback.assessment.validThrough);break;
    }
    case 'HANDOFF': {
      r=reservation(state,command.reservationId);op=operation(state,r.operationId);
      if(r.state!=='HELD_UNHANDED'){refuse('HOLD_NOT_UNUSED',true);break;}
      if(command.expectedJournalHead!==op.journal.head){refuse('STALE_OPERATION_REVISION');break;}
      if(r.sharedPolicyId!==state.lane.activePolicyId){refuse('STALE_SHARED_POLICY');break;}
      if(context.now>r.expiresAt){refuse('HOLD_EXPIRED');break;}
      const check=await admissibility(state,op,context.now),a=check.ports.action;assessmentRef=check.ports.assessmentRef;
      if(check.reason){refuse(check.reason);break;}
      if(!a||a.intentDigest!==r.intentDigest||a.quoteRef!==r.quoteRef||a.preparedRef!==r.preparedRef||a.profileRef!==r.profileRef||a.maxExecutableDebitRaw!==r.requestedDebitRaw){refuse('STALE_HELD_ACTION');break;}
      if((await capacity(state))?.deficitRaw!=='0'){refuse('CAPITAL_DEFICIT',true);break;}
      if(state.reservations.some(x=>x.attemptId===command.attemptId)){refuse('ATTEMPT_ID_ALREADY_USED',true);break;}
      op.journal=await recordExternalHandoff(op.journal,command.attemptId,{expectedHead:op.journal.head,recordedAt:context.now,idempotencyKey:'capital:'+command.idempotencyKey});
      r.state='HANDOFF_STARTED';r.attemptId=command.attemptId;r.handoffAssessmentRef=assessmentRef;r.journalHead=op.journal.head;
      r.reasonCode=reasonCode='HANDOFF_DURABLY_RECORDED';
      commitValidThrough=await actionCommitBound(state,check.ports.feedback.assessment.validThrough,r.expiresAt);break;
    }
    case 'MARK_UNCERTAIN': {
      r=reservation(state,command.reservationId);op=operation(state,r.operationId);
      if(!['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING'].includes(r.state)){refuse('UNCERTAINTY_REQUIRES_OUTSTANDING_ATTEMPT',true);break;}
      op.journal=await recordSubmissionUncertain(op.journal,{expectedHead:op.journal.head,recordedAt:context.now,
        idempotencyKey:'capital:'+command.idempotencyKey,reasonCode:command.reasonCode});
      r.state='SUBMISSION_UNCERTAIN';r.journalHead=op.journal.head;r.reasonCode=reasonCode='SUBMISSION_UNCERTAIN_HOLD_RETAINED';break;
    }
    case 'CANCEL_UNUSED': case 'EXPIRE_UNUSED': {
      r=reservation(state,command.reservationId);op=operation(state,r.operationId);const projected=await projectOperationJournal(op.journal);
      if(r.state!=='HELD_UNHANDED'||projected.attempt||projected.active.record.registrations.length||projected.active.record.executionEvidence)
        refuse('UNUSED_HOLD_NOT_ESTABLISHED',true);
      else if(command.kind==='EXPIRE_UNUSED'&&context.now<=r.expiresAt)refuse('HOLD_NOT_EXPIRED',true);
      else {r.state='CLOSED_UNUSED';r.reasonCode=reasonCode=command.kind==='EXPIRE_UNUSED'?'UNUSED_HOLD_EXPIRED':'UNUSED_HOLD_CANCELLED';}break;
    }
    case 'OBSERVE_OPERATION': {
      r=reservation(state,command.reservationId);op=operation(state,r.operationId);
      if(!r.attemptId||r.state==='CLOSED_UNUSED'||r.state==='HELD_UNHANDED'){refuse('OBSERVATION_REQUIRES_DURABLE_HANDOFF',true);break;}
      const {journal:j,projection}=await journalInScope(state,command.journal,context.now);assertApproved(op,j);assertPrefix(op.journal,j);
      const facts=await settlementFacingFacts(j),refs=projection.active.references;
      const newInvalidation=j.events.slice(op.journal.events.length).some(e=>e.kind==='OBSERVATION_INVALIDATED');
      const changedClosedTerminal=r.state==='CLOSED_SETTLED'&&r.settlement!==null&&
        (facts.transactionHash!==r.settlement.transactionHash||facts.blockHash!==r.settlement.blockHash||facts.blockNumber!==r.settlement.blockNumber);
      if(projection.attempt?.attemptId!==r.attemptId||refs.preparedRef!==r.preparedRef||refs.profile.digest!==r.profileRef||
        refs.intentDigest!==r.intentDigest||refs.quoteDigest!==r.quoteRef)throw new TypeError('CAPITAL_ATTEMPT_BINDING_MISMATCH');
      const hashes=projection.attempt.transactionHashes;
      const duplicate=state.reservations.find(other=>other.id!==r!.id&&other.transactionHashes.some(hash=>hashes.includes(hash)));
      if(duplicate){
        r.state='DISPUTED';duplicate.state='DISPUTED';r.reasonCode=duplicate.reasonCode='DUPLICATE_EXECUTION_ASSOCIATION';
        freeze(state,'DUPLICATE_EXECUTION_ASSOCIATION');refuse('DUPLICATE_EXECUTION_ASSOCIATION',true);break;
      }
      // Old terminal closure remains historically recorded; invalidation restores exposure.
      op.journal=j;r.journalHead=j.head;r.transactionHashes=[...hashes];r.settlement=facts;
      // F1 cannot establish runtime support before a receipt exists. A matched,
      // nonconflicting pending observation therefore retains unresolved exposure
      // rather than treating missing terminal evidence as a proved dispute.
      const observedEvidence=projection.active.record.executionEvidence;
      const pendingObservation=facts.execution==='PENDING'&&facts.binding==='MATCH'&&facts.coverage!=='CONFLICTED'&&observedEvidence?.receipt===null;
      if(newInvalidation||changedClosedTerminal||facts.observationInvalidated||projection.attempt.replacementAmbiguity||facts.binding==='MISMATCH'||facts.coverage==='CONFLICTED'||
        facts.execution==='REVERTED'||(observedEvidence&&facts.support!=='SUPPORTED'&&!pendingObservation)){
        r.state='DISPUTED';r.reasonCode='EXECUTION_EXPOSURE_DISPUTED';freeze(state,r.reasonCode);refuse(r.reasonCode);break;
      }
      if(facts.exposure==='MATCHED_EXECUTION_OBSERVED'&&facts.observedInputDebitRaw!==null){
        if(facts.observedInputDebitRaw!==r.requestedDebitRaw){r.state='DISPUTED';r.reasonCode='OBSERVED_DEBIT_BOUND_CONFLICT';freeze(state,r.reasonCode);refuse(r.reasonCode);break;}
        if(r.state!=='CLOSED_SETTLED')r.state='SETTLED_AWAITING_SNAPSHOT';
        r.reasonCode=reasonCode=r.state==='CLOSED_SETTLED'?'CLOSED_OBSERVATION_RETAINED':'TERMINAL_EFFECT_AWAITS_SNAPSHOT';
      }else if(r.state==='CLOSED_SETTLED'){
        r.state='DISPUTED';r.reasonCode='CLOSED_SETTLEMENT_NO_LONGER_ESTABLISHED';freeze(state,r.reasonCode);refuse(r.reasonCode);
      }else {r.state=hashes.length?'PENDING':'SUBMISSION_UNCERTAIN';r.reasonCode=reasonCode='EXECUTION_UNRESOLVED_HOLD_RETAINED';}
      break;
    }
    case 'INVALIDATE': {
      if(command.reservationId){
        r=reservation(state,command.reservationId);op=operation(state,r.operationId);
        if(!r.attemptId){refuse('INVALIDATION_REQUIRES_ATTEMPT',true);break;}
        const projected=await projectOperationJournal(op.journal);
        if(projected.active.record.executionEvidence&&!projected.observationInvalidated)
          op.journal=await invalidateOperationObservation(op.journal,{expectedHead:op.journal.head,recordedAt:context.now,
            idempotencyKey:'capital:'+command.idempotencyKey,reasonCode:command.reasonCode});
        r.state='DISPUTED';r.journalHead=op.journal.head;r.settlement=await settlementFacingFacts(op.journal);r.reasonCode=command.reasonCode;
      }
      freeze(state,command.reasonCode);reasonCode='LANE_FROZEN_EXPOSURE_PRESERVED';break;
    }
    case 'RECONCILE_SNAPSHOT': {
      const next=await parseCapitalSnapshot(command.snapshot);
      if(next.laneId!==state.lane.laneId)throw new TypeError('CAPITAL_SNAPSHOT_LANE');
      if(!p){refuse('SHARED_POLICY_UNAVAILABLE');break;}
      if(state.lane.status==='FROZEN'){refuse('FROZEN_RECONSTRUCTION_UNSUPPORTED');break;}
      if(next.previousSnapshotId!==state.lane.snapshotId){refuse('STALE_SNAPSHOT_LINEAGE');break;}
      let facts:CapitalObservationFacts|null;
      try {facts=await snapshotFacts(state,next);}
      catch(error){
        if(error instanceof Error&&error.message==='CAPITAL_OBSERVATION_CANONICAL_CONFLICT'){
          freeze(state,'CANONICAL_SNAPSHOT_CONFLICT');refuse('CANONICAL_SNAPSHOT_CONFLICT');break;
        }
        throw error;
      }
      if(!facts)throw new TypeError('CAPITAL_SNAPSHOT_UNAVAILABLE');
      const old=await snapshotFacts(state);
      if(old){
        const anchor=facts.headers.find(h=>h.number===old.block.number);
        if(BigInt(facts.block.number)<BigInt(old.block.number)||(anchor&&anchor.hash!==old.block.hash)||
          (facts.block.hash===old.block.hash&&facts.balanceRaw!==old.balanceRaw)){
          freeze(state,'CANONICAL_SNAPSHOT_CONFLICT');refuse('CANONICAL_SNAPSHOT_CONFLICT');break;
        }
        if(!anchor){refuse('SNAPSHOT_ANCESTRY_UNAVAILABLE');break;}
        if(!same(anchor,old.block)){freeze(state,'CANONICAL_HEADER_CONFLICT');refuse('CANONICAL_HEADER_CONFLICT');break;}
      }
      // A stale but coherent contradictory header is still new reorg evidence.
      // Preserve that knowledge before applying age-based admission requirements.
      for(const item of state.reservations){
        const terminal=item.settlement;
        if(!terminal?.blockHash||terminal.blockNumber===null)continue;
        const header=facts.headers.find(h=>h.number===BigInt(terminal.blockNumber!).toString());
        if(header&&header.hash!==terminal.blockHash){
          item.state='DISPUTED';item.reasonCode='TERMINAL_CANONICAL_CONFLICT';freeze(state,item.reasonCode);refuse(item.reasonCode);
        }
      }
      if(decision!=='ACCEPTED')break;
      const stale=freshness(facts,p,context.now);if(stale){refuse(stale);break;}
      const toClose:CapitalReservation[]=[];
      for(const id of command.settlementReservationIds){
        const item=reservation(state,id),operationRecord=operation(state,item.operationId);
        if(item.state!=='SETTLED_AWAITING_SNAPSHOT'){refuse('SETTLEMENT_NOT_QUALIFIED');break;}
        const s=await settlementFacingFacts(operationRecord.journal);
        if(s.exposure!=='MATCHED_EXECUTION_OBSERVED'||s.observedInputDebitRaw!==item.requestedDebitRaw||s.observationInvalidated||
          s.attempt?.attemptId!==item.attemptId||s.references.preparedRef!==item.preparedRef||!s.transactionHash||!s.blockHash||s.blockNumber===null||
          s.observationFinality!=='LOCAL_EVM_NO_CONSENSUS_FINALITY'){
          refuse('SETTLEMENT_NOT_QUALIFIED');break;
        }
        const blockNumber=BigInt(s.blockNumber).toString();
        const header=facts.headers.find(h=>h.number===blockNumber);
        if(header&&header.hash!==s.blockHash){
          item.state='DISPUTED';item.reasonCode='TERMINAL_CANONICAL_CONFLICT';freeze(state,item.reasonCode);refuse(item.reasonCode);break;
        }
        if(!header){refuse('TERMINAL_INCORPORATION_NOT_ESTABLISHED');break;}
        const projected=await projectOperationJournal(operationRecord.journal),e=projected.active.record.executionEvidence;
        if(!e?.block||!same(header,normalizeCapitalBlock(e.block))||!header.transactions.includes(s.transactionHash)){
          item.state='DISPUTED';item.reasonCode='TERMINAL_BLOCK_IDENTITY_CONFLICT';freeze(state,item.reasonCode);refuse(item.reasonCode);break;
        }
        toClose.push(item);
      }
      if(decision!=='ACCEPTED')break;
      if(state.snapshots.some(s=>s.id===next.id)){refuse('SNAPSHOT_ALREADY_ACCEPTED',true);break;}
      state.snapshots.push(next);state.lane.snapshotId=next.id;
      for(const item of toClose){item.state='CLOSED_SETTLED';item.closedSnapshotId=next.id;item.reasonCode='TERMINAL_EFFECT_INCORPORATED';}
      commitValidThrough=snapshotFreshThrough(facts,p).toString();
      reasonCode=toClose.length?'SNAPSHOT_ADOPTED_AND_SETTLEMENTS_CLOSED':'SNAPSHOT_ADOPTED_HOLDS_RETAINED';
      break;
    }
  }
  state.revision++;state.updatedAt=context.now;
  const result=await resultFor(decision,reasonCode);
  state.idempotency.push({actorId:context.actorId,key:command.idempotencyKey,requestDigest,result:detach(result)});
  return {state:immutable(state),result:immutable(result),commitValidThrough};
}

/** F4 consumes this view and persisted events; it must not recalculate finance. */
export async function getCapitalView(stateInput:CapitalState,evaluatedAt:number):Promise<{
  schemaVersion:'aftercheck.capital-view.v1';evaluatorVersion:string;laneId:string;revision:number;sourceClass:CapitalConfig['sourceClass'];
  status:CapitalState['lane']['status'];mandate:SharedCapitalPolicy|null;snapshot:({id:string;freshness:string}&CapitalObservationFacts)|null;
  capacity:CapitalCapacity|null;commitments:CapitalReservation[];operations:{operationId:string;actorId:string;journalHead:string}[];
  attention:{code:string;reservationId:string|null;action:string}[];executionAuthorized:false;
}> {
  const state=detach(stateInput);await assertBase(state);timestamp(evaluatedAt);
  const p=policy(state),s=snapshot(state),facts=await snapshotFacts(state),cap=await capacity(state);
  const attention:{code:string;reservationId:string|null;action:string}[]=[];
  if(state.lane.status==='FROZEN')attention.push({code:'LANE_FROZEN',reservationId:null,action:'Retain exposure. Reconstruct in a separately qualified recovery workflow; automatic unfreeze is unsupported.'});
  if(!facts)attention.push({code:'SNAPSHOT_UNAVAILABLE',reservationId:null,action:'Collect an authorized hash-bound local balance observation.'});
  else if(p&&freshness(facts,p,evaluatedAt))attention.push({code:freshness(facts,p,evaluatedAt)!,reservationId:null,action:'Collect and reconcile a fresh canonical local snapshot.'});
  if(cap&&BigInt(cap.deficitRaw)>0n)attention.push({code:'CAPITAL_DEFICIT',reservationId:null,action:'Retain unresolved commitments and investigate external activity; no causal attribution is established.'});
  for(const r of state.reservations){
    if(r.state==='HELD_UNHANDED'&&evaluatedAt>r.expiresAt)attention.push({code:'UNUSED_HOLD_EXPIRED',reservationId:r.id,action:'Explicitly expire the proven unused hold before requesting a fresh operation.'});
    if(['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING','DISPUTED'].includes(r.state))attention.push({code:r.state,reservationId:r.id,action:'Recover and observe the existing external attempt. Do not retry execution or release by timeout.'});
    if(r.state==='SETTLED_AWAITING_SNAPSHOT')attention.push({code:r.state,reservationId:r.id,action:'Collect a canonical snapshot including the terminal block, then reconcile atomically.'});
  }
  return immutable({schemaVersion:'aftercheck.capital-view.v1',evaluatorVersion:CAPITAL_VERSION,laneId:state.lane.laneId,revision:state.revision,
    sourceClass:state.config.sourceClass,status:state.lane.status,mandate:p,snapshot:s&&facts?{id:s.id,...facts,freshness:p?freshness(facts,p,evaluatedAt)??'CURRENT':'POLICY_UNAVAILABLE'}:null,
    capacity:cap,commitments:state.reservations,operations:state.operations.map(o=>({operationId:o.operationId,actorId:o.actorId,journalHead:o.journal.head})),
    attention,executionAuthorized:false});
}
