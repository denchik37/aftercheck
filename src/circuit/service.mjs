/** Session-scoped Circuit orchestration. Permits exist only in this process. */
import {CircuitOAuth, circuitConnectionsUrl} from './oauth.ts';
import {normalizeCircuitLink, normalizeCircuitAction} from '../circuit-contracts.ts';
import {exportCircuitPackage} from '../circuit-package.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = code => {throw new Error(code);};
const fields = (value, required, optional=[]) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      required.some(key=>!Object.hasOwn(value,key)) || Object.keys(value).some(key=>![...required,...optional].includes(key)))
    fail('CIRCUIT_REQUEST_FIELDS');
};
const errorView = error => ({code:/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(error?.code??error?.message)?error.code??error.message:'CIRCUIT_REQUEST_FAILED',
  requestId:typeof error?.requestId==='string'&&/^[A-Za-z0-9_.:-]{1,160}$/.test(error.requestId)?error.requestId:null,
  retryAfterMs:Number.isSafeInteger(error?.retryAfterMs)&&error.retryAfterMs>=0?Math.min(error.retryAfterMs,3_600_000):null});

export function createCircuitService({redirectUri,clientId, transport, sourceSha=null, now=Date.now,
  provenance='LIVE_PROVIDER_OBSERVATION', sessionAlive=()=>false,linkingEnabled=true}={}) {
  if(typeof linkingEnabled!=='boolean')fail('CIRCUIT_LINKING_CONFIGURATION');
  if(!transport || typeof transport.read!=='function' || typeof transport.summary!=='function') fail('CIRCUIT_TRANSPORT_REQUIRED');
  if(sourceSha!==null&&!/^[a-f0-9]{40}$/.test(sourceSha)) fail('CIRCUIT_SOURCE_SHA');
  if(!['LIVE_PROVIDER_OBSERVATION','SYNTHETIC_FIXTURE'].includes(provenance)) fail('CIRCUIT_PROVENANCE');
  const allowControlledLoopback=provenance==='SYNTHETIC_FIXTURE';
  const oauth = new CircuitOAuth({redirectUri,clientId,now,allowControlledLoopback}), records = new Map();
  let closed=false;
  function record(sessionId) {
    if(closed || !/^[a-f0-9]{64}$/.test(sessionId) || !sessionAlive(sessionId)) fail('CIRCUIT_SESSION_REQUIRED');
    if(!records.has(sessionId)) records.set(sessionId, {status:'DISCONNECTED',revision:0,permit:null,permitExpiresAt:null,
      snapshot:null,report:null,package:null,lastError:null,lastSyncedAt:null,observationStatus:'NONE',
      ownedSessions:new Map(),ownedEpochs:new Map(),pendingAction:null,actionHistory:[],actions:[],busy:false,generation:0,linkExpiresAt:null});
    return records.get(sessionId);
  }
  function expire(r) {
    if(r.permit && Date.parse(r.permitExpiresAt)<=now()) {
      r.permit=null;r.status='EXPIRED';r.observationStatus=r.snapshot?'STALE':'NONE';r.revision++;
      r.lastError={code:'CIRCUIT_PERMIT_EXPIRED',requestId:null,retryAfterMs:null};
    }
    if(r.status==='CONNECTING' && r.linkExpiresAt<=now()) {
      r.status='ERROR';r.lastError={code:'CIRCUIT_LINK_EXPIRED',requestId:null,retryAfterMs:null};r.revision++;
    }
    if(r.snapshot && Math.floor(now()/1000)-r.snapshot.context.observedAt>300)r.observationStatus='STALE';
  }
  function summary(b) {
    return {requestsUsed:b.requestsUsed,maxRequests:b.requestLimit,sessionStarts:b.startAttempts,maxSessions:b.startLimit,
      retryAfterMs:b.retryAfterMs??null,unresolvedStartAttempts:b.unresolvedStartAttempts??0,
      outstandingPaperSessions:b.outstandingPaperSessions};
  }
  async function state(sessionId) {
    const b=await transport.summary();
    const r=record(sessionId);expire(r);
    // Operational controls disclose only this original operator's current-
    // generation ownership. The global outstanding warning remains count-only.
    const cleanupSessionIds=r.status==='CONNECTED'?[...r.ownedSessions.values()].filter(s=>
      (s.status!=='stopped'||s.hasProviderError||!b.stoppedSessionIds.includes(s.id))&&r.ownedEpochs.get(s.id)===r.generation).map(s=>s.id):[];
    return {schemaVersion:'aftercheck.circuit-state.v1',enabled:true,status:r.status,revision:r.revision,mode:'PAPER_ONLY',
      permitExpiresAt:r.permitExpiresAt,snapshot:r.snapshot,report:r.report,observationStatus:r.observationStatus,
      lastSyncedAt:r.lastSyncedAt,lastError:r.lastError,budget:summary(b),registration:oauth.registration,
      connectionsUrl:circuitConnectionsUrl(redirectUri,oauth.clientId,{allowControlledLoopback}),
      capabilities:{accountLinking:linkingEnabled,paperStart:r.status==='CONNECTED'&&!r.busy&&!r.pendingAction&&!b.retryAfterMs&&
        !b.unresolvedStartAttempts&&b.outstandingPaperSessions===0&&b.startAttempts<2&&b.requestsRemaining>=4,
        paperStop:r.status==='CONNECTED'&&!r.busy&&!b.retryAfterMs&&cleanupSessionIds.length>0,
        liveTrading:false,cooperativeFeedback:false,capitalCoordination:false,exactPreparedActions:false},
      ownedSessionIds:[...r.ownedSessions.keys()],ownedSessions:[...r.ownedSessions.values()],cleanupSessionIds,
      pendingAction:r.pendingAction?{kind:r.pendingAction.kind,target:r.pendingAction.target,idempotencyKey:r.pendingAction.idempotencyKey,status:r.pendingAction.status}:null,
      actionHistory:r.actionHistory};
  }
  function credential(sessionId) {
    const r=record(sessionId);expire(r);
    if(!r.permit || r.status!=='CONNECTED')fail('CIRCUIT_NOT_CONNECTED');
    return r;
  }
  function dispatchGuard(r,sessionId,generation,permit=null,connecting=false) {
    return ()=>{
      if(closed||records.get(sessionId)!==r||!sessionAlive(sessionId)||r.generation!==generation||
        r.status!==(connecting?'CONNECTING':'CONNECTED')||(permit!==null&&r.permit!==permit))fail('CIRCUIT_CONNECTION_CHANGED');
      if(permit!==null&&r.permitExpiresAt!==null&&Date.parse(r.permitExpiresAt)<=now())fail('CIRCUIT_PERMIT_EXPIRED');
    };
  }
  function safeResponse(response, permit) {
    // Unknown fields are dropped by the normalizer. Never let a provider echo a
    // reusable credential through even an allowlisted display string.
    let nodes=0;
    function scan(value,depth=0){
      if(++nodes>100_000||depth>48)fail('CIRCUIT_RESPONSE_COMPLEXITY');
      if(typeof value==='string'){if(permit&&value.includes(permit))fail('CIRCUIT_SECRET_ECHO_REJECTED');return;}
      if(value&&typeof value==='object')for(const [key,item]of Object.entries(value)){
        if(permit&&key.includes(permit))fail('CIRCUIT_SECRET_ECHO_REJECTED');scan(item,depth+1);
      }
    }
    scan(response.data);
    return response;
  }
  async function acceptSnapshot(r,response,query,generation) {
    safeResponse(response,r.permit);
    const snapshot=normalizeCircuitLink(response.data,{requestId:'local-request-'+response.requestNumber,
      observedAt:response.observedAt,sourceSha,provenance,query});
    // A successful HTTP response with wallets is not a paper-only connection.
    if(snapshot.wallets.length!==0)fail('CIRCUIT_WALLETS_NOT_ALLOWED');
    if(Date.parse(snapshot.permitExpiresAt)<=now())fail('CIRCUIT_PERMIT_EXPIRED');
    const artifact=await exportCircuitPackage(snapshot,{actions:r.actions});
    if(r.generation!==generation)fail('CIRCUIT_CONNECTION_CHANGED');
    r.snapshot=snapshot;r.report=artifact.report;r.package=artifact;r.permitExpiresAt=snapshot.permitExpiresAt;
    r.lastSyncedAt=response.observedAt;r.lastError=null;r.observationStatus='CURRENT';r.revision++;
    // Only observed terminal statuses close an owned session; list absence does not.
    for(const observed of snapshot.sessions)if(r.ownedSessions.has(observed.id)&&observed.environment==='PAPER'&&
      observed.agentId===r.ownedSessions.get(observed.id).agentId){r.ownedSessions.set(observed.id,observed);r.ownedEpochs.set(observed.id,generation);}
    return snapshot;
  }
  function failed(r,error) {
    r.lastError=errorView(error);r.observationStatus=r.snapshot?'STALE':'NONE';r.revision++;
    if(/EXPIRED|UNAUTHORIZED|AUTHENTICATION|AUTH_REJECTED|PERMIT_REVOKED/.test(r.lastError.code)) {
      r.permit=null;r.status='EXPIRED';
    }else if(/WALLET|SECRET_ECHO|ENVIRONMENT/.test(r.lastError.code)) {
      r.permit=null;r.status='ERROR';
    }
  }
  function acquire(r){if(r.busy)fail('CIRCUIT_OPERATION_BUSY');r.busy=true;}
  async function syncInternal(sessionId,query={}) {
    const r=credential(sessionId),generation=r.generation,permit=r.permit,guard=dispatchGuard(r,sessionId,generation,permit);
    const response=await transport.read(permit,query,guard);guard();
    return await acceptSnapshot(r,response,query,generation);
  }
  async function begin(sessionId,sessionExpiresAt) {
    if(!linkingEnabled)fail('CIRCUIT_LINKING_NOT_QUALIFIED');
    const r=record(sessionId);if(r.busy||r.pendingAction)fail('CIRCUIT_OPERATION_BUSY');
    // Approval of another link invalidates the old permit at the provider. Never
    // restore an older credential after a failed callback or cancelled relink.
    r.permit=null;r.permitExpiresAt=null;r.status='CONNECTING';r.generation++;r.revision++;
    r.observationStatus=r.snapshot?'STALE':'NONE';r.lastError=null;
    const result=oauth.begin(sessionId,sessionExpiresAt);r.linkExpiresAt=result.expiresAt;
    return result;
  }
  async function callback(url,cookie) {
    let pending;
    try {pending=oauth.consume(url,cookie,sessionAlive);}
    catch(error){const r=records.get(error.sessionId);if(r){r.status='ERROR';failed(r,error);}throw error;}
    const r=record(pending.sessionId);
    if(pending.denied){r.status='DISCONNECTED';r.lastError={code:'CIRCUIT_LINK_DENIED',requestId:null,retryAfterMs:null};r.revision++;return;}
    acquire(r);const generation=r.generation;
    try{
      const exchanged=await transport.exchangeCode({code:pending.code,codeVerifier:pending.codeVerifier,redirectUri:pending.redirectUri,clientId:pending.clientId},dispatchGuard(r,pending.sessionId,generation,null,true));
      if(r.generation!==generation||!sessionAlive(pending.sessionId))fail('CIRCUIT_CONNECTION_CHANGED');
      r.permit=exchanged.data.access_token;
      const guard=dispatchGuard(r,pending.sessionId,generation,r.permit,true);
      const response=await transport.read(r.permit,{includeAgents:true},guard);guard();
      await acceptSnapshot(r,response,{includeAgents:true},generation);
      r.status='CONNECTED';r.revision++;
    }catch(error){r.permit=null;r.status='ERROR';failed(r,error);throw new Error(errorView(error).code);}
    finally{r.busy=false;}
  }
  async function sync(sessionId,input={}) {
    fields(input,[],['sessionId','chatId','cursor']);
    if(input.sessionId!==undefined&&!UUID.test(input.sessionId))fail('CIRCUIT_SESSION_ID');
    if(input.chatId!==undefined&&!UUID.test(input.chatId))fail('CIRCUIT_CHAT_ID');
    if(input.sessionId!==undefined&&input.chatId!==undefined)fail('CIRCUIT_REQUEST_FIELDS');
    if(input.cursor!==undefined&&(typeof input.cursor!=='string'||input.cursor.length<1||input.cursor.length>1024||!input.sessionId))fail('CIRCUIT_ACTIVITY_CURSOR');
    const r=credential(sessionId);
    if(input.sessionId){const known=r.snapshot?.sessions.find(s=>s.id===input.sessionId)??r.ownedSessions.get(input.sessionId);
      if(!known||known.environment!=='PAPER')fail('CIRCUIT_PAPER_SESSION_REQUIRED');}
    acquire(r);
    try{await syncInternal(sessionId,{includeAgents:true,...input});}
    catch(error){failed(r,error);throw error;}
    finally{r.busy=false;}
    return state(sessionId);
  }
  async function action(sessionId,input,kind) {
    fields(input,[kind==='start'?'agentId':'sessionId','confirmed','idempotencyKey']);
    if(input.confirmed!==true)fail('CIRCUIT_OPERATOR_CONFIRMATION_REQUIRED');
    if(!UUID.test(input.idempotencyKey)||!UUID.test(input.agentId??input.sessionId))fail('CIRCUIT_ACTION_ID');
    const r=credential(sessionId);acquire(r);const generation=r.generation;
    let dispatchBudget=null,previousPending=r.pendingAction;
    try{
      if(r.pendingAction && (r.pendingAction.idempotencyKey!==input.idempotencyKey || r.pendingAction.kind!==kind ||
          r.pendingAction.target!==(input.agentId??input.sessionId)))fail('CIRCUIT_ACTION_UNCERTAIN');
      const prior=r.actionHistory.find(h=>h.idempotencyKey===input.idempotencyKey);
      if(prior){
        if(prior.kind!==kind||prior.target!==(input.agentId??input.sessionId))fail('CIRCUIT_IDEMPOTENCY_CONFLICT');
        if(!(kind==='stop'&&r.pendingAction?.status==='STOP_CLEANUP_UNRESOLVED')){r.busy=false;return state(sessionId);}
      }
      if(kind==='start'){
        const budget=await transport.summary();
        if(budget.outstandingPaperSessions!==0)fail('CIRCUIT_PAPER_SESSION_OUTSTANDING');
        if(budget.requestsRemaining<4)fail('CIRCUIT_CLEANUP_BUDGET_REQUIRED');
        const fresh=await syncInternal(sessionId,{includeAgents:true});
        const agent=fresh.agents?.find(a=>a.id===input.agentId);
        if(!agent||agent.paper!==true)fail('CIRCUIT_PAPER_AGENT_REQUIRED');
      }else{
        const owned=r.ownedSessions.get(input.sessionId);
        if(!owned||owned.environment!=='PAPER'||r.ownedEpochs.get(input.sessionId)!==generation)fail('CIRCUIT_OWNED_PAPER_SESSION_REQUIRED');
        // A terminal GET can update the display without completing durable
        // cleanup. Keep the original owner's explicit stop available until the
        // transport has retained an error-free terminal stop response.
        if(owned.status==='stopped'&&!owned.hasProviderError&&(await transport.summary()).stoppedSessionIds.includes(input.sessionId)){
          r.busy=false;return state(sessionId);
        }
        // The authenticated connection was already checked as wallet-free, and
        // this exact session was observed as Paper when created by this session.
      }
      r.pendingAction={kind,target:input.agentId??input.sessionId,idempotencyKey:input.idempotencyKey,status:'SUBMISSION_UNCERTAIN'};
      r.revision++;
      dispatchBudget=(await transport.summary()).requestsUsed;
      const guard=dispatchGuard(r,sessionId,generation,r.permit);guard();
      const response=kind==='start'?await transport.startPaper(r.permit,{agentId:input.agentId,idempotencyKey:input.idempotencyKey},guard):
        await transport.stopPaper(r.permit,{sessionId:input.sessionId,idempotencyKey:input.idempotencyKey},guard);
      guard();
      safeResponse(response,r.permit);
      const observation=normalizeCircuitAction(response.data,{requestId:'local-request-'+response.requestNumber,
        observedAt:response.observedAt,sourceSha,provenance,kind,targetId:input.agentId??input.sessionId,idempotencyKey:input.idempotencyKey});
      const observed=observation.session;
      if(observed.environment!=='PAPER'||(kind==='start'&&observed.agentId!==input.agentId)||
          (kind==='stop'&&(observed.id!==input.sessionId||observed.agentId!==r.ownedSessions.get(input.sessionId)?.agentId)))
        fail('CIRCUIT_ACTION_IDENTITY_CONFLICT');
      if(r.generation!==generation)fail('CIRCUIT_CONNECTION_CHANGED');
      r.ownedSessions.set(observed.id,observed);r.ownedEpochs.set(observed.id,generation);
      r.actionHistory.push({kind,target:input.agentId??input.sessionId,idempotencyKey:input.idempotencyKey,
        requestId:'local-request-'+response.requestNumber,providerRequestId:response.requestId,observedAt:response.observedAt,
        session:observed,provenance});
      r.actions.push(observation);
      const artifact=await exportCircuitPackage(r.snapshot,{actions:r.actions});
      r.package=artifact;r.report=artifact.report;
      r.pendingAction=kind==='stop'&&(observed.status!=='stopped'||observed.hasProviderError)?
        {kind,target:input.sessionId,idempotencyKey:input.idempotencyKey,status:'STOP_CLEANUP_UNRESOLVED'}:null;
      r.lastError=null;r.revision++;r.busy=false;
      return state(sessionId);
    }catch(error){
      // Local budget/cooldown rejection occurs before dispatch. Preserve a prior
      // unresolved action, but do not manufacture submission uncertainty for a
      // new request the durable transport ledger proves was never sent.
      if(dispatchBudget!==null){
        try{if((await transport.summary()).requestsUsed===dispatchBudget)r.pendingAction=previousPending;}
        catch{/* Unavailable accounting cannot prove non-dispatch. Preserve uncertainty. */}
      }
      failed(r,error);throw error;
    }
    finally{r.busy=false;}
  }
  async function disconnect(sessionId) {
    const r=record(sessionId);r.generation++;oauth.forget(sessionId);r.permit=null;r.status='DISCONNECTED';r.permitExpiresAt=null;
    r.observationStatus=r.snapshot?'STALE':'NONE';r.lastError=null;r.revision++;
    return state(sessionId);
  }
  return {registration:oauth.registration,begin,callback,status:state,sync,start:(id,input)=>action(id,input,'start'),stop:(id,input)=>action(id,input,'stop'),disconnect,
    export(sessionId){const r=record(sessionId);if(!r.package)fail('CIRCUIT_EVIDENCE_UNAVAILABLE');return r.package;},
    forget(sessionId){oauth.forget(sessionId);const r=records.get(sessionId);if(r){r.permit=null;r.generation++;}records.delete(sessionId);},
    async close(){if(closed)return;closed=true;oauth.close();for(const r of records.values()){r.permit=null;r.generation++;}records.clear();await transport.close?.();}};
}
