// Independently runnable deterministic reference client. No wallet access,
// approvals or transaction submission. A committed result remains advisory.
import {readFile, writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {parseJson} from '../src/json-codec.ts';
import {rawAmount, positiveAmount} from '../src/values.ts';
import {CapitalStore} from '../src/capital-store.ts';
import {projectOperationJournal} from '../src/outcome-lineage.ts';
import {operationFeedback} from '../src/outcome-feedback.ts';

export function evaluateCapitalTrigger(actorId, trigger, evaluatedAt) {
  if(actorId==='clock'){
    if(trigger?.kind!=='DEMO_CLOCK'||!Number.isSafeInteger(trigger.dueAt)||!Number.isSafeInteger(trigger.intervalSeconds)||trigger.intervalSeconds<1)throw new TypeError('CAPITAL_CLOCK_TRIGGER');
    return evaluatedAt>=trigger.dueAt?{eligible:true,amountInRaw:positiveAmount(trigger.amountInRaw).toString(),reasonCode:'SCHEDULE_DUE',source:'EXPLICIT_DEMO_CLOCK'}:
      {eligible:false,amountInRaw:null,reasonCode:'WAIT_SCHEDULE',source:'EXPLICIT_DEMO_CLOCK'};
  }
  if(actorId==='echo'){
    if(trigger?.kind!=='DEMO_LEADER_EVENT'||typeof trigger.eventId!=='string'||!Number.isSafeInteger(trigger.eventAt))throw new TypeError('CAPITAL_ECHO_TRIGGER');
    const eligible=trigger.leaderAction==='EXACT_INPUT_BUY'&&trigger.eligible===true&&trigger.eventAt<=evaluatedAt;
    return {eligible,amountInRaw:eligible?positiveAmount(trigger.amountInRaw).toString():null,reasonCode:eligible?'LEADER_EVENT_ELIGIBLE':'WAIT_LEADER_EVENT',source:'EXPLICIT_DEMO_LEADER_EVENT'};
  }
  if(actorId==='tide'){
    if(trigger?.kind!=='DEMO_ALLOCATION')throw new TypeError('CAPITAL_TIDE_TRIGGER');
    const current=rawAmount(trigger.currentInputRaw),target=rawAmount(trigger.targetInputRaw),excess=current-target;
    return {eligible:excess>0n,amountInRaw:excess>0n?excess.toString():null,reasonCode:excess>0n?'ALLOCATION_EXCESS':'WAIT_ALLOCATION',source:'DETERMINISTIC_TARGET_ALLOCATION'};
  }
  throw new TypeError('CAPITAL_AGENT_UNSUPPORTED');
}
async function mutate(store,token,command,key,expectedRevision){
  if(expectedRevision!==undefined)return store.execute(token,{...command,idempotencyKey:key+'-0',expectedLaneRevision:expectedRevision});
  for(let retry=0;retry<8;retry++){
    const state=store.read(token);
    let result;
    try {result=await store.execute(token,{...command,idempotencyKey:key+'-'+retry,expectedLaneRevision:state.revision});}
    catch(error){if(!['CAPITAL_STORAGE_BUSY','CAPITAL_COMMIT_FRESHNESS_EXPIRED'].includes(error.code??error.message))throw error;continue;}
    if(!['STALE_LANE_REVISION','STALE_REVISION','CAPITAL_STALE_REVISION','EXPECTED_LANE_REVISION_MISMATCH'].includes(result.reasonCode))return result;
  }
  throw new Error('CAPITAL_CLIENT_REVISION_RETRY_LIMIT');
}
export async function runCapitalAgent(request){
  const credential=parseJson(await readFile(request.credentialFile,'utf8'));
  if(credential.actorId!==request.actorId||credential.role!=='AGENT')throw new Error('CAPITAL_CLIENT_CREDENTIAL_SCOPE');
  const store=new CapitalStore(request.storeDirectory);
  try{
    const state=store.read(credential.token);
    if(request.expectedLaneRevision!==undefined&&request.expectedLaneRevision!==state.revision)throw new Error('CAPITAL_CLIENT_STALE_LANE_REVISION');
    const operation=state.operations.find(o=>o.operationId===request.operationId);
    if(!operation||operation.actorId!==request.actorId)throw new Error('CAPITAL_CLIENT_OPERATION_SCOPE');
    if(request.expectedJournalHead!==undefined&&request.expectedJournalHead!==operation.journal.head)throw new Error('CAPITAL_CLIENT_STALE_OPERATION_REVISION');
    const trigger=evaluateCapitalTrigger(request.actorId,request.trigger,Math.floor(Date.now()/1000));
    if(!trigger.eligible)return {actorId:request.actorId,status:'WAITING',trigger,executionAuthorized:false};
    const projection=await projectOperationJournal(operation.journal);
    if(trigger.amountInRaw!==projection.active.record.operation.intent.amountInRaw)throw new Error('CAPITAL_TRIGGER_OWNER_INTENT_MISMATCH');
    const {prepareCapitalOperation}=await import('./outcome-local-evm/capital-read.mjs');
    const prepared=await prepareCapitalOperation(request.harness,operation.journal,{protectionMode:request.protectionMode??'OWNER_FLOOR'});
    const update=await mutate(store,credential.token,{kind:'UPDATE_OPERATION',journal:prepared.journal},(request.requestId??request.operationId)+'-update',request.strictLaneRevision?state.revision:undefined);
    if(update.decision!=='ACCEPTED')return {actorId:request.actorId,status:'WAITING',trigger,update,executionAuthorized:false};
    if(request.barrier===true){
      if(!process.send)throw new Error('CAPITAL_CLIENT_IPC_BARRIER_REQUIRED');
      process.send({type:'PREPARED',actorId:request.actorId,operationId:request.operationId,processId:process.pid});
      const [message]=await once(process,'message');if(message?.type!=='HOLD')throw new Error('CAPITAL_CLIENT_BARRIER_MESSAGE');
    }
    const decision=await mutate(store,credential.token,{kind:'ASSESS_AND_HOLD',operationId:request.operationId,expectedJournalHead:prepared.journal.head},(request.requestId??request.operationId)+'-hold',request.strictLaneRevision?update.revision:undefined);
    const feedback=await operationFeedback((await projectOperationJournal(prepared.journal)).active.record);
    const result={schemaVersion:'aftercheck.capital-reference-agent-result.v1',actorId:request.actorId,processId:process.pid,operationId:request.operationId,
      strategy:trigger,preflight:prepared.preflight,independent:prepared.independent,localReadRequests:prepared.localReadRequests,decision,
      status:decision.decision==='ACCEPTED'?'COMMITTED':'WAITING',nextAction:decision.decision==='ACCEPTED'?'AWAIT_SEPARATE_OWNER_HANDOFF':'WAIT_UNCHANGED_OWNER_POLICY',
      ownerMinimumChanged:false,consumedFeedback:{digest:feedback.digest,reasonCodes:feedback.preflightReasonCodes,action:decision.decision==='ACCEPTED'?'WAIT_FOR_SEPARATE_HANDOFF':feedback.preflightReasonCodes.includes('PROTECTION_GAP')?'WAIT_FOR_PROTECTED_PROPOSAL':'WAIT_UNCHANGED_OWNER_POLICY'},executionAuthorized:false,externalExecutionRequested:false};
    if(request.outputFile)await writeFile(request.outputFile,JSON.stringify(result,null,2)+'\n',{mode:0o600});
    return result;
  }finally{store.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==4||process.argv[2]!=='--request')throw new Error('CAPITAL_AGENT_USAGE');
    const request=parseJson(await readFile(process.argv[3],'utf8'));
    const result=await runCapitalAgent(request);process.stdout.write(JSON.stringify(result)+'\n');
  }catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'CAPITAL_REFERENCE_CLIENT_FAILED')+'\n');process.exitCode=1;}
  if(process.connected)process.disconnect();
}
