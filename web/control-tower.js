// Local application presentation only. F1, F2 and F3 own all financial
// decisions. Amount formatting never supplies a budget or admission result.
import {createTreasuryWorkspace,createLocalOperationPresentation,arrangePreparationHistory} from './treasury-workspace.js';
const $ = id => document.getElementById(id);
const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty = value => JSON.stringify(value, null, 2);
const MAX_IMPORT_BYTES = 8_000_000;
const VIEWS = new Set(['overview', 'mandate', 'agents', 'operations', 'evidence', 'integrations']);
const STRATEGIES = {
  clock: {name: 'Clock', title: 'Scheduled purchase', mark: '◷', description: 'A due schedule proposes a fixed-size purchase. Owner output requirements stay unchanged.'},
  echo: {name: 'Echo', title: 'Copy-trading reference', mark: '≋', description: 'An explicitly labeled demo leader event triggers a purchase against the same treasury.'},
  tide: {name: 'Tide', title: 'Allocation rebalance', mark: '∿', description: 'A deterministic target-allocation rule proposes the excess input balance for rebalancing.'}
};
const state = {data: null, csrf: null, view: 'overview', operationId: null, busy: false, pendingCommand: null,
  requestGeneration: 0, appliedTicket: 0, nextTicket: 0, stateRequest: null, draftId: null, draftDirty: false, draftBaseRevision: null,
  sample: null, sampleId: null, sampleSelection: null, sampleLoading: false, sampleError: null,
  sampleGeneration: 0, exportOperationId: null, exportConformanceId: null, replay: null, details: new Map(),
  ready: false, loadError: null, inspectionReturn: null};
let treasuryWorkspace = null;

