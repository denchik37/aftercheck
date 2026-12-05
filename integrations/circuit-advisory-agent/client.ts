/** One bounded evidence request. This module has no Circuit money capabilities. */
import {canonicalJson} from '../../src/json-codec.ts';
import {
  CIRCUIT_ADVISORY_ENDPOINT, CIRCUIT_ADVISORY_MAX_BYTES, CIRCUIT_ADVISORY_REQUEST_SCHEMA,
  CIRCUIT_ADVISORY_TIMEOUT_MS, createCircuitAdvisoryRequest, parseCircuitAdvisoryResponse,
  type CircuitAdvisoryRequest,
} from '../../src/circuit-advisory-contracts.ts';

export interface CircuitAdvisoryAgentContext {
  processId:string; eventId:string; state:{attempted:boolean};
  log(message:string):Promise<unknown>; stop():Promise<unknown>;
}
export type AdvisoryAgentResult =
  {status:'WAIT_CONSUMED';requestDigest:string;responseDigest:string;reportDigest:string} |
  {status:'STOPPED_UNQUALIFIED';reason:'ALREADY_ATTEMPTED'|'INVALID_CONFIGURATION'|'REQUEST_FAILED'|'INVALID_RESPONSE'|'EXPERIMENT_EXPIRED'};
type Environment=Record<string,string|undefined>;
const configurationKeys=['AFTERCHECK_EXPERIMENT_ID','AFTERCHECK_PROPOSAL_ID','AFTERCHECK_AGENT_ID','AFTERCHECK_POLICY_DIGEST',
  'AFTERCHECK_INTENT_FROM_SYMBOL','AFTERCHECK_INTENT_TO_SYMBOL','AFTERCHECK_INTENT_AMOUNT_DECIMAL','AFTERCHECK_EXPERIMENT_EXPIRES_AT','AFTERCHECK_EXPERIMENT_TOKEN'] as const;
const failureMessage='Aftercheck evidence request was not qualified. Stopping without requesting any financial action.';

async function boundedResponse(response:Response,signal:AbortSignal):Promise<string> {
  if(response.status!==200||response.redirected||response.url&&response.url!==CIRCUIT_ADVISORY_ENDPOINT||
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')??''))throw new Error('INVALID_RESPONSE');
  const contentLength=response.headers.get('content-length');
  if(contentLength!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(contentLength)||Number(contentLength)>CIRCUIT_ADVISORY_MAX_BYTES))throw new Error('INVALID_RESPONSE');
  if(!response.body)throw new Error('INVALID_RESPONSE');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try {
    if(signal.aborted)throw new Error('REQUEST_FAILED');
    while(true){
      const {done,value}=await reader.read();if(signal.aborted)throw new Error('REQUEST_FAILED');if(done)break;
      total+=value.byteLength;if(total>CIRCUIT_ADVISORY_MAX_BYTES)throw new Error('INVALID_RESPONSE');
      chunks.push(value);
    }
    const bytes=new Uint8Array(total);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  } finally {signal.removeEventListener('abort',cancel);cancel();}
}

/** No URL override, retry, execution decision, trade approval or fallback. A
 * duplicate provider turn may redeliver the same digest; the endpoint must
 * retain its idempotent receipt durably. ctx.state is not that durable server
 * admission boundary because Circuit saves it only after a completed run. */
