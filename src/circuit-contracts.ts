/** Circuit partner v0.1 observation projection. No transport or execution authority.
 * Sources: docs.circuit.org/openapi/partner-openapi.gen.json, reviewed 2026-12-05.
 * Amounts remain provider decimal strings, never qualified token raw units. */
import {canonicalJson, parseJson} from './json-codec.ts';
import {immutable} from './outcome-contracts.ts';
import {requireRecord} from './values.ts';

export const CIRCUIT_API_VERSION = '0.1';
export const CIRCUIT_OBSERVATION_SCHEMA = 'aftercheck.circuit-snapshot.v1';
export const CIRCUIT_CONTRACT_SHA256 = '16f238551bb96d0fc807f589f7103c7f28cce4058199346dcd3478e74b3c1746';
export const MAX_CIRCUIT_PACKAGE_BYTES = 2_000_000;
export const MAX_CIRCUIT_AGENTS = 200;
export const MAX_CIRCUIT_SESSIONS = 100;
export type CircuitProvenance = 'LIVE_PROVIDER_OBSERVATION' | 'SYNTHETIC_FIXTURE';
export type CircuitEnvironment = 'PAPER' | 'UNAVAILABLE' | 'REAL_MONEY_UNSUPPORTED';
export type CircuitCoverage = 'OBSERVED' | 'UNAVAILABLE' | 'NOT_REQUESTED';
export interface CircuitQuery {includeAgents?: boolean; sessionId?: string|null; chatId?: string|null; cursor?: string|null;}
export interface CircuitObservationContext {
  requestId: string; observedAt: number; sourceSha: string|null; provenance: CircuitProvenance; query?: CircuitQuery;
}
export interface CircuitAmount {amount: string; symbol: string|null; network: string|null; valueUsd: string|null;}
export interface CircuitAgent {
  id: string; name: string; description: string; official: boolean; yours: boolean; people: number;
  paper: boolean|null; returnPercent: string|null; start: {network:string; minimum:string; symbol:string|null}|null;
}
export interface CircuitSession {
  id: string; agentId: string; name: string; walletFieldPresent: boolean; walletId: number|null;
  environment: CircuitEnvironment; status: 'running'|'needsUser'|'stopped'|'UNKNOWN'; providerStatus:string;
  startedAt:string; valueUsd:string|null; pnlUsd:string|null; hasProviderError:boolean;
}
export interface CircuitActivity {
  observationIndex:number; at:string; kind:'log'|'error'|'transaction'|'UNKNOWN'; providerKind:string;
  text:string; textIncluded:boolean; status:string|null; providerStatus:string|null; amounts:CircuitAmount[];
  sourceUrlIncluded:false;
}
export interface CircuitProposal {
  id:string; chatId:string; title:string; status:string; providerStatus:string; amounts:CircuitAmount[]; hasProviderError:boolean;
}
export interface CircuitSnapshot {
  schemaVersion:typeof CIRCUIT_OBSERVATION_SCHEMA; provider:'CIRCUIT'; apiVersion:typeof CIRCUIT_API_VERSION;
  contractSha256:typeof CIRCUIT_CONTRACT_SHA256;
  context: Omit<CircuitObservationContext,'query'> & {requestIdentity:'LOCAL_OBSERVATION';query:Required<CircuitQuery>};
  permitExpiresAt:string; wallets:[]; agents:CircuitAgent[]|null; sessions:CircuitSession[];
  activity:CircuitActivity[]|null; activityCursor:string|null; proposals:CircuitProposal[]|null; retryAfterMs:number|null;
  coverage:{agents:CircuitCoverage;activity:CircuitCoverage;proposals:CircuitCoverage;unknownFieldCount:number;
    omittedFields:string[];projection:'ALLOWLISTED_FIELDS';rawResponseRetained:false;providerEventIdentity:'UNAVAILABLE'};
}
const SESSION_STATUSES = new Set(['running','needsUser','stopped']);
const OPERATION_STATUSES = new Set(['review','expired','dismissed','pending','unproven','success','error']);
const ACTIVITY_KINDS = new Set(['log','error','transaction']);
const forbiddenKeys = new Set(['__proto__','prototype','constructor']);
function fail(code:string):never {throw new TypeError('CIRCUIT_'+code);}
function record(value:unknown):Record<string,unknown> {
  const result=requireRecord(value,'Circuit object');
  for(const key of Object.keys(result)) {
    if(forbiddenKeys.has(key))fail('UNSAFE_FIELD');
    const descriptor=Object.getOwnPropertyDescriptor(result,key);
    if(!descriptor||!Object.hasOwn(descriptor,'value'))fail('ACCESSOR_FIELD');
  }
  return result;
}
function exact(value:Record<string,unknown>,fields:string[]):void {
  if(fields.some(key=>!Object.hasOwn(value,key))||Object.keys(value).some(key=>!fields.includes(key)))fail('INVALID_FIELDS');
}
function text(value:unknown,max=1024,empty=true):string {
  if(typeof value!=='string'||value.length>max||(!empty&&!value.length)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail('INVALID_TEXT');
  return value;
}
function bool(value:unknown):boolean {if(typeof value!=='boolean')fail('INVALID_BOOLEAN');return value;}
function int(value:unknown,max=Number.MAX_SAFE_INTEGER):number {if(!Number.isSafeInteger(value)||(value as number)<0||(value as number)>max)fail('INVALID_INTEGER');return value as number;}
function nullableText(value:unknown,max=1024):string|null {return value===null||value===undefined?null:text(value,max);}
function decimal(value:unknown,nonnegative=false):string {
  const result=text(value,160,false);
  if(!(nonnegative?/^\d+(?:\.\d+)?$/:/^-?\d+(?:\.\d+)?$/).test(result))fail('INVALID_DECIMAL');
  return result;
}
function nullableDecimal(value:unknown):string|null {return value===null||value===undefined?null:decimal(value);}
export function circuitUuid(value:unknown):string {
  if(typeof value!=='string'||!/^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/.test(value))fail('INVALID_ID');
  return value.toLowerCase();
}
export function circuitDate(value:unknown):string {
  const result=text(value,40,false),match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(result);
  if(!match)fail('INVALID_DATE');
  const [year,month,day,hour,minute,second]=match.slice(1,7).map(Number),leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  const zone=match[8];
  if(year<1970||month<1||month>12||day<1||day>days[month-1]||hour>23||minute>59||second>59||
    (zone!=='Z'&&(Number(zone.slice(1,3))>23||Number(zone.slice(4,6))>59))||!Number.isFinite(Date.parse(result)))fail('INVALID_DATE');
  return result;
}
function array(value:unknown,max:number):unknown[] {if(!Array.isArray(value)||value.length>max)fail('COLLECTION_LIMIT');return value;}
function unique<T>(values:T[],key:(value:T)=>string):T[] {const ids=new Set<string>();for(const value of values){const id=key(value);if(ids.has(id))fail('DUPLICATE_ID');ids.add(id);}return values;}
function contextValue(input:CircuitObservationContext):CircuitSnapshot['context'] {
  const c=record(input),q=c.query===undefined?{}:record(c.query);
  if(Object.keys(c).some(k=>!['requestId','observedAt','sourceSha','provenance','query'].includes(k)))fail('CONTEXT_FIELDS');
  if(Object.keys(q).some(k=>!['includeAgents','sessionId','chatId','cursor'].includes(k)))fail('QUERY_FIELDS');
  const requestId=text(c.requestId,128,false);
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(requestId))fail('REQUEST_ID');
  const sourceSha=c.sourceSha;
  if(sourceSha!==null&&(typeof sourceSha!=='string'||!/^[a-f0-9]{40}$/.test(sourceSha)))fail('SOURCE_SHA');
  if(c.provenance!=='LIVE_PROVIDER_OBSERVATION'&&c.provenance!=='SYNTHETIC_FIXTURE')fail('PROVENANCE');
  const sessionId=q.sessionId===undefined||q.sessionId===null?null:circuitUuid(q.sessionId);
  const chatId=q.chatId===undefined||q.chatId===null?null:circuitUuid(q.chatId);
  const cursor=nullableText(q.cursor,1024);
  if(cursor!==null&&(!sessionId||!cursor.length))fail('CURSOR_CONTEXT');
  return {requestId,requestIdentity:'LOCAL_OBSERVATION',observedAt:int(c.observedAt,253402300799),sourceSha,provenance:c.provenance,
    query:{includeAgents:q.includeAgents===undefined?false:bool(q.includeAgents),sessionId,chatId,cursor}};
}
function status(value:unknown,known:Set<string>):{status:string;providerStatus:string} {
  const providerStatus=text(value,64,false);return {status:known.has(providerStatus)?providerStatus:'UNKNOWN',providerStatus};
}

