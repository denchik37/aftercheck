// Circuit presentation only. Provider requests are fixed server operations;
// evidence replay runs in a separate pure worker. No permit reaches this module.
const root = document.querySelector('[data-circuit-panel]');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MAX_BYTES = 2_000_000;
const mode = root?.dataset.circuitMode ?? 'replay';
const live = mode === 'local' || mode === 'service';
const state = {data:null,csrf:null,authenticated:false,busy:false,ticket:0,applied:0,epoch:0,replay:null,replayText:null,
  worker:null,workerTask:0,workerPending:new Map(),confirmation:null,message:'',selectedSession:null,imported:false,lastFailure:false};
const human = value => String(value ?? 'Unavailable').replaceAll('_',' ').toLowerCase().replace(/^./, c => c.toUpperCase());
const date = value => value == null ? 'Not observed' : new Date(typeof value === 'number' ? value * 1000 : value).toISOString().replace('T',' ').replace(/\.\d+Z$/,' UTC');
const badge = (text,tone='neutral') => `<span class="badge ${tone}">${escape(text)}</span>`;
const empty = (title,copy) => `<div class="circuit-empty"><strong>${escape(title)}</strong><p>${escape(copy)}</p></div>`;
const snapshot = () => state.imported ? (state.replay?.snapshot ?? state.replay?.package?.snapshot ?? null) : state.authenticated ? state.data?.snapshot : null;
const report = () => state.imported ? state.replay?.report : state.authenticated ? state.data?.report : null;
function forgetPrivateSession() {
  // Imported files remain explicitly retained. Private server observations and
  // their revision belong to one authenticated session and cannot follow login.
  state.epoch++;state.data=null;state.csrf=null;state.authenticated=false;state.applied=0;
  state.confirmation=null;state.selectedSession=null;state.lastFailure=false;
}
function acceptSession(value) {
  if(value?.authenticated!==true){forgetPrivateSession();return false;}
  if(!/^[a-f0-9]{64}$/.test(value.csrfToken??''))throw new Error('CIRCUIT_SESSION_REJECTED');
  if(state.csrf!==value.csrfToken)forgetPrivateSession();
  state.csrf=value.csrfToken;state.authenticated=true;return true;
}
function observedSessions() {
  const sequence=value=>/^local-request-[1-9][0-9]{0,5}$/.test(value??'')?Number(value.slice(14)):null;
  const s=snapshot(),items=new Map((s?.sessions??[]).map(item=>[item.id,{...item,observationSource:'Provider read',observedAt:s.context.observedAt,requestSequence:sequence(s.context.requestId)}]));
  const actions=state.imported?(state.replay?.actions??[]):(state.data?.actionHistory??[]);
  for(const action of actions){
    const item=action.session,at=action.observedAt??action.context?.observedAt,order=sequence(action.requestId??action.context?.requestId),previous=items.get(item?.id);
    if(item&&Number.isSafeInteger(at)&&(!previous||at>previous.observedAt||at===previous.observedAt&&order!==null&&previous.requestSequence!==null&&order>previous.requestSequence))
      items.set(item.id,{...item,observationSource:(action.kind??action.context?.kind)==='stop'?'Stop response':'Start response',observedAt:at,requestSequence:order});
  }
  return [...items.values()];
}
const safeCode = value => /^CIRCUIT_[A-Z0-9_]{1,100}$|^TOWER_[A-Z0-9_]{1,100}$/.test(value ?? '') ? value : 'CIRCUIT_REQUEST_UNAVAILABLE';
function errorText(error) {
  const code = error?.code ?? error?.message;
  const messages = {
    CIRCUIT_PAPER_ONLY_WALLETS_REQUIRED:'Circuit returned a link with wallets selected. This connection was refused. Relink and leave every wallet unselected.',
    CIRCUIT_UNAUTHENTICATED:'Your Control Tower session ended. Sign in again before connecting Circuit.',
    TOWER_UNAUTHENTICATED:'Your Control Tower session ended. Sign in again before connecting Circuit.',
    CIRCUIT_AUTH_REQUIRED:'The Circuit connection expired or was revoked. Link your account again.',
    CIRCUIT_LINKING_NOT_QUALIFIED:'Hosted account linking is awaiting registration and deployment qualification. You can still import retained evidence.',
    CIRCUIT_UNAUTHORIZED:'The Circuit connection expired or was revoked. Link your account again. Retained evidence does not establish current access.',
    CIRCUIT_PERMIT_EXPIRED:'The Circuit permit has expired. Link your account again before reading new observations.',
    CIRCUIT_NOT_CONNECTED:'Link your Circuit account before requesting new observations.',
    CIRCUIT_WALLETS_NOT_ALLOWED:'Circuit returned selected wallets. This connection was refused. Relink and leave every wallet unselected.',
    CIRCUIT_START_UNRESOLVED:'A previous Paper start remains unresolved. Retry that request with its original identity or inspect and stop the session directly in Circuit.',
    CIRCUIT_PAPER_SESSION_OUTSTANDING:'A prior Paper qualification session has not been confirmed stopped. New starts are held; use its original Control Tower session for cleanup. A new login does not inherit stop authority.',
    CIRCUIT_ACTION_UNCERTAIN:'The previous Paper action remains uncertain. Resolve that request before starting another.',
    CIRCUIT_REQUEST_BUDGET_EXHAUSTED:'The bounded request budget is exhausted. Export your retained evidence and review the qualification record before continuing.',
    CIRCUIT_RATE_LIMITED:'Circuit is rate limiting requests. Wait for the indicated retry time, then refresh manually.',
    CIRCUIT_START_UNCERTAIN:'The start response is uncertain. Check Circuit and resolve the existing session before starting another.',
    CIRCUIT_CALLBACK_REJECTED:'The account-linking response could not be matched to this session. Start a fresh connection from this page.',
  };
  return messages[code] ?? `The request could not be completed (${safeCode(code)}). Retained observations are not a current account reading.`;
}
function notify(message) {state.message=message;const element=root?.querySelector('[data-circuit-message]');if(element)element.textContent=message;}
async function request(path,method='GET',body) {
  if (!live || !/^\/api\/(?:session|login|logout|circuit\/(?:status|connect|sync|start|stop|disconnect|export))$/.test(path)) throw new Error('CIRCUIT_ROUTE_REJECTED');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35_000);
  try {
    const response=await fetch(path,{method,mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
      headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),
        ...(method==='POST'&&state.csrf?{'X-Control-Tower-CSRF':state.csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    if(Number(response.headers.get('Content-Length')??0)>MAX_BYTES)throw new Error('CIRCUIT_RESPONSE_LIMIT');
    const reader=response.body?.getReader();if(!reader)throw new Error('CIRCUIT_RESPONSE_UNAVAILABLE');
    const chunks=[];let total=0;
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES){await reader.cancel();throw new Error('CIRCUIT_RESPONSE_LIMIT');}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const value of chunks){bytes.set(value,offset);offset+=value.byteLength;}
    let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new Error('CIRCUIT_RESPONSE_UNAVAILABLE');}
    if(!response.ok){
      if(response.status===401&&path!=='/api/login')forgetPrivateSession();
      const error=new Error(safeCode(data.error??data.code));error.code=error.message;error.status=response.status;throw error;
    }
    return data;
  }finally{clearTimeout(timer);}
}
function apply(data,ticket,epoch) {
  if(epoch!==state.epoch||ticket<state.applied||!state.authenticated)return false;
  if(mode==='local'&&data?.enabled===false&&data.status==='DISABLED'&&data.executionAuthorized===false){
    state.applied=ticket;state.data=data;state.imported=false;state.lastFailure=false;return true;
  }
  if(data?.schemaVersion!=='aftercheck.circuit-state.v1'||data.mode!=='PAPER_ONLY'||data.capabilities?.liveTrading!==false||
    !Number.isSafeInteger(data.revision)||state.data&&data.revision<state.data.revision)throw new Error('CIRCUIT_STATE_REJECTED');
  pageRegistration(data.registration);
  state.applied=ticket;state.data=data;state.imported=false;state.lastFailure=false;return true;
}
async function loadStatus() {
  if(!live||state.busy)return;
  const ticket=++state.ticket;let epoch=state.epoch;state.busy=true;render();
  try {
    const session=await request('/api/session');if(epoch!==state.epoch)return;
    if(!acceptSession(session)){
      state.message='Sign in to view this workspace’s Circuit connection. Previous private observations have been cleared.';return;
    }
    epoch=state.epoch;
    const data=await request('/api/circuit/status');if(apply(data,ticket,epoch)&&data.lastError)state.message=errorText(data.lastError);
  }catch(error){state.lastFailure=true;state.message=errorText(error);}
  finally{state.busy=false;render();}
}
async function command(name,input={}) {
  if(!live||!state.authenticated||state.busy)return;
  const ticket=++state.ticket,epoch=state.epoch;state.busy=true;render();
  try {
    const data=await request('/api/circuit/'+name,'POST',input);
    if(name==='connect'){
      const registration=pageRegistration(data.registration),current=pageRegistration(state.data?.registration);
      if(registration.appId!==current.appId||registration.redirectUri!==current.redirectUri)throw new Error('CIRCUIT_AUTHORIZATION_URL_REJECTED');
      location.assign(authorizationLink(data.authorizationUrl,registration));return;
    }
    if(apply(data,ticket,epoch)){
      state.message=name==='disconnect'?'The local connection has been removed. This does not revoke Circuit authorization or stop agents. Use Circuit connection settings to remove the app.':
        name==='start'?'Circuit returned the session shown below. This is Paper trading; inspect its actual activity and stop it after qualification.':
        name==='stop'?'Circuit returned a stop response. Inspect its status and retained activity; stopping does not close positions.':
        'The provider observation has been refreshed. Financial-policy verification remains unavailable for this API profile.';
      if(data.lastError)state.message=errorText(data.lastError);
    }
  }catch(error){
    const message=errorText(error);
    if(error.status===401){forgetPrivateSession();}
    else {try {apply(await request('/api/circuit/status'),ticket,epoch);} catch { /* Retain the last observation explicitly as stale. */ }}
    state.lastFailure=true;state.message=message;
  }
  finally{state.busy=false;render();}
}
// Match the server's nonsecret registration to this page's origin. A response
// cannot turn either known app ID into an arbitrary callback or provider URL.
function pageRegistration(value){
  const origin=location.origin,production=origin==='https://aftercheck-control-tower-p5fhe.ondigitalocean.app';
  const local=/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)&&Number(new URL(origin).port)<=65535;
  if(!production&&!local)throw new Error('CIRCUIT_REGISTRATION_REJECTED');
  const registered=production?'https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked':'http://127.0.0.1:4173/circuit/linked';
  const expected={appId:production?'control-tower-prod1':'control-tower',displayName:production?'Control Tower Production-1':'Control Tower',
    environment:production?'PRODUCTION':'DEVELOPMENT',redirectUri:origin+'/circuit/linked',registeredRedirectUri:registered,
    callbackRegistered:origin+'/circuit/linked'===registered};
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(expected).length||
    Object.keys(expected).some(key=>value[key]!==expected[key]))throw new Error('CIRCUIT_REGISTRATION_REJECTED');
  return expected;
}
function exactQuery(url,names){
  const keys=[...url.searchParams.keys()];
  return keys.length===names.length&&new Set(keys).size===keys.length&&keys.every(key=>names.includes(key));
}
function authorizationLink(value,registration){
  const r=pageRegistration(registration),url=new URL(value);
  if(url.origin!=='https://api.circuit.org'||url.pathname!=='/oauth/authorize'||url.username||url.password||url.hash||url.href!==value||
    !exactQuery(url,['response_type','client_id','redirect_uri','scope','state','code_challenge','code_challenge_method'])||
    url.searchParams.get('client_id')!==r.appId||url.searchParams.get('redirect_uri')!==r.redirectUri||
    url.searchParams.get('response_type')!=='code'||url.searchParams.get('scope')!==''||url.searchParams.get('code_challenge_method')!=='S256'||
    !/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('state')??'')||!/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('code_challenge')??''))
    throw new Error('CIRCUIT_AUTHORIZATION_URL_REJECTED');
  return url.href;
}
function providerLink(value,registration=state.data?.registration){
  try{
    const r=pageRegistration(registration),u=new URL(value);
    return u.href===value&&u.origin==='https://app.circuit.org'&&u.pathname==='/'&&!u.username&&!u.password&&!u.hash&&
      exactQuery(u,['app','return_url','connections'])&&u.searchParams.get('app')===r.appId&&u.searchParams.get('return_url')===r.redirectUri&&
      u.searchParams.get('connections')===''?u.href:null;
  }catch{return null;}
}
function connectionHtml() {
  if(!live)return `<div class="circuit-connection-top"><h3>Independent provider evidence</h3>${badge('OFFLINE REPLAY')}</div><p class="circuit-connection-copy">Import a Circuit observation package to inspect retained activity and recompute its evidence coverage. Its original live or synthetic provenance stays visible. This public viewer does not link accounts or request a permit.</p>${empty('No live account connection in this view','The authenticated Control Tower runtime provides account linking. Your imported file stays in this browser.')}`;
  if(!state.authenticated)return `<div class="circuit-connection-top"><h3>Private operator access</h3>${badge(state.busy?'WORKING':'SIGN IN REQUIRED')}</div><p class="circuit-connection-copy">Connect your Circuit account from an authenticated Control Tower session. Paper trading uses a separate simulated account.</p>${mode==='service'?`<form class="circuit-login" data-circuit-login><label for="circuit-access-code">Operator access code</label><input id="circuit-access-code" name="accessCode" type="password" autocomplete="off" required maxlength="160" placeholder="Code from the application operator" ${state.busy?'disabled':''}><div class="circuit-actions"><button class="button primary" type="submit" ${state.busy?'disabled':''}>Open integration</button></div><p class="help">${state.busy?'Checking operator access. Please wait.':'The code is sent only to this Control Tower service.'}</p></form>`:empty('Sign in to your local workspace','Use the access code displayed by the Control Tower startup command, then open Integrations.')}`;
  const d=state.data,status=d?.status??'DISCONNECTED',connected=status==='CONNECTED',expired=status==='EXPIRED';
  if(d?.enabled===false)return `<div class="circuit-connection-top"><h3>Enable the local Circuit adapter</h3>${badge('NOT ENABLED')}</div><p class="circuit-connection-copy">Circuit is optional. Start the local Control Tower with its documented <code>--circuit-ledger</code> option to enable a private, bounded provider connection.</p>${empty('Independent replay remains available','You can inspect a retained Circuit package below. No provider request has been made.')}`;
  if(d?.capabilities?.accountLinking===false)return `<div class="circuit-connection-top"><h3>Hosted linking is awaiting qualification</h3>${badge('CONNECTION HELD')}</div><p class="circuit-connection-copy">The operator must qualify this origin, provider registration and private runtime before account linking is enabled. No Circuit authorization is requested in this state.</p>${empty('Independent replay remains available','Import a retained provider package below to inspect its evidence coverage.')}<button class="text-button" type="button" data-circuit-action="logout">Sign out of this workspace</button>`;
  const settings=providerLink(d?.connectionsUrl);
  return `<div class="circuit-connection-top"><h3>${connected?'Circuit connected':expired?'Reconnect Circuit':'Connect your Circuit account'}</h3>${badge(state.busy?'WORKING':status,connected&&!state.lastFailure?'pass':'neutral')}</div>
    <p class="circuit-connection-copy">${connected?'Your link was checked for an empty wallet list. Refresh explicitly to read available agents and sessions. No background polling runs.':'Approve a Paper-only link in Circuit and leave every wallet unselected. A link containing a real wallet is refused before it can be used.'}</p>
    <div class="circuit-actions"><button class="button primary" type="button" data-circuit-action="connect" ${state.busy?'disabled':''}>${connected?'Relink account':'Connect Circuit'} <span aria-hidden="true">↗</span></button>${connected?`<button class="button" type="button" data-circuit-action="sync" ${state.busy?'disabled':''}>Refresh observations</button><button class="text-button" type="button" data-circuit-action="disconnect" ${state.busy?'disabled':''}>Disconnect locally</button>`:''}</div>
    <dl class="circuit-facts"><div><dt>Connection scope</dt><dd>Paper only · no selected wallets</dd></div><div><dt>Permit expiration</dt><dd>${escape(date(d?.permitExpiresAt))}</dd></div><div><dt>Last provider read</dt><dd>${escape(date(d?.lastSyncedAt))}${state.lastFailure?' · stale':d?.observationStatus==='STALE'?' · retained, stale':''}</dd></div><div><dt>Qualification budget</dt><dd>${d?.budget?`${escape(d.budget.requestsUsed)} / ${escape(d.budget.maxRequests)} requests · ${escape(d.budget.sessionStarts)} / ${escape(d.budget.maxSessions)} starts`:'Not established'}</dd></div></dl>
    ${settings?`<p class="help"><a href="${escape(settings)}" rel="noopener noreferrer" target="_blank">Manage authorization in Circuit ↗</a>. Removing the app there revokes provider access. Local disconnect alone does not stop agents or revoke access.</p>`:''}${mode==='service'?'<button class="text-button" type="button" data-circuit-action="logout">Sign out of this workspace</button>':''}`;
}
function observationLabel(s) {
  if(!s)return 'No provider evidence loaded';
  if(s.context?.provenance==='SYNTHETIC_FIXTURE')return 'SYNTHETIC FIXTURE · not genuine Circuit activity';
  return `${state.imported?'RETAINED PROVIDER OBSERVATION':'PROVIDER OBSERVATION'} · captured ${date(s.context?.observedAt)}${state.lastFailure?' · refresh failed; retained evidence':''}`;
}
function hasCleanupAuthority(s) {
  const ids=state.data?.cleanupSessionIds;
  // Current services supply owner-scoped cleanup identities. Preserve the old
  // running/error display only when that optional operational field is absent.
  const needsCleanup=ids===undefined?s.status!=='stopped'||s.hasProviderError===true:Array.isArray(ids)&&ids.includes(s.id);
  return state.authenticated&&s.environment==='PAPER'&&state.data?.ownedSessionIds?.includes(s.id)===true&&
    state.data?.capabilities?.paperStop===true&&needsCleanup;
}
function sessionHtml(s) {
  const paper=s.environment==='PAPER',canStop=live&&!state.imported&&hasCleanupAuthority(s);
  return `<article class="circuit-session"><div class="circuit-tags">${badge(paper?'PAPER':s.environment==='REAL_MONEY_UNSUPPORTED'?'REAL WALLET · UNSUPPORTED':'ENVIRONMENT UNAVAILABLE',paper?'neutral':'warning')}${badge('PROVIDER · '+human(s.status))}</div><h4>${escape(s.name)}</h4><p>Started ${escape(date(s.startedAt))}</p><p class="circuit-record-label">${escape(s.observationSource??'Provider read')} · observed ${escape(date(s.observedAt))}</p><dl class="circuit-facts"><div><dt>Provider value · USD</dt><dd>${escape(s.valueUsd??'Not priced')}</dd></div><div><dt>Provider P&amp;L · USD</dt><dd>${escape(s.pnlUsd??'Not priced')}</dd></div></dl><p class="circuit-unavailable">Provider valuations are retained decimal estimates. No shared-treasury reservation or onchain outcome is established.</p><div class="circuit-actions">${live&&!state.imported&&paper?`<button class="button compact" type="button" data-circuit-session="${escape(s.id)}" ${state.busy?'disabled':''}>Inspect activity</button>`:''}${canStop?`<button class="text-button" type="button" data-circuit-stop="${escape(s.id)}" ${state.busy?'disabled':''}>Stop paper session</button>`:''}</div><details><summary>Session identity</summary><p class="circuit-record-label">${escape(s.id)}<br>Agent ${escape(s.agentId)}</p></details></article>`;
}
function agentHtml(a) {
  const canStart=live&&!state.imported&&!state.lastFailure&&state.data?.capabilities?.paperStart&&a.paper===true;
  return `<article class="circuit-agent"><div class="circuit-tags">${badge(a.official?'CIRCUIT CATALOG':a.yours?'YOUR AGENT':'COMMUNITY')}${badge(a.paper===true?'PAPER AVAILABLE':a.paper===false?'WALLET REQUIRED':'PAPER UNCONFIRMED')}</div><h4>${escape(a.name)}</h4><p>${escape(a.description)}</p>${canStart?`<button class="button compact" type="button" data-circuit-start="${escape(a.id)}" ${state.busy?'disabled':''}>Start bounded paper test</button>`:''}<details><summary>Agent identity</summary><p class="circuit-record-label">${escape(a.id)}</p></details></article>`;
}
function amountsHtml(amounts) {return `<div class="circuit-amounts">${(amounts??[]).map(a=>`<span class="circuit-amount">${escape(a.amount)} ${escape(a.symbol??'asset unidentified')}${a.network?' · '+escape(a.network):''}</span>`).join('')}</div>`;}
function activityHtml(s) {
  if(s?.activity===null||s?.activity===undefined)return live&&!state.imported&&state.data?.capabilities?.accountLinking!==false?empty('Choose a session to inspect its activity','The session list and its activity are separate provider reads. Missing activity does not establish that nothing happened.'):empty('No activity page retained','Import a package containing the observed activity page. Missing activity does not establish that nothing happened.');
  if(!s.activity.length)return empty('No entries in this provider page','This is the page Circuit returned for the requested session. It is not proof of no trading activity.');
  return `<p class="circuit-record-label">Session ${escape(s.context?.query?.sessionId)} · ${s.activity.length} entries in this page</p><ol class="circuit-activity">${s.activity.map(a=>`<li><div class="circuit-activity-header"><span>${badge(human(a.kind))}${a.status?' '+badge('Provider · '+human(a.status)):''}</span><time>${escape(date(a.at))}</time></div><p>${escape(a.textIncluded?a.text:'Provider free text omitted from the export projection.')}</p>${amountsHtml(a.amounts)}${a.kind==='transaction'?'<p class="circuit-unavailable">Provider-reported activity. A successful provider status is not an Aftercheck financial-policy PASS.</p>':''}</li>`).join('')}</ol>${s.activityCursor&&live&&!state.imported?'<button class="button compact" type="button" data-circuit-action="older" '+(state.busy?'disabled':'')+'>Read older activity</button>':''}`;
}
function projectionHtml(s) {
  const proposals=s?.proposals;
  return `<section class="panel circuit-section"><div class="panel-heading"><div><p class="eyebrow">FINANCIAL EVIDENCE COVERAGE</p><h3>Keep the evidence boundary visible.</h3></div>${badge('UNSUPPORTED PROFILE','warning')}</div><p class="circuit-connection-copy">The partner response provides trade summaries and activity. It does not expose a qualified exact prepared action, bound owner policy or independently collected onchain outcome.</p><div class="circuit-four-values">${['Quoted output','Owner-required minimum','Encoded minimum','Observed onchain output'].map(label=>`<div><small>${label}</small><strong>—</strong><span>Not established</span></div>`).join('')}</div><p class="circuit-unavailable">Aftercheck policy verdict: UNKNOWN. Shared-capital coordination: unavailable for this profile. Circuit paper balances remain separate from the local treasury.</p>${proposals?.length?`<h4>Provider proposals</h4>${proposals.map(p=>`<div class="circuit-inline-session"><div><strong>${escape(p.title)}</strong><p class="circuit-record-label">${escape(p.id)}</p>${amountsHtml(p.amounts)}</div>${badge('Provider · '+human(p.status))}</div>`).join('')}`:''}<details><summary>Recomputed coverage report</summary><pre class="circuit-detail" data-circuit-report>${escape(JSON.stringify(report()??{status:'NO_EVIDENCE_LOADED'},null,2))}</pre></details></section>`;
}
function render() {
  if(!root)return;
  root.setAttribute('aria-busy',String(state.busy));
  const s=snapshot(),sessions=observedSessions(),agents=s?.agents??[],hasEvidence=Boolean(s);
  const canExport=live&&!state.imported&&hasEvidence&&state.authenticated;
  const canObserve=live&&!state.imported&&state.data?.capabilities?.accountLinking!==false;
  root.innerHTML=`<div class="circuit-heading"><div><div class="circuit-brand"><span class="circuit-monogram" aria-hidden="true">C</span><div><strong>Circuit</strong><small>EXTERNAL AGENT INTEGRATION</small></div></div><h2>Bring external agents into view.</h2><p>Inspect provider activity, keep simulated capital separate, and take a reproducible record with you.</p></div>${badge('PAPER TRADING')}</div>
    <p class="circuit-status-message" role="status" data-circuit-message>${escape(state.message)}</p>
    <div class="circuit-columns"><section class="panel">${connectionHtml()}</section><section class="panel"><div class="panel-heading"><div><p class="eyebrow">WHAT THIS PROFILE SUPPORTS</p><h3>Visibility with clear limits</h3></div></div><ul class="circuit-scope-list"><li><span>01</span><div>Agent discovery<small>Catalog availability and observed sessions are shown separately.</small></div></li><li><span>02</span><div>Paper activity<small>Simulated events and provider estimates retain their provenance.</small></div></li><li><span>03</span><div>Portable evidence<small>Recompute evidence coverage independently, with networking disabled.</small></div></li><li><span>—</span><div>Financial verification unavailable<small>No exact prepared-action check, treasury hold or execution authority.</small></div></li></ul></section></div>
    ${!state.imported&&state.authenticated&&state.data?.budget?.outstandingPaperSessions>0?`<div class="notice warning"><div><strong>Finish the prior Paper qualification session.</strong><p>A prior start has not been confirmed stopped. New starts are held. Use its original Control Tower session for cleanup; a new login does not inherit stop authority. If that session is unavailable, inspect and stop the agent in Circuit and retain the evidence for qualified reconciliation.</p></div></div>`:''}
    ${!state.imported&&state.data?.pendingAction?`<div class="notice warning"><div><strong>Resolve the existing paper action first.</strong><p>Status: ${escape(human(state.data.pendingAction.status))}. No new start will be sent while its result is uncertain. Check Circuit's actual sessions and retain the original request identity.</p>${state.data.pendingAction.target?'<button class="button compact" type="button" data-circuit-action="retry">Review recovery request</button>':''}</div></div>`:''}
    <section class="circuit-section"><div class="section-heading"><div><p class="eyebrow">OBSERVED EXTERNAL SESSIONS</p><h3>Session status, with its source</h3></div>${badge(sessions.length+' OBSERVED')}</div><p class="circuit-record-label">${escape(observationLabel(s))}</p>${sessions.length?`<div class="circuit-session-grid">${sessions.map(sessionHtml).join('')}</div>`:empty('No sessions observed',hasEvidence?'Circuit returned no current sessions in this reading. Stopped sessions may still have activity; absence from the running list does not prove a stop.':canObserve?'Connect and refresh, or import an evidence package. No agent activity has been generated for this view.':'Import a retained provider package. No live observations or agent controls are available in this view.')}</section>
    <section class="panel circuit-section"><div class="panel-heading"><div><p class="eyebrow">PROVIDER ACTIVITY</p><h3>Inspect the source observations</h3></div>${badge(state.imported?'RETAINED REPLAY':'EXPLICIT READS')}</div>${activityHtml(s)}</section>
    ${projectionHtml(s)}
    <section class="circuit-section"><div class="section-heading"><div><p class="eyebrow">AVAILABLE AGENT CATALOG</p><h3>Availability is not a running session.</h3></div>${badge(agents.length+' RETURNED')}</div><p>${canObserve?'Only agents that Circuit explicitly marks as Paper-compatible can be started here. Every start requires an operator confirmation.':'Catalog entries and Paper availability reflect the imported observation. This view cannot start an agent.'}</p>${agents.length?`<div class="circuit-catalog">${agents.map(agentHtml).join('')}</div>`:empty('No catalog loaded',canObserve?'Refresh the connection to request available agents. No strategy is started by viewing or selecting this page.':'Import a retained package containing the agent catalog. No provider request is made by this viewer.')}</section>
    <section class="panel circuit-section"><div class="panel-heading"><div><p class="eyebrow">PORTABLE PROVIDER EVIDENCE</p><h3>Recompute it yourself.</h3></div>${badge('NO NETWORK IN REPLAY')}</div><p class="circuit-connection-copy">The package contains selected observations and recomputed coverage. Digests detect changes; they do not prove provider honesty, wallet ownership or independent chronology.</p><div class="circuit-columns"><form class="circuit-import-form" data-circuit-import><label for="circuit-package-file">Circuit evidence package</label><input id="circuit-package-file" type="file" accept="application/json,.json" required><button class="button primary" type="submit" ${state.busy?'disabled':''}>Import &amp; replay</button><p class="help">Maximum 2 MB. No imported URL or code is executed.</p></form><div><div class="circuit-actions">${canExport?`<button class="button" type="button" data-circuit-action="export" ${state.busy?'disabled':''}>Download observation package ↓</button>`:''}${state.replayText?'<button class="button" type="button" data-circuit-action="download-import">Download retained package ↓</button>':''}</div><p class="help">Keep account-associated evidence private until you review it for publication.</p><details><summary>Independent command-line replay</summary><pre class="circuit-detail">npm run circuit:replay -- circuit-package.json</pre></details></div></div></section>
    <dialog class="circuit-confirm" data-circuit-confirm><h3 data-confirm-title></h3><p data-confirm-copy></p><label><input type="checkbox" data-confirm-check><span data-confirm-label></span></label><div class="circuit-actions"><button class="button" type="button" data-circuit-action="cancel-confirm">Cancel</button><button class="button primary" type="button" data-circuit-action="confirm" disabled>Confirm</button></div></dialog>`;
  renderInline(s);
}
function renderInline(s) {
  document.querySelectorAll('[data-circuit-activity]').forEach(target=>{
    target.hidden=!s;
    if(!s){target.innerHTML='';return;}
    target.innerHTML=`<div class="circuit-console"><p class="eyebrow">CIRCUIT · SEPARATE PROVIDER OBSERVATIONS</p><p class="circuit-record-label">${escape(observationLabel(s))}</p>${(s.activity??[]).slice(0,4).map(a=>`<article class="activity-item"><span class="activity-marker" aria-hidden="true"></span><div class="activity-copy"><strong>${escape(human(a.kind))}${a.status?' · provider '+escape(human(a.status)):''}</strong><p>${escape(a.textIncluded?a.text:'Provider text omitted')}</p><div class="activity-id">Paper context · observed page position ${escape(a.observationIndex)}</div></div><time>${escape(date(a.at).slice(11,19))}</time></article>`).join('')||'<p class="help">Connection observations are loaded. Select a provider session to inspect its separate activity page.</p>'}<button class="text-button" type="button" data-view="integrations">Inspect Circuit evidence →</button></div>`;
  });
  document.querySelectorAll('[data-circuit-agents]').forEach(target=>{
    const sessions=observedSessions();
    target.innerHTML=`<div class="panel circuit-teaser"><div><p class="eyebrow">EXTERNAL AGENTS · CIRCUIT</p><h3>${sessions.length?'Observed provider sessions':live?'Connect independent agents':'External agent evidence'}</h3><p>${sessions.length?escape(observationLabel(s)):live?'Inspect provider observations in a separate Paper environment. The local treasury and reference-agent commitments stay distinct.':'Import retained Circuit observations and inspect their evidence coverage. Account linking is unavailable in this public viewer.'}</p>${sessions.map(x=>`<div class="circuit-inline-session"><strong>${escape(x.name)}</strong>${badge(x.environment==='PAPER'?'PAPER · '+human(x.status):x.environment==='REAL_MONEY_UNSUPPORTED'?'REAL WALLET · UNSUPPORTED':'ENVIRONMENT UNAVAILABLE')}</div>`).join('')}</div><button class="button" type="button" data-view="integrations">Open integration →</button></div>`;
  });
  document.querySelectorAll('[data-circuit-operations]').forEach(target=>{
    target.innerHTML=s?`<section class="panel circuit-section"><p class="eyebrow">CIRCUIT · SEPARATE PROVIDER EVIDENCE</p><h3>External activity has its own evidence scope.</h3><p class="circuit-record-label">${escape(observationLabel(s))}</p><p class="circuit-unavailable">No supported prepared-call binding or onchain policy verdict is available. Provider success does not replace an F1 assessment.</p><button class="text-button" data-view="integrations" type="button">Inspect provider activity →</button></section>`:'';
  });
}
function confirmAction(kind,id,idempotencyKey=null) {
  const s=snapshot(),item=kind==='start'?s?.agents?.find(a=>a.id===id):observedSessions().find(x=>x.id===id);
  if(!item||state.busy)return;
  state.confirmation={kind,id,idempotencyKey:idempotencyKey??crypto.randomUUID()};
  const dialog=root.querySelector('[data-circuit-confirm]');
  dialog.querySelector('[data-confirm-title]').textContent=kind==='start'?'Start a Circuit paper test?':'Stop this paper session?';
  dialog.querySelector('[data-confirm-copy]').textContent=idempotencyKey?`Retry the unresolved ${kind} for “${item.name}” using the original request identity. This asks Circuit to resolve the existing action; it does not authorize a different strategy or a real wallet.`:kind==='start'?`Circuit will start “${item.name}” immediately on its own simulated account. Paper runs may be public on Circuit. Use a public strategy and stop the test after inspecting a bounded activity window.`:`Circuit will stop “${item.name}”. Stopping does not close positions; the returned status and errors need to be inspected.`;
  dialog.querySelector('[data-confirm-label]').textContent=kind==='start'?'I confirm this Paper-only test, with no selected real wallet, and will stop it after qualification.':'I confirm stopping this session created through Control Tower.';
  dialog.querySelector('[data-confirm-check]').checked=false;dialog.querySelector('[data-circuit-action="confirm"]').disabled=true;dialog.showModal();
}
function saveText(text,name) {const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function exportEvidence() {
  if(state.busy)return;state.busy=true;render();
  try{const value=await request('/api/circuit/export');saveText(JSON.stringify(value,null,2)+'\n','circuit-package.json');state.message='Downloaded the current retained observation package. Review it before any public sharing.';}
  catch(error){state.message=errorText(error);}finally{state.busy=false;render();}
}
async function logout() {
  if(state.busy)return;state.busy=true;
  try {await request('/api/logout','POST',{});forgetPrivateSession();state.message='Signed out. Circuit agents are not stopped by signing out. Inspect any remaining session directly in Circuit.';}
  catch(error){state.message=errorText(error);}finally{state.busy=false;render();}
}
function compute(task,input) {
  function reset(code){state.worker?.terminate();state.worker=null;for(const entry of state.workerPending.values()){clearTimeout(entry.timer);entry.reject(new Error(code));}state.workerPending.clear();}
  if(!state.worker){
    state.worker=new Worker('./circuit-replay-worker.js',{type:'module'});
    state.worker.onmessage=event=>{
      const entry=state.workerPending.get(event.data?.id);if(!entry)return;
      clearTimeout(entry.timer);state.workerPending.delete(event.data.id);
      event.data.ok?entry.resolve(event.data.result):entry.reject(new Error(safeCode(event.data.error)));
    };
    state.worker.onerror=()=>reset('CIRCUIT_REPLAY_UNAVAILABLE');
  }
  const id=++state.workerTask;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reset('CIRCUIT_REPLAY_TIME_LIMIT'),20_000);
    state.workerPending.set(id,{resolve,reject,timer});
    state.worker.postMessage({id,task,...(input===undefined?{}:{input})});
  });
}
async function importEvidence(file) {
  if(!file||state.busy)return;
  state.busy=true;state.replay=null;state.replayText=null;state.imported=true;state.epoch++;render();
  try {
    if(file.size>MAX_BYTES)throw new Error('CIRCUIT_PACKAGE_LIMIT');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    const result=await compute('replay',text);
    state.replay=result;state.replayText=text;state.message='Recomputed the retained provider package. It creates no live connection, reservation or execution authority.';
  }catch(error){state.message=`The package was rejected (${safeCode(error?.message)}). No imported verdict was accepted.`;}
  finally{state.busy=false;render();}
}
if(root){
  root.classList.add('circuit-panel');render();
  root.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.dataset.circuitSession){state.selectedSession=b.dataset.circuitSession;void command('sync',{sessionId:b.dataset.circuitSession});return;}
    if(b.dataset.circuitStart){confirmAction('start',b.dataset.circuitStart);return;}
    if(b.dataset.circuitStop){confirmAction('stop',b.dataset.circuitStop);return;}
    switch(b.dataset.circuitAction){
      case 'connect':void command('connect');break;
      case 'sync':void command('sync');break;
      case 'disconnect':state.epoch++;void command('disconnect');break;
      case 'logout':void logout();break;
      case 'retry':{const p=state.data?.pendingAction;if(p?.target&&p.idempotencyKey)confirmAction(p.kind,p.target,p.idempotencyKey);break;}
      case 'export':void exportEvidence();break;
      case 'download-import':if(state.replayText)saveText(state.replayText,'circuit-retained-package.json');break;
      case 'older':{const s=snapshot();if(s?.activityCursor&&s.context.query.sessionId)void command('sync',{sessionId:s.context.query.sessionId,cursor:s.activityCursor});break;}
      case 'cancel-confirm':root.querySelector('[data-circuit-confirm]').close();state.confirmation=null;break;
      case 'confirm':{
        const c=state.confirmation;if(!c||!root.querySelector('[data-confirm-check]').checked)return;
        root.querySelector('[data-circuit-confirm]').close();state.confirmation=null;
        void command(c.kind,{[c.kind==='start'?'agentId':'sessionId']:c.id,confirmed:true,idempotencyKey:c.idempotencyKey});break;
      }
    }
  });
  root.addEventListener('change',event=>{if(event.target.matches('[data-confirm-check]'))root.querySelector('[data-circuit-action="confirm"]').disabled=!event.target.checked;});
  root.addEventListener('submit',async event=>{
    if(event.target.matches('[data-circuit-import]')){event.preventDefault();void importEvidence(root.querySelector('#circuit-package-file').files?.[0]);}
    if(event.target.matches('[data-circuit-login]')){
      event.preventDefault();if(state.busy)return;const input=root.querySelector('#circuit-access-code'),accessCode=input.value;input.value='';state.busy=true;render();
      try{const result=await request('/api/login','POST',{accessCode});acceptSession(result);state.message='';}
      catch(error){state.message=errorText(error);}finally{state.busy=false;await loadStatus();}
    }
  });
  const connectedViews=new Set(['overview','agents','operations','integrations']);
  // Navigation rechecks only this server's session and cached observations.
  // It never invokes a provider synchronization or runs a polling timer.
  document.addEventListener('click',event=>{const b=event.target.closest('[data-view]');if(b&&live&&connectedViews.has(b.dataset.view))void loadStatus();});
  window.addEventListener('hashchange',()=>{if(connectedViews.has(location.hash.slice(1))&&live)void loadStatus();});
  window.addEventListener('pageshow',event=>{if(event.persisted&&live){forgetPrivateSession();render();void loadStatus();}});
  if(mode==='service'||live&&location.hash==='#integrations')void loadStatus();
  // Load the pure graph once while online. Later replay can run with network disabled.
  void compute('ready').catch(()=>notify('Offline replay could not initialize. Reload from the verified application origin.'));
}
