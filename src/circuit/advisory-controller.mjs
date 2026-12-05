/** UNMOUNTED, disabled-by-default preparation for a no-money SDK experiment.
 * These private server ports are not HTTP request fields. The production
 * identity resolver and durable receipt sink remain qualification prerequisites.
 * No provider requests, F1 operation, capital reservation or execution occurs. */
import {randomBytes,createHash} from 'node:crypto';
import {canonicalJson} from '../json-codec.ts';
import {parseOutcomePolicy,outcomeDigest,immutable,digestBytes} from '../outcome-contracts.ts';
import {parseCircuitSnapshot,circuitUuid} from '../circuit-contracts.ts';
import {evaluateCircuitSnapshot} from '../circuit-package.ts';
import {
  CIRCUIT_ADVISORY_ENDPOINT,CIRCUIT_ADVISORY_MAX_BYTES,parseCircuitIncompleteIntent,
  parseCircuitAdvisoryRequest,createCircuitAdvisoryResponse,
} from '../circuit-advisory-contracts.ts';

const endpointPath=new URL(CIRCUIT_ADVISORY_ENDPOINT).pathname;
const sha256=value=>createHash('sha256').update(value).digest('hex');
const fail=(code,status=403)=>{throw Object.assign(new Error('CIRCUIT_ADVISORY_'+code),{status});};
function exact(value,keys){
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
    Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)??{},'value')))
    fail('FIELDS',400);
  return value;
}
function id(value){const result=circuitUuid(value);if(result!==value)fail('IDENTITY');return result;}
function hash(value){if(typeof value!=='string'||!/^0x[0-9a-f]{64}$/.test(value))fail('DIGEST');return value;}
function session(value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail('OPERATOR_SESSION');return value;}
function second(value){if(!Number.isSafeInteger(value)||value<0||value>253402300799)fail('TIME');return value;}
const errorCodes=new Set(['FIELDS','IDENTITY','DIGEST','OPERATOR_SESSION','TIME','CONFIGURATION','TRUSTED_PORTS_REQUIRED','DISABLED',
  'OPERATOR_SESSION_LOST','EXPIRED','POLICY_NOT_ACTIVE','PROVIDER_BINDING_UNQUALIFIED','PROVIDER_BINDING_CHANGED','CONNECTION_CHANGED',
  'FRESH_PAPER_OBSERVATION_REQUIRED','OPERATOR_CONFIRMATION_REQUIRED','EXPIRY_LIMIT','EXPERIMENT_ALREADY_REGISTERED','EXPERIMENT_LIMIT',
  'NOT_FOUND','BROWSER_AUTHORITY_REJECTED','CONTENT_TYPE','UNAUTHENTICATED','IN_FLIGHT','RECEIPT_UNCERTAIN','UNAVAILABLE','REQUEST_SIZE',
  'SECRET_ECHO','REQUEST_SCOPE','REQUEST_ALREADY_CONSUMED','RESPONSE_EXPIRED','DEADLINE','SYNCHRONOUS_LIVENESS_REQUIRED'].map(code=>'CIRCUIT_ADVISORY_'+code));
function safeError(error){return errorCodes.has(error?.message)?error.message:'CIRCUIT_ADVISORY_UNAVAILABLE';}
const headers=Object.freeze({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Pragma':'no-cache',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
const errorResponse=error=>({status:[400,401,403,404,409,410,413,415,429,503].includes(error?.status)?error.status:503,
  headers,body:canonicalJson({error:safeError(error),executionAuthorized:false})});
async function bounded(work,onTimeout=()=>{}){
  let expired=false,timer;
  const guard=()=>{if(expired)fail('DEADLINE',503);};
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
    expired=true;onTimeout();reject(Object.assign(new Error('CIRCUIT_ADVISORY_DEADLINE'),{status:503}));
  },4000);});
  try{return await Promise.race([work(guard),deadline]);}finally{clearTimeout(timer);}
}

/** Required trusted ports when enabled:
 * operatorSessionAlive(ownerSessionId) -> SYNCHRONOUS boolean. Promises and
 * thenables are rejected: liveness cannot suspend the final authorization step.
 * resolvePolicy({ownerSessionId,policyDigest}) -> {active,policy} from the actual
 * immutable owner-policy registry, not a document supplied by the SDK caller.
 * resolveBinding(scope) -> reviewed LIVE provider process/session association.
 * resolveObservation(scope) -> current private connection epoch + snapshot.
 * These three resolvers read already qualified private server records. They
 * MUST NOT hide new provider requests, identity inference or credential reads.
 * commitReceipt(receipt) -> {committed:true,receiptDigest} only AFTER a durable
 * atomic INSERT keyed by experimentId, or an identical prior record. A different
 * request/response for the same experiment MUST conflict, including on restart.
 * The sink must never overwrite a prior record or extend its original expiry.
 * Retain the paired provider snapshot separately for offline report replay;
 * this minimal receipt carries its digest rather than account observations.
 *
 * No production implementation of these ports is implied by this controller.
 * A hash or LIVE label alone cannot establish source honesty or ID association. */
