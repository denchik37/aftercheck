// Presentation and bounded same-origin file retrieval only. Financial results
// come from the existing F1/F2/F3 engines in public-replay-worker.js.
import {assertWorkspaceCheckpoint} from './public-experience.js';
import {createTreasuryWorkspace,arrangePreparationHistory} from './treasury-workspace.js';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty = value => JSON.stringify(value, null, 2);
const MAX_BYTES = 8_000_000;
const VIEWS = new Set(['overview','mandate','agents','operations','evidence','integrations']);
const STRATEGIES = {
  clock:{name:'Clock',title:'Scheduled purchase',mark:'◷',description:'A scheduled purchase of 400,000.'},
  echo:{name:'Echo',title:'Copy trading',mark:'≋',description:'A leader trade triggers a request for 350,000.'},
  tide:{name:'Tide',title:'Allocation rebalance',mark:'∿',description:'A portfolio rebalance requests 200,000.'}
};
const STAGES = {
  5:{title:'Mandate active',description:'The accepted balance is 1,000,000 TEST-IN. The frozen 400,000 reserve leaves 600,000 for strategies.'},
  7:{title:'Protection gap',description:'Clock’s actual quote is favorable, but its encoded minimum is 8,000 TEST-OUT below the unchanged owner requirement. Preflight denies the preparation.'},
  9:{title:'Fresh preparation',description:'The operator requested fresh preparation with adequate protection. Clock received a 400,000 advisory hold; 200,000 remained available.'},
  11:{title:'Echo refused',description:'Echo requested 350,000 against 200,000 remaining. Its individual preflight and the shared-capital decision are separate.'},
  13:{title:'Tide admitted',description:'Tide’s 200,000 request fits. The three distinct strategies requested 950,000; outstanding accepted commitments are 600,000.'},
  14:{title:'Handoff recorded',description:'Clock’s handoff is durable. Both commitments stay counted while the separate local executor acts.'},
  15:{title:'Outcome observed',description:'Clock’s matching terminal execution has been observed. Its full hold remains until a qualified snapshot includes the effect.'},
  16:{title:'Settlement reconciled',description:'The accepted balance is now 600,000. The 400,000 reserve and Tide’s remaining 200,000 commitment leave zero available capacity. Clock is not debited twice.'}
};
const state = {catalog:null,release:null,display:null,sequence:null,view:'overview',capitalText:null,cache:new Map(),busy:false,ready:false,
  operation:'op:clock',sample:null,sampleError:null,replay:null,replayEntry:null,worker:null,requestId:0,details:new Map(),
  error:null,restoring:false,pendingRoute:null,returnView:null,returnOperation:null};
