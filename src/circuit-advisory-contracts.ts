/** A restricted evidence-request experiment, not an execution or reservation API.
 * Circuit's current projection cannot establish an F1 prepared action. This
 * protocol conveys that existing assessment and only permits WAIT consumption. */
import {canonicalJson, parseJson} from './json-codec.ts';
import {digestBytes, immutable} from './outcome-contracts.ts';
import {circuitUuid} from './circuit-contracts.ts';
import {circuitDigest, type CircuitFinancialAssessment, type CircuitReport} from './circuit-package.ts';

export const CIRCUIT_ADVISORY_ENDPOINT = 'https://aftercheck-control-tower-p5fhe.ondigitalocean.app/api/circuit/advisory';
export const CIRCUIT_ADVISORY_REQUEST_SCHEMA = 'aftercheck.circuit-advisory-request.v1';
export const CIRCUIT_ADVISORY_RESPONSE_SCHEMA = 'aftercheck.circuit-advisory-response.v1';
export const CIRCUIT_ADVISORY_MAX_BYTES = 8_192;
export const CIRCUIT_ADVISORY_TIMEOUT_MS = 5_000;
export const CIRCUIT_ADVISORY_MAX_TTL_SECONDS = 60;

export interface CircuitIncompleteIntent {
  kind:'swap'; provenance:'AGENT_AUTHORED_INCOMPLETE_INTENT';
  fromSymbol:string; toSymbol:string; amountDecimal:string;
  network:null; tokenIn:null; tokenOut:null; recipient:null;
  quote:null; preparedAction:null;
}
export interface CircuitAdvisoryRequest {
  schemaVersion:typeof CIRCUIT_ADVISORY_REQUEST_SCHEMA;
  experimentId:string; proposalId:string; agentId:string; processId:string; eventId:string;
  policyDigest:string; proposal:CircuitIncompleteIntent; requestDigest:string;
}
export interface CircuitAdvisoryResponse {
  schemaVersion:typeof CIRCUIT_ADVISORY_RESPONSE_SCHEMA;
  experimentId:string; proposalId:string; agentId:string; processId:string; eventId:string;
  policyDigest:string; requestDigest:string; reportDigest:string;
  action:'WAIT'; financialProjection:CircuitFinancialAssessment;
  reservation:null; executionAuthorized:false;
  issuedAt:number; expiresAt:number; responseDigest:string;
}
type RecordValue=Record<string,unknown>;
const requestFields=['schemaVersion','experimentId','proposalId','agentId','processId','eventId','policyDigest','proposal','requestDigest'];
const responseFields=['schemaVersion','experimentId','proposalId','agentId','processId','eventId','policyDigest','requestDigest','reportDigest','action','financialProjection','reservation','executionAuthorized','issuedAt','expiresAt','responseDigest'];
const ids=['experimentId','proposalId','agentId','processId','eventId'] as const;
function fail():never {throw new TypeError('CIRCUIT_ADVISORY_INVALID');}
function record(input:unknown,keys:readonly string[]):RecordValue {
  if(input===null||typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))fail();
  const value=input as RecordValue;
  if(Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail();
  for(const key of keys)if(!Object.hasOwn(Object.getOwnPropertyDescriptor(value,key)??{},'value'))fail();
  return value;
}
function digest(value:unknown):string {
  if(typeof value!=='string'||!/^0x[0-9a-f]{64}$/.test(value))fail();
  return value;
}
function second(value:unknown):number {
  if(!Number.isSafeInteger(value)||(value as number)<0||(value as number)>253402300799)fail();
  return value as number;
}
function identity(value:unknown):string {
  const parsed=circuitUuid(value);if(parsed!==value)fail();return parsed;
}
export function parseCircuitIncompleteIntent(input:unknown):CircuitIncompleteIntent {
  const p=record(input,['kind','provenance','fromSymbol','toSymbol','amountDecimal','network','tokenIn','tokenOut','recipient','quote','preparedAction']);
  if(p.kind!=='swap'||p.provenance!=='AGENT_AUTHORED_INCOMPLETE_INTENT')fail();
  for(const key of ['fromSymbol','toSymbol'])if(typeof p[key]!=='string'||!/^[A-Z0-9][A-Z0-9._-]{0,15}$/.test(p[key] as string))fail();
  if(p.fromSymbol===p.toSymbol||typeof p.amountDecimal!=='string'||p.amountDecimal.length>80||
    !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,18})?$/.test(p.amountDecimal)||!/[1-9]/.test(p.amountDecimal))fail();
  for(const key of ['network','tokenIn','tokenOut','recipient','quote','preparedAction'])if(p[key]!==null)fail();
  return immutable(p as unknown as CircuitIncompleteIntent);
}
export async function circuitAdvisoryDigest(domain:typeof CIRCUIT_ADVISORY_REQUEST_SCHEMA|typeof CIRCUIT_ADVISORY_RESPONSE_SCHEMA,value:unknown):Promise<string> {
  return digestBytes(new TextEncoder().encode(canonicalJson({domain,value})));
}
function requestPayload(input:unknown):Omit<CircuitAdvisoryRequest,'requestDigest'> {
  const r=record(input,requestFields.filter(k=>k!=='requestDigest'));
  if(r.schemaVersion!==CIRCUIT_ADVISORY_REQUEST_SCHEMA)fail();
  const identities=Object.fromEntries(ids.map(key=>[key,identity(r[key])])) as Pick<CircuitAdvisoryRequest,typeof ids[number]>;
  return {...identities,schemaVersion:CIRCUIT_ADVISORY_REQUEST_SCHEMA,policyDigest:digest(r.policyDigest),proposal:parseCircuitIncompleteIntent(r.proposal)};
}
export async function createCircuitAdvisoryRequest(input:Omit<CircuitAdvisoryRequest,'requestDigest'>):Promise<CircuitAdvisoryRequest> {
  const payload=requestPayload(input);
  return immutable({...payload,requestDigest:await circuitAdvisoryDigest(CIRCUIT_ADVISORY_REQUEST_SCHEMA,payload)});
}
export async function parseCircuitAdvisoryRequest(input:unknown):Promise<CircuitAdvisoryRequest> {
  const r=record(typeof input==='string'?parseJson(input,CIRCUIT_ADVISORY_MAX_BYTES):input,requestFields);
  const {requestDigest,...payload}=r;
  const parsed=await createCircuitAdvisoryRequest(payload as unknown as Omit<CircuitAdvisoryRequest,'requestDigest'>);
  if(digest(requestDigest)!==parsed.requestDigest)fail();
  if(new TextEncoder().encode(canonicalJson(parsed)).byteLength>CIRCUIT_ADVISORY_MAX_BYTES)fail();
  return parsed;
}