/** Shared strict session projection for both GET and explicit paper start/stop
 * responses. It establishes no control permission by itself. */
export function normalizeCircuitSession(input:unknown):CircuitSession {
  const p=record(input);
  const walletFieldPresent=Object.hasOwn(p,'walletId'),walletId=!walletFieldPresent||p.walletId===null?null:int(p.walletId,2147483647);
  const environment:CircuitEnvironment=!walletFieldPresent?'UNAVAILABLE':walletId===null?'PAPER':'REAL_MONEY_UNSUPPORTED';
  const state=status(p.status,SESSION_STATUSES);
  const hasProviderError=p.error===undefined||p.error===null?false:text(p.error,8000).length>0;
  return immutable({id:circuitUuid(p.id),agentId:circuitUuid(p.agentId),name:text(p.name,256,false),walletFieldPresent,walletId,environment,
    status:state.status as CircuitSession['status'],providerStatus:state.providerStatus,startedAt:circuitDate(p.startedAt),
    valueUsd:nullableDecimal(p.valueUsd),pnlUsd:nullableDecimal(p.pnlUsd),hasProviderError});
}

/** Produces only an allowlisted projection, not a byte-identical upstream response.
 * A permit/token must never be supplied to this function. The authenticated
 * transport separately rejects exact credential echoes before retaining data. */