export function createCircuitAdvisoryController({enabled=false,now=Date.now,operatorSessionAlive,resolvePolicy,resolveBinding,resolveObservation,commitReceipt}={}){
  if(typeof enabled!=='boolean'||typeof now!=='function')fail('CONFIGURATION',400);
  if(enabled&&[operatorSessionAlive,resolvePolicy,resolveBinding,resolveObservation,commitReceipt].some(p=>typeof p!=='function'))fail('TRUSTED_PORTS_REQUIRED',400);
  const grants=new Map(),tokens=new Map();let closed=false;
  const clock=()=>second(Math.floor(now()/1000));
  function available(){if(!enabled||closed)fail('DISABLED',404);}
  function alive(grant,guard){
    guard();
    available();
    if(['REVOKED','REJECTED'].includes(grant.status))fail('OPERATOR_SESSION_LOST');
    const live=operatorSessionAlive(grant.ownerSessionId);
    if(typeof live!=='boolean'){
      // Do not await a misconfigured async port, but consume a native Promise's
      // rejection so it cannot become an unhandled background exception.
      if(live instanceof Promise)void live.catch(()=>{});
      fail('SYNCHRONOUS_LIVENESS_REQUIRED',503);
    }
    // Recheck after the synchronous port as it can reenter revoke()/close().
    guard();available();
    if(['REVOKED','REJECTED'].includes(grant.status)||!live)fail('OPERATOR_SESSION_LOST');
    if(clock()>=grant.expiresAt)fail('EXPIRED',410);
  }
  function scope(grant){return {ownerSessionId:grant.ownerSessionId,experimentId:grant.experimentId,agentId:grant.agentId,
    processId:grant.processId,sessionId:grant.sessionId,policyDigest:grant.policyDigest};}
  async function facts(grant,guard){
    alive(grant,guard);
    const policyRecord=exact(await resolvePolicy({ownerSessionId:grant.ownerSessionId,policyDigest:grant.policyDigest}),['active','policy']);
    guard();
    const policy=parseOutcomePolicy(policyRecord.policy),at=clock();
    if(policyRecord.active!==true||policy.provenance!=='RECORDED_PROSPECTIVELY_LOCAL'||policy.createdAt>at||policy.expiresAt<grant.expiresAt||
      await outcomeDigest(policy)!==grant.policyDigest)fail('POLICY_NOT_ACTIVE');
    const binding=exact(await resolveBinding(scope(grant)),['schemaVersion','ownerSessionId','provenance','agentId','processId','sessionId','observedAt','evidenceDigest']);
    guard();
    if(binding.schemaVersion!=='aftercheck.circuit-process-session-binding.v1'||binding.ownerSessionId!==grant.ownerSessionId||
      binding.provenance!=='LIVE_PROVIDER_OBSERVATION'||binding.agentId!==grant.agentId||binding.processId!==grant.processId||binding.sessionId!==grant.sessionId||
      second(binding.observedAt)>at||at-binding.observedAt>300)fail('PROVIDER_BINDING_UNQUALIFIED');
    hash(binding.evidenceDigest);
    if(grant.bindingDigest&&grant.bindingDigest!==binding.evidenceDigest)fail('PROVIDER_BINDING_CHANGED');
    const observation=exact(await resolveObservation(scope(grant)),['ownerSessionId','connectionId','status','observationStatus','mode','snapshot']);
    guard();
    const connectionId=session(observation.connectionId);
    if(observation.ownerSessionId!==grant.ownerSessionId||observation.status!=='CONNECTED'||observation.observationStatus!=='CURRENT'||
      observation.mode!=='PAPER_ONLY'||grant.connectionId&&connectionId!==grant.connectionId)fail('CONNECTION_CHANGED');
    const snapshot=parseCircuitSnapshot(observation.snapshot),current=clock();
    if(snapshot.context.provenance!=='LIVE_PROVIDER_OBSERVATION'||snapshot.wallets.length!==0||snapshot.context.observedAt>current||
      current-snapshot.context.observedAt>60||Math.floor(Date.parse(snapshot.permitExpiresAt)/1000)<grant.expiresAt||
      !snapshot.sessions.some(s=>s.id===grant.sessionId&&s.agentId===grant.agentId&&s.environment==='PAPER'&&
        s.walletFieldPresent&&s.walletId===null&&s.status==='running'&&!s.hasProviderError))fail('FRESH_PAPER_OBSERVATION_REQUIRED');
    alive(grant,guard);
    return {snapshot,connectionId,bindingDigest:binding.evidenceDigest};
  }
  async function admitInternal(input,guard,onGrant){
    guard();
    available();
    exact(input,['ownerSessionId','confirmed','experimentId','proposalId','agentId','sessionId','processId','policyDigest','proposal','expiresAt']);
    if(input.confirmed!==true)fail('OPERATOR_CONFIRMATION_REQUIRED',400);
    const grant={ownerSessionId:session(input.ownerSessionId),experimentId:id(input.experimentId),proposalId:id(input.proposalId),agentId:id(input.agentId),
      sessionId:id(input.sessionId),processId:id(input.processId),policyDigest:hash(input.policyDigest),proposal:parseCircuitIncompleteIntent(input.proposal),
      expiresAt:second(input.expiresAt),status:'ADMITTING',connectionId:null,bindingDigest:null,requestDigest:null,response:null};
    const at=clock();if(grant.expiresAt<=at||grant.expiresAt-at>300)fail('EXPIRY_LIMIT',400);
    if(grants.has(grant.experimentId))fail('EXPERIMENT_ALREADY_REGISTERED',409);
    // At most two issued/attempted grants per controller lifetime. This is not
    // another provider request grant or a substitute for the existing ledger.
    if(grants.size>=2)fail('EXPERIMENT_LIMIT',429);
    grants.set(grant.experimentId,grant);
    onGrant(grant);
    try{
      const observed=await facts(grant,guard);
      grant.connectionId=observed.connectionId;grant.bindingDigest=observed.bindingDigest;
      alive(grant,guard);
      const token=randomBytes(32).toString('base64url');
      tokens.set(sha256(token),grant);grant.status='ISSUED';
      return {endpoint:CIRCUIT_ADVISORY_ENDPOINT,token,expiresAt:grant.expiresAt,policyDigest:grant.policyDigest,
        experimentId:grant.experimentId,proposalId:grant.proposalId,agentId:grant.agentId,financialAuthority:'NONE'};
    }catch(error){grant.status='REJECTED';throw Object.assign(new Error(safeError(error)),{status:error?.status??503});}
  }
  async function admit(input){
    let activeGrant;
    try{
      const result=await bounded(guard=>admitInternal(input,guard,g=>{activeGrant=g;}),()=>{if(activeGrant)activeGrant.status='REJECTED';});
      // No suspension between this check and returning an issued capability.
      alive(activeGrant,()=>{});
      return result;
    }catch(error){if(activeGrant&&activeGrant.status!=='REVOKED')activeGrant.status='REJECTED';throw error;}
  }
  async function handleInternal(input,guard,onGrant){
    let grant,started=false;
    try{
      guard();
      available();
      exact(input,['method','path','authorization','origin','cookie','contentType','contentEncoding','body']);
      if(input.method!=='POST'||input.path!==endpointPath)fail('NOT_FOUND',404);
      // This separate bearer surface accepts no browser-session authority or
      // cross-site request. No CORS permission is returned.
      if(input.origin!==null||input.cookie!==null)fail('BROWSER_AUTHORITY_REJECTED');
      if(input.contentEncoding!==null||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(input.contentType??''))fail('CONTENT_TYPE',415);
      if(typeof input.authorization!=='string'||!/^Bearer [A-Za-z0-9_-]{43,256}$/.test(input.authorization))fail('UNAUTHENTICATED',401);
      const token=input.authorization.slice(7);grant=tokens.get(sha256(token));
      if(!grant)fail('UNAUTHENTICATED',401);
      onGrant(grant);alive(grant,guard);
      if(grant.status==='IN_FLIGHT')fail('IN_FLIGHT',409);
      if(grant.status==='UNCERTAIN')fail('RECEIPT_UNCERTAIN',409);
      if(grant.status!=='ISSUED'&&grant.status!=='READY')fail('UNAVAILABLE',409);
      const cached=grant.status==='READY';
      if(!cached){grant.status='IN_FLIGHT';started=true;}
      if(typeof input.body!=='string'||new TextEncoder().encode(input.body).byteLength>CIRCUIT_ADVISORY_MAX_BYTES)fail('REQUEST_SIZE',413);
      if(input.body.includes(token))fail('SECRET_ECHO');
      const request=await parseCircuitAdvisoryRequest(input.body);
      if(request.experimentId!==grant.experimentId||request.proposalId!==grant.proposalId||request.agentId!==grant.agentId||
        request.processId!==grant.processId||request.policyDigest!==grant.policyDigest||canonicalJson(request.proposal)!==canonicalJson(grant.proposal))fail('REQUEST_SCOPE');
      if(cached){
        if(request.requestDigest!==grant.requestDigest)fail('REQUEST_ALREADY_CONSUMED',409);
        await facts(grant,guard);
        if(clock()>=grant.response.expiresAt)fail('RESPONSE_EXPIRED',410);
        alive(grant,guard);
        return {status:200,headers,body:canonicalJson(grant.response)};
      }
      grant.requestDigest=request.requestDigest;
      const observed=await facts(grant,guard),at=clock();
      const report=await evaluateCircuitSnapshot(observed.snapshot,{evaluatedAt:at,maxAgeSeconds:60});
      // The policy reference is an association for this incomplete request. It
      // does not supply an F1 operation binding. Thus the original report's
      // ownerMinimum still correctly says NO_BOUND_OWNER_POLICY.
      const response=await createCircuitAdvisoryResponse(request,report,{issuedAt:at,expiresAt:Math.min(at+60,grant.expiresAt),admittedSessionId:grant.sessionId});
      alive(grant,guard);
      const payload={schemaVersion:'aftercheck.circuit-advisory-receipt.v1',experimentId:grant.experimentId,
        request,response,admittedSessionId:grant.sessionId,bindingEvidenceDigest:observed.bindingDigest,
        snapshotDigest:report.snapshotDigest,reportDigest:report.digest,createdAt:at,
        delivery:'RESPONSE_COMPUTED_NOT_CONSUMPTION_PROOF',executionAuthorized:false};
      const receiptDigest=await digestBytes(new TextEncoder().encode(canonicalJson({domain:payload.schemaVersion,value:payload})));
      const receipt=immutable({...payload,receiptDigest});
      // Mark uncertain before entering external persistence. Timeout, failure
      // or changed authority cannot permit another fresh response to this key.
      grant.status='UNCERTAIN';
      const committed=exact(await commitReceipt(receipt),['committed','receiptDigest']);
      guard();
      if(committed.committed!==true||committed.receiptDigest!==receiptDigest)fail('RECEIPT_UNCERTAIN',503);
      await facts(grant,guard);
      if(clock()>=response.expiresAt)fail('RESPONSE_EXPIRED',410);
      alive(grant,guard);
      grant.response=response;grant.status='READY';
      return {status:200,headers,body:canonicalJson(response)};
    }catch(error){
      if(started&&grant&&grant.status==='IN_FLIGHT')grant.status='REJECTED';
      if(grant&&['CIRCUIT_ADVISORY_OPERATOR_SESSION_LOST','CIRCUIT_ADVISORY_CONNECTION_CHANGED','CIRCUIT_ADVISORY_POLICY_NOT_ACTIVE',
        'CIRCUIT_ADVISORY_PROVIDER_BINDING_CHANGED','CIRCUIT_ADVISORY_EXPIRED','CIRCUIT_ADVISORY_SYNCHRONOUS_LIVENESS_REQUIRED'].includes(error?.message))grant.status='REVOKED';
      return errorResponse(error);
    }
  }
  async function handle(input){
    let activeGrant;
    try{
      const result=await bounded(guard=>handleInternal(input,guard,g=>{activeGrant=g;}),()=>{
        if(activeGrant&&['IN_FLIGHT','UNCERTAIN'].includes(activeGrant.status))activeGrant.status='UNCERTAIN';
      });
      if(result.status===200){
        if(clock()>=activeGrant.response.expiresAt)fail('RESPONSE_EXPIRED',410);
        // Final linearization: no await between liveness and returned response.
        alive(activeGrant,()=>{});
      }
      return result;
    }catch(error){
      if(activeGrant&&['CIRCUIT_ADVISORY_SYNCHRONOUS_LIVENESS_REQUIRED','CIRCUIT_ADVISORY_OPERATOR_SESSION_LOST',
        'CIRCUIT_ADVISORY_EXPIRED','CIRCUIT_ADVISORY_DISABLED'].includes(error?.message))activeGrant.status='REVOKED';
      return errorResponse(error);
    }
  }
  return {
    admit,handle,
    revoke(ownerSessionId,experimentId){
      available();const grant=grants.get(id(experimentId));
      if(!grant||grant.ownerSessionId!==session(ownerSessionId))fail('OPERATOR_SESSION');
      grant.status='REVOKED';grant.response=null;
    },
    status(){return {enabled:enabled&&!closed,mounted:false,grants:grants.size,
      pending:[...grants.values()].filter(g=>['ADMITTING','IN_FLIGHT','UNCERTAIN'].includes(g.status)).length,
      uncertain:[...grants.values()].filter(g=>g.status==='UNCERTAIN').length,executionAuthority:'NONE',providerCalls:0};},
    close(){closed=true;for(const grant of grants.values()){grant.status='REVOKED';grant.response=null;}tokens.clear();grants.clear();},
  };
}
