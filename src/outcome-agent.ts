/** Local developer integration. Network acquisition is separate from the shared evaluator. */
import {requireRecord} from './values.ts';
import {parseOperation,parseQuoteEvidence,recordQuote,prepareExecution,detach,type Operation,type QuoteEvidence} from './outcome-contracts.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {inspectQuote} from './outcome-quote.ts';
import {createTradingClient,buildQuoteRequest,type TradingClient,type TradingAttempt} from './outcome-trading-api.ts';
import {qualifiedOutcomeDeployment,QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';
import {decodeOutcomeRouter} from './outcome-router.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION} from './outcome-token-boundary.ts';
import {collectPreflightState} from './outcome-preflight-state.ts';
import {type RpcReader} from './evidence-core.ts';
import {parseOutcomeRecord,type OutcomeRecord} from './outcome-package.ts';
import {collectOutcomeEvidence} from './outcome-collect.ts';

export {createIntent,prepareExecution,registerExecution} from './outcome-contracts.ts';
export {evaluatePreflight,verifyOutcome} from './outcome-engine.ts';
export {exportOutcomePackage,replayOutcomePackage,evaluateRecord} from './outcome-package.ts';
export {operationFeedback} from './outcome-feedback.ts';
export {normalizedOutcomeAction} from './outcome-action-ports.ts';
export {createTradingClient};

export interface AcquisitionResult {record:OutcomeRecord;attempts:readonly TradingAttempt[];errors:string[];}
/** A refresh produces a new record before handoff. The journal preserves older
 * records; an execution association may never be erased by this acquisition. */
export async function getQuote(operationInput:unknown,client:TradingClient,options:{previousQuote?:QuoteEvidence;previousRecord?:OutcomeRecord;rpc?:RpcReader;slippageBps?:number;now?:()=>number;preparationMode?:'SIMULATED'|'UNSIGNED_INSPECTION'}={}):Promise<AcquisitionResult>{
  const operationSnapshot=detach(operationInput),previous=options.previousQuote===undefined?undefined:detach(options.previousQuote);
  const previousRecord=options.previousRecord===undefined?undefined:detach(options.previousRecord),preparationMode=options.preparationMode,slippageBps=options.slippageBps;
  const now=options.now??(()=>Math.floor(Date.now()/1000)),operation=await parseOperation(operationSnapshot),i=operation.intent;
  if(previousRecord){
    const old=await parseOutcomeRecord(previousRecord);
    if(old.operation.intentDigest!==operation.intentDigest||old.operation.policyDigest!==operation.policyDigest)throw new Error('OUTCOME_REFRESH_OPERATION_CONFLICT');
    if(old.registrations.length||old.executionEvidence)throw new Error('OUTCOME_ATTEMPT_FROZEN_REFRESH_FORBIDDEN');
    if(old.quote&&previous?.digest!==old.quote.digest)throw new Error('OUTCOME_REFRESH_QUOTE_CONFLICT');
  }
  if(preparationMode!==undefined&&!['SIMULATED','UNSIGNED_INSPECTION'].includes(preparationMode))throw new Error('OUTCOME_INVALID_PREPARATION_MODE');
  const inspection=preparationMode==='UNSIGNED_INSPECTION';
  if(i.chainId!==11155111)throw new Error('OUTCOME_LIVE_QUOTE_SEPOLIA_ONLY');
  if(now()>Math.min(i.expiresAt,operation.policy.expiresAt))throw new Error('OUTCOME_OPERATION_EXPIRED');
  if(previous)await parseQuoteEvidence(previous,operation);
  const acquired=await client.quote(buildQuoteRequest({chainId:i.chainId,account:i.account,recipient:i.recipient,tokenIn:i.tokenIn,tokenOut:i.tokenOut,amountIn:i.amountInRaw,slippageBps,generatePermitAsTransaction:inspection}));
  const errors:string[]=[];let approval:QuoteEvidence['approval'];
  try{const response=await client.checkApproval({walletAddress:i.account,token:i.tokenIn,amount:i.amountInRaw,chainId:i.chainId});approval={endpoint:'/check_approval',requestText:response.requestText,responseText:response.responseText,acquiredAt:response.receivedAt};}catch(error){errors.push(error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'TRADING_APPROVAL_UNAVAILABLE');}
  const quote=await recordQuote(operation,{revision:(previous?.revision??0)+1,acquiredAt:acquired.receivedAt,source:'UNISWAP_TRADING_API',requestText:acquired.requestText,responseText:acquired.responseText,...(approval?{approval}:{})});
  const view=inspectQuote(quote);let prepared:OutcomeRecord['prepared']=null;
  if(view.supported&&view.transaction&&!inspection&&!view.approvalPrerequisite&&decodeOutcomeRouter(view.transaction.data,view.transaction.from,{allowApiMetadata:true}).supported)prepared=await prepareExecution(operation,quote,view.transaction,now());
  else if(view.supported&&(!view.approvalPrerequisite||inspection)){
    try{
      const body=requireRecord(parseApiJson(acquired.responseText),'quote response');
      // Inspection requests the official API's unsigned build without SAFE's
      // optional native sweep. It never rewrites returned calldata, signs a
      // permit or claims simulation readiness. External prerequisites remain.
      // The observed API returned a deadline one second later than requested.
      // Request a narrower deadline and still verify the actual returned value;
      // this never extends the original owner's validity window.
      const requestDeadline=Math.min(i.expiresAt,operation.policy.expiresAt,now()+1800)-5;
      if(requestDeadline<=now())throw new Error('OUTCOME_OPERATION_TOO_CLOSE_TO_EXPIRY');
      const swap=await client.swap({quote:body.quote,deadline:requestDeadline,simulateTransaction:!inspection,refreshGasPrice:false,swapSource:'WALLET'});
      const response=requireRecord(parseApiJson(swap.responseText),'swap response'),tx=requireRecord(response.swap,'prepared swap');
      const value=typeof tx.value==='string'&&/^0x[0-9a-fA-F]+$/.test(tx.value)?BigInt(tx.value).toString():tx.value;
      prepared=await prepareExecution(operation,quote,{chainId:tx.chainId,from:tx.from,to:tx.to,data:tx.data,value},now(),{endpoint:'/swap',requestText:swap.requestText,responseText:swap.responseText});
    }catch(error){errors.push(error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'TRADING_PREPARATION_UNAVAILABLE');}
  }
  // A new acquisition qualifies the actual route, never a fallback pool.
  // Existing captured records retain their stored revision and original reports.
  const deployment=QUALIFIED_OUTCOME_DEPLOYMENTS.find(d=>d.environment==='PUBLIC_TESTNET'&&d.chainId===i.chainId&&d.router===operation.policy.router&&view.supported&&d.pool===view.pool&&d.fee===view.fee&&d.tokenIn===view.tokenIn&&d.tokenOut===view.tokenOut);
  if(view.supported&&!deployment)errors.push('OUTCOME_ROUTE_PROFILE_UNQUALIFIED');
  let preflightState:OutcomeRecord['preflightState']=null;
  if(options.rpc&&deployment&&view.supported){try{preflightState=await collectPreflightState(options.rpc,operation,deployment,now);}catch{errors.push('PREFLIGHT_COLLECTION_UNAVAILABLE');}}
  const record=await parseOutcomeRecord({operation,quote,prepared,preflightState,evaluatedAt:now(),registrations:[],executionEvidence:null});
  return {record,attempts:client.attempts,errors};
}
export async function collectAgentOutcome(recordInput:unknown,rpc:RpcReader):Promise<OutcomeRecord>{
  const record=await parseOutcomeRecord(recordInput),reference=record.registrations.at(-1);
  if(!reference)throw new Error('OUTCOME_EXECUTION_REFERENCE_REQUIRED');
  const preflightRevision=record.preflightState?.profileRevision,evidenceRevision=record.executionEvidence?.profileRevision;
  if(preflightRevision&&evidenceRevision&&preflightRevision!==evidenceRevision)throw new Error('OUTCOME_PROFILE_REVISION_CONFLICT');
  const deployment=qualifiedOutcomeDeployment(record.operation.policy.chainId,record.operation.policy.router,'PUBLIC_V2',preflightRevision??evidenceRevision??PUBLIC_OUTCOME_PROFILE_REVISION);
  if(!deployment)throw new Error('OUTCOME_DEPLOYMENT_UNQUALIFIED');
  const executionEvidence=await collectOutcomeEvidence(rpc,reference.transactionHash,deployment,{environment:deployment.environment,acquiredAt:Math.floor(Date.now()/1000)});
  return parseOutcomeRecord({...record,executionEvidence});
}
