import {parseOutcomeRecord, replayOutcomePackage, type OutcomeRecord} from './outcome-package.ts';
import {parseJson, canonicalJson} from './json-codec.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {inspectQuote, rejectSensitiveEvidence} from './outcome-quote.ts';
import {identifier, timestamp, exactFields, detach, immutable} from './outcome-contracts.ts';
import {requireRecord, hash32} from './values.ts';
import {QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';
import {conformanceDigest} from './conformance-baseline.ts';
import {CONFORMANCE_API_ORIGIN, LOCAL_CONFORMANCE_REVISION, type ConformanceObservation, type ObserveOptions, type ObservedRecord, type ApiContext, type RemoteDiagnostic} from './conformance-contracts.ts';
import type {TradingAttempt} from './outcome-trading-api.ts';

const sensitive=/^(?:signatures?|private.?key|secret|api.?key|authorization|access.?token|x-api-key|mnemonic|seed.?phrase|client.?secret|rpc.?url)$/i;
/** Retained bodies are parsed, bounded and inspected too. No imported URL is activated. */
export function guardConformanceEvidence(input: unknown): void {
  function visit(value:unknown,depth:number):void{
    if(depth>48)throw new TypeError('CONFORMANCE_EVIDENCE_DEPTH_LIMIT');
    if(Array.isArray(value)){for(const child of value)visit(child,depth+1);return;}
    if(value&&typeof value==='object')for(const[key,child]of Object.entries(value)){
      if(sensitive.test(key)&&child!==null&&child!=='')throw new TypeError('CONFORMANCE_SENSITIVE_EVIDENCE');
      if((key==='requestText'||key==='responseText')&&typeof child==='string'){const body=parseApiJson(child);rejectSensitiveEvidence(body);visit(body,depth+1);}
      else visit(child,depth+1);
    }
  }
  visit(input,0);
}
export async function conformanceRecord(input: unknown): Promise<OutcomeRecord> {
  const value=typeof input==='string'?parseJson(input):detach(input);
  guardConformanceEvidence(value);
  return requireRecord(value,'conformance source').schemaVersion==='aftercheck.outcome-package.v1'?(await replayOutcomePackage(value)).record:parseOutcomeRecord(value);
}
export async function inferConformanceProfile(input: unknown): Promise<string> {
  const record=await conformanceRecord(input);
  const revision=record.preflightState?.profileRevision??record.executionEvidence?.profileRevision;
  if(revision)return revision;
  if(record.operation.intent.chainId===31337)return LOCAL_CONFORMANCE_REVISION;
  const view=record.quote?inspectQuote(record.quote):null;
  const d=QUALIFIED_OUTCOME_DEPLOYMENTS.find(d=>d.environment==='PUBLIC_TESTNET'&&d.chainId===record.operation.intent.chainId&&d.router===record.operation.policy.router&&view?.supported&&d.pool===view.pool&&d.fee===view.fee&&d.tokenIn===view.tokenIn&&d.tokenOut===view.tokenOut);
  if(!d?.profileRevision)throw new TypeError('CONFORMANCE_PROFILE_SELECTION_REQUIRED');
  return d.profileRevision;
}
function parseAttempts(input: readonly TradingAttempt[]): TradingAttempt[] {
  if(!Array.isArray(input)||input.length>25)throw new TypeError('CONFORMANCE_ATTEMPT_LIMIT');
  return input.map((raw,index)=>{
    const r=requireRecord(raw,'transport attempt');exactFields(r,['attempt','endpoint','startedAt','finishedAt','status'],['httpStatus','error']);
    if(r.attempt!==index+1||!['/quote','/check_approval','/swap'].includes(r.endpoint as string)||!['SUCCEEDED','FAILED'].includes(r.status as string))throw new TypeError('CONFORMANCE_INVALID_ATTEMPT');
    timestamp(r.startedAt);timestamp(r.finishedAt);
    if((r.finishedAt as number)<(r.startedAt as number))throw new TypeError('CONFORMANCE_ATTEMPT_TIME_CONFLICT');
    if(r.httpStatus!==undefined&&(!Number.isSafeInteger(r.httpStatus)||(r.httpStatus as number)<100||(r.httpStatus as number)>599))throw new TypeError('CONFORMANCE_INVALID_HTTP_STATUS');
    if(r.status==='SUCCEEDED'&&(r.error!==undefined||(r.httpStatus!==undefined&&((r.httpStatus as number)<200||(r.httpStatus as number)>299))))throw new TypeError('CONFORMANCE_ATTEMPT_STATUS_CONFLICT');
    if(r.error!==undefined&&(typeof r.error!=='string'||!/^[A-Z_]{1,80}$/.test(r.error)))throw new TypeError('CONFORMANCE_INVALID_ERROR_CODE');
    return r as unknown as TradingAttempt;
  });
}
export async function observeOutcome(input: unknown, options: ObserveOptions): Promise<ConformanceObservation> {
  const snapshot=typeof input==='string'?parseJson(input):detach(input),o=detach(options);
  // Options are also strict: imported credential fields cannot become hidden transport configuration.
  exactFields(requireRecord(o,'observation options'),['id','provenance','evaluatedAt','maxAgeSeconds'],['sourceSha','attempts','errors','apiContext','remoteDiagnostics','supersededBy']);
  const record=await conformanceRecord(snapshot),id=identifier(o.id);
  if(!['RETAINED_TRADING_API','FRESH_TRADING_API','CONTROLLED_EVM','SYNTHETIC_FIXTURE'].includes(o.provenance))throw new TypeError('CONFORMANCE_INVALID_PROVENANCE');
  timestamp(o.evaluatedAt);
  if(!Number.isSafeInteger(o.maxAgeSeconds)||o.maxAgeSeconds<1||o.maxAgeSeconds>3600)throw new TypeError('CONFORMANCE_INVALID_FRESHNESS_LIMIT');
  if(o.sourceSha!==undefined&&o.sourceSha!==null&&!/^[0-9a-f]{40}$/.test(o.sourceSha))throw new TypeError('CONFORMANCE_INVALID_SOURCE_SHA');
  if(o.provenance==='CONTROLLED_EVM'&&(record.operation.intent.chainId!==31337||(record.quote&&record.quote.source!=='LOCAL_EVM_SIMULATION')))throw new TypeError('CONFORMANCE_PROVENANCE_CONFLICT');
  if(['RETAINED_TRADING_API','FRESH_TRADING_API'].includes(o.provenance)&&(record.operation.intent.chainId!==11155111||(record.quote&&record.quote.source!=='UNISWAP_TRADING_API')))throw new TypeError('CONFORMANCE_PROVENANCE_CONFLICT');
  if(record.quote?.source==='SYNTHETIC_FIXTURE'&&o.provenance!=='SYNTHETIC_FIXTURE')throw new TypeError('CONFORMANCE_PROVENANCE_CONFLICT');
  const attempts=parseAttempts(o.attempts??[]),errors=o.errors??[];
  if(!Array.isArray(errors)||errors.length>64||errors.some(e=>typeof e!=='string'||!/^[A-Z_]{1,80}$/.test(e)))throw new TypeError('CONFORMANCE_INVALID_ERROR_CODE');
  let apiContext:ApiContext|null=o.apiContext===undefined?(record.quote?.source==='UNISWAP_TRADING_API'?{origin:CONFORMANCE_API_ORIGIN,requestedRouterVersion:record.quote.routerVersion,provenance:'F1_VERSION_RECORD'}:null):o.apiContext;
  if(apiContext!==null){
    exactFields(requireRecord(apiContext,'API context'),['origin','requestedRouterVersion','provenance']);
    if(apiContext.origin!==CONFORMANCE_API_ORIGIN||typeof apiContext.requestedRouterVersion!=='string'||!/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(apiContext.requestedRouterVersion)||!['F1_VERSION_RECORD','TRANSPORT_CAPTURE'].includes(apiContext.provenance))throw new TypeError('CONFORMANCE_INVALID_API_CONTEXT');
  }
  if(o.provenance==='FRESH_TRADING_API'&&(attempts.length===0||apiContext?.provenance!=='TRANSPORT_CAPTURE'))throw new TypeError('CONFORMANCE_FRESH_PROVENANCE_REQUIRED');
  const remoteDiagnostics:RemoteDiagnostic[]=[...(o.remoteDiagnostics??[])];
  if(remoteDiagnostics.length>25)throw new TypeError('CONFORMANCE_REMOTE_DIAGNOSTIC_LIMIT');
  const used=new Set<number>();
  for(const raw of remoteDiagnostics){
    const r=requireRecord(raw,'remote diagnostic');exactFields(r,['attempt','endpoint','httpStatus','code']);
    const a=attempts[(r.attempt as number)-1];
    if(!a||used.has(a.attempt)||a.status!=='FAILED'||r.endpoint!==a.endpoint||r.httpStatus!==a.httpStatus||!['NoRouteFoundError','UnsupportedChainError','UnsupportedTokenError','UpstreamTimeoutError','QuoteAmountTooLowError','UniswapXNotSupportedOnChainError','ResourceNotFound'].includes(r.code as string))throw new TypeError('CONFORMANCE_REMOTE_DIAGNOSTIC_CONFLICT');
    used.add(a.attempt);
  }
  const payload:Omit<ConformanceObservation,'digest'>={schemaVersion:'aftercheck.conformance-observation.v1',id,provenance:o.provenance,sourceSha:o.sourceSha??null,sourceType:requireRecord(snapshot,'source').schemaVersion==='aftercheck.outcome-package.v1'?'OUTCOME_PACKAGE':'OUTCOME_RECORD',sourceDigest:await conformanceDigest('source',snapshot),input:snapshot,evaluatedAt:o.evaluatedAt,maxAgeSeconds:o.maxAgeSeconds,attempts,errors:[...errors],apiContext,remoteDiagnostics,supersededBy:o.supersededBy===undefined||o.supersededBy===null?null:hash32(o.supersededBy)};
  return immutable({...payload,digest:await conformanceDigest('observation',payload)});
}
export async function parseConformanceObservation(input: unknown): Promise<ObservedRecord> {
  const p=requireRecord(typeof input==='string'?parseJson(input):detach(input),'conformance observation');
  exactFields(p,['schemaVersion','id','provenance','sourceSha','sourceType','sourceDigest','input','evaluatedAt','maxAgeSeconds','attempts','errors','apiContext','remoteDiagnostics','supersededBy','digest']);
  if(p.schemaVersion!=='aftercheck.conformance-observation.v1')throw new TypeError('CONFORMANCE_UNSUPPORTED_OBSERVATION');
  const regenerated=await observeOutcome(p.input,{id:p.id,provenance:p.provenance,evaluatedAt:p.evaluatedAt,maxAgeSeconds:p.maxAgeSeconds,sourceSha:p.sourceSha,attempts:p.attempts,errors:p.errors,apiContext:p.apiContext,remoteDiagnostics:p.remoteDiagnostics,supersededBy:p.supersededBy} as ObserveOptions);
  if(canonicalJson(p)!==canonicalJson(regenerated))throw new TypeError('CONFORMANCE_OBSERVATION_DIGEST_MISMATCH');
  return {observation:regenerated,record:await conformanceRecord(regenerated.input)};
}