export function normalizeCircuitLink(raw:unknown,context:CircuitObservationContext):CircuitSnapshot {
  const source=record(raw),observed=contextValue(context),omittedFields=new Set<string>();let unknownFieldCount=0;
  function known(object:Record<string,unknown>,fields:string[]):void {unknownFieldCount+=Object.keys(object).filter(k=>!fields.includes(k)).length;}
  function errorPresent(object:Record<string,unknown>,field:string):boolean {
    if(object.error===undefined||object.error===null)return false;
    const value=text(object.error,8000);omittedFields.add(field);return value.length>0;
  }
  function amount(input:unknown):CircuitAmount {
    const p=record(input);known(p,['amount','symbol','network','valueUsd']);
    return {amount:decimal(p.amount),symbol:nullableText(p.symbol,80),network:nullableText(p.network,128),valueUsd:nullableDecimal(p.valueUsd)};
  }
  function amounts(input:unknown):CircuitAmount[] {return array(input,32).map(amount);}
  known(source,['permitExpiresAt','wallets','sessions','chat','agents','retryAfterMs','activity','activityCursor']);
  if(array(source.wallets,100).length!==0)fail('PAPER_ONLY_WALLETS_REQUIRED');
  const agents=source.agents===undefined||source.agents===null?null:unique(array(source.agents,MAX_CIRCUIT_AGENTS).map(input=>{
    const p=record(input);known(p,['id','name','description','official','yours','people','paper','returnPercent','start']);
    let start:CircuitAgent['start']=null;
    if(p.start!==undefined&&p.start!==null){const s=record(p.start);known(s,['network','minimum','symbol']);start={network:text(s.network,128,false),minimum:decimal(s.minimum,true),symbol:nullableText(s.symbol,80)};}
    return {id:circuitUuid(p.id),name:text(p.name,256,false),description:text(p.description,4000),official:bool(p.official),yours:bool(p.yours),people:int(p.people,2147483647),
      paper:p.paper===null||p.paper===undefined?null:bool(p.paper),returnPercent:nullableDecimal(p.returnPercent),start};
  }),a=>a.id);
  if(agents!==null&&!observed.query.includeAgents)fail('UNREQUESTED_AGENT_CATALOG');
  const sessions=unique(array(source.sessions,MAX_CIRCUIT_SESSIONS).map(input=>{
    const p=record(input);known(p,['id','agentId','name','walletId','status','startedAt','valueUsd','pnlUsd','error']);
    errorPresent(p,'sessions.error');
    return normalizeCircuitSession(p);
  }),s=>s.id);
  const activity=source.activity===undefined||source.activity===null?null:array(source.activity,50).map((input,observationIndex)=>{
    const p=record(input);known(p,['at','kind','text','status','amounts','url']);
    const kind=status(p.kind,ACTIVITY_KINDS),providerStatus=p.status===undefined||p.status===null?null:text(p.status,64,false);
    const textIncluded=kind.status!=='error',providerText=text(p.text,8000);
    if(!textIncluded)omittedFields.add('activity.errorText');
    if(p.url!==undefined&&p.url!==null){text(p.url,2048);omittedFields.add('activity.url');}
    return {observationIndex,at:circuitDate(p.at),kind:kind.status as CircuitActivity['kind'],providerKind:kind.providerStatus,
      text:textIncluded?providerText:'Provider error details omitted.',textIncluded,
      status:providerStatus===null?null:OPERATION_STATUSES.has(providerStatus)?providerStatus:'UNKNOWN',providerStatus,amounts:amounts(p.amounts),sourceUrlIncluded:false as const};
  });
  if(activity!==null&&!observed.query.sessionId)fail('ACTIVITY_SESSION_CONTEXT_REQUIRED');
  const activityCursor=nullableText(source.activityCursor,1024);
  if(activityCursor!==null&&(!observed.query.sessionId||!activityCursor.length||activity===null))fail('CURSOR_CONTEXT');
  let proposals:CircuitProposal[]|null=null;
  if(source.chat!==undefined&&source.chat!==null){
    const chat=record(source.chat);known(chat,['id','messages']);
    const chatId=circuitUuid(chat.id);
    if(!observed.query.chatId||chatId!==observed.query.chatId)fail('CHAT_IDENTITY_MISMATCH');
    const messageIds=new Set<string>();proposals=[];
    for(const input of array(chat.messages,100)){
      const p=record(input);known(p,['id','chatId','status','text','reply','proposals']);
      const messageId=circuitUuid(p.id);if(messageIds.has(messageId))fail('DUPLICATE_ID');messageIds.add(messageId);
      if(circuitUuid(p.chatId)!==chatId)fail('CHAT_IDENTITY_MISMATCH');
      text(p.status,64,false);
      if(p.text!==undefined&&p.text!==null){text(p.text,16000);omittedFields.add('chat.messageText');}
      if(p.reply!==undefined&&p.reply!==null){text(p.reply,64000);omittedFields.add('chat.replyText');}
      for(const proposal of array(p.proposals,50)){
        const a=record(proposal);known(a,['id','chatId','title','status','amounts','error']);
        if(circuitUuid(a.chatId)!==chatId)fail('PROPOSAL_IDENTITY_MISMATCH');
        const state=status(a.status,OPERATION_STATUSES);
        proposals.push({id:circuitUuid(a.id),chatId,title:text(a.title,1024,false),status:state.status,providerStatus:state.providerStatus,
          amounts:amounts(a.amounts),hasProviderError:errorPresent(a,'proposals.error')});
        if(proposals.length>200)fail('COLLECTION_LIMIT');
      }
    }
    unique(proposals,p=>p.id);
  }
  if(unknownFieldCount>10000)fail('COLLECTION_LIMIT');
  if(unknownFieldCount)omittedFields.add('unrecognizedFields');
  const coverage=(requested:boolean,provided:boolean):CircuitCoverage=>!requested?'NOT_REQUESTED':provided?'OBSERVED':'UNAVAILABLE';
  return immutable({schemaVersion:CIRCUIT_OBSERVATION_SCHEMA,provider:'CIRCUIT',apiVersion:CIRCUIT_API_VERSION,contractSha256:CIRCUIT_CONTRACT_SHA256,
    context:observed,permitExpiresAt:circuitDate(source.permitExpiresAt),wallets:[],agents,sessions,activity,activityCursor,proposals,
    retryAfterMs:source.retryAfterMs===undefined||source.retryAfterMs===null?null:int(source.retryAfterMs,86_400_000),
    coverage:{agents:coverage(observed.query.includeAgents,agents!==null),activity:coverage(observed.query.sessionId!==null,activity!==null),
      proposals:coverage(observed.query.chatId!==null,proposals!==null),unknownFieldCount,omittedFields:[...omittedFields].sort(),
      projection:'ALLOWLISTED_FIELDS',rawResponseRetained:false,providerEventIdentity:'UNAVAILABLE'}});
}

