/** Pure F2 diagnosis. All admitted calldata and financial reports come from F1. */
import {canonicalJson} from './json-codec.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {digestBytes, immutable, type Finding} from './outcome-contracts.ts';
import {evaluateRecord, type OutcomeRecord} from './outcome-package.ts';
import {inspectQuote, preparationSimulationRequested} from './outcome-quote.ts';
import {decodeOutcomeRouter} from './outcome-router.ts';
import {QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';
import {preflightStateRequests} from './outcome-preflight-state.ts';
import {proxyAddressResult} from './outcome-token-boundary.ts';
import {quantity} from './evidence-core.ts';
import type {QualifiedDeployment} from './outcome-reconcile.ts';
import {parseConformanceBaseline, conformanceDigest} from './conformance-baseline.ts';
import {parseConformanceObservation} from './conformance-observation.ts';
import {CONFORMANCE_EVALUATOR, LOCAL_CONFORMANCE_REVISION, type ConformanceBaseline, type ConformanceObservation, type ConformanceFinding, type ConformanceReport, type TransportStatus, type AcquisitionStatus} from './conformance-contracts.ts';

const LIMITATIONS=[
  'Compatibility is scoped to the retained observation, selected release registry, exact profile and captured context. It is not a general Uniswap health score.',
  'Transport records, local timestamps and provenance labels are producer claims. Digests detect retained-content changes, not source authentication, owner consent or independent chronology.',
  'Historical F1 preflight uses its original evaluation time. Outcome reconciliation uses the separately retained execution observations. F2 freshness never revises either historical report.',
  'A previous compatible observation never admits a later operation. New F1 preparation, runtime/prerequisite checks and current advisory assessment are always required.',
  'An unsupported route or command is a local profile limitation, not by itself a Uniswap defect. No automatic migration, registry amendment, signing, approval, broadcast or retry occurs.',
  'Receipt and RPC observations retain their declared coverage and finality. No transaction-boundary account state or independent consensus proof is inferred.',
  'Transport failures without a retained structured error code do not establish an upstream root cause. Reusable credentials and spending signatures are excluded.'
];
const semanticIds=new Set(['intentChain','intentAccount','intentRecipient','intentTokens','quoteChain','quoteAccount','quoteRecipient','quoteTokens','quoteInput','pool','preparedChain','preparedSender','preparedTarget','nativeValue','quotePreparedCorrespondence','quoteMetadata','preparedTokens','preparedRecipient','preparedPoolFee','senderCode','routerRuntime','factoryRuntime','permit2Runtime','tokenInRuntime','tokenOutRuntime','poolRuntime','tokenImplementation','tokenDecimals','stateIntegrity','deployment','routerSemantics','quoteConformance','environment','preparationSource']);
const identityIds=new Set(['intentChain','intentAccount','intentRecipient','intentTokens','quoteChain','quoteAccount','quoteRecipient','quoteTokens','quoteInput','preparedChain','preparedSender','preparedTarget','nativeValue','quotePreparedCorrespondence','preparedTokens','preparedRecipient','quoteMetadata']);
const code=(text:string)=>text.replace(/([a-z0-9])([A-Z])/g,'$1_$2').replace(/[^a-zA-Z0-9]+/g,'_').toUpperCase();
const safeBody=(text:string|undefined):Record<string,unknown>|null=>{
  if(text===undefined)return null;
  const parsed=parseApiJson(text);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null;
};
const object=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
const stringValue=(value:unknown):string|null=>typeof value==='string'?value:typeof value==='number'&&Number.isFinite(value)?String(value):null;
const revision=(d:QualifiedDeployment)=>d.profileRevision??LOCAL_CONFORMANCE_REVISION;
function transportStatus(status:number|undefined,error:string|undefined):TransportStatus{
  if(status===401)return'AUTH_ERROR';if(status===403)return'FORBIDDEN';if(status===429)return'RATE_LIMITED';
  if(status===504||error?.includes('TIMEOUT'))return'TIMEOUT';
  if(error&&/INVALID_(JSON|CONTENT_TYPE|ENVELOPE)|EMPTY_RESPONSE|RESPONSE_TOO_LARGE/.test(error))return'INVALID_RESPONSE';
  return'UNAVAILABLE';
}
function marketProjection(r:OutcomeRecord):Record<string,string|null>{
  const view=r.quote?inspectQuote(r.quote):null,body=safeBody(r.quote?.responseText),q=object(body?.quote);
  const swap=safeBody(r.prepared?.acquisition?.responseText),tx=object(swap?.swap);
  const d=r.prepared?decodeOutcomeRouter(r.prepared.transaction.data,r.prepared.transaction.from,{allowApiMetadata:r.operation.intent.chainId===11155111}):null;
  return {quotedOutputRaw:view?.amountOutRaw??null,quoteRequestId:stringValue(body?.requestId),quoteId:stringValue(q?.quoteId),gasEstimateWei:stringValue(q?.gasFee),gasUseEstimate:stringValue(q?.gasUseEstimate),preparedGasLimit:stringValue(tx?.gasLimit),preparedMaxFeePerGasWei:stringValue(tx?.maxFeePerGas),deadline:d?.action?.deadline??null,pool:view?.pool??null,fee:view?.fee===undefined||view?.fee===null?null:String(view.fee)};
}
async function invariantProjection(r:OutcomeRecord,o:ConformanceObservation):Promise<Record<string,string|null>>{
  const decoded=r.prepared?decodeOutcomeRouter(r.prepared.transaction.data,r.prepared.transaction.from,{allowApiMetadata:r.operation.intent.chainId===11155111}):null;
  const result:Record<string,string|null>={requestedRouterVersion:o.apiContext?.requestedRouterVersion??null,preparedTarget:r.prepared?.transaction.to??null,preparedChain:r.prepared?String(r.prepared.transaction.chainId):null,decoderSupported:decoded===null?null:String(decoded.supported),decoderReason:decoded?.reason??null,metadataFormat:decoded?.apiMetadata?.format??null};
  for(const row of r.preflightState?.state??[]){
    if(row.key.endsWith('.code')&&row.result!==undefined)result[`runtime.${row.key}`]=await digestBytes(Uint8Array.from(row.result.slice(2).match(/../g)??[],h=>parseInt(h,16)));
    else if(['token.proxy.slot','token.proxy.implementation'].includes(row.key))result[`proxy.${row.key}`]=row.result?.toLowerCase()??null;
  }
  return result;
}
interface DriftResult {conflict:boolean;changed:boolean;}
/** Detailed diagnostic projection only. F1's state assessment remains authoritative. */
async function runtimeDifferences(record:OutcomeRecord,d:QualifiedDeployment,add:(f:ConformanceFinding)=>void):Promise<DriftResult>{
  const s=record.preflightState;if(!s)return{conflict:false,changed:false};
  let conflict=false,changed=false;
  const emit=(f:Partial<ConformanceFinding>&Pick<ConformanceFinding,'code'|'invariant'|'expected'|'actual'|'message'>)=>add({scope:'SEMANTIC',severity:'ERROR',evidenceRefs:[`source.record.preflightState:${f.invariant}`],action:'Retain the observation, stop relying on this dependency, and review or reacquire exact hash-bound state before a new operation.',requalificationRequired:true,freshOperationVerificationRequired:true,...f});
  const expected=preflightStateRequests(record.operation,d),keys=new Set<string>();
  const blockHash=typeof s.block.hash==='string'?s.block.hash:null;
  if(s.chainId!==d.chainId||blockHash===null||(s.canonicalBlockHash!==null&&s.canonicalBlockHash!==blockHash)||s.errors.some(e=>e.code==='CHAIN_ID_CONFLICT')||(d.profileRevision!==undefined&&s.profileRevision!==d.profileRevision)){
    emit({code:'STATE_CONTEXT_CONFLICT',invariant:'preflightState.context',expected:'Matching chain, stored profile, canonical block and complete collection',actual:'Missing or conflicting state context',message:'The retained state context cannot establish current profile identity.',requalificationRequired:false});
    return{conflict:true,changed:false};
  }
  if(s.canonicalBlockHash===null||s.errors.length){
    emit({code:'STATE_CONTEXT_INCOMPLETE',invariant:'preflightState.context',expected:'Complete hash-bound canonical state context',actual:'Canonicality or collection observation unavailable',message:'Missing observations do not establish a dependency change.',severity:'WARNING',requalificationRequired:false});
    return{conflict:false,changed:false};
  }
  for(const row of s.state){
    const req=expected.find(r=>r.key===row.key);
    if(keys.has(row.key)||!req||row.method!==req.method||canonicalJson(row.params)!==canonicalJson([req.prefix,...(req.extraParams??[]),{blockHash,requireCanonical:true}])){
      conflict=true;emit({code:'STATE_REQUEST_IDENTITY_CONFLICT',invariant:row.key,expected:'One exact profile-derived method and hash-bound parameter tuple',actual:'Duplicate, unrecognized or mismatched retained request',message:'The source row cannot be attributed to the expected dependency.',requalificationRequired:false});
    }
    keys.add(row.key);
  }
  // Do not turn malformed/misattributed observations into evidence of code drift.
  if(conflict)return{conflict:true,changed:false};
  const pins:Record<string,string>=Object.fromEntries(Object.entries(d.runtimeHashes).map(([k,v])=>[`${k}.code`,v]));
  if(d.tokenInProxy){pins['token.implementation.code']=d.tokenInProxy.implementationRuntimeHash;pins['token.signatureChecker.code']=d.tokenInProxy.signatureCheckerRuntimeHash;}
  for(const[key,pin]of Object.entries(pins)){
    const row=s.state.find(r=>r.key===key);if(row?.result===undefined)continue;
    const hash=await digestBytes(Uint8Array.from(row.result.slice(2).match(/../g)??[],h=>parseInt(h,16)));
    if(hash!==pin){changed=true;emit({code:'RUNTIME_IDENTITY_CHANGED',invariant:key,expected:pin,actual:hash,message:'Actual retained runtime bytes differ from the release-reviewed full runtime hash.'});}
  }
  if(d.tokenInProxy)for(const key of ['token.proxy.slot','token.proxy.implementation']){
    const value=s.state.find(r=>r.key===key)?.result;if(value===undefined)continue;
    try{const actual=proxyAddressResult(value);if(actual!==d.tokenInProxy.implementation){changed=true;emit({code:'PROXY_IMPLEMENTATION_CHANGED',invariant:key,expected:d.tokenInProxy.implementation,actual,message:'The retained proxy implementation differs from the separately reviewed implementation.'});}}
    catch{conflict=true;emit({code:'PROXY_IDENTITY_ENCODING_INVALID',invariant:key,expected:'Canonical padded address result',actual:'Malformed retained result',message:'Proxy identity is not established by malformed ABI evidence.',requalificationRequired:false});}
  }
  return{conflict,changed};
}

export async function compareConformance(baselineInput:unknown,observationInput:unknown,previousObservationInput:unknown|null=null):Promise<ConformanceReport>{
  const baseline=await parseConformanceBaseline(baselineInput);
  const {observation:o,record}=await parseConformanceObservation(observationInput);
  const previous=previousObservationInput===null?null:await parseConformanceObservation(previousObservationInput);
  const f1=await evaluateRecord(record),findings:ConformanceFinding[]=[];
  const add=(finding:ConformanceFinding)=>findings.push(finding);
  const note=(code:string,invariant:string,scope:ConformanceFinding['scope'],severity:ConformanceFinding['severity'],expected:string|null,actual:string|null,message:string,action:string,refs:string[],requalificationRequired=false)=>add({code,invariant,scope,severity,expected,actual,message,action,evidenceRefs:refs,requalificationRequired,freshOperationVerificationRequired:true});
  let transport:ConformanceReport['transport']={status:record.quote?'OK':'NOT_OBSERVED',attempts:o.attempts.length,basis:o.attempts.length?'ATTEMPT_RECORDS':record.quote?'RETAINED_RESPONSE':'NO_TRANSPORT'};
  let transportConflict=false;
  for(const a of o.attempts){
    if(a.status==='FAILED'){
      const status=transportStatus(a.httpStatus,a.error);
      if(transport.status==='OK'||transport.status==='NOT_OBSERVED')transport.status=status;
      note(`TRANSPORT_${status}`,`api${a.endpoint}`, 'TRANSPORT','WARNING','A bounded successful response',a.httpStatus===undefined?(a.error??'No HTTP response'):String(a.httpStatus),`The ${a.endpoint} attempt did not produce a successful usable response. This alone does not establish semantic incompatibility.`,status==='AUTH_ERROR'?'Check the locally configured credential and its access scope; do not include it in evidence.':status==='RATE_LIMITED'?'Wait for a separately authorized later observation; do not automatically retry.':'Inspect the retained status and authorized request scope before a separate probe.',[`observation.attempts[${a.attempt-1}]`]);
      if(a.httpStatus===404||a.httpStatus===422)note('UPSTREAM_CAUSE_NOT_ESTABLISHED',`api${a.endpoint}.error`,'ACQUISITION','WARNING','A retained specific structured error code',String(a.httpStatus),'HTTP status alone does not identify a missing route or a simulation root cause.','Use a bounded sanitized source error code when available; retain the broader classification otherwise.',[`observation.attempts[${a.attempt-1}]`]);
    }
    if(a.startedAt>o.evaluatedAt||a.finishedAt>o.evaluatedAt){transportConflict=true;note('ATTEMPT_TIME_CONFLICT','transport.chronology','FRESHNESS','ERROR','Attempts at or before captured comparison time',String(a.finishedAt),'Transport timestamps conflict with the captured comparison context.','Reacquire coherent observations; do not advance historical timestamps.',[`observation.attempts[${a.attempt-1}]`]);}
  }
  if(o.attempts.length&&record.quote){
    const quoteAttempt=o.attempts.find(a=>a.endpoint==='/quote'&&a.status==='SUCCEEDED'&&a.finishedAt===record.quote!.acquiredAt);
    const swapAttempt=!record.prepared?.acquisition||o.attempts.some(a=>a.endpoint==='/swap'&&a.status==='SUCCEEDED'&&a.finishedAt<=record.prepared!.preparedAt&&a.startedAt>=record.quote!.acquiredAt);
    if(!quoteAttempt||!swapAttempt){transportConflict=true;note('ACQUISITION_ATTEMPT_CONFLICT','transport.sourceBinding','SEMANTIC','ERROR','Successful quote/preparation attempts matching retained acquisition times','Missing or conflicting attempt relationship','A different attempt cannot make an old or unrelated retained acquisition fresh.','Keep the original capture and obtain coherent request provenance for a new observation.',['source.record.quote.acquiredAt','source.record.prepared.preparedAt','observation.attempts']);}
  }
  const view=record.quote?inspectQuote(record.quote):null;
  const route=QUALIFIED_OUTCOME_DEPLOYMENTS.find(d=>view?.supported&&d.chainId===view.chainId&&d.router===record.operation.policy.router&&d.pool===view.pool&&d.fee===view.fee&&d.tokenIn===view.tokenIn&&d.tokenOut===view.tokenOut)??null;
  const storedRevision=record.preflightState?.profileRevision??record.executionEvidence?.profileRevision??null;
  const storedDeployment=storedRevision?QUALIFIED_OUTCOME_DEPLOYMENTS.find(d=>d.profileRevision===storedRevision)??null:null;
  const observed=storedDeployment??route;
  const observedProfileRevision=observed?revision(observed):null;
  let semantic:ConformanceReport['semantic']['status']='UNKNOWN',incompatible=false,conflict=transportConflict,unsupported=false;
  const selectedContext=record.operation.intent.chainId===baseline.deployment.chainId;
  if(!selectedContext){conflict=true;note('BASELINE_ENVIRONMENT_MISMATCH','environment.chainId','SEMANTIC','ERROR',String(baseline.deployment.chainId),String(record.operation.intent.chainId),'The observation is outside the selected baseline environment.','Select the explicitly reviewed profile for this environment; never infer public-chain evidence from a local run.',['baseline.deployment.chainId','source.record.operation.intent.chainId']);}
  if(o.apiContext&&o.apiContext.requestedRouterVersion!==baseline.api.routerVersion){incompatible=true;note('ROUTER_VERSION_CHANGED','api.requestedRouterVersion','SEMANTIC','ERROR',baseline.api.routerVersion,o.apiContext.requestedRouterVersion,'The observed requested router version differs from the reviewed decoder baseline.','Review and qualify that exact version separately. Do not silently downgrade or reinterpret the old record.',['observation.apiContext','baseline.api.routerVersion'],true);}
  if(o.apiContext&&record.quote&&o.apiContext.requestedRouterVersion!==record.quote.routerVersion){conflict=true;note('VERSION_PROVENANCE_CONFLICT','quote.routerVersion','SEMANTIC','ERROR',record.quote.routerVersion,o.apiContext.requestedRouterVersion,'Transport version provenance conflicts with the retained F1 quote version.','Resolve the capture conflict before relying on compatibility.',['observation.apiContext','source.record.quote.routerVersion']);}
  if(record.prepared&&record.prepared.transaction.to!==baseline.deployment.router){incompatible=true;note('ROUTER_DEPLOYMENT_CHANGED','prepared.transaction.to','SEMANTIC','ERROR',baseline.deployment.router,record.prepared.transaction.to,'The actual prepared target differs from the selected reviewed deployment.','Requalify the exact target and runtime in a reviewed release.',['source.record.prepared.transaction.to','baseline.deployment.router'],true);}
  if(view&&!view.supported){
    const invalid=/MALFORMED|MISMATCH|CONFLICT/.test(view.reason??'');conflict ||= invalid;unsupported ||= !invalid;
    note(view.reason??'QUOTE_UNSUPPORTED','quote.route','SEMANTIC',invalid?'ERROR':'WARNING',baseline.api.route,view.reason,'The shared F1 quote interpreter cannot establish this admitted request/route shape.','Inspect the specific source conflict or choose a newly qualified supported route; do not broaden the profile from the response.',['source.record.quote.requestText','source.record.quote.responseText'],false);
  }else if(view?.supported&&!route){unsupported=true;note('ROUTE_PROFILE_UNQUALIFIED','quote.pool','SEMANTIC','WARNING','A matching release-reviewed pool/token/fee tuple',`${view.pool}/${view.fee}`,'The actual route is outside the released qualified profiles.','Retain the unsupported route and perform a separate reviewed qualification if support is needed.',['source.record.quote.responseText','baseline.deployment'],true);}
  if(route&&storedDeployment&&revision(route)!==revision(storedDeployment)){
    conflict=true;note('STORED_PROFILE_ROUTE_CONFLICT','profileRevision','SEMANTIC','ERROR',revision(storedDeployment),revision(route),'The actual route differs from the profile explicitly stored with the original state. Later profile admission cannot repair that historical mismatch.','Preserve the historical report and collect a coherent separate observation for the correct profile.',['source.record.preflightState.profileRevision','source.record.quote.responseText']);
  }
  const decoder=record.prepared?decodeOutcomeRouter(record.prepared.transaction.data,record.prepared.transaction.from,observed?.environment==='PUBLIC_TESTNET'?{allowApiMetadata:true}:undefined):null;
  if(decoder&&!decoder.supported){unsupported=true;note('PREPARED_CALL_UNSUPPORTED','prepared.calldata','SEMANTIC','WARNING',baseline.semantics.command,decoder.reason,'The shared strict F1 decoder rejected this complete prepared action.','Inspect command flags, full ABI, path and metadata; requalification requires reviewed code and tests.',['source.record.prepared.transaction.data'],true);}
  const exactInputMismatch=decoder?.action!==null&&decoder?.action!==undefined&&decoder.action.amountInRaw!==record.operation.intent.amountInRaw;
  if(exactInputMismatch){incompatible=true;note('PREPARED_EXACT_INPUT_MISMATCH','prepared.amountInRaw','SEMANTIC','ERROR',record.operation.intent.amountInRaw,decoder!.action!.amountInRaw,'The shared F1 decode does not match the frozen exact input. This is a preparation/identity mismatch, distinct from an owner-cap-only denial.','Acquire an action for the exact unchanged intent; do not silently resize the operation.',['source.record.operation.intent.amountInRaw','source.record.prepared.transaction.data','f1.preflight.checks:preparedInput']);}
  if(route&&revision(route)!==baseline.profileRevision&&!conflict){note('SUPPORTED_ALTERNATE_PROFILE','quote.profileRevision','COMPARISON','INFO',baseline.profileRevision,revision(route),'The actual quote selected a different, independently admitted pool profile. Both identities remain unchanged.','Use the actual profile with fresh per-operation verification; a market-dependent supported route selection is not an upstream defect.',['source.record.quote.responseText','source.record.preflightState.profileRevision']);}
  const checks=f1.preflight.checks.filter(f=>semanticIds.has(f.id)||(f.id==='preparedInput'&&exactInputMismatch));
  for(const c of checks.filter(c=>c.result!=='PASS')){
    // Missing facts are not proof of an upstream incompatibility.
    if(c.result==='VIOLATION'&&identityIds.has(c.id))incompatible=true;
    if(c.id==='stateIntegrity'||c.id==='quoteMetadata')conflict=true;
    note(`F1_${code(c.id)}_${c.result}`,`f1.${c.id}`,'SEMANTIC',c.result==='VIOLATION'?'ERROR':'WARNING',c.required??null,c.observed??null,c.reason,'Resolve the exact F1 finding and evaluate a fresh separate operation before handoff.',[`f1.preflight.checks:${c.id}`]);
  }
  let drift:DriftResult={conflict:false,changed:false};
  if(observed){drift=await runtimeDifferences(record,observed,add);incompatible ||= drift.changed;conflict ||= drift.conflict;}
  const required=['quoteChain','quoteAccount','quoteRecipient','quoteTokens','quoteInput','pool','preparedChain','preparedSender','preparedTarget','nativeValue','quotePreparedCorrespondence','preparedTokens','preparedRecipient','preparedPoolFee','senderCode','routerRuntime','factoryRuntime','permit2Runtime','tokenInRuntime','tokenOutRuntime','poolRuntime',...(observed?.tokenInProxy?['tokenImplementation','tokenDecimals']:[])];
  if(decoder?.apiMetadata)required.push('quoteMetadata');
  const complete=record.quote!==null&&record.prepared!==null&&view?.supported===true&&decoder?.supported===true&&observed!==null&&required.every(id=>checks.some(c=>c.id===id&&c.result==='PASS'));
  semantic=incompatible?'INCOMPATIBLE':conflict?'UNKNOWN':unsupported?'UNSUPPORTED':complete?'COMPATIBLE':'UNKNOWN';
  if(!record.preflightState)note('RUNTIME_OBSERVATION_UNAVAILABLE','runtime.identity','SEMANTIC','WARNING','Coherent current per-operation runtime/proxy observations',null,'The release baseline describes qualification, but this record lacks a runtime observation.','Obtain separately authorized hash-bound runtime evidence for any stronger current compatibility claim.',['source.record.preflightState']);

  let acquisitionStatus:AcquisitionStatus=record.prepared?'PREPARED_ACTION_OBSERVED':record.quote?'PREPARATION_REQUIRED':'UNAVAILABLE';
  const simulationRequested=record.prepared?preparationSimulationRequested(record.prepared):null;
  const remoteNoRoute=o.remoteDiagnostics.some(d=>d.endpoint==='/quote'&&d.httpStatus===404&&d.code==='NoRouteFoundError');
  if(!record.quote&&remoteNoRoute)acquisitionStatus='NO_ROUTE';
  else if(!record.quote&&transport.status==='INVALID_RESPONSE')acquisitionStatus='INVALID_RESPONSE';
  else if(view?.reason==='OUTCOME_QUOTE_SIMULATION_FAILED')acquisitionStatus='SIMULATION_REJECTED';
  else if(view&&!view.supported&&/MALFORMED|MISMATCH|CONFLICT/.test(view.reason??''))acquisitionStatus='INVALID_RESPONSE';
  else if(record.quote&&!record.prepared&&o.attempts.some(a=>a.endpoint==='/swap'&&a.httpStatus===422))acquisitionStatus='BUILD_OR_SIMULATION_REJECTED';
  else if(record.quote&&!record.prepared&&!view?.supported)acquisitionStatus='QUOTE_OBSERVED';
  const approvalBody=record.quote?.approval?safeBody(record.quote.approval.responseText):null;
  if(view?.approvalPrerequisite||approvalBody?.approval!=null||approvalBody?.cancel!=null){acquisitionStatus='APPROVAL_REQUIRED';note('EXTERNAL_APPROVAL_PREREQUISITE','approval','ACQUISITION','WARNING','Separately established existing prerequisites','API proposed a permit/approval/reset dependency','A proposed approval or permit is not an observed external approval.','Resolve approval prerequisites externally under separate authority, then acquire and verify a fresh action.',['source.record.quote.responseText','source.record.quote.approval']);}
  if(simulationRequested===false){acquisitionStatus='PREPARATION_REQUIRED';note('UNSIGNED_PREPARATION_ONLY','preparation.simulation','ACQUISITION','WARNING','Normal simulated preparation for a cooperative handoff','simulateTransaction=false','Unsigned preparation provides inspectable calldata without establishing operational readiness.','After external prerequisites are satisfied, obtain a separately authorized normal simulated preparation.',['source.record.prepared.acquisition.requestText']);}
  const acquisition:ConformanceReport['acquisition']={status:acquisitionStatus,mode:record.prepared?.acquisition?'SEPARATE_SWAP':record.prepared?'QUOTE_EMBEDDED':record.quote?'QUOTE_ONLY':'NOT_OBSERVED',simulationRequested};
  for(const remote of o.remoteDiagnostics)note(`REMOTE_${code(remote.code)}`,`api${remote.endpoint}.errorCode`,'ACQUISITION','WARNING','A successful source response',remote.code,'A bounded allowlisted structured provider error code was retained; arbitrary error detail was excluded.','Use this scoped source diagnosis to resolve prerequisites or request a new authorized observation.',[`observation.remoteDiagnostics:${remote.attempt}`]);

  const body=safeBody(record.quote?.responseText),embedded=object(body?.swapTransaction);
  if(embedded&&typeof embedded.data==='string'&&typeof embedded.from==='string'&&record.prepared?.acquisition){
    const embeddedDecoded=decodeOutcomeRouter(embedded.data,embedded.from,{allowApiMetadata:observed?.environment==='PUBLIC_TESTNET'});
    if(!embeddedDecoded.supported&&decoder?.supported)note('QUOTE_EMBEDDED_ACTION_UNSUPPORTED','quote.swapTransaction','ACQUISITION','INFO','Supported separately prepared action',embeddedDecoded.reason,'The quote-embedded transaction is outside this profile; the separately acquired prepared transaction is interpreted on its own complete bytes.','Preserve both source forms and evaluate the exact preparation actually selected.',['source.record.quote.responseText','source.record.prepared.acquisition.responseText']);
  }
  const request=safeBody(record.prepared?.acquisition?.requestText);
  if(request?.deadline!==undefined&&decoder?.action){
    const requested=stringValue(request.deadline);
    if(requested!==null&&/^[0-9]+$/.test(requested)&&requested!==decoder.action.deadline)note('RETURNED_DEADLINE_DIFFERS','prepared.deadline','ACQUISITION','WARNING',requested,decoder.action.deadline,'The actual decoded deadline differs from the requested deadline. The original owner-validity check is preserved separately.','Check actual calldata against the frozen owner expiry for each preparation; do not rewrite calldata or extend policy.',['source.record.prepared.acquisition.requestText','source.record.prepared.transaction.data','f1.preflight.checks:deadline']);
  }
  for(const c of f1.preflight.checks.filter(c=>!semanticIds.has(c.id)&&c.result!=='PASS')){
    if(c.id==='preparedInput'&&exactInputMismatch)continue;
    const scope:ConformanceFinding['scope']=['externalPermit','allowance','preparationSimulation','preparationSource'].includes(c.id)?'ACQUISITION':'POLICY';
    note(`F1_${code(c.id)}_${c.result}`,`f1.${c.id}`,scope,c.result==='VIOLATION'?'ERROR':'WARNING',c.required??null,c.observed??null,c.reason,'Keep the frozen requirement and original assessment; create a separately valid preparation or wait.',[`f1.preflight.checks:${c.id}`]);
  }
  const q=object(body?.quote),estimated=stringValue(q?.gasFee),receipt=record.executionEvidence?.receipt;
  const outcomeAvailableAtComparison=record.executionEvidence!==null&&record.executionEvidence.acquiredAt<=o.evaluatedAt&&record.registrations.every(r=>r.registeredAt<=o.evaluatedAt);
  if(estimated!==null&&/^(0|[1-9][0-9]{0,77})$/.test(estimated)&&receipt&&outcomeAvailableAtComparison&&f1.outcome.binding==='MATCH'&&f1.outcome.coverage!=='CONFLICTED'){
    try{
      const actual=quantity(receipt.gasUsed)*quantity(receipt.effectiveGasPrice),delta=actual-BigInt(estimated);
      note('GAS_ESTIMATE_ACTUAL_DIFFERENCE','gas.costWei','OUTCOME','INFO',estimated,actual.toString(),`Retained quote gas estimate and actual receipt gasUsed × effectiveGasPrice differ by ${delta.toString()} wei. This is informational; no absent owner gas cap is invented.`,'Use exact receipt cost for this included transaction and retain estimate provenance; investigate economically material differences without assuming an upstream defect.',['source.record.quote.responseText:quote.gasFee','source.record.executionEvidence.receipt.gasUsed','source.record.executionEvidence.receipt.effectiveGasPrice']);
    }catch{note('ACTUAL_GAS_UNAVAILABLE','gas.costWei','OUTCOME','WARNING','Complete valid receipt gas quantities',null,'Actual gas comparison could not be established.','Retain the estimate as an estimate; do not infer actual cost from it.',['source.record.executionEvidence.receipt']);}
  }
  if(outcomeAvailableAtComparison)note('OUTCOME_FINALITY_PRESERVED','outcome.observationFinality','OUTCOME','INFO','Original retained finality observation',f1.outcome.observationFinality,'The financial result and its original finality observation remain separate.','Obtain a separately authorized newer observation if finality is needed; never relabel the old package.',['f1.outcome.observationFinality','source.record.executionEvidence']);
  else if(record.executionEvidence)note('OUTCOME_AFTER_COMPARISON_CONTEXT','outcome.acquiredAt','OUTCOME','WARNING','Outcome collected at or before the comparison context',String(record.executionEvidence.acquiredAt),'The retained outcome was collected later than this requested comparison context. Its original F1 report is preserved, but no gas/finality observation is attributed to the earlier time.','Choose an explicit comparison time that includes the actual source collection.',['source.record.executionEvidence.acquiredAt','observation.evaluatedAt']);

  const times=[record.quote?.acquiredAt,record.quote?.approval?.acquiredAt,record.prepared?.preparedAt,record.preflightState?.acquiredAt,record.executionEvidence?.acquiredAt,...record.registrations.map(r=>r.registeredAt)].filter((x):x is number=>x!==undefined);
  const observedAt=times.length?Math.min(...times):o.attempts.length?Math.min(...o.attempts.map(a=>a.startedAt)):null;
  const ageSeconds=observedAt===null||observedAt>o.evaluatedAt?null:o.evaluatedAt-observedAt;
  let freshness:ConformanceReport['freshness']['status']=ageSeconds===null||transportConflict?'UNKNOWN':ageSeconds>o.maxAgeSeconds?'STALE':'FRESH';
  if(o.supersededBy!==null)freshness='SUPERSEDED';
  if(freshness!=='FRESH')note(`OBSERVATION_${freshness}`,'observation.freshness','FRESHNESS','WARNING',`Age <= ${o.maxAgeSeconds} seconds; coherent, unsuperseded timestamps`,ageSeconds===null?null:String(ageSeconds),freshness==='SUPERSEDED'?'This observation is explicitly superseded. Its historical findings remain unchanged.':freshness==='STALE'?'The observation is older than its captured comparison window. Historical compatibility is not current admission.':'The observation time is missing or conflicts with comparison/transport chronology.','Use a new explicitly authorized observation for monitoring and current F1 evidence for any later operation.',['observation.evaluatedAt','source.record.quote.acquiredAt','observation.supersededBy']);
  if(times.some(t=>t>o.evaluatedAt)){freshness='UNKNOWN';semantic=semantic==='INCOMPATIBLE'?semantic:'UNKNOWN';conflict=true;note('OBSERVATION_TIME_CONFLICT','observation.chronology','FRESHNESS','ERROR','All source acquisitions at or before comparison time',String(Math.max(...times)),'At least one retained acquisition occurs after the comparison context.','Keep captured chronology honest and compare at an explicit coherent time.',['observation.evaluatedAt','source.record']);}
  if(semantic==='COMPATIBLE')note('PROFILE_COMPATIBLE_AT_CAPTURE','profile.semantics','SEMANTIC','INFO',observedProfileRevision,observedProfileRevision,'The shared F1 interpreter and retained identity checks establish the admitted semantics in this captured context.','Use this for diagnostics only. A later operation needs its own current F1 checks.',['f1.preflight','source.record.prepared','source.record.preflightState']);
  const changedFields:string[]=[];
  let delta:ConformanceReport['comparison']['status']=semantic==='INCOMPATIBLE'?'OBSERVED_CHANGE':semantic==='COMPATIBLE'?observedProfileRevision===baseline.profileRevision?'UNCHANGED':'EXPECTED_VARIATION':'NOT_COMPARABLE';
  if(previous){
    const prior=previous.record,priorView=prior.quote?inspectQuote(prior.quote):null;
    const comparable=prior.operation.intent.chainId===record.operation.intent.chainId&&prior.operation.intent.account===record.operation.intent.account&&prior.operation.intent.tokenIn===record.operation.intent.tokenIn&&prior.operation.intent.tokenOut===record.operation.intent.tokenOut&&prior.operation.intent.amountInRaw===record.operation.intent.amountInRaw&&priorView?.supported===true&&view?.supported===true;
    if(!comparable)delta='NOT_COMPARABLE';
    else{
      // Recompute the previous assessment as well. A recovered dependency or a
      // changed source-context invariant must never be reported as unchanged.
      const previousReport=await compareConformance(baseline,previous.observation);
      const oldInvariants=await invariantProjection(prior,previous.observation),newInvariants=await invariantProjection(record,o);
      let semanticChange=previousReport.semantic.status!==semantic;
      if(semanticChange){changedFields.push('semanticStatus');note('SEMANTIC_ASSESSMENT_CHANGED','comparison.semanticStatus','COMPARISON','INFO',previousReport.semantic.status,semantic,'The independently recomputed semantic assessment changed between observations. This can record recovery, lost coverage or incompatibility; it does not by itself identify an upstream root cause.','Inspect the specific invariant findings in both retained observations before relying on a new operation.',['previous.report.semantic.status','report.semantic.status']);}
      const bothCompatible=semantic==='COMPATIBLE'&&previousReport.semantic.status==='COMPATIBLE';
      for(const field of [...new Set([...Object.keys(oldInvariants),...Object.keys(newInvariants)])].sort()){
        const before=oldInvariants[field]??null,after=newInvariants[field]??null;
        if(before===after)continue;
        // Different reviewed pool programs belong to the separately admitted
        // profile selection; changes to other runtime identities are material.
        const admittedPoolVariation=field==='runtime.pool.code'&&bothCompatible&&previousReport.observedProfileRevision!==observedProfileRevision;
        semanticChange ||= !admittedPoolVariation;
        changedFields.push(field);note(admittedPoolVariation?'SUPPORTED_POOL_RUNTIME_VARIATION':'INVARIANT_OBSERVATION_CHANGED',`comparison.${field}`,'COMPARISON',admittedPoolVariation?'INFO':'WARNING',before,after,admittedPoolVariation?'The captured pool runtime changed with the independently admitted selected pool profile.':'An observed version, decoder or dependency-identity invariant changed between retained observations.','Retain both observations and review the exact current profile and evidence; no historical report or registry entry is amended.',[`previous.source:${field}`,`source:${field}`],!admittedPoolVariation&&semantic==='INCOMPATIBLE');
      }
      const before=marketProjection(prior),after=marketProjection(record);
      for(const field of Object.keys(before))if(before[field]!==after[field]){
        changedFields.push(field);note('OBSERVED_VALUE_CHANGED',`comparison.${field}`,'COMPARISON','INFO',before[field],after[field],'A market or preparation-dependent source value changed. This does not itself establish a compatibility regression.','Use the actual values for each independent operation and retain both source observations.',[`previous.source.record:${field}`,`source.record:${field}`]);
      }
      if(semanticChange)delta='OBSERVED_CHANGE';
      else if(!bothCompatible)delta='NOT_COMPARABLE';
      else if(changedFields.length)delta='EXPECTED_VARIATION';
    }
    if(previous.observation.digest===o.digest)note('SAME_OBSERVATION_COMPARED','comparison.identity','COMPARISON','INFO',o.digest,o.digest,'Both references identify the same retained observation.','Use a distinct captured observation to establish a time-separated change.',['observation.digest','previous.observation.digest']);
  }
  const payload:Omit<ConformanceReport,'digest'>={schemaVersion:'aftercheck.conformance-report.v1',evaluatorVersion:CONFORMANCE_EVALUATOR,baselineDigest:baseline.digest,observationDigest:o.digest,previousObservationDigest:previous?.observation.digest??null,baselineProfileRevision:baseline.profileRevision,observedProfileRevision,
    transport,acquisition,semantic:{status:semantic,decoder,checks},comparison:{status:delta,basis:previous?'PREVIOUS_OBSERVATION':'RELEASE_INVARIANTS',changedFields},
    freshness:{status:freshness,observedAt,evaluatedAt:o.evaluatedAt,maxAgeSeconds:o.maxAgeSeconds,ageSeconds,historical:o.provenance!=='FRESH_TRADING_API'},
    evidenceScope:{chainId:record.operation.intent.chainId,environment:observed?.environment??baseline.deployment.environment,provenance:o.provenance,sourceSha:o.sourceSha,sourceDigest:o.sourceDigest,endpoints:[...new Set([...o.attempts.map(a=>a.endpoint),...(record.quote?.source==='UNISWAP_TRADING_API'?['/quote']:[]),...(record.quote?.approval?['/check_approval']:[]),...(record.prepared?.acquisition?['/swap']:[])])],coverage:conflict?'CONFLICTED':semantic==='COMPATIBLE'?'COMPLETE_FOR_PROFILE':'PARTIAL',runtimeObservation:record.preflightState?'CAPTURED':'MISSING',runtimeBlockHash:typeof record.preflightState?.block.hash==='string'?record.preflightState.block.hash:null,requestCount:o.attempts.length?o.attempts.length:null},
    f1:{...f1,outcomeAcquiredAt:record.executionEvidence?.acquiredAt??null,interpretation:'UNCHANGED_CAPTURED_CONTEXT'},findings,limitations:LIMITATIONS,executionAuthority:'NONE',currentOperationAdmission:'NEVER_FROM_MONITOR'};
  return immutable({...payload,digest:await conformanceDigest('report',payload)});
}

export const compare=compareConformance;
