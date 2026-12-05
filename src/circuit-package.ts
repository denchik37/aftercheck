/** Portable Circuit provider observations. Replays selection and evidence limits,
 * never grants execution authority or derives a financial PASS from provider status. */
import {canonicalJson, parseJson} from './json-codec.ts';
import {digestBytes, immutable} from './outcome-contracts.ts';
import {requireRecord, hash32} from './values.ts';
import {parseCircuitSnapshot, MAX_CIRCUIT_PACKAGE_BYTES, type CircuitSnapshot, type CircuitEnvironment, type CircuitActionObservation, parseCircuitAction} from './circuit-contracts.ts';

export const CIRCUIT_EVALUATOR = 'aftercheck-circuit/1.0.0';
export interface CircuitEvaluationContext {evaluatedAt?:number;maxAgeSeconds?:number;actions?:readonly CircuitActionObservation[];}
export interface CircuitFinding {code:string;severity:'INFO'|'WARNING';message:string;scope:'PROVENANCE'|'AUTHORIZATION'|'IDENTITY'|'FINANCIAL'|'COVERAGE'|'FRESHNESS';}
export interface CircuitFinancialAssessment {
  decision:'UNSUPPORTED';policyVerdict:'UNKNOWN';binding:'UNAVAILABLE';support:'UNSUPPORTED';coverage:'PARTIAL';finality:'NOT_ESTABLISHED';
  coordination:'NOT_ESTABLISHED';executionAuthority:'NONE';
  fourValues:Record<'quotedOutput'|'ownerMinimum'|'effectiveEncodedMinimum'|'observedOutput',{status:'UNAVAILABLE';amountRaw:null;reasonCode:string}>;
}
export interface CircuitReport {
  schemaVersion:'aftercheck.circuit-report.v1';evaluatorVersion:typeof CIRCUIT_EVALUATOR;snapshotDigest:string;
  evaluatedAt:number;maxAgeSeconds:number;freshness:{status:'FRESH_AT_EVALUATION'|'STALE'|'UNKNOWN';ageSeconds:number|null};
  authorizationAtEvaluation:'EXPIRES_IN_FUTURE'|'EXPIRED';
  source:{provider:'CIRCUIT';apiVersion:'0.1';provenance:CircuitSnapshot['context']['provenance'];observedAt:number;sourceSha:string|null;
    observationAuthenticated:false;dataForm:'ALLOWLISTED_PROJECTION';rawResponseRetained:false};
  summary:{catalogAgents:number|null;observedSessions:number;paperSessions:number;unavailableEnvironmentSessions:number;unsupportedMoneySessions:number;
    providerActivityEntries:number|null;providerProposals:number|null;activitySessionEnvironment:CircuitEnvironment|null;activityHistoryComplete:false};
  financial:CircuitFinancialAssessment;
  sessions:{sessionId:string;agentId:string;environment:CircuitEnvironment;providerStatus:string;eligibleForPaperControl:boolean;reasonCode:string}[];
  proposals:{proposalId:string;chatId:string;providerStatus:string;policyVerdict:'UNKNOWN';decision:'UNSUPPORTED';reasonCode:string}[];
  actionResults:{kind:'start'|'stop';sessionId:string;agentId:string;providerStatus:string;observedAt:number;terminalStopObserved:boolean;actionDigest:string}[];
  activityReferences:{observationIndex:number;evidenceRef:string;contentDigest:string;identityScope:'OBSERVATION_POSITION';providerEventId:null}[];
  findings:CircuitFinding[];limitations:string[];historicalOnly:true;createsReservation:false;currentCapacityEstablished:false;executionAuthorized:false;digest:string;
}
export interface CircuitPackage {
  schemaVersion:'aftercheck.circuit-package.v1';evaluatorVersion:typeof CIRCUIT_EVALUATOR;snapshot:CircuitSnapshot;actions:CircuitActionObservation[];report:CircuitReport;
  manifest:{schemaVersion:'aftercheck.circuit-manifest.v1';hashAlgorithm:'SHA256_DOMAIN_CANONICAL_JSON';artifacts:{snapshot:string;actions:string;report:string}};digest:string;
}
const LIMITATIONS=[
  'Circuit data is a provider observation. Local timestamps and digests do not authenticate the provider, prove consent or independently establish chronology.',
  'This package retains selected fields, not the complete upstream response. Error bodies, chat text, external URLs and unrecognized fields are excluded.',
  'Amounts and USD values are provider decimal strings. Symbols and network names do not establish token contracts, chain identity, raw-unit precision or spendable capital.',
  'The partner API summaries do not establish an exact prepared action, encoded minimum, owner-policy binding or independently observed transaction effects. A successful provider status is not a financial-policy PASS.',
  'Paper activity is simulation. It does not create an onchain execution, a shared Control Tower capital lane or a reservation.',
  'Activity has no stable provider event identifier. Observation positions and content digests cannot prove that identical entries are the same event or establish a complete event history.',
  'Replay recomputes findings from retained inputs with no network. It does not reconnect an account, renew a permit, run an agent or establish current capacity.'
];
export async function circuitDigest(domain:'snapshot'|'report'|'package'|'activity'|'action'|'actions',value:unknown):Promise<string> {
  return digestBytes(new TextEncoder().encode(canonicalJson({domain:`aftercheck.circuit.${domain}.v1`,value})));
}
function validatedActions(input:readonly CircuitActionObservation[]|undefined,snapshot:CircuitSnapshot):CircuitActionObservation[] {
  if(input===undefined)return [];
  if(!Array.isArray(input)||input.length>60)throw new TypeError('CIRCUIT_ACTION_LIMIT');
  const ids=new Map<string,CircuitActionObservation>(),requests=new Set<string>([snapshot.context.requestId]);
  const sessions=new Map(snapshot.sessions.map(session=>[session.id,session.agentId]));let starts=0,stops=0;
  const result=input.map(raw=>{
    const action=parseCircuitAction(raw),key=action.context.idempotencyKey;
    const prior=ids.get(key);
    // A provider can acknowledge a stop before it becomes terminal. Preserve
    // every separately collected response to the same idempotent request.
    // The local observation identity must be distinct and the action binding
    // must not change across retries.
    if(requests.has(action.context.requestId)||(prior&&(
      prior.context.kind!==action.context.kind||prior.context.targetId!==action.context.targetId||
      prior.session.id!==action.session.id||prior.session.agentId!==action.session.agentId)))
      throw new TypeError('CIRCUIT_ACTION_IDEMPOTENCY_CONFLICT');
    requests.add(action.context.requestId);
    if(sessions.has(action.session.id)&&sessions.get(action.session.id)!==action.session.agentId)
      throw new TypeError('CIRCUIT_ACTION_SESSION_IDENTITY_CONFLICT');
    sessions.set(action.session.id,action.session.agentId);
    if(!prior){ids.set(key,action);if(action.context.kind==='start')starts++;else stops++;}
    if(action.context.provenance!==snapshot.context.provenance)throw new TypeError('CIRCUIT_ACTION_PROVENANCE_MISMATCH');
    return action;
  });
  if(starts>2||stops>2)throw new TypeError('CIRCUIT_ACTION_LIMIT');
  return result;
}
function evaluation(snapshot:CircuitSnapshot,options:CircuitEvaluationContext) {
  const evaluatedAt=options.evaluatedAt??Math.max(snapshot.context.observedAt,...(options.actions??[]).map(a=>a.context.observedAt)),maxAgeSeconds=options.maxAgeSeconds??300;
  if(!Number.isSafeInteger(evaluatedAt)||evaluatedAt<0||evaluatedAt>253402300799||!Number.isSafeInteger(maxAgeSeconds)||maxAgeSeconds<1||maxAgeSeconds>3600)throw new TypeError('CIRCUIT_EVALUATION_CONTEXT');
  if(Object.keys(options).some(k=>!['evaluatedAt','maxAgeSeconds','actions'].includes(k)))throw new TypeError('CIRCUIT_EVALUATION_FIELDS');
  return {evaluatedAt,maxAgeSeconds};
}
/** An evidence-availability assessment. The F1 financial engine is deliberately
 * not called with invented policy, token, quote or prepared-call inputs. */