/** Validate a retained projection by rebuilding the source fields and requiring
 * equality. Derived environments, statuses, coverage and scope cannot be trusted. */
export function parseCircuitSnapshot(input:unknown):CircuitSnapshot {
  const p=record(parseJson(typeof input==='string'?input:canonicalJson(input),MAX_CIRCUIT_PACKAGE_BYTES));
  exact(p,['schemaVersion','provider','apiVersion','contractSha256','context','permitExpiresAt','wallets','agents','sessions','activity','activityCursor','proposals','retryAfterMs','coverage']);
  if(p.schemaVersion!==CIRCUIT_OBSERVATION_SCHEMA||p.provider!=='CIRCUIT'||p.apiVersion!==CIRCUIT_API_VERSION||p.contractSha256!==CIRCUIT_CONTRACT_SHA256)fail('UNSUPPORTED_SNAPSHOT');
  const c=record(p.context);exact(c,['requestId','requestIdentity','observedAt','sourceSha','provenance','query']);
  if(c.requestIdentity!=='LOCAL_OBSERVATION')fail('REQUEST_IDENTITY');
  const {requestIdentity,...context}=c;
  const parsedContext=contextValue(context as unknown as CircuitObservationContext);
  if(canonicalJson(parsedContext)!==canonicalJson(c))fail('CONTEXT_MISMATCH');
  const cov=record(p.coverage);exact(cov,['agents','activity','proposals','unknownFieldCount','omittedFields','projection','rawResponseRetained','providerEventIdentity']);
  int(cov.unknownFieldCount,10000);
  const omissions=array(cov.omittedFields,7).map(v=>text(v,80));
  const allowedOmissions=['activity.errorText','activity.url','chat.messageText','chat.replyText','proposals.error','sessions.error','unrecognizedFields'];
  if(omissions.some(v=>!allowedOmissions.includes(v))||new Set(omissions).size!==omissions.length||canonicalJson(omissions)!==canonicalJson([...omissions].sort()))fail('OMISSION_FIELDS');
  if(((cov.unknownFieldCount as number)>0)!==omissions.includes('unrecognizedFields'))fail('OMISSION_COUNT');
  const raw:Record<string,unknown>={permitExpiresAt:p.permitExpiresAt,wallets:p.wallets,retryAfterMs:p.retryAfterMs};
  raw.agents=p.agents;
  raw.sessions=array(p.sessions,MAX_CIRCUIT_SESSIONS).map(input=>{
    const s=record(input);exact(s,['id','agentId','name','walletFieldPresent','walletId','environment','status','providerStatus','startedAt','valueUsd','pnlUsd','hasProviderError']);
    const present=bool(s.walletFieldPresent),hasError=bool(s.hasProviderError);
    if(!present&&s.walletId!==null)fail('WALLET_IDENTITY_MISMATCH');
    const {walletFieldPresent,environment,status,providerStatus,hasProviderError,...source}=s;
    if(!present)delete source.walletId;
    return {...source,status:providerStatus,...(hasError?{error:'[omitted]'}:{})};
  });
  raw.activity=p.activity===null?null:array(p.activity,50).map((input,index)=>{
    const a=record(input);exact(a,['observationIndex','at','kind','providerKind','text','textIncluded','status','providerStatus','amounts','sourceUrlIncluded']);
    if(a.observationIndex!==index||a.sourceUrlIncluded!==false)fail('ACTIVITY_IDENTITY');
    const {observationIndex,kind,providerKind,textIncluded,status,providerStatus,sourceUrlIncluded,...source}=a;
    return {...source,kind:providerKind,status:providerStatus};
  });
  raw.activityCursor=p.activityCursor;
  if(p.proposals!==null){
    const proposals=array(p.proposals,200).map((input):Record<string,unknown>=>{
      const a=record(input);exact(a,['id','chatId','title','status','providerStatus','amounts','hasProviderError']);
      const {status,providerStatus,hasProviderError,...source}=a;
      return {...source,status:providerStatus,...(bool(hasProviderError)?{error:'[omitted]'}:{})};
    });
    // Messages are intentionally not retained. Rebuild only their scoped proposal
    // projection using one deterministic synthetic carrier per proposal.
    const messages=[];
    for(let index=0;index<proposals.length;index+=50)messages.push({id:proposals[index].id,chatId:parsedContext.query.chatId,status:'success',proposals:proposals.slice(index,index+50)});
    raw.chat={id:parsedContext.query.chatId,messages};
  }
  const normalized=normalizeCircuitLink(raw,context as unknown as CircuitObservationContext);
  const candidate={...normalized,coverage:{...normalized.coverage,unknownFieldCount:cov.unknownFieldCount,omittedFields:omissions}};
  // Omissions that remain structurally verifiable cannot be removed by editing.
  for(const field of normalized.coverage.omittedFields)if(!omissions.includes(field))fail('OMISSION_MISMATCH');
  if(canonicalJson(candidate)!==canonicalJson(p))fail('SNAPSHOT_PROJECTION_MISMATCH');
  return immutable(candidate as CircuitSnapshot);
}