export async function runCircuitAdvisoryOnce(
  ctx:CircuitAdvisoryAgentContext,env:Environment,
  options:{fetchImpl?:typeof fetch;now?:()=>number}={},
):Promise<AdvisoryAgentResult> {
  const now=options.now??(()=>Math.floor(Date.now()/1000));
  async function stop(result:AdvisoryAgentResult,message:string):Promise<AdvisoryAgentResult> {
    // Logging is best-effort. A failed activity log must never skip cleanup.
    try {await ctx.log(message);} catch {} finally {await ctx.stop();}
    return result;
  }
  if(ctx.state.attempted!==false)return stop({status:'STOPPED_UNQUALIFIED',reason:'ALREADY_ATTEMPTED'},failureMessage);
  ctx.state.attempted=true;
  let request:CircuitAdvisoryRequest,token:string,expiresAt:number;
  try {
    for(const key of configurationKeys)if(typeof env[key]!=='string'||!env[key]!.length)throw new Error('INVALID_CONFIGURATION');
    token=env.AFTERCHECK_EXPERIMENT_TOKEN!;
    if(!/^[A-Za-z0-9_-]{43,256}$/.test(token)||!/^[1-9][0-9]{0,11}$/.test(env.AFTERCHECK_EXPERIMENT_EXPIRES_AT!))throw new Error('INVALID_CONFIGURATION');
    expiresAt=Number(env.AFTERCHECK_EXPERIMENT_EXPIRES_AT);
    const at=now();
    if(!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(expiresAt)||expiresAt-at>1800)throw new Error('INVALID_CONFIGURATION');
    if(expiresAt<=at)return stop({status:'STOPPED_UNQUALIFIED',reason:'EXPERIMENT_EXPIRED'},failureMessage);
    request=await createCircuitAdvisoryRequest({schemaVersion:CIRCUIT_ADVISORY_REQUEST_SCHEMA,
      experimentId:env.AFTERCHECK_EXPERIMENT_ID!,proposalId:env.AFTERCHECK_PROPOSAL_ID!,agentId:env.AFTERCHECK_AGENT_ID!,
      processId:ctx.processId,eventId:ctx.eventId,policyDigest:env.AFTERCHECK_POLICY_DIGEST!,
      proposal:{kind:'swap',provenance:'AGENT_AUTHORED_INCOMPLETE_INTENT',fromSymbol:env.AFTERCHECK_INTENT_FROM_SYMBOL!,toSymbol:env.AFTERCHECK_INTENT_TO_SYMBOL!,
        amountDecimal:env.AFTERCHECK_INTENT_AMOUNT_DECIMAL!,network:null,tokenIn:null,tokenOut:null,recipient:null,quote:null,preparedAction:null}});
  } catch {return stop({status:'STOPPED_UNQUALIFIED',reason:'INVALID_CONFIGURATION'},failureMessage);}

  const controller=new AbortController();let timeout:ReturnType<typeof setTimeout>|undefined;
  let responseText:string;
  try {
    if(now()>=expiresAt)return stop({status:'STOPPED_UNQUALIFIED',reason:'EXPERIMENT_EXPIRED'},failureMessage);
    const body=canonicalJson(request);
    if(new TextEncoder().encode(body).byteLength>CIRCUIT_ADVISORY_MAX_BYTES)throw new Error('INVALID_REQUEST');
    const timeoutFailure=new Promise<never>((_,reject)=>{timeout=setTimeout(()=>{
      controller.abort();reject(new Error('REQUEST_FAILED'));
    },CIRCUIT_ADVISORY_TIMEOUT_MS);});
    responseText=await Promise.race([
      (async()=>{
        const response=await (options.fetchImpl??fetch)(CIRCUIT_ADVISORY_ENDPOINT,{
          method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`,'Accept':'application/json'},
          body,redirect:'error',credentials:'omit',cache:'no-store',signal:controller.signal,
        });
        return boundedResponse(response,controller.signal);
      })(),timeoutFailure,
    ]);
    // A credential-bearing echo is not evidence, even if a future schema could
    // otherwise accept it. Never propagate response text through error logs.
    if(responseText.includes(token))throw new Error('INVALID_RESPONSE');
  } catch {return stop({status:'STOPPED_UNQUALIFIED',reason:'REQUEST_FAILED'},failureMessage);}
  finally {if(timeout!==undefined)clearTimeout(timeout);controller.abort();}

  try {
    const at=now();if(at>=expiresAt)return stop({status:'STOPPED_UNQUALIFIED',reason:'EXPERIMENT_EXPIRED'},failureMessage);
    const receipt=await parseCircuitAdvisoryResponse(responseText,request,at);
    return stop({status:'WAIT_CONSUMED',requestDigest:request.requestDigest,responseDigest:receipt.responseDigest,reportDigest:receipt.reportDigest},
      `Aftercheck WAIT consumed: financial evidence is incomplete. No financial action requested. Receipt ${receipt.responseDigest}.`);
  } catch {return stop({status:'STOPPED_UNQUALIFIED',reason:'INVALID_RESPONSE'},failureMessage);}
}
