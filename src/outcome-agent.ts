/** Local developer integration. Network acquisition is separate from the shared evaluator. */
import {requireRecord} from './values.ts';
import {parseOperation,parseQuoteEvidence,recordQuote,prepareExecution,detach,type Operation,type QuoteEvidence} from './outcome-contracts.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {inspectQuote} from './outcome-quote.ts';
import {createTradingClient,buildQuoteRequest,type TradingClient,type TradingAttempt} from './outcome-trading-api.ts';
import {qualifiedOutcomeDeployment} from './outcome-deployments.ts';
import {collectPreflightState} from './outcome-preflight-state.ts';
import {type RpcReader} from './evidence-core.ts';
import {parseOutcomeRecord,type OutcomeRecord} from './outcome-package.ts';
import {collectOutcomeEvidence} from './outcome-collect.ts';

export {createIntent,prepareExecution,registerExecution} from './outcome-contracts.ts';
export {evaluatePreflight,verifyOutcome} from './outcome-engine.ts';
export {exportOutcomePackage,replayOutcomePackage,evaluateRecord} from './outcome-package.ts';
export {createTradingClient};

export interface AcquisitionResult {record:OutcomeRecord;attempts:readonly TradingAttempt[];errors:string[];}
/** Refresh discards the superseded prepared action, assessments and execution association. */
export async function getQuote(operationInput:unknown,client:TradingClient,options:{previousQuote?:QuoteEvidence;rpc?:RpcReader;slippageBps?:number;now?:()=>number}={}):Promise<AcquisitionResult>{
  const operationSnapshot=detach(operationInput),previous=options.previousQuote===undefined?undefined:detach(options.previousQuote);
  const operation=await parseOperation(operationSnapshot),now=options.now??(()=>Math.floor(Date.now()/1000)),i=operation.intent;
  if(i.chainId!==11155111)throw new Error('OUTCOME_LIVE_QUOTE_SEPOLIA_ONLY');
  if(now()>Math.min(i.expiresAt,operation.policy.expiresAt))throw new Error('OUTCOME_OPERATION_EXPIRED');
  if(previous)await parseQuoteEvidence(previous,operation);
  const acquired=await client.quote(buildQuoteRequest({chainId:i.chainId,account:i.account,recipient:i.recipient,tokenIn:i.tokenIn,tokenOut:i.tokenOut,amountIn:i.amountInRaw,slippageBps:options.slippageBps}));
  const errors:string[]=[];let approval:QuoteEvidence['approval'];
  try{const response=await client.checkApproval({walletAddress:i.account,token:i.tokenIn,amount:i.amountInRaw,chainId:i.chainId});approval={endpoint:'/check_approval',requestText:response.requestText,responseText:response.responseText,acquiredAt:response.receivedAt};}catch(error){errors.push(error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'TRADING_APPROVAL_UNAVAILABLE');}
  const quote=await recordQuote(operation,{revision:(previous?.revision??0)+1,acquiredAt:acquired.receivedAt,source:'UNISWAP_TRADING_API',requestText:acquired.requestText,responseText:acquired.responseText,...(approval?{approval}:{})});
  const view=inspectQuote(quote);let prepared:OutcomeRecord['prepared']=null;
  if(view.supported&&view.transaction)prepared=await prepareExecution(operation,quote,view.transaction,now());
  else if(view.supported&&!view.approvalPrerequisite){
    try{
      const body=requireRecord(parseApiJson(acquired.responseText),'quote response');
      const swap=await client.swap({quote:body.quote,deadline:Math.min(i.expiresAt,operation.policy.expiresAt,now()+1800),simulateTransaction:true,refreshGasPrice:false,safetyMode:'SAFE',swapSource:'WALLET'});
      const response=requireRecord(parseApiJson(swap.responseText),'swap response'),tx=requireRecord(response.swap,'prepared swap');
      const value=typeof tx.value==='string'&&/^0x[0-9a-fA-F]+$/.test(tx.value)?BigInt(tx.value).toString():tx.value;
      prepared=await prepareExecution(operation,quote,{chainId:tx.chainId,from:tx.from,to:tx.to,data:tx.data,value},now(),{endpoint:'/swap',requestText:swap.requestText,responseText:swap.responseText});
    }catch(error){errors.push(error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'TRADING_PREPARATION_UNAVAILABLE');}
  }
  const deployment=qualifiedOutcomeDeployment(i.chainId,operation.policy.router);let preflightState:OutcomeRecord['preflightState']=null;
  if(options.rpc&&deployment&&view.supported){try{preflightState=await collectPreflightState(options.rpc,operation,deployment,now);}catch{errors.push('PREFLIGHT_COLLECTION_UNAVAILABLE');}}
  const record=await parseOutcomeRecord({operation,quote,prepared,preflightState,evaluatedAt:now(),registrations:[],executionEvidence:null});
  return {record,attempts:client.attempts,errors};
}
export async function collectAgentOutcome(recordInput:unknown,rpc:RpcReader):Promise<OutcomeRecord>{
  const record=await parseOutcomeRecord(recordInput),reference=record.registrations.at(-1);
  if(!reference)throw new Error('OUTCOME_EXECUTION_REFERENCE_REQUIRED');
  const deployment=qualifiedOutcomeDeployment(record.operation.policy.chainId,record.operation.policy.router);
  if(!deployment)throw new Error('OUTCOME_DEPLOYMENT_UNQUALIFIED');
  const executionEvidence=await collectOutcomeEvidence(rpc,reference.transactionHash,deployment,{environment:deployment.environment,acquiredAt:Math.floor(Date.now()/1000)});
  return parseOutcomeRecord({...record,executionEvidence});
}