export interface CircuitActionContext extends Omit<CircuitObservationContext,'query'> {
  kind:'start'|'stop'; targetId:string; idempotencyKey:string;
}
export interface CircuitActionObservation {
  schemaVersion:'aftercheck.circuit-action-observation.v1';provider:'CIRCUIT';apiVersion:typeof CIRCUIT_API_VERSION;
  context:Omit<CircuitActionContext,'kind'> & {requestIdentity:'LOCAL_OBSERVATION';method:'POST';kind:'start'|'stop'};
  session:CircuitSession;projection:'ALLOWLISTED_FIELDS';rawResponseRetained:false;
}
/** An actual start/stop response is a distinct POST observation. It is never
 * inserted into an invented GET response or interpreted as financial evidence. */
export function normalizeCircuitAction(rawSession:unknown,input:CircuitActionContext):CircuitActionObservation {
  const c=record(input);exact(c,['requestId','observedAt','sourceSha','provenance','kind','targetId','idempotencyKey']);
  if(c.kind!=='start'&&c.kind!=='stop')fail('ACTION_KIND');
  const base=contextValue({requestId:c.requestId as string,observedAt:c.observedAt as number,sourceSha:c.sourceSha as string|null,provenance:c.provenance as CircuitProvenance});
  const targetId=circuitUuid(c.targetId),idempotencyKey=circuitUuid(c.idempotencyKey),session=normalizeCircuitSession(rawSession);
  if((c.kind==='start'?session.agentId:session.id)!==targetId)fail('ACTION_TARGET_MISMATCH');
  if(session.environment!=='PAPER')fail('ACTION_PAPER_IDENTITY_REQUIRED');
  const {query,...context}=base;
  return immutable({schemaVersion:'aftercheck.circuit-action-observation.v1',provider:'CIRCUIT',apiVersion:CIRCUIT_API_VERSION,
    context:{...context,method:'POST',kind:c.kind,targetId,idempotencyKey},session,projection:'ALLOWLISTED_FIELDS',rawResponseRetained:false});
}
export function parseCircuitAction(input:unknown):CircuitActionObservation {
  const p=record(parseJson(canonicalJson(input),MAX_CIRCUIT_PACKAGE_BYTES));
  exact(p,['schemaVersion','provider','apiVersion','context','session','projection','rawResponseRetained']);
  const c=record(p.context);exact(c,['requestId','requestIdentity','observedAt','sourceSha','provenance','method','kind','targetId','idempotencyKey']);
  const s=record(p.session);exact(s,['id','agentId','name','walletFieldPresent','walletId','environment','status','providerStatus','startedAt','valueUsd','pnlUsd','hasProviderError']);
  if(s.walletFieldPresent!==true||s.walletId!==null||s.environment!=='PAPER')fail('ACTION_PAPER_IDENTITY_REQUIRED');
  const{walletFieldPresent,environment,status,providerStatus,hasProviderError,...source}=s;
  const{requestIdentity,method,...context}=c;
  const generated=normalizeCircuitAction({...source,status:providerStatus,...(bool(hasProviderError)?{error:'[omitted]'}:{})},context as unknown as CircuitActionContext);
  if(canonicalJson(generated)!==canonicalJson(p))fail('ACTION_PROJECTION_MISMATCH');
  return generated;
}