function human(value) {
  const labels = {ALLOW_ADVISORY: 'Advisory allow', DENY: 'Denied', DENIED: 'Denied', ACCEPTED: 'Accepted',
    HELD_UNHANDED: 'Held · awaiting handoff', HANDOFF_STARTED: 'Handoff recorded', SETTLED_AWAITING_SNAPSHOT: 'Observed · awaiting snapshot',
    CLOSED_SETTLED: 'Settled', CLOSED_UNUSED: 'Closed unused', SUBMISSION_UNCERTAIN: 'Submission uncertain',
    RECORDED_PROSPECTIVELY_LOCAL: 'Locally recorded before quotation', CURRENT_LOCAL_SESSION: 'Current local session',
    IDEMPOTENT_RESULT_HISTORICAL_ONLY: 'Recovered historical result', ALLOW: 'Allow', FRESH: 'Fresh at comparison',
    LOCAL_EVM: 'Local EVM', LOCAL_EVM_SIMULATION: 'Genuine local Quoter', SYNTHETIC_FIXTURE: 'Synthetic fixture',
    AWAIT_SEPARATE_OWNER_HANDOFF: 'Await separate operator handoff', WAIT_UNCHANGED_OWNER_POLICY: 'Wait · owner policy unchanged'};
  if (value === null || value === undefined || value === '') return 'Unavailable';
  return labels[value] ?? String(value).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
}
function tone(value) {
  if (['ACTIVE','ACCEPTED','ALLOW_ADVISORY','PASS','MATCH','CURRENT','CURRENT_AT_EVALUATION','COMMITTED','CLOSED_SETTLED','SUPPORTED','COMPATIBLE','COMPLETE','ESTABLISHED','REPLAYED','VERIFIED'].includes(value)) return 'pass';
  if (['DENY','DENIED','VIOLATION','MISMATCH','INCOMPATIBLE','CONFLICTED','FROZEN','DISPUTED','ERROR'].includes(value)) return 'danger';
  if (['UNKNOWN','UNAVAILABLE','UNSUPPORTED','PARTIAL','STALE','EXPIRED','PAUSED','WAITING','WARNING','APPROVAL_REQUIRED','PENDING','SUBMISSION_UNCERTAIN','SETTLED_AWAITING_SNAPSHOT','IDEMPOTENT_RESULT_HISTORICAL_ONLY'].includes(value)) return 'warning';
  return 'neutral';
}
const badge = (value, label) => `<span class="badge ${tone(value)}">${html(label ?? human(value))}</span>`;
function units() { return state.data?.identity?.inputAsset ?? {symbol: 'raw input units', decimals: null}; }
function outputUnits() { return state.data?.identity?.outputAsset ?? {symbol: 'raw output units', decimals: null}; }
function splitRaw(raw, decimals) {
  if (typeof raw !== 'string' || !/^-?(0|[1-9][0-9]*)$/.test(raw)) return null;
  const negative = raw.startsWith('-'), digits = negative ? raw.slice(1) : raw;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return {whole: (negative ? '−' : '') + digits, fraction: '', rawOnly: true};
  const padded = digits.padStart(decimals + 1, '0');
  const whole = (decimals ? padded.slice(0, -decimals) : padded).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = decimals ? padded.slice(-decimals).replace(/0+$/, '') : '';
  return {whole: (negative ? '−' : '') + whole, fraction, rawOnly: false};
}
function amount(raw, token = units()) {
  const parts = splitRaw(raw, token?.decimals);
  return parts ? `${parts.whole}${parts.fraction ? '.' + parts.fraction : ''}` : 'Unavailable';
}
function amountHtml(raw, token = units()) {
  const parts = splitRaw(raw, token?.decimals);
  return parts ? `${html(parts.whole)}${parts.fraction ? `<span class="fraction">.${html(parts.fraction)}</span>` : ''}` : '<span class="unknown-value">—</span>';
}
function rawDetail(raw) { return raw === null || raw === undefined ? 'Unavailable' : `${raw} raw units`; }
function time(value, options = {}) {
  if (value === null || value === undefined) return 'Unavailable';
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Unavailable' : date.toLocaleString(undefined, options);
}
const clockTime = value => time(value, {hour: '2-digit', minute: '2-digit', second: '2-digit'});
const day = value => time(value, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
const short = (value, length = 10) => typeof value === 'string' && value.length > length * 2 + 3 ? value.slice(0, length) + '…' + value.slice(-6) : value ?? 'Unavailable';
function detail(key, title, value) { state.details.set(key, {title, value}); return `<button type="button" class="text-button" data-detail="${html(key)}">Inspect record <span aria-hidden="true">→</span></button>`; }
function empty(title, text, action = '') { return `<div class="empty-state"><span class="empty-symbol" aria-hidden="true">◌</span><h3>${html(title)}</h3><p>${html(text)}</p>${action}</div>`; }
function safeCode(error) { const candidate = error?.code ?? error?.error?.code ?? error?.error ?? error?.message; return typeof candidate === 'string' && /^[A-Z][A-Z0-9_]{2,100}$/.test(candidate) ? candidate : null; }
const ERROR_TEXT = {
  TOWER_UNAUTHORIZED: 'The local session has ended. Enter the startup access code again.',
  TOWER_CSRF: 'The local session changed. Refresh the page before trying again.',
  CAPITAL_STORAGE_BUSY: 'The coordinator is busy. Read current state before retrying.',
  CAPITAL_STORAGE_UNAVAILABLE: 'The coordinator store is unavailable. Existing exposure has not been released.',
  TOWER_DRAFT_STALE: 'This draft changed in another request. Refresh and review the current revision.',
  TOWER_REVIEW_STALE: 'The reviewed inputs or lane changed. Review the current draft again.',
  CAPITAL_IDEMPOTENCY_CONFLICT: 'This request key belongs to a different command. No duplicate command was created.',
  TOWER_IMPORT_TOO_LARGE: 'This package exceeds the 8 MB import limit.',
  TOWER_INVALID_AMOUNT: 'Enter an exact nonnegative decimal amount with supported precision.',
  TOWER_COMMAND_BUSY: 'Another application command is still running. Wait for its result and refresh.'
};
function errorText(error) { const code = safeCode(error); return ERROR_TEXT[code] ?? (code ? `The request was not accepted: ${human(code)}. (${code})` : 'The local request could not be completed. Refresh authoritative state before retrying.'); }
function message(text, severity = 'neutral') {
  const element = $('global-message'); element.className = `message ${severity}`;
  element.replaceChildren(); const content = document.createElement('span'); content.textContent = text;
  const close = document.createElement('button'); close.type = 'button'; close.className = 'dismiss'; close.ariaLabel = 'Dismiss message'; close.textContent = '×'; close.onclick = () => { element.hidden = true; };
  element.append(content, close); element.hidden = false;
}
function setBusy(value) {
  state.busy = value;
  document.querySelectorAll('[data-mutating],#save-draft,#review-draft,#register-operations,#run-all-agents').forEach(button => { button.disabled = value || !state.ready || button.dataset.unavailable === 'true'; });
  $('refresh-state').disabled = value;
  $('recover-command').disabled = value || !state.ready;
  treasuryWorkspace?.busy();
}
async function request(path, {method = 'GET', body, csrf = true, timeout = 45_000, blob = false} = {}) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && csrf && state.csrf) headers['X-Control-Tower-CSRF'] = state.csrf;
    const response = await fetch(path, {method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers, ...(body === undefined ? {} : {body: JSON.stringify(body)}), signal: controller.signal});
    if (!response.ok) {
      let payload = null; try { payload = await response.json(); } catch { /* never expose arbitrary response text */ }
      const error = new Error(safeCode(payload) ?? `HTTP_${response.status}`); error.code = safeCode(payload); error.status = response.status;
      error.definiteResponse = true; throw error;
    }
    if (blob) return {blob: await response.blob(), filename: response.headers.get('Content-Disposition')};
    return await response.json();
  } finally { clearTimeout(timer); }
}
function unavailable(reason) {
  state.ready = false; state.loadError = reason;
  if (state.data) renderMetrics();
  setBusy(state.busy); treasuryWorkspace?.clear(reason);
}
function authenticated(yes) {
  $('login-view').hidden = yes; $('app-shell').hidden = !yes;
  if (!yes) {state.csrf = null; unavailable('Open the authenticated local session to read current treasury state.');}
}
async function session() {
  try {
    const data = await request('/api/session');
    if (!data.authenticated) { authenticated(false); $('login-status').textContent = 'Start the local application, then enter its access code.'; return false; }
    state.csrf = data.csrfToken; authenticated(true); return true;
  } catch { authenticated(false); $('login-status').textContent = 'The local application is not reachable. Open this page from the local startup address.'; return false; }
}
function navigation() {
  const [view,query=''] = location.hash.slice(1).split('?',2), params = new URLSearchParams(query);
  return {view:VIEWS.has(view)?view:'overview',operationId:params.get('operation')};
}
function showView(view, focus = false, historyMode = 'push') {
  if (!VIEWS.has(view)) return;
  state.view = view;
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  document.querySelectorAll('.main-nav [data-view]').forEach(button => { if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  $('breadcrumb-view').textContent = human(view);
  const route = '#' + view + (view === 'operations' && state.operationId ? '?operation=' + encodeURIComponent(state.operationId) : '');
  if (historyMode !== 'none') {
    const value = {tower:{view,operationId:state.operationId,inspectionReturn:state.inspectionReturn}};
    if (historyMode === 'replace' || location.hash === route) history.replaceState(value, '', route);
    else history.pushState(value, '', route);
  }
  renderReturn(); treasuryWorkspace?.render();
  if (focus) { $('workspace').focus({preventScroll: true}); window.scrollTo({top: 0, behavior: 'instant'}); }
}
function renderReturn() {
  const target = $('operation-return'); if (!target) return;
  target.hidden = !state.inspectionReturn || state.view !== 'operations';
  if (state.inspectionReturn) target.querySelector('button').textContent = '← Return to ' + human(state.inspectionReturn.view);
}
function inspectOperation(identity) {
  const operation = state.data?.operations?.find(o => o.actorId === identity || o.operationId === identity);
  if (!operation) return;
  if (state.view !== 'operations') state.inspectionReturn = {view:state.view,operationId:state.operationId,scrollY:window.scrollY,focusId:document.activeElement?.id??null};
  state.operationId = operation.operationId; renderOperations(); showView('operations',true);
}
function returnToContext() {
  const previous = state.inspectionReturn; if (!previous) return;
  state.inspectionReturn = null; state.operationId = previous.operationId; renderOperations();
  showView(previous.view,false);
  if (previous.focusId && $(previous.focusId)) $(previous.focusId).focus({preventScroll:true});
  else $('workspace').focus({preventScroll:true});
  window.scrollTo({top:previous.scrollY??0,behavior:'instant'});
}
function identityTuple(value) {
  return JSON.stringify([value?.environmentId,value?.environment?.kind,value?.environment?.chainId,
    value?.environment?.instanceId,value?.environment?.genesisHash,value?.chainId,value?.account,
    value?.inputAsset?.address,value?.inputAsset?.decimals,value?.outputAsset?.address,value?.outputAsset?.decimals,value?.source]);
}
function acceptsState(next, ticket, generation) {
  if (generation !== state.requestGeneration || ticket < state.appliedTicket) return false;
  const old = state.data;
  if (old) {
    if (next.sessionId !== old.sessionId) {
      message('The local scenario identity changed. Reload this page to open the new session.', 'warning');
      unavailable('The session identity changed. Reload before issuing a new treasury command.');
      return false;
    }
    if (identityTuple(next.identity) !== identityTuple(old.identity)) {
      message('The response belongs to a different environment, account or asset identity. The current workspace was not replaced.', 'warning');
      unavailable('Conflicting environment or asset identity. Current capacity is unavailable.');
      return false;
    }
    if (next.revision < old.revision || next.authoringRevision < old.authoringRevision || next.stateSequence < old.stateSequence) return false;
    if (next.evaluatedAt < old.evaluatedAt) return false;
    // A lower operation revision is never allowed to replace a newer visible
    // preparation, even if an asynchronous display payload was delayed.
    const oldOps = new Map((old.operations ?? []).map(op => [op.operationId, op]));
    for (const op of next.operations ?? []) {
      const previous = oldOps.get(op.operationId);
      if (previous && (op.feedback?.references?.quoteRevision ?? 0) < (previous.feedback?.references?.quoteRevision ?? 0)) return false;
    }
  }
  return true;
}
async function refresh({quiet = false, force = false} = {}) {
  if (state.stateRequest && !force) return state.stateRequest;
  const ticket = ++state.nextTicket, generation = state.requestGeneration;
  const current = (async () => {
    try {
      const next = await request('/api/state');
      if (next?.schemaVersion !== 'aftercheck.control-tower-state.v1' || next.executionAuthorized !== false) throw new Error('TOWER_STATE_IDENTITY');
      if (!acceptsState(next, ticket, generation)) return;
      state.appliedTicket = ticket; state.data = next; state.ready = true; state.loadError = null; render();
      $('connection-state').innerHTML = '<span class="status-dot" aria-hidden="true"></span>Connected locally';
    } catch (error) {
      if (generation !== state.requestGeneration) return;
      $('connection-state').innerHTML = '<span class="status-dot muted-dot" aria-hidden="true"></span>Connection unavailable';
      unavailable('Current treasury state is unavailable. Last observed exposure remains counted; refresh before a new command.');
      if (error.status === 401) { state.csrf = null; authenticated(false); $('login-status').textContent = 'Your local session ended. Enter the access code again.'; }
      else if (!quiet) message(errorText(error), 'warning');
    }
  })();
  state.stateRequest = current;
  try { await current; } finally { if (state.stateRequest === current) state.stateRequest = null; }
}
async function command(kind, payload = {}, retry = null) {
  if (state.busy || !state.data || !state.ready) return;
  const body = retry ?? {kind, idempotencyKey: `ui-${crypto.randomUUID()}`, expectedLaneRevision: state.data.revision, ...payload};
  setBusy(true); state.requestGeneration++;
  try {
    const response = await request('/api/command', {method: 'POST', body, timeout: 120_000});
    state.pendingCommand = null; $('uncertain-command').hidden = true;
    const result = response.result ?? response;
    const decision = result.decision ?? result.status;
    const reason = result.reasonCode;
    if (kind === 'SAVE_DRAFT' && (reason === 'DRAFT_SAVED' || result.historicalResult?.reasonCode === 'DRAFT_SAVED')) { state.draftDirty = false; state.draftId = null; }
    message(reason ? human(reason) + (reason === 'IDEMPOTENT_RESULT_HISTORICAL_ONLY' ? '. Historical result only; authoritative state is shown below.' : '.') : `${human(kind)} completed.`, tone(decision));
    await refresh({force: true});
    return response;
  } catch (error) {
    if (!error.definiteResponse) { state.pendingCommand = body; $('uncertain-command').hidden = false; message('Connection interrupted while the command was in progress. Existing commitments remain authoritative.', 'warning'); }
    else { message(errorText(error), 'danger'); if (error.status === 401) await session(); }
    await refresh({quiet: true, force: true});
  } finally { setBusy(false); }
}

function render() {
  const data = state.data; if (!data) return;
  const focusId = document.activeElement?.id;
  state.details.clear();
  $('environment-label').textContent = `${data.identity?.sourceLabel ?? 'Disposable local EVM · plain test assets'} · ${units().symbol} / ${outputUnits().symbol}`;
  $('state-stamp').textContent = `Lane revision ${data.revision} · observed ${clockTime(data.evaluatedAt)}`;
  renderMetrics(); renderObligations(); renderActivity(); renderMandate(); renderAgents(); renderOperations(); renderEvidence(); renderCompatibility();
  treasuryWorkspace?.render();
  setBusy(state.busy);
  if (focusId && document.activeElement?.id !== focusId && $(focusId)) $(focusId).focus({preventScroll: true});
}
function renderMetrics() {
  const d = state.data, cap = d.capital, capacity = cap?.capacity, snapshot = cap?.snapshot ?? d.initialSnapshot;
  const current = state.ready && cap?.snapshot?.freshness === 'CURRENT' && cap?.status === 'ACTIVE';
  const rows = [
    {key:'balance',label:'Observed balance',raw:capacity?.balanceRaw ?? snapshot?.balanceRaw ?? null,sign:'B',note:cap?.snapshot ? `Accepted snapshot · block ${cap.snapshot.block?.number ?? 'unavailable'}` : 'Initial observation · not yet an accepted snapshot'},
    {key:'reserve',label:'Mandate reserve',raw:capacity?.reserveFloorRaw ?? cap?.mandate?.reserveFloorRaw ?? null,sign:'F',note:cap?.mandate ? `Immutable mandate · revision ${cap.mandate.revision}` : 'Review and activate a mandate'},
    {key:'commitments',label:'Outstanding commitments',raw:capacity?.outstandingRaw ?? null,sign:'H',note:'Advisory holds · not onchain locks'},
    {key:'available',label:capacity && !current ? 'Historical capacity' : 'Available to strategies',raw:capacity?.advisoryAvailableRaw ?? null,sign:'C',note:current ? 'Under current snapshot and mandate' : 'Unavailable for current admission'}
  ];
  $('capital-metrics').innerHTML = rows.map(r => `<article class="metric ${r.key === 'available' && current ? 'available' : ''} ${r.raw === null || !state.ready || r.key === 'available' && !current ? 'unknown' : ''}" data-metric="${r.key}" data-raw="${html(r.raw ?? '')}"><div class="metric-label"><span>${r.label}</span><span class="metric-sign" aria-hidden="true">${r.sign}</span></div><strong class="metric-value" title="${html(rawDetail(r.raw))}">${amountHtml(r.raw)}</strong><span class="metric-unit">${html(units().symbol)} · ${r.raw === null ? 'not established' : state.ready ? 'exact units' : 'last observed'}</span><p class="metric-footnote">${html(r.note)}</p></article>`).join('');
  $('overview-lane-status').className = 'badge ' + tone(cap?.mandate ? cap.status : 'UNKNOWN');
  $('overview-lane-status').textContent = cap?.mandate ? human(cap.status) + ' mandate' : 'Mandate not activated';
  const primary = $('overview-primary');
  // The shared attention surface owns the current next action. Preserve this
  // legacy control identity without presenting a second conflicting primary.
  primary.hidden = true;
  primary.dataset.action = cap?.mandate ? 'run-agents' : 'review-mandate'; primary.dataset.mutating = cap?.mandate ? 'true' : 'false';
  primary.innerHTML = `${cap?.mandate ? 'Run agents' : 'Review mandate'} <span aria-hidden="true">→</span>`;
  primary.dataset.unavailable = String(Boolean(cap?.mandate && (cap.status !== 'ACTIVE' || !(d.operations?.length))));
  const attention = cap?.attention ?? [];
  const items = attention.filter(a => !(a.code === 'SNAPSHOT_UNAVAILABLE' && !cap?.mandate && d.initialSnapshot?.balanceRaw)).map(a => `<div class="notice ${/FROZEN|DEFICIT|DISPUTED/.test(a.code) ? 'danger' : 'warning'}"><div><strong>${html(human(a.code))}</strong><p>${html(a.action)}</p>${a.reservationId ? `<span class="small-label">Commitment ${html(short(a.reservationId))}</span>` : ''}</div></div>`);
  if (capacity?.deficitRaw && capacity.deficitRaw !== '0') items.unshift(`<div class="notice danger" data-testid="capital-deficit" data-raw="${html(capacity.deficitRaw)}"><div><strong>Capital deficit: ${html(amount(capacity.deficitRaw))} ${html(units().symbol)}</strong><p>Unresolved commitments remain counted. No source of the external balance change is inferred.</p></div></div>`);
  if (cap?.snapshot && cap.snapshot.freshness !== 'CURRENT') items.unshift(`<div class="notice warning"><div><strong>Historical snapshot · ${html(human(cap.snapshot.freshness))}</strong><p>These amounts do not establish current admission capacity.</p></div><button class="button" type="button" data-action="refresh-snapshot" data-mutating>Observe fresh snapshot</button></div>`);
  $('capital-attention').innerHTML = items.join('');
}
function renderObligations() {
  const authoring = state.data.authoring ?? {}, draft = authoring.activeDraft ?? authoring.draft, rows = draft?.obligations ?? [];
  $('overview-obligations').innerHTML = rows.length ? rows.map((row, i) => `<div class="obligation-row"><span class="obligation-icon" aria-hidden="true">${i === 0 ? '▤' : '▥'}</span><div class="obligation-copy"><strong>${html(row.label)}</strong><small>Due ${html(day(row.dueAt))} · ${html(row.sourceLabel)}</small></div><div class="obligation-amount" data-raw="${html(row.amountRaw)}" title="${html(rawDetail(row.amountRaw))}">${amountHtml(row.amountRaw)}<small>${html(units().symbol)}</small></div></div>`).join('') + `<div class="obligation-row"><span class="obligation-icon" aria-hidden="true">◈</span><div class="obligation-copy"><strong>Operating buffer</strong><small>Additional uncommitted input assets</small></div><div class="obligation-amount" data-raw="${html(draft.bufferRaw)}">${amountHtml(draft.bufferRaw)}<small>${html(units().symbol)}</small></div></div>` : empty('No obligations saved', 'Author exact illustrative obligations in the Mandate view.');
  const summary = draft?.summary ?? authoring.summary;
  $('reserve-summary').innerHTML = `<div><span>${authoring.activeDraft ? 'Active mandate reserve' : 'Draft reserve to review'}</span><p>${authoring.activeDraft ? 'From the exact activated obligation record.' : 'Draft inputs do not activate a mandate.'}</p></div><strong data-raw="${html(summary?.reserveFloorRaw ?? '')}">${amountHtml(summary?.reserveFloorRaw)} <span class="small-label">${html(units().symbol)}</span></strong>`;
}
function renderActivity() {
  $('activity-stream').closest('section').querySelector('.eyebrow').textContent = 'ACTUAL ACTIVITY';
  const activity = state.data.activity ?? [];
  $('activity-count').textContent = `${activity.length} recorded event${activity.length === 1 ? '' : 's'}`;
  $('activity-stream').innerHTML = activity.length ? [...activity].reverse().slice(0, 18).map(event => {
    const key = `event-${event.id ?? event.sequence}`;
    return `<article class="activity-item" data-event-id="${html(event.id)}" data-sequence="${html(event.sequence)}"><span class="activity-marker ${tone(event.decision)}" aria-hidden="true"></span><div class="activity-copy"><strong>${html(human(event.kind))}${event.actorId ? ' · ' + html(STRATEGIES[event.actorId]?.name ?? human(event.actorId)) : ''}</strong><p>${html(event.reasonCode ? human(event.reasonCode) : event.operationId ?? event.source)}</p><div class="activity-id">${html(event.source)} · ${html(short(event.id ?? String(event.sequence), 8))} · revision ${html(event.revision ?? '—')}</div>${detail(key, human(event.kind), event)}</div><time datetime="${html(typeof event.occurredAt === 'number' ? new Date(event.occurredAt * 1000).toISOString() : '')}">${html(clockTime(event.occurredAt))}</time></article>`;
  }).join('') : empty('Your activity starts here', 'Saved drafts, strategy decisions and committed transitions appear as they happen.');
}
function dateInput(seconds) {
  if (!Number.isSafeInteger(seconds)) return '';
  const value = new Date(seconds * 1000);
  const local = new Date(value.valueOf() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
function renderMandate() {
  const d = state.data, authoring = d.authoring ?? {}, draft = authoring.draft, review = authoring.review, cap = d.capital;
  const active = cap?.mandate;
  $('mandate-state-actions').innerHTML = active ? `${badge(cap.status)}${cap.status === 'ACTIVE' ? '<button id="pause-mandate" class="button" data-action="pause" data-mutating type="button">Pause mandate</button>' : cap.status === 'PAUSED' ? '<button id="resume-mandate" class="button" data-action="resume" data-mutating type="button">Resume mandate</button>' : '<span class="small-label">A frozen lane requires separately qualified recovery.</span>'}` : badge('UNKNOWN', 'No active mandate');
  $('draft-status').textContent = state.draftDirty ? 'Unsaved changes' : review?.draftId === draft?.id ? 'Reviewed draft' : 'Draft';
  $('draft-identity').innerHTML = `<strong>${html(units().symbol)} · qualified local test asset</strong><span class="mono">${html(short(units().address, 13))}</span> · ${html(units().decimals)} decimals · chain ${html(d.identity?.chainId)}`;
  $('buffer-unit').textContent = units().symbol;
  if (!state.draftDirty && draft?.id === state.draftId) state.draftBaseRevision = d.authoringRevision;
  if (draft && state.draftId !== draft.id && !state.draftDirty) {
    state.draftId = draft.id;
    state.draftBaseRevision = d.authoringRevision;
    $('obligation-fields').innerHTML = draft.input.obligations.map(row => `<fieldset class="obligation-field" data-obligation-id="${html(row.id)}"><div class="field-heading"><strong>${html(row.label)}</strong><span class="badge outline">${html(row.sourceLabel)}</span></div><div class="field-pair"><div><label for="obligation-${html(row.id)}-amount">Amount <span class="label-note">${html(units().symbol)}</span></label><input id="obligation-${html(row.id)}-amount" data-obligation-amount="${html(row.id)}" type="text" inputmode="decimal" maxlength="100" value="${html(row.amountDecimal)}" required></div><div><label for="obligation-${html(row.id)}-due">Due date &amp; time</label><input id="obligation-${html(row.id)}-due" data-obligation-due="${html(row.id)}" type="datetime-local" value="${html(dateInput(row.dueAt))}" required></div></div></fieldset>`).join('');
    $('buffer-amount').value = draft.input.bufferDecimal;
    $('draft-options').innerHTML = `<label for="max-trade-amount">Maximum individual trade <span class="label-note">${html(units().symbol)}</span></label><input id="max-trade-amount" type="text" inputmode="decimal" maxlength="100" value="${html(draft.input.maxTradeDecimal)}" required><p class="help">A strategy cap further restricts the common capacity. It never increases the reserve budget.</p><details><summary>Permitted strategies &amp; exact denomination</summary>${Object.entries(STRATEGIES).map(([id, agent]) => `<label class="checkbox-row"><input type="checkbox" data-enabled-agent="${id}" ${draft.input.enabledAgents.includes(id) ? 'checked' : ''}>${agent.name} · ${agent.title}</label>`).join('')}<p class="help mono">${html(draft.input.asset?.environmentId)}<br>${html(draft.input.asset?.address)}</p></details>`;
  }
  $('draft-edit-status').textContent = state.draftDirty ? 'Unsaved changes. Save, then review this revision before activation.' : draft ? `Saved authoring revision ${draft.revision}. Operator-entered demo records; no external obligation sync.` : 'No draft is available. Start a fresh disposable local scenario.';
  $('review-draft').dataset.unavailable = String(!draft || state.draftDirty);
  $('save-draft').dataset.unavailable = String(!draft);
  const summary = review?.draftId === draft?.id ? review.summary ?? review : draft?.summary;
  const reserve = summary?.reserveFloorRaw ?? review?.policy?.reserveFloorRaw ?? null;
  const canActivate = Boolean(review && review.draftId === draft?.id && !state.draftDirty);
  $('mandate-review').innerHTML = `<span class="small-label">${review?.draftId === draft?.id ? 'Reviewed reserve floor' : 'Saved draft · not activated'}</span><div class="review-total" data-raw="${html(reserve ?? '')}">${amountHtml(reserve)}<small>${html(units().symbol)}</small></div><p class="help">Exact obligations plus the operating buffer.</p><dl class="review-breakdown"><div><dt>Obligations</dt><dd data-raw="${html(summary?.obligationsRaw ?? draft?.summary?.obligationsRaw ?? '')}">${html(amount(summary?.obligationsRaw ?? draft?.summary?.obligationsRaw))}</dd></div><div><dt>Operating buffer</dt><dd>${html(amount(summary?.bufferRaw ?? draft?.bufferRaw))}</dd></div><div><dt>Maximum individual trade</dt><dd>${html(amount(draft?.maxTradeRaw))}</dd></div><div><dt>Reviewed lane revision</dt><dd>${html(review?.expectedLaneRevision ?? 'Not reviewed')}</dd></div></dl>${review ? `<details><summary>Reviewed immutable policy</summary><pre>${html(pretty(review))}</pre></details>` : ''}<button id="activate-mandate" class="button primary" type="button" data-action="activate-mandate" data-mutating data-unavailable="${!canActivate}" ${!canActivate ? 'disabled' : ''}>Activate reviewed mandate <span aria-hidden="true">→</span></button><p class="fine-print">Every new activation is blocked while outstanding holds remain. Saving or reviewing a draft never changes the active mandate.</p>`;
  const historyRows = authoring.history ?? [];
  $('mandate-history').innerHTML = historyRows.length ? [...historyRows].reverse().map(row => `<article class="history-item"><div><strong>Mandate ${html(row.review?.policy?.revision ?? '')}</strong>${badge(row.status)}</div><p>${html(row.reasonCode ? human(row.reasonCode) : day(row.review?.reviewedAt))}</p><code>${html(row.policyId ?? 'Activation not completed')}</code>${detail('history-' + row.id, 'Mandate activation record', row)}</article>`).join('') : '<p class="help">Activation records will appear here. Earlier policies remain available after a revision.</p>';
}
function readDraft() {
  const current = state.data.authoring?.draft?.input;
  if (!current) throw new Error('TOWER_DRAFT_UNAVAILABLE');
  return {...current, obligations: current.obligations.map(row => ({...row,
    amountDecimal: $(`obligation-${row.id}-amount`).value,
    dueAt: Math.floor(new Date($(`obligation-${row.id}-due`).value).valueOf() / 1000)})),
    bufferDecimal: $('buffer-amount').value, maxTradeDecimal: $('max-trade-amount').value,
    enabledAgents: [...document.querySelectorAll('[data-enabled-agent]:checked')].map(element => element.dataset.enabledAgent)};
}
function agents() { return state.data.agents ?? []; }
function operationFor(actorId) { return (state.data.operations ?? []).find(op => op.actorId === actorId); }
function newerToolResponse(agent, entry = agent.integration?.latestFinancialActivity) {
  const prior = agent.resultContext;
  return entry && (!prior || entry.completionRevision > prior.completedLaneRevision ||
    (entry.completionRevision === prior.completedLaneRevision && entry.completedAt >= prior.completedAt)) ? entry : null;
}
function agentStatus(agent) {
  const tool = newerToolResponse(agent);
  return operationFor(agent.actorId)?.reservation?.state ?? (tool ? (tool.tool === 'assess_and_reserve' ? tool.capitalDecision : tool.preflightDecision) ?? tool.status : null) ??
    agent.result?.status ?? (agent.integration ? 'TOOL_ACTIVITY_RECORDED' : agent.enabled === false ? 'DISABLED' : 'NOT_EVALUATED');
}
function agentNext(agent) {
  const reservation = operationFor(agent.actorId)?.reservation;
  const actions = {HELD_UNHANDED:'Await separately authorized handoff',HANDOFF_STARTED:'Observe the existing external attempt',
    SUBMISSION_UNCERTAIN:'Recover the existing attempt; keep exposure',PENDING:'Await supported execution observation',
    SETTLED_AWAITING_SNAPSHOT:'Reconcile the canonical snapshot',CLOSED_SETTLED:'Settled in the accepted snapshot',
    CLOSED_UNUSED:'Unused hold closed; fresh assessment required',DISPUTED:'Disputed exposure remains counted'};
  if (reservation) return actions[reservation.state] ?? human(reservation.state);
  const tool = newerToolResponse(agent);
  if (tool) return tool.reasonCode === 'INSUFFICIENT_CAPITAL' ? 'Wait for shared capital; owner policy unchanged' :
    tool.preflightDecision === 'DENY' ? 'Request fresh preparation or wait; owner policy unchanged' : 'Review current assessment before requesting capital';
  return agent.integration && !agent.result ? 'Latest tool: ' + human(agent.integration.latestTool?.tool) :
    'Last response: ' + human(agent.result?.nextAction ?? agent.result?.trigger?.reasonCode ?? agent.result?.strategy?.reasonCode ?? agent.result?.reasonCode ?? 'NOT_EVALUATED');
}
function renderAgentCard(agent, detailed = false) {
  const profile = STRATEGIES[agent.actorId] ?? {name: human(agent.actorId), title: human(agent.strategy), mark: '◈', description: 'Reference strategy client.'};
  const op = operationFor(agent.actorId), result = agent.result, disabled = !agent.operationId || agent.enabled === false || state.data.capital?.status !== 'ACTIVE';
  const next = result || op?.reservation || agent.integration ? agentNext(agent) : null;
  const outstanding = op?.reservation && !['CLOSED_UNUSED','CLOSED_SETTLED'].includes(op.reservation.state);
  const freshDisabled = disabled || Boolean(outstanding);
  const freshHelp = !outstanding ? 'Fresh preparation keeps the proposal size and owner minimum unchanged.'
    : op.reservation.state === 'HELD_UNHANDED' ? 'Cancel the unused hold in Operations before preparing again. Proposal size and owner minimum stay unchanged.'
    : 'This commitment remains counted. Observe and reconcile the existing attempt before another preparation.';
  return `<article class="agent-card" data-agent="${html(agent.actorId)}"><div class="agent-top"><span class="agent-avatar ${html(agent.actorId)}" aria-hidden="true">${profile.mark}</span><div><h3>${html(profile.name)}</h3><p>${html(profile.title)}</p></div>${badge(agentStatus(agent), result || op?.reservation || agent.integration ? human(agentStatus(agent)) : 'Not evaluated')}</div><p class="agent-description">${html(profile.description)}</p>${agent.integration ? `<p class="help" data-agent-integration="${html(agent.actorId)}">Agent tools · Local CLI · ${html(String(agent.integration.invocationCount))} recorded calls<br>Latest tool: ${html(human(agent.integration.latestTool?.tool))}</p>` : ''}<div class="agent-amount"><span>Proposed input</span><strong data-raw="${html(agent.amountInRaw ?? '')}" title="${html(rawDetail(agent.amountInRaw))}">${amountHtml(agent.amountInRaw)}<small>${html(units().symbol)}</small></strong></div>${detailed ? `<dl class="agent-facts"><div><dt>Owner minimum output</dt><dd data-raw="${html(agent.ownerMinimumRaw ?? '')}">${html(amount(agent.ownerMinimumRaw, outputUnits()))} ${html(outputUnits().symbol)}</dd></div><div><dt>Trigger source</dt><dd>${html(human(result?.strategy?.source ?? result?.trigger?.source ?? agent.trigger?.kind))}</dd></div><div><dt>Current preflight</dt><dd>${html(human(op?.feedback?.assessment?.preflight?.decision))}</dd></div><div><dt>Capital decision</dt><dd>${html(newerToolResponse(agent, agent.integration?.latestAssessment)?.capitalDecision ? human(agent.integration.latestAssessment.capitalDecision) : result?.decision ? human(result.decision.decision) : 'Not assessed')}</dd></div></dl><div class="agent-actions"><button id="run-${html(agent.actorId)}" class="button primary" type="button" data-action="run-agent" data-actor="${html(agent.actorId)}" data-mutating data-unavailable="${disabled}" ${disabled ? 'disabled' : ''}>Run ${html(profile.name)}</button>${agent.actorId === 'clock' ? `<button id="clock-protection-gap" class="button" type="button" data-action="protection-gap" data-actor="clock" data-mutating data-unavailable="${disabled}" ${disabled ? 'disabled' : ''}>Check protection gap</button>` : ''}${op?.feedback?.references?.preparedDigest ? `<button id="reprepare-${html(agent.actorId)}" class="button" type="button" data-action="reprepare-agent" data-actor="${html(agent.actorId)}" aria-describedby="fresh-help-${html(agent.actorId)}" data-mutating data-unavailable="${freshDisabled}" ${freshDisabled ? 'disabled' : ''}>Fresh preparation</button>` : ''}${op ? `<button class="text-button" type="button" data-operation="${html(op.operationId)}">Inspect operation →</button>` : ''}</div>${op?.feedback?.references?.preparedDigest ? `<p class="help" id="fresh-help-${html(agent.actorId)}">${html(freshHelp)}</p>` : ''}` : ''}<div class="agent-next"><span class="status-dot ${!result && !agent.integration ? 'muted-dot' : ''}" aria-hidden="true"></span><span>${html(next ?? 'Waiting for first client evaluation')}</span></div>${detailed ? detail('agent-' + agent.actorId, profile.name + ' · actual client response', {configuration: agent, note: 'Missing response fields remain absent. No previous output is substituted.'}) : ''}</article>`;
}
function renderOnboarding() {
  const d=state.data, rows=agents(), active=d.capital?.mandate, registered=rows.filter(a=>a.enabled&&a.operationId), permitted=rows.filter(a=>a.enabled);
  const label=!active?'Mandate review first':registered.length<permitted.length?'Owner assignments awaiting registration':'Selected owner policies registered';
  const completed=Boolean(active&&registered.length===permitted.length),expanded=$('strategy-scope-disclosure')?.open??false;
  const content=`<div class="panel-heading"><div><span class="eyebrow">ONE TREASURY · OWNER-CONTROLLED ASSIGNMENTS</span><h2>Connect a strategy within its scope</h2></div>${badge(completed?'CURRENT':'UNKNOWN',label)}</div>
    <p class="help">This local profile supports Clock, Echo and Tide with fixed input sizes and owner minimums. Choose permitted participants in Mandate, activate the reviewed instruction, then register their immutable policies here.</p>
    <div class="evidence-scope">${rows.map(agent=>`<div data-registration-actor="${html(agent.actorId)}"><span class="scope-index">${html(STRATEGIES[agent.actorId]?.name??agent.actorId)}</span><p><strong>${!active?'Awaiting active mandate':!agent.enabled?'Not permitted by this mandate':agent.operationId?'Owner policy registered':'Permitted · registration required'}</strong><br>${html(amount(agent.amountInRaw))} ${html(units().symbol)} assigned input · ${html(amount(agent.ownerMinimumRaw,outputUnits()))} ${html(outputUnits().symbol)} minimum output.<br>${agent.integration?`${html(String(agent.integration.invocationCount))} actual scoped tool calls recorded.`:'No independent agent-tool invocation recorded in this session.'}</p></div>`).join('')}</div>
    <details><summary>Connect an independent local consumer</summary><p class="help">After registration, use the owner-local command from the prepared repository. Replace the session placeholder with the private session directory shown by your own setup process. Choose one supported actor; each assignment remains scoped to its fixed owner policy.</p><pre class="command">npm run tower:bind-agent -- --session YOUR_PRIVATE_SESSION --agent clock</pre><p class="help">Give the resulting binding configuration to a compatible local host using the Control Tower Agent Skill. Keep it private. Binding a host does not grant signing authority, and a recorded tool call does not establish model-driven reasoning. The built-in deterministic clients remain available through Run agents.</p></details>`;
  $('strategy-onboarding').innerHTML=completed?`<details id="strategy-scope-disclosure" ${expanded?'open':''}><summary>Selected strategy policies registered · inspect scopes or connect a local host</summary>${content}</details>`:content;
}
function renderAgents() {
  const d = state.data, rows = agents();
  renderOnboarding();
  $('overview-agents').innerHTML = rows.length ? rows.map(agent => renderAgentCard(agent)).join('') : empty('Strategies not initialized', 'The disposable local session must supply its real reference clients.');
  $('agent-cards').innerHTML = rows.map(agent => renderAgentCard(agent, true)).join('');
  $('register-operations').dataset.unavailable = String(!d.capital?.mandate || !rows.some(agent => agent.enabled && !agent.operationId));
  $('run-all-agents').dataset.unavailable = String(!d.operations?.length || d.capital?.status !== 'ACTIVE');
  const summary = d.authoring?.summary ?? d.scenario ?? {};
  const demand = summary.proposedDemandRaw ?? d.proposedDemandRaw;
  const initial = summary.initialCapacityRaw ?? d.initialCapacityRaw;
  $('proposal-demand').innerHTML = `<div class="demand-block"><span>Distinct proposal demand</span><strong data-raw="${html(demand ?? '')}">${amountHtml(demand)} <small>${html(units().symbol)}</small></strong></div><span class="demand-divider" aria-hidden="true"></span><div class="demand-block"><span>Initial strategy capacity</span><strong data-raw="${html(initial ?? '')}">${amountHtml(initial)} <small>${html(units().symbol)}</small></strong></div><p>Demand, accepted commitments and executed debits are separate quantities. Actual request ordering determines each capital decision.</p>`;
  $('agent-feedback').innerHTML = rows.some(a => a.result || a.integration) ? rows.filter(a => a.result || a.integration).map(agent => {
    if (newerToolResponse(agent) || (!agent.result && agent.integration)) {
      const entry = newerToolResponse(agent) ?? agent.integration.latestTool;
      return `<article class="feedback-row" data-tool-feedback="${html(agent.actorId)}"><strong>${html(STRATEGIES[agent.actorId]?.name ?? agent.actorId)}</strong><div><h3>${html(human(entry.reasonCode ?? entry.tool))}</h3><p>Recorded agent tool invocation ${html(time(entry.completedAt))}. Current commitment: ${html(human(operationFor(agent.actorId)?.reservation?.state ?? 'NO_ACTIVE_COMMITMENT'))}.</p><p>Interface activity is recorded separately from committed capital events.</p></div>${detail('tool-feedback-' + agent.actorId, 'Actual agent tool invocation', entry)}</article>`;
    }
    const r = agent.result, decision = r.decision ?? r.update;
    return `<article class="feedback-row"><strong>${html(STRATEGIES[agent.actorId]?.name ?? agent.actorId)}</strong><div><h3>${html(decision?.reasonCode ? human(decision.reasonCode) : human(r.trigger?.reasonCode ?? r.strategy?.reasonCode ?? r.status))}</h3><p>${html(r.nextAction ? human(r.nextAction) : 'The client returned an early waiting result; later assessment fields are unavailable.')}</p><p>Recorded client response ${html(time(agent.resultContext?.completedAt))}. Current commitment: ${html(human(operationFor(agent.actorId)?.reservation?.state ?? 'NO_ACTIVE_COMMITMENT'))}.</p>${r.ownerMinimumChanged === false ? '<p>Owner minimum unchanged.</p>' : ''}${r.processId ? `<code>Independent process ${html(r.processId)}</code>` : ''}${decision?.idempotentReplay ? '<p>Historical idempotent result. No new handoff authority.</p>' : ''}</div>${detail('feedback-' + agent.actorId, 'Actual structured feedback · ' + agent.actorId, r)}</article>`;
  }).join('') : empty('No client responses yet', 'Register the owner policies, then run a strategy. Each actual response will remain inspectable.');
}
function selectedOperation() { return (state.data.operations ?? []).find(op => op.operationId === state.operationId); }
function renderOperations() {
  const operations = state.data.operations ?? [];
  if (!operations.some(op => op.operationId === state.operationId)) state.operationId = operations[0]?.operationId ?? null;
  $('operation-select').innerHTML = operations.length ? operations.map(op => `<option value="${html(op.operationId)}" ${op.operationId === state.operationId ? 'selected' : ''}>${html(STRATEGIES[op.actorId]?.name ?? op.actorId)} · ${op.feedback?.references?.quoteRevision ? 'preparation ' + html(op.feedback.references.quoteRevision) : 'awaiting preparation'}</option>`).join('') : '<option value="">No registered operation</option>';
  const op = selectedOperation();
  $('operation-detail').innerHTML = op ? operationHtml(op) : empty('No operation registered', 'Register the initial owner-approved policies before acquiring any quote.', '<button class="button primary" type="button" data-view="agents">Open agents →</button>');
  arrangePreparationHistory($('operation-detail'));
}
const operationHtml=createLocalOperationPresentation({html,empty,detail,outputUnits,STRATEGIES,human,badge,amountHtml,rawDetail,time,pretty,preparationHistory});
function preparationHistory(op) {
  const historyRows = op.history ?? [];
  if (!historyRows.length) return '';
  return `<section class="panel preparation-history"><div class="panel-heading"><div><span class="eyebrow">IMMUTABLE PREPARATION HISTORY</span><h2>Earlier decisions stay in the record</h2></div><span class="small-label">${historyRows.length} preparation${historyRows.length === 1 ? '' : 's'}</span></div>${historyRows.map((entry, index) => {
    const f = entry.feedback, c = f?.comparison, current = f?.references?.preparedDigest === op.feedback?.references?.preparedDigest;
    return `<article class="preparation-row" data-preparation-revision="${html(entry.quoteRevision ?? index + 1)}"><div><strong>Preparation ${html(entry.quoteRevision ?? index + 1)}</strong><p>${html(time(entry.recordedEvaluatedAt ?? f?.assessment?.recordedEvaluatedAt))}${current ? ' · current preparation' : ' · preserved history'}</p></div><div class="preparation-values"><span>Quoted <strong data-raw="${html(c?.quotedOutput?.amountRaw ?? '')}">${html(amount(c?.quotedOutput?.amountRaw, outputUnits()))}</strong></span><span>Encoded floor <strong data-raw="${html(c?.effectiveEncodedMinimum?.amountRaw ?? '')}">${html(amount(c?.effectiveEncodedMinimum?.amountRaw, outputUnits()))}</strong></span><span>Owner minimum <strong data-raw="${html(c?.ownerMinimum?.amountRaw ?? '')}">${html(amount(c?.ownerMinimum?.amountRaw, outputUnits()))}</strong></span></div><div>${badge(f?.reports?.preflight?.decision)}<button class="text-button" type="button" data-preparation="${index}" data-history-operation="${html(op.operationId)}">Inspect preparation →</button></div></article>`;
  }).join('')}<p class="fine-print">The coordinator package preserves this complete operation lineage. The operation dossier exports the selected current record.</p></section>`;
}
function renderEvidence() {
  const ops = state.data.operations ?? [], compatibility = state.data.compatibility ?? [];
  const chosenOperation=ops.some(op=>op.operationId===state.exportOperationId)?state.exportOperationId:state.operationId;
  const options = ops.map(op => `<option value="${html(op.operationId)}" ${op.operationId === chosenOperation ? 'selected' : ''}>${html(STRATEGIES[op.actorId]?.name ?? op.actorId)} · ${op.feedback?.references?.quoteRevision ? 'preparation ' + html(op.feedback.references.quoteRevision) : 'awaiting preparation'}</option>`).join('');
  const conformanceOptions = compatibility.filter(item => item.operationId).map(item => `<option value="${html(item.operationId)}" ${item.operationId===state.exportConformanceId?'selected':''}>${html(item.title ?? item.operationId)}</option>`).join('');
  $('evidence-exports').innerHTML = `<section class="export-card"><div class="export-kicker"><span class="export-icon">F1</span>OPERATION EVIDENCE</div><h2>Operation dossier</h2><p>Exact instructions, retained quote, preparation and supported observations. Replay recomputes the original financial findings.</p><label for="export-operation">Operation</label><select id="export-operation" ${!ops.length ? 'disabled' : ''}>${options || '<option>No operation registered</option>'}</select><button class="button" type="button" data-export="operation" ${!ops.length ? 'disabled' : ''}>Download dossier ↓</button></section><section class="export-card"><div class="export-kicker"><span class="export-icon">F3</span>COORDINATION EVIDENCE</div><h2>Coordinator journal</h2><p>Committed decisions, snapshots and settlement lineage. Reproduces historical accounting; it cannot establish current capacity.</p><button class="button" type="button" data-export="capital">Download coordinator package ↓</button></section><section class="export-card"><div class="export-kicker"><span class="export-icon">F2</span>COMPATIBILITY EVIDENCE</div><h2>Conformance record</h2><p>Scoped integration findings and original time context. A compatible observation never admits another operation.</p><label for="export-conformance">Observation</label><select id="export-conformance" ${!conformanceOptions ? 'disabled' : ''}>${conformanceOptions || '<option>No observation available</option>'}</select><button class="button" type="button" data-export="conformance" ${!conformanceOptions ? 'disabled' : ''}>Download conformance package ↓</button></section>`;
  let samplesPanel = $('retained-samples');
  if (!samplesPanel) { samplesPanel = document.createElement('section'); samplesPanel.id = 'retained-samples'; samplesPanel.className = 'panel'; $('view-evidence').append(samplesPanel); }
  const samples = state.data.evidenceSamples ?? [];
  samplesPanel.innerHTML = `<div class="panel-heading"><div><span class="eyebrow">SEPARATE RETAINED EXAMPLES</span><h2>Inspect the controlled experiments</h2></div><span class="badge outline">HISTORICAL</span></div><p class="help">These samples remain separate from this session’s operations, observations and treasury capacity.</p><div class="form-actions"><label class="select-label" for="sample-select">Retained sample<select id="sample-select"><option value="">Choose a source-labeled example</option>${samples.map(sample => `<option value="${html(sample.id)}" ${state.sampleSelection === sample.id ? 'selected' : ''}>${html(sample.title)} · ${html(human(sample.provenance))}</option>`).join('')}</select></label><button id="open-sample" class="button" type="button" data-action="open-sample">Inspect retained sample →</button></div><div id="sample-detail"></div>`;
  renderSample();
  if (state.replay) renderReplay();
}
function renderCompatibility() {
  const items = state.data.compatibility ?? [], first = items[0], v = first?.view;
  $('overview-compatibility').innerHTML = `<div class="compatibility-icon" aria-hidden="true">⌘</div><div><h3>Integration compatibility ${v ? badge(v.dimensions?.find(dim => dim.name === 'Semantics')?.status) : badge('UNKNOWN', 'Awaiting observation')}</h3><p>${html(v ? `${v.provenance} · captured ${v.dimensions?.find(dim => dim.name === 'Freshness')?.status ?? 'freshness unavailable'}; now ${human(first.currentFreshness)}. This observation cannot admit an operation.` : 'Scoped F2 diagnostics appear after a real preparation. No public API probing occurs on refresh.')}</p></div><button class="text-button" type="button" data-view="evidence">Inspect diagnostics →</button>`;
  $('compatibility-detail').innerHTML = items.length ? items.map((item, index) => `<article class="${index ? 'section-gap' : ''}"><h3>${html(item.title ?? 'Integration observation')}</h3>${compatibilityHtml(item.view, item.report, 'compatibility-' + item.id, item)}</article>`).join('') : empty('No current compatibility report', 'A historical sample can be inspected below. It never substitutes for the current operation’s checks.');
}
function compatibilityHtml(v, report, key, current = null) {
  if (!v) return '<p class="help">No verified compatibility view is available.</p>';
  return `<p class="compatibility-meta">${html(v.provenance)} · ${html(v.environment)} · chain ${html(v.chainId)}<br>Observed ${html(v.observedAt)} · compared ${html(v.comparedAt)}${current ? `<br>Current display context: ${html(human(current.currentFreshness))} at ${html(time(current.currentTime))}. Original findings remain captured.` : ''}</p><div class="compatibility-dimensions">${(v.dimensions ?? []).map(dim => `<div class="dimension"><small>${html(dim.name === 'Freshness' ? 'Freshness at comparison' : dim.name)}</small><strong>${badge(dim.status)}</strong></div>`).join('')}</div><div class="notice"><div><strong>Execution authority: ${html(v.executionAuthority ?? 'NONE')}</strong><p>${html(v.admission)} Admission from monitor: ${html(v.currentOperationAdmission ?? 'NEVER_FROM_MONITOR')}.</p></div></div><div class="compatibility-findings">${(v.findings ?? []).map(finding => `<article class="compatibility-finding ${tone(finding.severity)}"><h3>${html(human(finding.code))}</h3><p>${html(finding.message)}</p><p class="action"><strong>Next action:</strong> ${html(finding.action)}</p><details><summary>Exact invariant and evidence</summary><pre>${html(pretty(finding))}</pre></details></article>`).join('')}</div><p class="fine-print">Baseline ${html(v.baselineProfile)}<br>Observed profile ${html(v.observedProfile ?? 'Unavailable')}</p>${detail(key, 'Full verified conformance report', report ?? v)}`;
}
async function loadSample(id) {
  const selected=state.data?.evidenceSamples?.find(sample=>sample.id===id);
  if (!selected) return;
  const generation = ++state.sampleGeneration;
  state.sampleSelection=id;state.sample=null;state.sampleId=null;state.sampleLoading=true;state.sampleError=null;
  if($('sample-select'))$('sample-select').value=id;
  renderSample();
  try {
    const data = await request('/api/sample?' + new URLSearchParams({id}));
    if (generation !== state.sampleGeneration) return;
    if(data?.kind!==selected.kind||(selected.kind==='operation'?!data.feedback:!data.report||!data.view))throw new Error('TOWER_SAMPLE_IDENTITY');
    state.sampleId = id; state.sample = data;state.sampleLoading=false; renderSample(); return data;
  } catch (error) {
    if(generation!==state.sampleGeneration)return;
    state.sample=null;state.sampleId=null;state.sampleLoading=false;state.sampleError=errorText(error);renderSample();
    message(errorText(error), 'danger');
  }
}
async function inspectAdverse() {
  const sample=state.data?.evidenceSamples?.find(item=>item.id==='protection-gap'||/protection-gap/.test(item.id));
  if(!sample){message('The separate protection-gap experiment is unavailable.','warning');return;}
  const data=await loadSample(sample.id);if(!data)return;
  const feedback=data.feedback??data.operation?.feedback;
  if(!feedback)return;
  $('detail-title').textContent='Separate controlled experiment · success and policy violation';
  $('detail-content').innerHTML=`<div class="notice warning"><div><strong>Separate retained local execution</strong><p>This one-token controlled override is not Clock's current operation and changes none of this treasury's balances or commitments. Uniswap enforced the encoded minimum; the stricter owner requirement was missed.</p></div></div>${operationHtml({operationId:feedback.references?.operationId??sample.id,feedback,title:sample.title,provenance:sample.provenance,record:data.record},true)}`;
  $('detail-dialog').showModal();
}
function renderSample() {
  const target = $('sample-detail'); if (!target) return;
  if(state.sampleLoading){target.innerHTML='<p class="help" role="status">Recomputing the separate retained example…</p>';return;}
  if(state.sampleError){target.innerHTML=empty('Retained example unavailable','No financial finding is displayed for the failed replay.');return;}
  if(!state.sample||!state.sampleId||state.sampleSelection!==state.sampleId){target.innerHTML=state.sampleSelection?'<p class="help">Inspect the selected example to recompute its own findings.</p>':'';return;}
  const sample = state.data.evidenceSamples?.find(item => item.id === state.sampleId), data = state.sample;
  const feedback = data.feedback ?? data.operation?.feedback;
  target.innerHTML = `<div class="comparison-title"><h3>${html(sample?.title ?? 'Retained sample')}</h3><button class="button compact" type="button" data-export="sample" data-operation-id="${html(state.sampleId)}">Download retained package ↓</button></div><p class="help">${html(sample?.description ?? '')}</p>${feedback ? operationHtml({operationId: feedback.references?.operationId ?? state.sampleId, feedback, title: sample?.title, provenance: sample?.provenance, record: data.record}, true) : compatibilityHtml(data.view ?? data.compatibility?.view, data.report ?? data.compatibility?.report, 'sample-' + state.sampleId)}`;
}
async function download(kind, operationId) {
  if (!['operation','capital','conformance','sample'].includes(kind)) return;
  const id = operationId ?? (kind === 'operation' ? $('export-operation')?.value : kind === 'conformance' ? $('export-conformance')?.value : null);
  const query = id ? '?' + new URLSearchParams({operationId: id}) : '';
  try {
    const result = await request(`/api/export/${kind}${query}`, {blob: true});
    const parsedName = /filename="?([a-zA-Z0-9_.-]+)"?(?:;|$)/.exec(result.filename ?? '')?.[1];
    const url = URL.createObjectURL(result.blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = parsedName ?? `${kind}-package.json`; anchor.hidden = true;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 15_000);
    message(`Downloaded the actual ${kind === 'sample' ? 'retained sample' : kind} package. Import the file to recompute its historical results.`);
  } catch (error) { message(errorText(error), 'danger'); }
}
async function replayFile() {
  const file = $('replay-file').files?.[0], kind = $('replay-kind').value;
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) { message(ERROR_TEXT.TOWER_IMPORT_TOO_LARGE, 'danger'); return; }
  $('replay-package').disabled = true;
  try {
    const bytes = await file.arrayBuffer();
    const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    // Retain original text: the server's strict parser must see duplicate keys.
    const result = await request('/api/replay', {method:'POST', body:{kind,package:text},timeout:120_000});
    state.replay = {kind, filename: file.name, result}; renderReplay();
    message('Package replay completed from retained inputs. No live store was changed.');
  } catch (error) { state.replay = null; $('replay-result').innerHTML = ''; message(errorText(error), 'danger'); }
  finally { $('replay-package').disabled = false; }
}
function renderReplay() {
  const replay = state.replay; if (!replay) return;
  $('replay-result').innerHTML = `<section class="replay-summary" data-testid="replay-complete"><div class="notice"><div><strong>Historical package recomputed</strong><p>${html(replay.filename)} · ${html(replay.kind)}. No reservation created. Current capacity is not established by replay.</p></div></div><details open><summary>Complete recomputed result</summary><pre id="replay-json">${html(pretty(replay.result))}</pre></details></section>`;
}
function showDetail(title, value) {
  $('detail-title').textContent = title;
  const pre = document.createElement('pre'); pre.textContent = typeof value === 'string' ? value : pretty(value);
  $('detail-content').replaceChildren(pre); $('detail-dialog').showModal();
}

function performAction(action,actorId,button=null) {
  if(action==='inspect-operation'){inspectOperation(actorId??'clock');return;}
  if(action==='verify'){showView('evidence',true);return;}
  if(action==='inspect-adverse'){void inspectAdverse();return;}
  if(action==='return-context'){returnToContext();return;}
  if (action === 'show-identity') { showDetail('Exact local environment and asset identity', {identity: state.data?.identity, snapshot: state.data?.capital?.snapshot ?? state.data?.initialSnapshot, laneId: state.data?.capital?.laneId}); return; }
  if (action === 'review-mandate') { showView('mandate', true); return; }
  if (action === 'discard-draft') { state.draftDirty = false; state.draftId = null; renderMandate(); setBusy(state.busy); return; }
  if (action === 'open-sample') { void loadSample($('sample-select').value); return; }
  if (['review-draft','activate-mandate'].includes(action) && state.draftDirty) {
    showView('mandate',true);message('Save or discard your draft changes before reviewing or activating this mandate.','warning');
    $('save-draft').focus({preventScroll:true});return;
  }
  if (action === 'review-draft') { if(!state.draftDirty)void command('REVIEW_DRAFT', {expectedAuthoringRevision:state.data.authoringRevision}); return; }
  if (action === 'activate-mandate') { if(!state.draftDirty)void command('ACTIVATE_MANDATE', {reviewId:state.data.authoring?.review?.id}); return; }
  if (action === 'register-operations') { void command('REGISTER_OPERATIONS'); return; }
  if (action === 'run-agents') { void command('RUN_AGENTS'); return; }
  if (action === 'run-agent') { void command('RUN_AGENT', {actorId,protectionMode:'OWNER_FLOOR'}); return; }
  if (action === 'protection-gap') { void command('RUN_AGENT', {actorId:actorId??'clock',protectionMode:'PROTECTION_GAP'}); return; }
  if (action === 'reprepare-agent') { void command('REPREPARE_AGENT', {actorId}); return; }
  if (action === 'handoff') { void command('HANDOFF', {actorId:actorId??'clock'}); return; }
  if (action === 'observe') { void command('OBSERVE', {actorId:actorId??'clock'}); return; }
  if (action === 'reconcile') { void command('RECONCILE', {actorId:actorId??'clock'}); return; }
  if (action === 'refresh-snapshot') { void command('REFRESH_SNAPSHOT'); return; }
  if (action === 'pause') { void command('PAUSE'); return; }
  if (action === 'resume') { void command('RESUME'); return; }
  if (action === 'cancel-unused') { void command('CANCEL_UNUSED', {reservationId:button?.dataset.reservation}); }
}
document.addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button || button.disabled) return;
  if (button.dataset.view) { showView(button.dataset.view, true); return; }
  if (button.dataset.operation) { inspectOperation(button.dataset.operation); return; }
  if (button.dataset.preparation !== undefined) {
    const operation = state.data.operations?.find(op => op.operationId === button.dataset.historyOperation), entry = operation?.history?.[Number(button.dataset.preparation)];
    if (entry?.feedback) { $('detail-title').textContent = 'Earlier preparation · ' + (STRATEGIES[operation.actorId]?.name ?? operation.actorId); $('detail-content').innerHTML = operationHtml({...operation, feedback: entry.feedback, preparationSource: entry.preparationSource, title: 'Preparation ' + entry.quoteRevision, journalHead: entry.snapshotDigest, reservation: null, provenance: 'Same operation · unchanged frozen owner policy'}, 'preparation'); $('detail-dialog').showModal(); }
    return;
  }
  if (button.dataset.detail) { const entry = state.details.get(button.dataset.detail); if (entry) showDetail(entry.title, entry.value); return; }
  if (button.dataset.export) { void download(button.dataset.export, button.dataset.operationId); return; }
  const action = button.dataset.action, actorId = button.dataset.actor;
  if (!action) return;
  performAction(action,actorId,button);
});
$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true;
  try {
    await request('/api/login', {method:'POST', body:{accessCode:$('access-code').value},csrf:false});
    $('access-code').value = '';
    if (await session()) await refresh();
  } catch { $('login-status').textContent = 'The access code was not accepted or the local service is unavailable.'; }
  finally { button.disabled = false; }
});
$('refresh-state').addEventListener('click', () => void refresh());
$('recover-command').addEventListener('click', () => { if (state.pendingCommand) void command(state.pendingCommand.kind, {}, state.pendingCommand); });
$('mandate-form').addEventListener('input', () => {
  state.draftDirty = true; $('draft-status').textContent = 'Unsaved changes'; $('draft-edit-status').textContent = 'Unsaved changes. Save, then review this revision before activation.';
  $('review-draft').disabled = true; $('review-draft').dataset.unavailable = 'true';
  if ($('activate-mandate')) { $('activate-mandate').disabled = true; $('activate-mandate').dataset.unavailable = 'true'; }
});
$('mandate-form').addEventListener('submit', event => { event.preventDefault(); try { void command('SAVE_DRAFT', {expectedAuthoringRevision:state.draftBaseRevision,draft:readDraft()}); } catch (error) { message(errorText(error), 'danger'); } });
$('operation-select').addEventListener('change', event => { state.operationId = event.target.value; renderOperations(); showView('operations',false); });
document.addEventListener('change',event=>{
  if(event.target.id==='export-operation'){state.exportOperationId=event.target.value;return;}
  if(event.target.id==='export-conformance'){state.exportConformanceId=event.target.value;return;}
  if(event.target.id!=='sample-select')return;
  state.sampleSelection=event.target.value;state.sampleGeneration++;state.sampleLoading=false;state.sampleError=null;renderSample();
});
$('replay-form').addEventListener('submit', event => { event.preventDefault(); void replayFile(); });
$('close-detail').addEventListener('click', () => $('detail-dialog').close());
$('detail-dialog').addEventListener('click', event => { if (event.target === $('detail-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } });
function restoreNavigation() {
  const target=navigation(),saved=history.state?.tower;
  state.operationId=target.operationId??saved?.operationId??state.operationId;
  state.inspectionReturn=saved?.inspectionReturn??null;
  if(state.data)renderOperations();
  showView(target.view,false,'none');
}
treasuryWorkspace=createTreasuryWorkspace({mode:'local',getState:()=>({data:state.data,busy:state.busy,view:state.view,
  operation:state.data?selectedOperation():null,ready:state.ready,error:state.loadError}),
  navigate:view=>showView(view,true),inspectOperation,act:(action,actorId)=>performAction(action,actorId)});
window.addEventListener('hashchange',restoreNavigation);
window.addEventListener('popstate',restoreNavigation);
const initialNavigation=navigation();state.operationId=initialNavigation.operationId;
showView(initialNavigation.view,false,'replace');
if (await session()) await refresh();
setInterval(() => { if (state.csrf && !state.busy && !document.hidden) void refresh({quiet:true}); }, 10_000);