/** Validate the restricted projection of the existing Circuit evaluator. This
 * never calculates a financial finding or manufactures an F1 operation. */
function financial(input:unknown):CircuitFinancialAssessment {
  const f=record(input,['decision','policyVerdict','binding','support','coverage','finality','coordination','executionAuthority','fourValues']);
  if(f.decision!=='UNSUPPORTED'||f.policyVerdict!=='UNKNOWN'||f.binding!=='UNAVAILABLE'||f.support!=='UNSUPPORTED'||
    f.coverage!=='PARTIAL'||f.finality!=='NOT_ESTABLISHED'||f.coordination!=='NOT_ESTABLISHED'||f.executionAuthority!=='NONE')fail();
  const values=record(f.fourValues,['quotedOutput','ownerMinimum','effectiveEncodedMinimum','observedOutput']);
  const reasons={quotedOutput:'NO_QUALIFIED_QUOTE',ownerMinimum:'NO_BOUND_OWNER_POLICY',effectiveEncodedMinimum:'NO_EXACT_PREPARED_ACTION',observedOutput:'NO_INDEPENDENT_EXECUTION_EVIDENCE'};
  for(const key of Object.keys(reasons) as (keyof typeof reasons)[]){
    const v=record(values[key],['status','amountRaw','reasonCode']);
    if(v.status!=='UNAVAILABLE'||v.amountRaw!==null||v.reasonCode!==reasons[key])fail();
  }
  return immutable(f as unknown as CircuitFinancialAssessment);
}
function responsePayload(input:unknown):Omit<CircuitAdvisoryResponse,'responseDigest'> {
  const r=record(input,responseFields.filter(k=>k!=='responseDigest'));
  if(r.schemaVersion!==CIRCUIT_ADVISORY_RESPONSE_SCHEMA||r.action!=='WAIT'||r.reservation!==null||r.executionAuthorized!==false)fail();
  const identities=Object.fromEntries(ids.map(key=>[key,identity(r[key])])) as Pick<CircuitAdvisoryResponse,typeof ids[number]>;
  const issuedAt=second(r.issuedAt),expiresAt=second(r.expiresAt);
  if(expiresAt<=issuedAt||expiresAt-issuedAt>CIRCUIT_ADVISORY_MAX_TTL_SECONDS)fail();
  return {...identities,schemaVersion:CIRCUIT_ADVISORY_RESPONSE_SCHEMA,policyDigest:digest(r.policyDigest),requestDigest:digest(r.requestDigest),reportDigest:digest(r.reportDigest),
    action:'WAIT',financialProjection:financial(r.financialProjection),reservation:null,executionAuthorized:false,issuedAt,expiresAt};
}
/** Caller must separately establish authenticated admission, immutable owner
 * policy, one-use scoped credentials and actual process/session identity. An
 * integrity digest does not authenticate provider facts or establish consent. */