export async function evaluateCircuitSnapshot(input:unknown,options:CircuitEvaluationContext={}):Promise<CircuitReport> {
  const snapshot=parseCircuitSnapshot(input),actions=validatedActions(options.actions,snapshot),context=evaluation(snapshot,{...options,actions}),snapshotDigest=await circuitDigest('snapshot',snapshot);
  const age=context.evaluatedAt-snapshot.context.observedAt;
  const freshness:CircuitReport['freshness']={status:age<0?'UNKNOWN':age>context.maxAgeSeconds?'STALE':'FRESH_AT_EVALUATION',ageSeconds:age<0?null:age};
  const authorizationAtEvaluation=Date.parse(snapshot.permitExpiresAt)<=context.evaluatedAt*1000?'EXPIRED':'EXPIRES_IN_FUTURE';
  const sessions=snapshot.sessions.map(session=>({sessionId:session.id,agentId:session.agentId,environment:session.environment,providerStatus:session.providerStatus,
    // This historical report never authorizes control, even when provider data
    // says paper. The live service checks current authorization independently.
    eligibleForPaperControl:false,
    reasonCode:session.environment==='PAPER'?'PAPER_CONTEXT_REPORTED_NOT_LIVE_AUTHORIZATION':session.environment==='UNAVAILABLE'?'SESSION_WALLET_IDENTITY_MISSING':'REAL_MONEY_SESSION_OUTSIDE_PROFILE'}));
  const selectedSession=snapshot.context.query.sessionId?snapshot.sessions.find(s=>s.id===snapshot.context.query.sessionId):null;
  const activitySessionEnvironment=snapshot.context.query.sessionId?selectedSession?.environment??'UNAVAILABLE':null;
  const unavailable=(reasonCode:string)=>({status:'UNAVAILABLE' as const,amountRaw:null,reasonCode});
  const financial:CircuitFinancialAssessment={decision:'UNSUPPORTED',policyVerdict:'UNKNOWN',binding:'UNAVAILABLE',support:'UNSUPPORTED',coverage:'PARTIAL',
    finality:'NOT_ESTABLISHED',coordination:'NOT_ESTABLISHED',executionAuthority:'NONE',fourValues:{
      quotedOutput:unavailable('NO_QUALIFIED_QUOTE'),ownerMinimum:unavailable('NO_BOUND_OWNER_POLICY'),
      effectiveEncodedMinimum:unavailable('NO_EXACT_PREPARED_ACTION'),observedOutput:unavailable('NO_INDEPENDENT_EXECUTION_EVIDENCE')}};
  const findings:CircuitFinding[]=[
    {code:snapshot.context.provenance==='SYNTHETIC_FIXTURE'?'SYNTHETIC_PROVIDER_FIXTURE':'RECORDED_PROVIDER_OBSERVATION',severity:'INFO',scope:'PROVENANCE',
      message:snapshot.context.provenance==='SYNTHETIC_FIXTURE'?'Explicit test data; no live Circuit observation is established.':'The collector labeled this a live provider observation; the retained package does not independently authenticate that claim.'},
    {code:'PAPER_ONLY_LINK_PROJECTION',severity:'INFO',scope:'AUTHORIZATION',message:'The retained link contains no selected wallets. This is a captured observation, not current authorization.'},
    {code:'F1_PREPARED_ACTION_UNAVAILABLE',severity:'WARNING',scope:'FINANCIAL',message:'No exact call, recipient, token contracts or encoded protections are supplied by this API profile. Financial assessment remains unsupported and the policy verdict unknown.'},
    {code:'F3_SHARED_CAPITAL_UNESTABLISHED',severity:'WARNING',scope:'FINANCIAL',message:'Provider session values cannot establish a shared spendable capital lane. No reservation or settlement is created.'}
  ];
  if(freshness.status!=='FRESH_AT_EVALUATION')findings.push({code:freshness.status==='STALE'?'OBSERVATION_STALE':'EVALUATION_PRECEDES_OBSERVATION',severity:'WARNING',scope:'FRESHNESS',message:freshness.status==='STALE'?'The observation exceeded the retained freshness window.':'The evaluation time precedes the observation; freshness is unknown.'});
  if(authorizationAtEvaluation==='EXPIRED')findings.push({code:'PERMIT_EXPIRED_AT_EVALUATION',severity:'WARNING',scope:'AUTHORIZATION',message:'The reported permit expiry has passed at the retained evaluation time. Replay does not renew access.'});
  if(sessions.some(s=>s.environment!=='PAPER'))findings.push({code:'SESSION_ENVIRONMENT_UNQUALIFIED',severity:'WARNING',scope:'IDENTITY',message:'At least one session has a missing wallet identity or a real-money wallet reference. It cannot be treated as Paper trading.'});
  if(snapshot.activity!==null&&activitySessionEnvironment!=='PAPER')findings.push({code:'ACTIVITY_PAPER_IDENTITY_UNESTABLISHED',severity:'WARNING',scope:'IDENTITY',message:'The selected activity page lacks an observed explicitly paper session in this snapshot. No paper execution claim follows.'});
  if(snapshot.sessions.some(session=>Math.floor(Date.parse(session.startedAt)/1000)>snapshot.context.observedAt)||snapshot.activity?.some(entry=>Math.floor(Date.parse(entry.at)/1000)>snapshot.context.observedAt))
    findings.push({code:'PROVIDER_TIME_AFTER_OBSERVATION',severity:'WARNING',scope:'FRESHNESS',message:'A provider event time is later than the recorded collection time. These timestamps cannot establish a coherent chronology.'});
  if(snapshot.activity!==null)findings.push({code:'ACTIVITY_PAGE_NOT_COMPLETE_HISTORY',severity:'INFO',scope:'COVERAGE',message:'This page preserves each observed position. It does not prove complete history or unique provider event identities.'});
  if(snapshot.coverage.unknownFieldCount)findings.push({code:'UNRECOGNIZED_PROVIDER_FIELDS_OMITTED',severity:'WARNING',scope:'COVERAGE',message:'Unrecognized provider fields were omitted. The reviewed interpretation has not been broadened.'});
  if(snapshot.sessions.some(s=>s.status==='UNKNOWN')||snapshot.activity?.some(a=>a.kind==='UNKNOWN'||a.status==='UNKNOWN')||snapshot.proposals?.some(p=>p.status==='UNKNOWN')||actions.some(a=>a.session.status==='UNKNOWN'))findings.push({code:'UNRECOGNIZED_PROVIDER_STATUS',severity:'WARNING',scope:'COVERAGE',message:'A provider status or activity kind is outside the reviewed vocabulary and remains unknown.'});
  if(actions.some(a=>a.context.observedAt>context.evaluatedAt))findings.push({code:'ACTION_AFTER_EVALUATION',severity:'WARNING',scope:'FRESHNESS',message:'An action observation is later than the retained evaluation time. It cannot establish an outcome at that earlier time.'});
  if(actions.some(a=>a.session.hasProviderError))findings.push({code:'ACTION_PROVIDER_ERROR',severity:'WARNING',scope:'COVERAGE',message:'An action response reported an error. Its status cannot establish successful terminal cleanup; the raw error body is excluded.'});
  const actionResults=await Promise.all(actions.map(async action=>({kind:action.context.kind,sessionId:action.session.id,agentId:action.session.agentId,providerStatus:action.session.providerStatus,observedAt:action.context.observedAt,
    terminalStopObserved:action.context.kind==='stop'&&action.session.status==='stopped'&&!action.session.hasProviderError&&action.context.observedAt<=context.evaluatedAt,actionDigest:await circuitDigest('action',action)})));
  const activityReferences=await Promise.all((snapshot.activity??[]).map(async entry=>({observationIndex:entry.observationIndex,evidenceRef:`${snapshotDigest}/activity/${entry.observationIndex}`,
    contentDigest:await circuitDigest('activity',{sessionId:snapshot.context.query.sessionId,entry:{...entry,observationIndex:null}}),identityScope:'OBSERVATION_POSITION' as const,providerEventId:null})));
  const payload:Omit<CircuitReport,'digest'>={schemaVersion:'aftercheck.circuit-report.v1',evaluatorVersion:CIRCUIT_EVALUATOR,snapshotDigest,...context,freshness,authorizationAtEvaluation,
    source:{provider:'CIRCUIT',apiVersion:'0.1',provenance:snapshot.context.provenance,observedAt:snapshot.context.observedAt,sourceSha:snapshot.context.sourceSha,
      observationAuthenticated:false,dataForm:'ALLOWLISTED_PROJECTION',rawResponseRetained:false},
    summary:{catalogAgents:snapshot.agents?.length??null,observedSessions:snapshot.sessions.length,paperSessions:sessions.filter(s=>s.environment==='PAPER').length,
      unavailableEnvironmentSessions:sessions.filter(s=>s.environment==='UNAVAILABLE').length,unsupportedMoneySessions:sessions.filter(s=>s.environment==='REAL_MONEY_UNSUPPORTED').length,
      providerActivityEntries:snapshot.activity?.length??null,providerProposals:snapshot.proposals?.length??null,activitySessionEnvironment,activityHistoryComplete:false},
    financial,sessions,proposals:(snapshot.proposals??[]).map(p=>({proposalId:p.id,chatId:p.chatId,providerStatus:p.providerStatus,policyVerdict:'UNKNOWN',decision:'UNSUPPORTED',reasonCode:'PROVIDER_SUMMARY_NOT_PREPARED_ACTION'})),
    actionResults,activityReferences,findings,limitations:LIMITATIONS,historicalOnly:true,createsReservation:false,currentCapacityEstablished:false,executionAuthorized:false};
  return immutable({...payload,digest:await circuitDigest('report',payload)});
}
export async function exportCircuitPackage(input:unknown,options:CircuitEvaluationContext={}):Promise<CircuitPackage> {
  const snapshot=parseCircuitSnapshot(input),actions=validatedActions(options.actions,snapshot),report=await evaluateCircuitSnapshot(snapshot,{...options,actions});
  const manifest:CircuitPackage['manifest']={schemaVersion:'aftercheck.circuit-manifest.v1',hashAlgorithm:'SHA256_DOMAIN_CANONICAL_JSON',artifacts:{snapshot:report.snapshotDigest,actions:await circuitDigest('actions',actions),report:report.digest}};
  const payload:Omit<CircuitPackage,'digest'>={schemaVersion:'aftercheck.circuit-package.v1',evaluatorVersion:CIRCUIT_EVALUATOR,snapshot,actions,report,manifest};
  const result={...payload,digest:await circuitDigest('package',payload)};
  if(new TextEncoder().encode(canonicalJson(result)).byteLength>MAX_CIRCUIT_PACKAGE_BYTES)throw new RangeError('CIRCUIT_PACKAGE_SIZE');
  return immutable(result);
}
export async function replayCircuitPackage(input:unknown):Promise<CircuitPackage> {
  const p=requireRecord(parseJson(typeof input==='string'?input:canonicalJson(input),MAX_CIRCUIT_PACKAGE_BYTES),'Circuit package');
  const keys=['schemaVersion','evaluatorVersion','snapshot','actions','report','manifest','digest'];
  if(keys.some(k=>!Object.hasOwn(p,k))||Object.keys(p).some(k=>!keys.includes(k)))throw new TypeError('CIRCUIT_PACKAGE_FIELDS');
  if(p.schemaVersion!=='aftercheck.circuit-package.v1'||p.evaluatorVersion!==CIRCUIT_EVALUATOR)throw new TypeError('CIRCUIT_PACKAGE_VERSION');
  const {digest,...payload}=p;
  if(hash32(digest)!==await circuitDigest('package',payload))throw new TypeError('CIRCUIT_PACKAGE_DIGEST_MISMATCH');
  const report=requireRecord(p.report,'Circuit report');
  const regenerated=await exportCircuitPackage(p.snapshot,{evaluatedAt:report.evaluatedAt as number,maxAgeSeconds:report.maxAgeSeconds as number,actions:p.actions as CircuitActionObservation[]});
  if(canonicalJson(regenerated.report)!==canonicalJson(p.report))throw new TypeError('CIRCUIT_REPORT_MISMATCH');
  if(canonicalJson(regenerated.manifest)!==canonicalJson(p.manifest))throw new TypeError('CIRCUIT_MANIFEST_MISMATCH');
  if(canonicalJson(regenerated)!==canonicalJson(p))throw new TypeError('CIRCUIT_PACKAGE_CONTENT_MISMATCH');
  return regenerated;
}