let workspace;
function human(value) {
  const labels = {ALLOW_ADVISORY:'Advisory allow',HELD_UNHANDED:'Held · awaiting handoff',CLOSED_SETTLED:'Settled',
    SETTLED_AWAITING_SNAPSHOT:'Observed · awaiting snapshot',HANDOFF_STARTED:'Handoff recorded',RECORDED_PROSPECTIVELY_LOCAL:'Locally recorded before quotation',
    F1_PROTECTION_GAP:'Prepared protection below owner minimum',INSUFFICIENT_CAPITAL:'Insufficient shared capacity',CAPITAL_HELD:'Capital held',
    SNAPSHOT_ADOPTED_AND_SETTLEMENTS_CLOSED:'Snapshot adopted · eligible hold closed',TERMINAL_EFFECT_AWAITS_SNAPSHOT:'Terminal effect awaits snapshot'};
  return value == null || value === '' ? 'Unavailable' : labels[value] ?? String(value).toLowerCase().replaceAll('_',' ').replace(/^./, c=>c.toUpperCase());
}
function tone(value) {
  if (['PASS','MATCH','ACCEPTED','ALLOW_ADVISORY','CLOSED_SETTLED','SUPPORTED','COMPLETE','COMPATIBLE','REPRODUCED'].includes(value)) return 'pass';
  if (['VIOLATION','DENY','DENIED','MISMATCH','INCOMPATIBLE','CONFLICTED','REJECTED'].includes(value)) return 'danger';
  if (['UNKNOWN','UNAVAILABLE','UNSUPPORTED','PARTIAL','PENDING','STALE','EXPIRED','SETTLED_AWAITING_SNAPSHOT'].includes(value)) return 'warning';
  return 'neutral';
}
const badge = (value,label) => `<span class="badge ${tone(value)}">${escape(label ?? human(value))}</span>`;
function formatted(raw, decimals = 18) {
  if (typeof raw !== 'string' || !/^-?(0|[1-9][0-9]*)$/.test(raw)) return null;
  const sign=raw.startsWith('-')?'−':'',digits=raw.startsWith('-')?raw.slice(1):raw;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return {whole:sign+digits,fraction:''};
  const padded=digits.padStart(decimals+1,'0'),whole=(decimals?padded.slice(0,-decimals):padded).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return {whole:sign+whole,fraction:decimals?padded.slice(-decimals).replace(/0+$/,''):''};
}
function amount(raw,decimals=18) {const p=formatted(raw,decimals);return p?p.whole+(p.fraction?'.'+p.fraction:''):'Unavailable';}
function amountHtml(raw,decimals=18) {const p=formatted(raw,decimals);return p?escape(p.whole)+(p.fraction?`<span class="fraction">.${escape(p.fraction)}</span>`:''):'<span class="unknown-value">—</span>';}
const short = value => typeof value === 'string' && value.length > 24 ? value.slice(0,12)+'…'+value.slice(-8) : value ?? 'Unavailable';
const time = value => Number.isSafeInteger(value) ? new Date(value*1000).toISOString().replace('T',' ').replace('.000Z',' UTC') : String(value ?? 'Unavailable');
function note(text,severity='neutral') {const n=$('global-message');n.textContent=text;n.className='message '+severity;n.hidden=false;}
function setBusy(busy) {state.busy=busy;document.querySelectorAll('[data-stage],[data-replay],[data-operation],[data-workspace-replay],#operation-select,#journey-next,#replay-import,#reset-view').forEach(el=>{el.disabled=busy;});workspace?.busy();if(!busy&&!state.restoring&&state.pendingRoute!==null){const next=state.pendingRoute;state.pendingRoute=null;queueMicrotask(()=>void restoreRoute(next));}}
function safePath(path) {return typeof path==='string' && /^[a-zA-Z0-9_./-]+$/.test(path) && !path.startsWith('/') && !path.split('/').some(s=>s===''||s==='.'||s==='..') && !path.includes('\\');}
async function bytesAt(path,max=MAX_BYTES) {
  if (!safePath(path)) throw new Error('PUBLIC_PATH_REJECTED');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20_000);
  try {
    const response=await fetch('./'+path,{method:'GET',mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-cache',signal:controller.signal});
    if(!response.ok)throw new Error('PUBLIC_RESOURCE_UNAVAILABLE');
    const declared=response.headers.get('Content-Length');if(declared&&Number(declared)>max)throw new Error('PUBLIC_PACKAGE_LIMIT');
    const reader=response.body.getReader(),chunks=[];let total=0;
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw new Error('PUBLIC_PACKAGE_LIMIT');}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
  }finally{clearTimeout(timer);}
}
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
function utf8(bytes){try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new Error('PUBLIC_INVALID_UTF8');}}
async function packageText(entry) {
  if(state.cache.has(entry.id))return state.cache.get(entry.id);
  const trusted=state.release.files.find(file=>file.path===entry.path);
  if(!trusted||trusted.sha256!==entry.sha256||trusted.bytes!==entry.bytes)throw new Error('PUBLIC_MANIFEST_MISMATCH');
  const bytes=await bytesAt(entry.path);if(bytes.byteLength!==entry.bytes||await digest(bytes)!==entry.sha256)throw new Error('PUBLIC_PACKAGE_HASH_MISMATCH');
  const text=utf8(bytes);state.cache.set(entry.id,text);return text;
}
function compute(task,input,sequence) {
  // Keep the reviewed module graph loaded so later imports/replays also work
  // with networking disconnected. Pure engines create new state per request.
  const worker=state.worker??new Worker('./public-replay-worker.js',{type:'module'}),id=++state.requestId;state.worker=worker;
  return new Promise((resolve,reject)=>{
    const finish=(error,result)=>{clearTimeout(timer);worker.onmessage=null;worker.onerror=null;error?reject(error):resolve(result);};
    const timer=setTimeout(()=>{worker.terminate();if(state.worker===worker)state.worker=null;finish(new Error('PUBLIC_REPLAY_TIME_LIMIT'));},45_000);
    worker.onmessage=event=>{const message=event.data;if(message?.id!==id)return;message.ok?finish(null,message.result):finish(new Error(message.error??'PACKAGE_REJECTED'));};
    worker.onerror=()=>{worker.terminate();if(state.worker===worker)state.worker=null;finish(new Error('PUBLIC_REPLAY_UNAVAILABLE'));};
    worker.postMessage({id,task,input,...(sequence===undefined?{}:{sequence})});
  });
}
function routeHash() {
  const q=new URLSearchParams({at:String(state.sequence??5),op:state.operation});
  if(state.returnView){q.set('from',state.returnView);q.set('fromOp',state.returnOperation??'op:clock');}
  return '#'+state.view+'?'+q;
}
function rememberRoute(replace=false) {
  if(state.restoring)return;const hash=routeHash();
  if(location.hash!==hash)history[replace?'replaceState':'pushState']({controlTower:true},'',hash);
}
function parseRoute(hash) {
  const [view,query='']=String(hash||'#overview').slice(1).split('?');
  if(!VIEWS.has(view)||query.length>600)return null;
  const q=new URLSearchParams(query),keys=[...q.keys()];
  if(keys.some(k=>!['at','op','from','fromOp'].includes(k))||new Set(keys).size!==keys.length)return null;
  const sequence=Number(q.get('at')??5),operation=q.get('op')??'op:clock',from=q.get('from'),fromOp=q.get('fromOp')??'op:clock';
  const validOp=value=>/^op:(clock|echo|tide)$/.test(value)||state.catalog?.packages.some(p=>'pkg:'+p.id===value&&p.kind==='operation');
  if(!Object.hasOwn(STAGES,sequence)||!validOp(operation)||(from&&!VIEWS.has(from))||!validOp(fromOp))return null;
  return {view,sequence,operation,from,fromOp};
}
async function restoreRoute(hash=location.hash) {
  if(!state.ready||state.busy||state.restoring){state.pendingRoute=hash;return;}
  const target=parseRoute(hash);
  if(!target){note('This workspace link is not a supported recorded context. The current verified record is unchanged.','warning');return;}
  state.restoring=true;
  try{
    if(target.sequence!==state.sequence||state.error)await selectStage(target.sequence);
    if(state.error)return;
    state.returnView=target.from;state.returnOperation=target.fromOp;
    if(target.operation!==state.operation||(target.operation.startsWith('pkg:')&&!state.sample))await chooseOperation(target.operation);
    showView(target.view);
  }finally{
    state.restoring=false;
    if(state.pendingRoute!==null){const next=state.pendingRoute;state.pendingRoute=null;queueMicrotask(()=>void restoreRoute(next));}
    else rememberRoute(true);
  }
}
function showView(view,focus=false) {
  if(!VIEWS.has(view))return;state.view=view;
  for(const name of VIEWS)$('view-'+name).hidden=name!==view;
  document.querySelectorAll('.main-nav [data-view]').forEach(el=>{if(el.dataset.view===view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  $('breadcrumb-view').textContent=human(view);rememberRoute();workspace?.render();
  if(focus){$('workspace').focus({preventScroll:true});window.scrollTo({top:0,behavior:'smooth'});}
}
function detail(id,label,value) {state.details.set(id,{label,value});return `<button class="text-button" type="button" data-detail="${escape(id)}">Inspect exact record →</button>`;}
function openDetail(label,value) {$('detail-title').textContent=label;$('detail-content').replaceChildren();const pre=document.createElement('pre');pre.textContent=typeof value==='string'?value:pretty(value);$('detail-content').append(pre);$('detail-dialog').showModal();}
async function selectStage(sequence,{view}={}) {
  if(state.busy||!state.ready||!state.capitalText)return;
  if(!Object.hasOwn(STAGES,sequence))return;
  setBusy(true);$('verification-label').textContent='Recomputing checkpoint…';
  try {
    const next=await compute('checkpoint',state.capitalText,sequence);
    assertWorkspaceCheckpoint(next);
    state.error=null;state.display=next;state.sequence=sequence;state.operation='op:clock';state.sample=null;state.sampleError=null;state.returnView=null;state.returnOperation=null;render();
    $('verification-label').textContent='Evidence verified';$('global-message').hidden=true;
    if(view)showView(view,true);else rememberRoute();
  }catch(error){invalidateCheckpoint(safeError(error));note('The retained checkpoint could not be verified. No financial result was substituted. '+safeError(error),'danger');}
  finally{setBusy(false);}
}
function invalidateCheckpoint(reason){
  state.error=reason;state.display=null;state.sample=null;state.sampleError=reason;state.replay=null;state.replayEntry=null;state.details.clear();
  for(const id of ['capital-metrics','overview-obligations','activity-stream','overview-agents','agents-detail','agent-demand','mandate-detail','operation-detail','replay-result'])$(id).replaceChildren();
  $('capital-metrics').innerHTML='<div class="loading-panel" data-workspace-unavailable>Verified capital unavailable. No earlier balance is substituted.</div>';
  $('operation-select').replaceChildren();$('download-replay').disabled=true;$('replay-json').textContent='No complete verified result.';
  if($('detail-dialog').open)$('detail-dialog').close();$('detail-content').replaceChildren();
  $('verification-label').textContent='Checkpoint unavailable';setReplayStatus('rejected','Checkpoint unavailable: '+reason);workspace?.clear(reason);
}
function render(){state.details.clear();renderStages();renderMetrics();renderObligations();renderActivity();renderAgents();renderMandate();renderOperationOptions();renderOperation();workspace?.render();}
function renderStages(){
  $('journey-stages').innerHTML=state.catalog.checkpoints.map((c,i)=>{const seq=c.sequence??c.throughSequence;return `<button class="stage-button" type="button" data-stage="${seq}" ${seq===state.sequence?'aria-current="step"':''}><span>${String(i+1).padStart(2,'0')}</span>${escape(STAGES[seq]?.title??c.title)}</button>`;}).join('');
  $('checkpoint-description').textContent=STAGES[state.sequence]?.description??'Original retained checkpoint, recomputed from recorded inputs.';
  $('journey-next').textContent=state.sequence===16?'Return to first step ↶':'Next recorded step →';
}
function renderMetrics(){
  const cap=state.display.capital.capacity,decimals=state.display.identity.inputAsset.decimals;
  const rows=[['balance','Accepted balance',cap?.balanceRaw,'Recorded canonical snapshot'],['reserve','Required reserve',cap?.reserveFloorRaw,'Frozen shared mandate'],['commitments','Outstanding commitments',cap?.outstandingRaw,'Advisory holds · no onchain locks'],['available','Available to strategies',cap?.advisoryAvailableRaw,'Historical capacity · no current admission']];
  $('capital-metrics').innerHTML=rows.map(([key,label,raw,help])=>`<article class="metric ${key==='available'?'available':''}" data-metric="${key}" data-raw="${escape(raw??'')}"><div class="metric-label">${label}</div><strong class="metric-value" title="${escape(raw??'Unavailable')} raw units">${amountHtml(raw,decimals)}</strong></article>`).join('');
}
function obligationRows(){return [['Payroll','250,000'],['Supplier payments','100,000'],['Operating buffer','50,000']].map(([label,value],i)=>`<div class="obligation-row"><span class="obligation-icon" aria-hidden="true">${i===0?'▤':i===1?'▥':'◈'}</span><div class="obligation-copy"><strong>${label}</strong></div><div class="obligation-amount">${value}</div></div>`).join('');}
function renderObligations(){$('overview-obligations').innerHTML=obligationRows()+`<div class="reserve-summary"><div><span>Required reserve</span></div><strong>${amountHtml(state.display.capital.mandate?.reserveFloorRaw)}</strong></div>`;}
function renderActivity(){
  const events=state.display.activity??[];$('activity-count').textContent=events.length+' events';
  $('activity-stream').innerHTML=[...events].reverse().map(e=>`<article class="activity-item" data-event-id="${escape(e.id)}" data-sequence="${e.sequence}"><span class="activity-marker ${tone(e.decision)}" aria-hidden="true"></span><div class="activity-copy"><strong>${escape(human(e.kind))}${e.actorId?' · '+escape(STRATEGIES[e.actorId]?.name??human(e.actorId)):''}</strong><p>${escape(human(e.reasonCode))}</p><div class="activity-id">Event ${e.sequence} · ${escape(short(e.id))}</div>${detail('event-'+e.sequence,'Original coordinator event '+e.sequence,e)}</div><time>${escape(time(e.occurredAt).slice(11,19))}</time></article>`).join('');
}
function agentCard(agent,detailed=false){
  const strategy=STRATEGIES[agent.actorId]??{name:agent.actorId,title:'Reference strategy',mark:'◈',description:''};
  const op=state.display.operations.find(o=>o.operationId===agent.operationId),decision=op?.reservation?.state??agent.result?.decision??'NOT_REQUESTED';
  return `<article class="agent-card" data-agent="${escape(agent.actorId)}"><div class="agent-top"><span class="agent-mark" aria-hidden="true">${strategy.mark}</span><div><h3>${escape(strategy.name)}</h3><p>${escape(strategy.title)}</p></div>${badge(decision)}</div><p class="agent-description">${escape(strategy.description)}</p><div class="agent-amount"><span>Requested input</span><strong data-raw="${escape(agent.amountInRaw)}">${amountHtml(agent.amountInRaw)} </strong></div><dl class="agent-facts"><div><dt>Preflight</dt><dd>${escape(human(op?.feedback?.reports?.preflight?.decision))}</dd></div><div><dt>Capital decision</dt><dd>${escape(human(agent.result?.decision??'NOT_REQUESTED'))}</dd></div><div><dt>Reason</dt><dd>${escape(human(agent.result?.reasonCode??'NO_RECORDED_REQUEST'))}</dd></div>${detailed?`<div><dt>Owner minimum</dt><dd>${escape(amount(agent.ownerMinimumRaw))} TEST-OUT</dd></div>`:''}</dl><button type="button" class="text-button" data-operation="op:${escape(agent.actorId)}">Inspect operation →</button>${detailed?detail('agent-'+agent.actorId,'Retained '+strategy.name+' decision',agent):''}</article>`;
}
function renderAgents(){
  const agents=state.display.agents??[];$('overview-agents').innerHTML=agents.map(a=>agentCard(a)).join('');$('agents-detail').innerHTML=agents.map(a=>agentCard(a,true)).join('');
  const s=state.display.summary;$('agent-demand').innerHTML=`<div class="panel-heading"><div><span class="eyebrow">DISTINCT PROPOSALS AT THIS CHECKPOINT</span><h2>Demand is different from commitments</h2></div></div><div class="proposal-demand"><div class="demand-block"><span>Recorded proposed demand</span><strong data-raw="${escape(s.proposedDemandRaw)}">${amountHtml(s.proposedDemandRaw)}</strong><span>TEST-IN</span></div><div class="demand-block"><span>Initial strategy capacity</span><strong data-raw="${escape(s.initialCapacityRaw)}">${amountHtml(s.initialCapacityRaw)}</strong><span>TEST-IN</span></div><p>Each distinct strategy is counted once. Old preparations and retries do not add demand. The retained coordinator decides which requests fit.</p></div>`;
}
function renderMandate(){
  const d=state.display,p=d.capital.mandate;
  $('mandate-detail').innerHTML=`<div class="mandate-grid"><section class="panel"><div class="panel-heading"><div><span class="eyebrow">UPCOMING OBLIGATIONS</span><h2>Obligations before strategies</h2></div></div>${obligationRows()}<div class="reserve-summary"><span>Required reserve</span><strong>${amountHtml(p?.reserveFloorRaw)}</strong></div></section><section class="panel"><div class="panel-heading"><div><span class="eyebrow">IMMUTABLE SHARED POLICY</span><h2>One shared policy</h2></div>${badge(p?'ACCEPTED':'UNKNOWN','Active mandate')}</div><dl class="mandate-priorities"><div><dt>Required reserve</dt><dd>${amountHtml(p?.reserveFloorRaw)}</dd></div><div><dt>Available to strategies</dt><dd>${amountHtml(d.capital.capacity?.advisoryAvailableRaw)}</dd></div></dl><details class="mandate-source"><summary>Policy identity and exact asset</summary><dl class="identity-list"><div><dt>Policy revision</dt><dd>${escape(p?.revision)}</dd></div><div><dt>Asset</dt><dd>TEST-IN · ${escape(d.identity.inputAsset.address)}</dd></div><div><dt>Environment</dt><dd>${escape(d.identity.environmentId)} · chain ${escape(d.identity.chainId)}</dd></div><div><dt>Account</dt><dd>${escape(d.identity.account)}</dd></div><div><dt>Observed finality rule</dt><dd>${escape(human(p?.finalityRule))}</dd></div><div><dt>Policy identity</dt><dd>${escape(p?.id)}</dd></div></dl>${detail('mandate','Complete recorded shared policy',p)}</details><p class="help">A cooperative reservation is advisory accounting. It cannot stop an external wallet from spending.</p></section></div><section class="panel section-gap"><div class="panel-heading"><div><span class="eyebrow">SEPARATE OPERATION REQUIREMENTS</span><h2>Agents cannot widen the owner policy</h2></div></div><div class="table-scroll"><table class="record-table"><thead><tr><th>Agent</th><th>Requested input</th><th>Individual input cap</th><th>Owner output minimum</th></tr></thead><tbody>${d.operations.map(op=>`<tr><td>${escape(STRATEGIES[op.actorId]?.name??op.actorId)}</td><td>${escape(amount(op.intent.amountInRaw))}</td><td>${escape(amount(op.ownerPolicy.maxInputRaw))}</td><td>${escape(amount(op.ownerPolicy.minOutputRaw))}</td></tr>`).join('')}</tbody></table></div><p class="help">Fresh preparation may change the quote and the action. The owner minimum stays fixed.</p></section>`;
}
function renderOperationOptions(){
  const selectedArchive=state.operation.startsWith('pkg:')?state.catalog.packages.find(p=>'pkg:'+p.id===state.operation):null;
  $('operation-select').innerHTML=state.display.operations.map(o=>`<option value="op:${escape(o.actorId)}">${escape(STRATEGIES[o.actorId]?.name??o.actorId)}</option>`).join('')+(selectedArchive?`<option value="pkg:${escape(selectedArchive.id)}">Archived evidence · ${escape(selectedArchive.title)}</option>`:'');
  $('operation-select').value=state.operation;
}
function financialHtml(op,{separate=false,title,provenance}={}) {
  const f=op.feedback,c=f?.comparison,out=f?.reports?.outcome;if(!f)return '<div class="loading-panel">No prepared financial feedback is present at this checkpoint.</div>';
  const values=[['quotedOutput','Quoted output','The genuine quote retained for this preparation.'],['ownerMinimum','Owner minimum','Frozen owner requirement, independent of the quote.'],['effectiveEncodedMinimum','Encoded protection','The floor established from the complete supported call.'],['observedOutput','Observed output','Supported, coherently bound execution evidence.']];
  const dimensions=[['Intent provenance',out?.intentProvenance],['Call binding',out?.binding],['Execution',out?.execution],['Support',out?.support],['Coverage',out?.coverage],['Finality',out?.observationFinality],['Policy verdict',out?.verdict],['Coordination',separate?'SEPARATE_HISTORICAL_RECORD':op.reservation?.state??'NOT_REQUESTED']];
  return `<section class="panel"><div class="operation-head"><div><h2>${escape(title??((STRATEGIES[op.actorId]?.name??op.actorId)+' · proposed swap'))}</h2>${provenance?`<p>${escape(provenance)}</p>`:''}</div>${badge(f.reports.preflight?.decision,'Preflight · '+human(f.reports.preflight?.decision))}</div>${separate?'<div class="notice warning"><div><strong>Separate retained record</strong><p>This record does not replace the canonical treasury timeline or alter its commitments. Actual local experiments and deliberately altered diagnostic fixtures retain their own provenance.</p></div></div>':''}${out?.execution==='SUCCEEDED'&&f.reports.preflight?.decision==='DENY'?'<div class="notice warning"><div><strong>Isolated adverse test with an explicit execution override</strong><p>The separate disposable harness deliberately executed this denied preparation. Ordinary cooperating agents do not bypass the denial.</p></div></div>':''}<div class="four-values">${values.map(([key,label,explanation])=>{const v=c[key],raw=v?.status==='ESTABLISHED'?v.amountRaw:null;return `<article class="comparison-value" data-comparison="${key}" data-raw="${escape(raw??'')}"><small>${label}</small><strong title="${escape(raw??'Unavailable')} raw units">${amountHtml(raw)}</strong><span class="small-label">${raw===null?escape(human(v?.status)):''}</span><p>${explanation}</p>${raw===null?`<p>${escape(human(v?.reasonCode))}</p>`:''}</article>`;}).join('')}</div><div class="comparison-deltas">${[['protectionGap','Protection gap','This prospective gap is not a realized loss.'],['observedShortfall','Observed shortfall','Unknown without qualified observed output.']].map(([key,label,help])=>`<div class="delta-card" data-comparison="${key}" data-raw="${escape(c[key]?.amountRaw??'')}"><span>${label}</span><strong>${amountHtml(c[key]?.amountRaw)}</strong><p>${help}</p></div>`).join('')}</div><div class="operation-dimensions">${dimensions.map(([label,value])=>`<div class="dimension" data-dimension="${label.toLowerCase().replaceAll(' ','-')}"><small>${label}</small><strong>${badge(value)}</strong></div>`).join('')}</div></section><div class="operation-lower"><section class="panel"><div class="panel-heading"><h2>Recomputed findings</h2><span class="small-label">${f.checks.length} checks</span></div><ul class="check-list">${[...f.checks.filter(x=>x.result!=='PASS'),...f.checks.filter(x=>x.result==='PASS')].slice(0,9).map(x=>`<li><div class="check-heading"><span>${escape(human(x.checkId))}</span>${badge(x.result)}</div><p>${escape(x.message)}</p><code>${escape(x.reasonCode)}</code></li>`).join('')}</ul>${detail('financial-findings','Complete recomputed financial feedback',f)}</section><section class="panel"><div class="panel-heading"><h2>Bound to the original record</h2></div><dl class="identity-list"><div><dt>Operation</dt><dd>${escape(f.references.operationId)}</dd></div><div><dt>Owner policy digest</dt><dd>${escape(f.references.policyDigest)}</dd></div><div><dt>Prepared action digest</dt><dd>${escape(f.references.preparedDigest??'Not prepared')}</dd></div><div><dt>Captured evaluation time</dt><dd>${escape(time(f.assessment.recordedEvaluatedAt))}</dd></div><div><dt>Transaction</dt><dd>${escape(out?.transactionHash??'Not observed')}</dd></div></dl><p class="help">Receipt evidence is not a complete state proof. Shared reserve accounting does not establish a transaction-boundary reserve. Missing or conflicting evidence stays unknown.</p>${op.reservation?detail('operation-reservation','Recorded commitment',op.reservation):''}</section></div>`;
}
function renderOperation(){
  if(state.operation.startsWith('pkg:')){const back=`<div class="workspace-case-return" data-workspace-separate><div><strong>Separate evidence case</strong><p>The treasury checkpoint and its commitments remain unchanged above.</p></div><button class="button" type="button" data-action="return-context">Return to ${escape(human(state.returnView??'operations'))} →</button></div>`;if(state.sample)$('operation-detail').innerHTML=back+financialHtml(state.sample,{separate:true,title:state.sample.title,provenance:state.sample.provenance});else $('operation-detail').innerHTML=back+(state.sampleError?`<div class="notice warning" data-operation-unavailable><div><strong>Selected operation unavailable</strong><p>Verification rejected: ${escape(state.sampleError)}. No previous financial result is shown for this selection.</p></div></div>`:'<div class="loading-panel">Recomputing the selected original package…</div>');return;}
  if(!state.display)return;
  const op=state.display.operations.find(x=>x.actorId===state.operation.slice(3));if(!op)return;
  $('operation-detail').innerHTML=financialHtml(op)+(op.history?.length?`<section class="panel preparation-history"><div class="panel-heading"><h2>Earlier preparations remain in the record</h2></div>${op.history.map((h,i)=>`<article class="preparation-row"><div><strong>Preparation ${escape(h.quoteRevision??i+1)}</strong><p>${h.currentPrepared?'Selected preparation':'Preserved earlier preparation'}</p></div><div class="preparation-values"><span>Quoted output <strong>${escape(amount(h.feedback.comparison.quotedOutput.amountRaw))}</strong></span><span>Owner minimum <strong>${escape(amount(h.feedback.comparison.ownerMinimum.amountRaw))}</strong></span><span>Encoded protection <strong>${escape(amount(h.feedback.comparison.effectiveEncodedMinimum.amountRaw))}</strong></span></div><div>${badge(h.feedback.reports.preflight.decision)}${detail('preparation-'+i,'Retained preparation '+(h.quoteRevision??i+1),h.feedback)}</div></article>`).join('')}<p class="help">Both records keep the same owner policy. No retrospective edit repairs the original denial.</p></section>`:'');
  arrangePreparationHistory($('operation-detail'));
}
function renderEvidence(){
  const questions=[['clock-settled','Did the trade satisfy its policy?','Recompute Clock’s supported, bound outcome. Transaction success and the owner-policy verdict remain distinct.'],['payday-capital','Did the treasury reconcile?','Reproduce the accepted balance, counted commitments and qualified snapshot closure.'],['clock-conformance','Was the integration supported?','Recompute the execution-profile and integration findings.']];
  $('workspace-verification').innerHTML=questions.map(([id,title,copy],i)=>{const p=state.catalog.packages.find(p=>p.id===id);if(!p)return '';return `<section class="panel" data-workspace-verification="${id}"><span class="eyebrow">0${i+1} · VERIFICATION</span><h2>${title}</h2><p>${copy}</p><div class="form-actions"><button class="button primary" type="button" data-workspace-replay="${id}">Recompute this finding →</button><a class="button" href="./${escape(p.path)}" data-workspace-download="${id}" download>Download original ↓</a></div></section>`;}).join('');
  $('evidence-cards').innerHTML=state.catalog.packages.map(p=>`<article class="evidence-card" data-package="${escape(p.id)}">${badge(null,(p.kind==='capital'?'F3 · COORDINATION':p.kind==='conformance'?'F2 · CONFORMANCE':'F1 · OPERATION'))}<h2>${escape(p.title)}</h2><p>${escape(p.provenance)}</p><p>${escape(p.bytes.toLocaleString())} bytes · original package</p><div class="package-hash">SHA-256 ${escape(p.sha256)}</div><div class="form-actions"><button class="button primary" type="button" data-replay="${escape(p.id)}">Verify now</button>${p.kind==='operation'?`<button class="button" type="button" data-operation="pkg:${escape(p.id)}">Inspect record</button>`:''}<a class="button" href="./${escape(p.path)}" data-download="${escape(p.id)}" download>Download original ↓</a></div></article>`).join('');
  $('captures').innerHTML=(state.catalog.captures??[]).map(c=>`<figure><a href="./${escape(c.path)}" target="_blank" rel="noopener noreferrer"><img src="./${escape(c.path)}" alt="${escape(c.title)} — original local Control Tower capture" loading="lazy" width="1920" height="1080"></a><figcaption><strong>${escape(c.title)}</strong>Unchanged captured application screen · retained recording</figcaption></figure>`).join('');
  $('replay-instructions').textContent=`git clone https://github.com/denchik37/aftercheck.git\ncd aftercheck\ngit checkout --detach ${state.release.sourceSha}\nnpm ci --ignore-scripts --no-audit --no-fund\n\n# Disconnect networking, then use your downloaded file paths:\nnpm run tower:replay -- operation current-operation-package.json\nnpm run tower:replay -- capital current-capital-package.json\nnpm run tower:replay -- conformance current-conformance-package.json`;
  $('local-guide').href=`https://github.com/denchik37/aftercheck/blob/${state.release.sourceSha}/docs/control-tower/README.md`;
}
function safeError(error){return /^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message)?error.message:'PACKAGE_REJECTED';}
async function runReplay(entry,{operation=false}={}){
  if(state.busy||!state.ready)return;setBusy(true);state.replay=null;state.replayEntry=entry;$('download-replay').disabled=true;$('replay-json').textContent='No complete result yet.';$('replay-result').replaceChildren();setReplayStatus('running','Recomputing the original package with the shared evaluator…');if(!operation)$('replay-status').scrollIntoView({block:'center',behavior:'smooth'});
  try{const input=await packageText(entry),result=await compute('replay',input);if(operation&&entry.id==='adverse'){
      // The separate case retains all V2 evidence conditions without replacing
      // the selected treasury state. Its own output is independently recomputed.
      const b=result?.result?.feedback,o=b?.reports?.outcome,c=b?.comparison;
      if(result.status!=='REPRODUCED'||b?.references.operationId===state.display?.operations.find(o=>o.actorId==='clock')?.operationId||b?.reports.preflight?.decision!=='DENY'||o?.binding!=='MATCH'||o.execution!=='SUCCEEDED'||o.support!=='SUPPORTED'||o.coverage!=='COMPLETE'||o.verdict!=='VIOLATION'||o.observationFinality!=='LOCAL_EVM_NO_CONSENSUS_FINALITY'||c?.favorableQuoteProtectionGap!==true||c.observedOutput?.status!=='ESTABLISHED'||c.effectiveEncodedMinimum?.status!=='ESTABLISHED'||BigInt(c.observedOutput.amountRaw)<BigInt(c.effectiveEncodedMinimum.amountRaw)||c.observedShortfall?.status!=='ESTABLISHED'||BigInt(c.observedShortfall.amountRaw)<=0n)throw new Error('STORY_EXPERIMENT_UNAVAILABLE');
    }applyReplay(result,entry);if(operation){state.operation='pkg:'+entry.id;state.sample={feedback:result.result.feedback,title:entry.title,provenance:entry.provenance};renderOperationOptions();renderOperation();showView('operations',true);}}
  catch(error){setReplayStatus('rejected','Verification rejected: '+safeError(error)+'. No supplied verdict was accepted.');if(operation){state.sample=null;state.sampleError=safeError(error);renderOperation();note('The selected operation could not be verified. '+state.sampleError,'danger');}}
  finally{setBusy(false);}
}
function setReplayStatus(status,text){$('replay-status').dataset.state=status;$('replay-status').textContent=text;}
function applyReplay(result,entry=null){
  if(result?.status!=='REPRODUCED'||!result.historicalOnly||result.createsReservation!==false||result.currentCapacityEstablished!==false||result.executionAuthorized!==false)throw new Error('PUBLIC_REPLAY_SCOPE');
  state.replay=result;state.replayEntry=entry;$('download-replay').disabled=false;$('replay-json').textContent=pretty(result);
  setReplayStatus('reproduced','REPRODUCED · Complete '+result.kind+' findings recomputed in this browser. Original reports and identities agree.');
  let description='Historical findings only. No current capacity, new reservation or execution authority is established.';
  if(result.kind==='operation'){const o=result.result.feedback.reports.outcome;description=`Execution: ${human(o.execution)}. Binding: ${human(o.binding)}. Financial policy: ${human(o.verdict)}. Coverage: ${human(o.coverage)}. `+description;}
  if(result.kind==='conformance')description='The scoped compatibility findings were recomputed from the retained baseline and observation. They do not admit a new operation. '+description;
  $('replay-result').innerHTML=`<p class="result-summary">${escape(description)}</p>${result.kind==='conformance'?compatibilityHtml(result.result.view):''}`;
}
function compatibilityHtml(view){return `<div class="compatibility-dimensions">${(view?.dimensions??[]).map(d=>`<div class="dimension"><small>${escape(d.name)}</small><strong>${badge(d.status)}</strong></div>`).join('')}</div><p class="help">${escape(view?.provenance)} · ${escape(view?.environment)} · comparison at ${escape(view?.comparedAt)}. No current financial admission from monitoring.</p>`;}
async function importFile(){
  if(state.busy||!state.ready)return;const file=$('replay-file').files?.[0];state.replay=null;state.replayEntry=null;$('download-replay').disabled=true;$('replay-json').textContent='No complete result.';$('replay-result').replaceChildren();
  if(!file){setReplayStatus('rejected','Select a package JSON file first.');return;}
  if(file.size>MAX_BYTES){setReplayStatus('rejected','Verification rejected: PUBLIC_PACKAGE_LIMIT. The maximum is 8 MB.');return;}
  setBusy(true);setReplayStatus('running','Recomputing your file locally. Its contents are not uploaded.');
  try{applyReplay(await compute('replay',utf8(new Uint8Array(await file.arrayBuffer()))));}
  catch(error){setReplayStatus('rejected','Verification rejected: '+safeError(error)+'. No supplied verdict was accepted.');}
  finally{setBusy(false);}
}
async function chooseOperation(value){if(state.busy||!state.ready||!state.display)return;const canonical=state.display.operations.some(op=>'op:'+op.actorId===value),entry=state.catalog.packages.find(p=>'pkg:'+p.id===value&&p.kind==='operation');if(!canonical&&!entry)return;if(entry&&!state.returnView){state.returnView=state.view;state.returnOperation=state.operation.startsWith('op:')?state.operation:'op:clock';}state.operation=value;state.sample=null;state.sampleError=null;$('global-message').hidden=true;renderOperationOptions();renderOperation();showView('operations',true);if(entry)await runReplay(entry,{operation:true});}
function downloadResult(){if(!state.replay)return;const blob=new Blob([pretty(state.replay)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='control-tower-recomputed-'+state.replay.kind+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
document.addEventListener('click',event=>{
  const b=event.target.closest('button');if(!b)return;
  if(b.dataset.view){showView(b.dataset.view,true);return;}
  if(b.dataset.workspaceReplay){const p=state.catalog?.packages.find(x=>x.id===b.dataset.workspaceReplay);if(p){showView('evidence',true);void runReplay(p);}return;}
  if(b.dataset.detail){const d=state.details.get(b.dataset.detail);if(d)openDetail(d.label,d.value);return;}
  if(b.dataset.stage){void selectStage(Number(b.dataset.stage));return;}
  if(b.dataset.operation){void chooseOperation(b.dataset.operation);return;}
  if(b.dataset.replay){const p=state.catalog?.packages.find(x=>x.id===b.dataset.replay);if(p){showView('evidence',true);void runReplay(p);}return;}
  if(b.dataset.action==='scope'){openDetail('How the public demonstration works','This page loads unchanged, reviewed evidence from actual disposable local EVM executions. The same F1/F2/F3 evaluators recompute complete retained records in your browser. Checkpoint controls select original history; they do not create new agent activity, live reservations, quotes or executions. Your selected checkpoint and imported files stay in this tab. The full local Node/SQLite application remains available from the source repository. The fictional obligations use test-token units. Hashes identify bytes, not source honesty, consent or consensus.');return;}
  if(b.dataset.action==='launch'||b.dataset.action==='gap'){void selectStage(7,{view:'operations'});return;}
  if(b.dataset.action==='competition'){void selectStage(13,{view:'agents'});return;}
  if(b.dataset.action==='adverse'){const p=state.catalog?.packages.find(x=>/retained-protection-gap\.json$/.test(x.path));if(p)void chooseOperation('pkg:'+p.id);}
  if(b.dataset.action==='return-context'){const view=state.returnView??'operations',operation=state.returnOperation??'op:clock';state.returnView=null;state.returnOperation=null;state.operation=operation;state.sample=null;state.sampleError=null;renderOperationOptions();renderOperation();showView(view,true);}
});
$('journey-next').addEventListener('click',()=>{const seqs=state.catalog?.checkpoints.map(c=>c.sequence??c.throughSequence)??[];if(seqs.length)void selectStage(seqs[(seqs.indexOf(state.sequence)+1)%seqs.length]);});
$('reset-view').addEventListener('click',()=>{state.replay=null;state.replayEntry=null;$('replay-file').value='';$('download-replay').disabled=true;$('replay-json').textContent='No result yet.';$('replay-result').replaceChildren();setReplayStatus('idle','Choose a package above or a local file.');void selectStage(5,{view:'overview'});});
$('operation-select').addEventListener('change',e=>void chooseOperation(e.target.value));
$('replay-import').addEventListener('click',()=>void importFile());$('download-replay').addEventListener('click',downloadResult);
$('close-detail').addEventListener('click',()=>$('detail-dialog').close());
window.addEventListener('hashchange',()=>void restoreRoute());
window.addEventListener('popstate',()=>void restoreRoute());
workspace=createTreasuryWorkspace({mode:'retained',getState:()=>({data:state.display,busy:state.busy,ready:state.ready,error:state.error,view:state.view,operation:state.operation}),
  navigate:view=>showView(view,true),inspectOperation:actor=>void chooseOperation('op:'+actor),
  act:async action=>{const target={gap:[7,'operations'],fresh:[9,'operations'],echo:[11,'agents'],tide:[13,'agents'],handoff:[14,'operations'],observe:[15,'operations'],reconcile:[16,'overview']}[action];
    if(target){await selectStage(target[0],{view:target[1]});return;}if(action==='adverse')await chooseOperation('pkg:adverse');}
});
workspace.render();
async function start(){
  setBusy(true);
  try{
    const release=JSON.parse(utf8(await bytesAt('release.json',1_000_000)));
    if(release.schemaVersion!=='aftercheck.public-release.v1'||!/^[a-f0-9]{40}$/.test(release.sourceSha)||!Array.isArray(release.files)||release.files.length>512)throw new Error('PUBLIC_RELEASE_INVALID');
    const manifestFiles=new Set();for(const f of release.files){if(!safePath(f.path)||manifestFiles.has(f.path)||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<0||f.bytes>MAX_BYTES)throw new Error('PUBLIC_RELEASE_INVALID');manifestFiles.add(f.path);}
    state.release=release;$('release-sha').textContent=release.sourceSha;$('release-candidate').textContent=release.uncommittedCandidate?'Uncommitted local preview':'';
    const catalogBytes=await bytesAt('demo-evidence/catalog.json',500_000),binding=release.files.find(f=>f.path==='demo-evidence/catalog.json');
    if(!binding||binding.bytes!==catalogBytes.byteLength||binding.sha256!==await digest(catalogBytes))throw new Error('PUBLIC_CATALOG_INTEGRITY');
    const catalog=JSON.parse(utf8(catalogBytes));
    if(!Array.isArray(catalog.packages)||catalog.packages.length>32||!Array.isArray(catalog.checkpoints)||catalog.checkpoints.length>16||!Array.isArray(catalog.captures)||catalog.captures.length>12)throw new Error('PUBLIC_CATALOG_INVALID');
    const ids=new Set();for(const p of catalog.packages){if(!/^[a-z0-9-]{1,80}$/.test(p.id)||ids.has(p.id)||!safePath(p.path)||!(p.path.startsWith('demo-evidence/')||['evidence/outcome-unknown.json','evidence/outcome-mismatch.json'].includes(p.path))||!['operation','capital','conformance'].includes(p.kind)||!Number.isSafeInteger(p.bytes)||p.bytes>MAX_BYTES)throw new Error('PUBLIC_CATALOG_INVALID');ids.add(p.id);}
    for(const c of catalog.captures){if(!safePath(c.path)||!c.path.startsWith('demo-evidence/')||!c.path.endsWith('.png'))throw new Error('PUBLIC_CATALOG_INVALID');}
    const seqs=catalog.checkpoints.map(c=>c.sequence??c.throughSequence);if(seqs.join(',')!=='5,7,9,11,13,14,15,16')throw new Error('PUBLIC_CHECKPOINT_INVALID');
    state.catalog=catalog;
    const capital=catalog.packages.find(p=>p.kind==='capital'&&/current-capital-package\.json$/.test(p.path));if(!capital)throw new Error('PUBLIC_CAPITAL_MISSING');
    state.capitalText=await packageText(capital);const initialSequence=parseRoute(location.hash||'#overview')?.sequence??5,initial=await compute('checkpoint',state.capitalText,initialSequence);
    assertWorkspaceCheckpoint(initial);
    state.display=initial;state.sequence=initialSequence;state.ready=true;state.error=null;render();renderEvidence();setBusy(false);
    $('verification-label').textContent='Evidence verified';await restoreRoute(location.hash||'#overview');
  }catch(error){invalidateCheckpoint(safeError(error));$('verification-label').textContent='Verification unavailable';note('The demonstration could not establish its source-bound evidence. '+safeError(error)+'. Use the repository or the full local application; no replacement results are shown.','danger');}
}
void start();