export async function createCircuitAdvisoryResponse(input:CircuitAdvisoryRequest,report:CircuitReport,options:{issuedAt:number;expiresAt:number;admittedSessionId:string}):Promise<CircuitAdvisoryResponse> {
  const request=await parseCircuitAdvisoryRequest(input),issuedAt=second(options.issuedAt),expiresAt=second(options.expiresAt);
  const sessionId=identity(options.admittedSessionId);
  const {digest:reportDigest,...reportPayload}=report;
  if(digest(reportDigest)!==await circuitDigest('report',reportPayload)||report.schemaVersion!=='aftercheck.circuit-report.v1'||
    report.source.provenance!=='LIVE_PROVIDER_OBSERVATION'||report.authorizationAtEvaluation!=='EXPIRES_IN_FUTURE'||
    report.freshness.status!=='FRESH_AT_EVALUATION'||report.source.observedAt>issuedAt||issuedAt-report.source.observedAt>CIRCUIT_ADVISORY_MAX_TTL_SECONDS||
    report.evaluatedAt>issuedAt||issuedAt-report.evaluatedAt>CIRCUIT_ADVISORY_MAX_TTL_SECONDS||
    report.createsReservation!==false||report.currentCapacityEstablished!==false||report.executionAuthorized!==false||
    !report.sessions.some(s=>s.sessionId===sessionId&&s.agentId===request.agentId&&s.environment==='PAPER'&&s.providerStatus==='running'))fail();
  const {proposal,requestDigest,...binding}=request;
  const payload=responsePayload({...binding,schemaVersion:CIRCUIT_ADVISORY_RESPONSE_SCHEMA,requestDigest,reportDigest,
    action:'WAIT',financialProjection:report.financial,reservation:null,executionAuthorized:false,issuedAt,expiresAt});
  return immutable({...payload,responseDigest:await circuitAdvisoryDigest(CIRCUIT_ADVISORY_RESPONSE_SCHEMA,payload)});
}
export async function parseCircuitAdvisoryResponse(input:unknown,expected:CircuitAdvisoryRequest,now:number):Promise<CircuitAdvisoryResponse> {
  const request=await parseCircuitAdvisoryRequest(expected);
  const r=record(typeof input==='string'?parseJson(input,CIRCUIT_ADVISORY_MAX_BYTES):input,responseFields);
  const {responseDigest,...raw}=r,payload=responsePayload(raw),at=second(now);
  if(digest(responseDigest)!==await circuitAdvisoryDigest(CIRCUIT_ADVISORY_RESPONSE_SCHEMA,payload)||
    payload.requestDigest!==request.requestDigest||payload.policyDigest!==request.policyDigest||
    ids.some(key=>payload[key]!==request[key])||at<payload.issuedAt||at>=payload.expiresAt)fail();
  if(new TextEncoder().encode(canonicalJson(r)).byteLength>CIRCUIT_ADVISORY_MAX_BYTES)fail();
  return immutable({...payload,responseDigest:digest(responseDigest)});
}
