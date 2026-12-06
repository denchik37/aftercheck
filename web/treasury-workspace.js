// Shared presentation over authoritative local or recomputed retained outputs.
// This module cannot acquire, admit, sign, broadcast or settle an operation.
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names = {clock:'Clock',echo:'Echo',tide:'Tide'};
const closed = new Set(['CLOSED_SETTLED','CLOSED_UNUSED']);
const raw = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(value);
const digest = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value);
const sum = values => values.reduce((n,value) => {if(!raw(value))throw new Error('WORKSPACE_AMOUNT_UNAVAILABLE');return n+BigInt(value);},0n);
const short = value => typeof value === 'string' && value.length > 26 ? value.slice(0,12)+'…'+value.slice(-8) : value ?? 'Unavailable';
export function workspaceAmount(value, decimals=18, compact=false) {
  if(!raw(value)||!Number.isInteger(decimals)||decimals<0||decimals>36)return 'Unavailable';
  const padded=value.padStart(decimals+1,'0'),whole=(decimals?padded.slice(0,-decimals):padded).replace(/\B(?=(\d{3})+(?!\d))/g,','),fraction=decimals?padded.slice(-decimals).replace(/0+$/,''):'';
  return whole+(fraction?'.'+(compact&&fraction.length>5?fraction.slice(0,5)+'…':fraction):'');
}
function decision(agent) {
  const tool=agent?.integration?.latestAssessment,prior=agent?.resultContext;
  if(tool&&(!prior||tool.completionRevision>prior.completedLaneRevision||(tool.completionRevision===prior.completedLaneRevision&&tool.completedAt>=prior.completedAt)))return {decision:tool.capitalDecision,reasonCode:tool.reasonCode,requestedDebitRaw:agent.amountInRaw};
  return agent?.result?.decision && typeof agent.result.decision==='object' ? agent.result.decision : agent?.result;
}
function supportedOutcome(op) {
  const o=op?.feedback?.reports?.outcome;
  return o?.binding==='MATCH'&&o.execution==='SUCCEEDED'&&o.support==='SUPPORTED'&&o.coverage==='COMPLETE'&&o.verdict==='PASS'&&op.feedback.comparison?.observedOutput?.status==='ESTABLISHED'&&raw(op.feedback.comparison.observedOutput.amountRaw);
}
function sameReservation(ledger,operation) {
  const r=operation?.reservation;
  return digest(ledger?.id)&&digest(r?.id)&&ledger.id===r.id&&typeof operation.operationId==='string'&&operation.operationId.length>0&&
    ledger.operationId===operation.operationId&&r.operationId===operation.operationId&&ledger.actorId===operation.actorId&&r.actorId===operation.actorId&&
    ledger.state===r.state&&ledger.requestedDebitRaw===r.requestedDebitRaw&&ledger.closedSnapshotId===r.closedSnapshotId;
}
/** Exact display partition, checked against the engine's own capacity. No
 * decision is produced here. Unknown/inconsistent inputs cannot yield readiness. */
export function workspaceFacts(data,mode) {
  if(!data||!['local','retained'].includes(mode))throw new Error('WORKSPACE_STATE_UNAVAILABLE');
  if(mode==='retained'&&(data.historicalOnly!==true||data.executionAuthorized!==false||data.createsReservation!==false||data.currentCapacityEstablished!==false))throw new Error('WORKSPACE_RETAINED_SCOPE');
  const cap=data.capital,c=cap?.capacity,asset=data.identity?.inputAsset;
  if(!asset||!Number.isInteger(asset.decimals)||asset.decimals<0||asset.decimals>36)throw new Error('WORKSPACE_ASSET_UNAVAILABLE');
  if(!c||!cap.snapshot||!cap.mandate)return null;
  if(![c.balanceRaw,c.reserveFloorRaw,c.outstandingRaw,c.advisoryAvailableRaw,c.deficitRaw].every(raw)||!Array.isArray(cap.commitments))throw new Error('WORKSPACE_CAPITAL_UNAVAILABLE');
  const held=cap.commitments.filter(r=>!closed.has(r.state));
  const counted=sum(held.map(r=>r.requestedDebitRaw)),balance=BigInt(c.balanceRaw),reserve=BigInt(c.reserveFloorRaw),available=BigInt(c.advisoryAvailableRaw),deficit=BigInt(c.deficitRaw),delta=balance-reserve-counted;
  if(counted!==BigInt(c.outstandingRaw)||available!==(delta>0n?delta:0n)||deficit!==(delta<0n?-delta:0n)||cap.mandate.reserveFloorRaw!==c.reserveFloorRaw||cap.snapshot.balanceRaw!==c.balanceRaw)throw new Error('WORKSPACE_PARTITION_CONFLICT');
  const agents=data.agents??[],operations=data.operations??[],draft=data.authoring?.activeDraft;
  const obligations=mode==='retained'?[{label:'Payroll',amountRaw:'250000000000000000000000'},{label:'Suppliers',amountRaw:'100000000000000000000000'},{label:'Operating buffer',amountRaw:'50000000000000000000000'}]:draft?[...(draft.obligations??[]),{label:'Operating buffer',amountRaw:draft.bufferRaw}]:[];
  const obligationTotal=obligations.length?sum(obligations.map(r=>r.amountRaw)):null;
  const clock=operations.find(o=>o.actorId==='clock'),echo=agents.find(a=>a.actorId==='echo'),tide=operations.find(o=>o.actorId==='tide');
  const clockCommitment=cap.commitments.find(r=>r.actorId==='clock');
  const coherent=cap.status==='ACTIVE'&&cap.snapshot.freshness==='CURRENT'&&deficit===0n;
  const ready=coherent&&obligationTotal!==null&&reserve===obligationTotal&&balance-counted>=obligationTotal&&supportedOutcome(clock)&&
    digest(cap.snapshot.id)&&sameReservation(clockCommitment,clock)&&clock.reservation?.state==='CLOSED_SETTLED'&&clock.reservation.closedSnapshotId===cap.snapshot.id&&tide?.reservation?.state==='HELD_UNHANDED'&&
    decision(echo)?.decision==='DENIED'&&decision(echo)?.reasonCode==='INSUFFICIENT_CAPITAL'&&held.length===1&&held[0].actorId==='tide'&&sameReservation(held[0],tide)&&available===0n;
  const participants=mode==='local'?agents.filter(a=>a.enabled===true):agents;
  const demand=participants.every(a=>raw(a.amountInRaw))?sum(participants.map(a=>a.amountInRaw)):null;
  return {balance:c.balanceRaw,reserve:c.reserveFloorRaw,held:c.outstandingRaw,available:c.advisoryAvailableRaw,deficit:c.deficitRaw,
    uncommitted:(balance-counted).toString(),commitments:held,coherent,ready:Boolean(ready),obligations,obligationTotal:obligationTotal?.toString()??null,
    demand:demand?.toString()??null,participants,initialCapacity:data.summary?.initialCapacityRaw??data.authoring?.summary?.initialCapacityRaw??data.initialCapacityRaw??null,
    decimals:asset.decimals,symbol:asset.symbol??'input asset',snapshotId:cap.snapshot.id,mandateId:cap.mandate.id};
}
const action = (label,id,actor=null) => ({label,id,actor});
export function arrangePreparationHistory(container) {
  const history=container?.querySelector('.preparation-history'),values=container?.querySelector('.four-values');
  if(!history||!values||history.querySelectorAll('.preparation-row').length!==2)return;
  history.classList.add('workspace-preparation-comparison');
  history.querySelector('h2').textContent='Original and current preparation';
  values.after(history);
}
export function workspaceAttention(data,mode,view,facts) {
  if(!data)return {title:'Loading the treasury',text:'Checking the source evidence.',tone:'neutral'};
  const cap=data.capital,clock=data.operations?.find(o=>o.actorId==='clock'),agents=data.agents??[];
  const op=id=>data.operations?.find(o=>o.actorId===id),agent=id=>agents.find(a=>a.actorId===id);
  if(mode==='retained') {
    const seq=data.sequence;
    if(!facts?.coherent)return {title:'Financial context unavailable',text:'Stale, incomplete or conflicting evidence cannot establish readiness.',tone:'warning'};
    if(seq===5)return view==='mandate'?{title:'One policy for the whole treasury',text:'Payroll, suppliers and the operating buffer share a 400,000 reserve.',primary:action('Review agents','strategies'),tone:'neutral'}:
      view==='agents'?{title:'950,000 requested against 600,000 of strategy capacity',text:'Clock requests 400,000. Echo requests 350,000. Tide requests 200,000. No capital is committed yet.',primary:action('Inspect Clock’s preparation','gap'),tone:'warning'}:
      {title:'Tomorrow’s obligations come first',text:'Keep 400,000 available for payroll, suppliers and the operating buffer.',primary:action('Review mandate','review-mandate'),tone:'neutral'};
    if(seq===7&&clock?.feedback?.comparison?.favorableQuoteProtectionGap===true&&clock.feedback.reports.preflight?.decision==='DENY')return {title:'Clock is waiting for adequate protection',text:'The quote is acceptable. The call allows output below your minimum.',primary:action('Review fresh preparation','fresh'),secondary:action('Inspect Clock’s exact operation','inspect-operation','clock'),tone:'danger'};
    if(seq===9)return {title:'Clock is committed. Two requests still compete.',text:'Clock holds 400,000; 200,000 remains. The owner policy is unchanged.',primary:action('Review Echo’s request','echo'),tone:'neutral'};
    if(seq===11)return {title:'Echo waits: its request is 150,000 too large',text:'350,000 requested against 200,000 remaining.',primary:action('Review Tide’s request','tide'),tone:'warning'};
    if(seq===13)return {title:'Compatible requests fill the available strategy budget',text:'Clock holds 400,000 and Tide holds 200,000. Echo has no commitment. The 400,000 reserve remains uncommitted.',primary:action('Review handoff','handoff'),tone:'neutral'};
    if(seq===14)return {title:'Handoff recorded. Both commitments stay counted.',text:'Signing and execution belong to the separate executor. A handoff is not an observed successful outcome.',primary:action('Review execution','observe'),tone:'neutral'};
    if(seq===15&&clock?.reservation?.state==='SETTLED_AWAITING_SNAPSHOT')return {title:'Clock delivered. Reconciliation is still required.',text:'The earlier 1,000,000 accepted balance still carries both holds. A receipt alone does not release capital.',primary:action('Reconcile treasury','reconcile'),tone:'warning'};
    if(seq===16&&facts.ready)return {title:'Payday ready.',text:'400,000 remains uncommitted after Tide’s hold. Payroll and suppliers are still to be paid.',primary:action('Verify the three financial findings','verify'),tone:'pass',ready:true};
    return {title:'Inspect the recorded financial state',text:'Inspect this checkpoint’s findings and evidence.',primary:action('Open evidence','verify'),tone:'neutral'};
  }
  if(!cap?.mandate){const reviewed=data.authoring?.review?.draftId===data.authoring?.draft?.id;
    return {title:reviewed?'Your mandate is reviewed, not yet active':'Review tomorrow’s obligations',text:'Review and activate the draft to establish the reserve.',
      primary:view!=='mandate'?action('Review mandate','review-mandate'):reviewed?action('Activate reviewed mandate','activate-mandate'):action('Review saved draft','review-draft'),tone:'neutral'};}
  if(cap.status!=='ACTIVE')return {title:'The treasury mandate is '+String(cap.status??'unavailable').toLowerCase(),text:'Current cooperative admission is unavailable. Existing commitments remain accounted for.',primary:action('Inspect mandate','review-mandate'),tone:'warning'};
  if(!facts?.coherent)return {title:'Refresh the financial context',text:'A stale, missing or conflicted snapshot cannot establish current admission capacity.',primary:action('Observe fresh snapshot','refresh-snapshot'),tone:'warning'};
  if(agents.some(a=>a.enabled&&!a.operationId))return {title:'Connect the permitted strategies to this mandate',text:'Register the enabled clients’ fixed-size owner policies. Signing stays external.',primary:action('Review strategy registration','strategies'),tone:'neutral'};
  if(facts.ready)return {title:'Payday ready.',text:'The snapshot covers obligations after the remaining commitment. No payments were executed.',primary:action('Verify and export evidence','verify'),tone:'pass',ready:true};
  const hold=clock?.reservation;
  if(hold?.state==='SETTLED_AWAITING_SNAPSHOT')return {title:'Clock’s outcome is observed. Its hold remains counted.',text:'Adopt a qualified snapshot before closing the matching commitment. Keep Tide’s exposure in the accounting.',primary:action('Reconcile accepted snapshot','reconcile'),tone:'warning'};
  if(hold&&['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING'].includes(hold.state))return {title:'Awaiting the separate external executor',text:'Control Tower does not sign or broadcast. Inspect the existing external attempt; keep this commitment counted.',primary:action('Observe external attempt','observe'),tone:'neutral'};
  if(hold?.state==='HELD_UNHANDED') {
    if(agent('echo')?.enabled&&!decision(agent('echo'))&&!op('echo')?.reservation)return {title:'Clock has a commitment. Review the next request.',text:'The other clients use the same remaining capacity and retain their own financial policies.',primary:action('Run Echo','run-agent','echo'),tone:'neutral'};
    if(agent('tide')?.enabled&&!decision(agent('tide'))&&!op('tide')?.reservation){const echoDenied=decision(agent('echo'))?.decision==='DENIED'&&decision(agent('echo'))?.reasonCode==='INSUFFICIENT_CAPITAL';
      return {title:echoDenied?'Echo’s request does not fit. Tide may still fit.':'Review Tide’s request against the remaining capacity',text:'Inspect the actual client feedback and let the next permitted client assess its request.',primary:action('Run Tide','run-agent','tide'),tone:echoDenied?'warning':'neutral'};}
    return {title:'Compatible commitments are ready for a separate handoff',text:'Record the cooperative handoff before the independently authorized executor acts. Nothing here signs or broadcasts.',primary:action('Inspect Clock before handoff','inspect-operation','clock'),tone:'neutral'};
  }
  if(clock?.feedback?.comparison?.favorableQuoteProtectionGap===true&&clock.feedback.assessment?.preflight?.decision==='DENY')return {title:'Clock needs stronger transaction protection',text:'Its quote meets the owner requirement. Request fresh preparation under the same policy, or wait.',primary:action('Request fresh preparation','reprepare-agent','clock'),tone:'danger'};
  return {title:'Inspect the next strategy proposal',text:'Each client must obtain its own qualified preparation and compete against the common treasury capacity.',primary:action('Open strategies','strategies'),tone:'neutral'};
}
export function createTreasuryWorkspace(api) {
  const mode=api.mode;if(!['local','retained'].includes(mode))throw new Error('WORKSPACE_MODE');
  const $=id=>document.getElementById(id),main=$('workspace'),metrics=$('capital-metrics');
  if(!main||!metrics)throw new Error('WORKSPACE_MOUNT');
  document.body.classList.add('workspace-product');document.body.dataset.workspaceMode=mode;
  const summary=document.createElement('section');summary.className='workspace-summary';summary.dataset.workspaceSummary='';summary.setAttribute('aria-label','Persistent treasury context');
  summary.innerHTML='<div class="workspace-context-line"><div><strong>My treasury</strong><span>Tomorrow Is Payday</span></div><details class="workspace-source" data-workspace-mode="'+mode+'"><summary>Evidence details</summary><div><p data-workspace-context></p><p>Illustrative obligations. Exact TEST-IN / TEST-OUT amounts from the original disposable local EVM. No dollar valuation. '+(mode==='retained'?'These views recompute recorded decisions; they create no new activity.':'Local operation state; signing and execution remain external.')+'</p></div></details></div>';
  summary.append(metrics);(document.querySelector('.environment-bar')??main).after(summary);
  if(summary.previousElementSibling===main)main.before(summary);
  const attention=document.createElement('section');attention.className='workspace-attention';attention.dataset.workspaceAttention='';attention.setAttribute('aria-live','polite');
  (main.querySelector('#global-message')??main.firstElementChild)?.after(attention);
  const allocation=document.createElement('section');allocation.className='panel workspace-allocation';allocation.dataset.workspaceAllocation='';
  const requests=document.createElement('section');requests.className='workspace-request-context';requests.dataset.workspaceRequests='';
  const overview=$('view-overview'),agents=$('view-agents');
  overview?.querySelector('.page-heading')?.after(allocation);agents?.querySelector('.page-heading')?.after(requests);
  const context=summary.querySelector('[data-workspace-context]');
  const button=(a,secondary=false)=>a?'<button type="button" class="button '+(secondary?'':'primary')+'" data-workspace-action="'+escape(a.id)+'"'+(a.actor?' data-workspace-actor="'+escape(a.actor)+'"':'')+'>'+escape(a.label)+' <span aria-hidden="true">→</span></button>':'';
  let lastAttention=null;
  function drawAttention(a,pending=false) {
    attention.className='workspace-attention '+a.tone;attention.toggleAttribute('data-workspace-ready',Boolean(a.ready&&!pending));
    if(pending)attention.dataset.pending='true';else delete attention.dataset.pending;
    attention.innerHTML='<div><span class="eyebrow">'+(pending?'CHECKING THE NEXT RECORD':a.ready?'YOUR TREASURY POSITION':'WHAT NEEDS MY ATTENTION?')+'</span><h2>'+escape(a.title)+'</h2><p>'+escape(a.text)+'</p></div><div class="workspace-attention-actions">'+button(a.primary)+button(a.secondary,true)+'</div>';
  }
  function clear(reason='Financial context unavailable') {
    lastAttention=null;
    summary.dataset.state='unavailable';context.textContent=reason;allocation.replaceChildren();requests.replaceChildren();
    attention.className='workspace-attention warning';attention.removeAttribute('data-workspace-ready');delete attention.dataset.pending;
    attention.innerHTML='<div><span class="eyebrow">ATTENTION REQUIRED</span><h2>Financial context unavailable</h2><p>'+escape(reason)+'. No favorable workspace conclusion is shown.</p></div>';
  }
  function busy() {
    const s=api.getState();summary.setAttribute('aria-busy',String(Boolean(s.busy)));
    if(lastAttention){
      if(s.busy)drawAttention({title:'Checking the authoritative financial state',text:'Checking the next position. The last accepted balance remains visible.',tone:'neutral'},true);
      else drawAttention(lastAttention);
    }
    attention.querySelectorAll('button').forEach(b=>b.disabled=Boolean(s.busy)||s.ready===false);
    if(s.busy)attention.removeAttribute('data-workspace-ready');
  }
  function render() {
    const s=api.getState(),d=s.data;
    document.body.dataset.workspaceView=s.view;
    if(!d||s.error||s.ready===false){clear(s.error??(mode==='retained'?'Verifying original retained evidence':'Waiting for authenticated authoritative state'));busy();return;}
    let f;try{f=workspaceFacts(d,mode);}catch(error){clear(error.message);return;}
    summary.dataset.state=f?.coherent?'qualified':'unavailable';
    context.textContent=(mode==='retained'?'Recorded local EVM · checkpoint '+d.sequence:'Disposable local EVM · lane revision '+d.revision)+' · '+(d.identity.inputAsset.symbol??'input asset')+' · '+(d.capital?.mandate?'mandate '+short(d.capital.mandate.id):'mandate not activated');
    const a=workspaceAttention(d,mode,s.view,f);
    lastAttention=a;drawAttention(a,Boolean(s.busy));
    if(f&&f.coherent&&f.deficit==='0'&&BigInt(f.balance)>0n){
      const parts=[{key:'reserve',name:'Required reserve',raw:f.reserve},...f.commitments.map(r=>({key:r.actorId,name:(names[r.actorId]??r.actorId)+' commitment',raw:r.requestedDebitRaw})),{key:'available',name:'Available to strategies',raw:f.available}];
      let offset=0n;const rects=parts.filter(p=>BigInt(p.raw)>0n).map(p=>{const x=offset*10000n/BigInt(f.balance);offset+=BigInt(p.raw);const end=offset*10000n/BigInt(f.balance);return '<rect x="'+x+'" y="0" width="'+(end-x)+'" height="100" class="allocation-'+escape(p.key)+'"><title>'+escape(p.name+': '+workspaceAmount(p.raw,f.decimals)+' '+f.symbol)+'</title></rect>';}).join('');
      allocation.innerHTML='<div class="panel-heading"><div><span class="eyebrow">ONE SHARED TREASURY</span><h2>Where the accepted balance stands</h2></div><span class="badge outline">'+workspaceAmount(f.balance,f.decimals)+'</span></div><svg class="workspace-capital-bar" viewBox="0 0 10000 100" preserveAspectRatio="none" role="img" aria-label="Accepted balance partition: reserve, counted commitments and remaining strategy capacity">'+rects+'</svg><dl class="workspace-capital-legend">'+parts.map(p=>'<div data-workspace-segment="'+escape(p.key)+'" data-raw="'+escape(p.raw)+'"><dt><i class="allocation-'+escape(p.key)+'"></i>'+escape(p.name)+'</dt><dd>'+workspaceAmount(p.raw,f.decimals)+'</dd></div>').join('')+'</dl><p class="workspace-caption">'+(d.operations?.find(o=>o.actorId==='clock')?.reservation?.state==='CLOSED_SETTLED'?'Clock’s debit is included in this balance and is not counted again.':d.operations?.find(o=>o.actorId==='clock')?.reservation?.state==='SETTLED_AWAITING_SNAPSHOT'?'Receipt observed: both commitments remain counted until the qualified balance update.':'Advisory commitments do not lock funds onchain.')+'</p>';
      if(s.view==='agents')agents.querySelector('.page-heading')?.after(allocation);else overview?.querySelector('.overview-columns')?.after(allocation);
    }else allocation.innerHTML='<p class="help">Capital allocation needs a coherent snapshot and mandate. Existing commitments remain counted.</p>';
    if(f?.demand&&f.initialCapacity&&raw(f.initialCapacity)) {
      const excess=BigInt(f.demand)-BigInt(f.initialCapacity);
      requests.innerHTML='<div><span class="eyebrow">'+(mode==='retained'?'THREE STRATEGY REQUESTS':'CONFIGURED INDEPENDENT CLIENTS')+'</span><h2>'+workspaceAmount(f.demand,f.decimals)+' proposed. '+workspaceAmount(f.initialCapacity,f.decimals)+' initial strategy capacity.</h2><p>'+(mode==='retained'&&d.sequence===5?'Requests before commitment. ':'')+(excess>0n?workspaceAmount(excess.toString(),f.decimals)+' exceeds the initial strategy budget. ':'')+'Proposals become commitments only after admission.</p></div><div class="workspace-request-list">'+f.participants.map(agent=>{const o=d.operations?.find(o=>o.actorId===agent.actorId),r=decision(agent),status=o?.reservation?.state??r?.decision??'NOT_REQUESTED';return '<div data-workspace-request="'+escape(agent.actorId)+'"><strong>'+escape(names[agent.actorId]??agent.actorId)+'</strong><span>'+workspaceAmount(agent.amountInRaw,f.decimals)+'</span><small>'+escape(String(status).toLowerCase().replaceAll('_',' '))+'</small></div>';}).join('')+'</div>';
    }else requests.replaceChildren();
    busy();
  }
  document.addEventListener('click',event=>{const b=event.target.closest('button[data-workspace-action]');if(!b||b.disabled)return;const s=api.getState();if(s.busy||s.ready===false)return;
    const id=b.dataset.workspaceAction,actor=b.dataset.workspaceActor;
    if(id==='review-mandate'){api.navigate('mandate');return;}
    if(id==='strategies'){api.navigate('agents');return;}
    if(id==='verify'){api.navigate('evidence');return;}
    if(id==='inspect-operation'){api.inspectOperation(actor??'clock');return;}
    void api.act(id,actor);
  });
  return {render,busy,clear};
}

// Local operation presentation. Native handlers retain every action's authority.
export function createLocalOperationPresentation({html,empty,detail,outputUnits,STRATEGIES,human,badge,amountHtml,rawDetail,time,pretty,preparationHistory}) {
function operationHtml(op, historical = false) {
  const priorPreparation = historical === 'preparation';
  const feedback = op.feedback, reports = feedback?.reports, assessment = feedback?.assessment, outcome = reports?.outcome, comparison = feedback?.comparison;
  if (!feedback) return empty('Operation record available', 'Financial findings are unavailable.', detail('op-unavailable-' + op.operationId, 'Operation record', op));
  const knownOutput = outputUnits();
  const output = comparison?.ownerMinimum?.token === knownOutput.address ? knownOutput : {symbol: 'raw output units', decimals: null};
  const reservation = op.reservation;
  const values = [
    ['quotedOutput','Quoted output','Quoted before preparation.',''],
    ['ownerMinimum','Owner minimum','Frozen before quotation.','owner'],
    ['effectiveEncodedMinimum','Effective encoded minimum','Protection from the complete supported call.','gap'],
    ['observedOutput','Supported actual output','Receipt effects bound to this preparation.','outcome']
  ];
  const dimensions = [
    ['Intent provenance', outcome?.intentProvenance ?? op.record?.operation?.policy?.provenance],
    ['Call binding', outcome?.binding], ['Execution', outcome?.execution], ['Protocol support', outcome?.support],
    ['Evidence coverage', outcome?.coverage], ['Observed finality', outcome?.observationFinality], ['Policy verdict', outcome?.verdict], ['Coordination', historical ? (priorPreparation ? 'Historical preparation' : 'Historical experiment') : reservation?.state ?? 'NOT_REQUESTED']
  ];
  const checks = feedback.checks ?? [], adverse = checks.filter(check => check.result !== 'PASS');
  const visibleChecks = adverse.length ? adverse.slice(0, 7) : checks.slice(0, 5);
  const currentStatus = assessment?.preflight?.decision;
  const operationKey = (historical ? 'sample-' : 'operation-') + op.operationId;
  const producer = op.preparationSource;
  const preparationNotice = producer ? `<div class="notice"><div><strong>Native Gateway unsigned preparation</strong><p>Recorded producer: ${html(producer.source?.component)} · Gateway ${html(producer.source?.version)}. Exact bytes imported; signing and broadcast remain external. A digest does not authenticate the producer.</p>${detail('producer-' + operationKey, 'Retained producer provenance and exact unsigned action', producer)}</div></div>` : '';
  const rendered = `<section class="panel"><div class="operation-head"><div><h2>${html(historical ? op.title ?? (priorPreparation ? 'Earlier preparation' : 'Retained controlled experiment') : (STRATEGIES[op.actorId]?.name ?? op.actorId) + ' · proposed swap')}</h2><p>${html(historical ? op.provenance ?? (priorPreparation ? 'Earlier preparation · same frozen owner policy' : 'Separate local evidence') : 'Local preparation')}</p></div><div class="badges">${badge(currentStatus, historical ? 'Captured preflight · ' + human(currentStatus) : 'Current preflight · ' + human(currentStatus))}${badge(assessment?.freshness)}</div></div>${preparationNotice}${historical ? `<div class="notice warning"><div><strong>${priorPreparation ? 'Earlier immutable preparation' : 'Separate retained controlled experiment'}</strong><p>${priorPreparation ? 'Original assessment preserved. No hold is renewed.' : 'Separate from this treasury operation.'} ${reports?.preflight?.decision === 'DENY' && outcome?.execution === 'SUCCEEDED' ? 'An authorized local test executed this denied preparation. Cooperating agents respect denial.' : 'Historical evidence grants no current admission.'}</p></div></div>` : ''}<div class="comparison-title"><h3>Four values. Four different facts.</h3><span class="badge outline">${html(output.symbol)} · exact units</span></div><div class="four-values">${values.map(([key,label,explanation,style]) => { const value = comparison?.[key], raw = value?.status === 'ESTABLISHED' ? value.amountRaw : null; return `<article class="comparison-value ${style}" data-comparison="${key}" data-raw="${html(raw ?? '')}"><small>${label}</small><strong title="${html(rawDetail(raw))}">${amountHtml(raw, output)}</strong><span class="small-label">${html(raw === null ? human(value?.status ?? 'UNAVAILABLE') : output.symbol)}</span><p>${explanation}</p>${raw === null && value?.reasonCode ? `<p>${html(human(value.reasonCode))}</p>` : ''}</article>`; }).join('')}</div><div class="comparison-deltas">${[['protectionGap','Protection gap','Owner floor minus encoded protection. No realized loss.'],['observedShortfall','Observed shortfall','Owner floor minus supported output; unknown without evidence.']].map(([key,label,text]) => `<div class="delta-card" data-comparison="${key}" data-raw="${html(comparison?.[key]?.amountRaw ?? '')}"><span>${label}</span><strong>${amountHtml(comparison?.[key]?.amountRaw, output)} <span class="small-label">${html(output.symbol)}</span></strong><p>${text}</p></div>`).join('')}</div>${!outcome?.evidenceDigest ? '<p class="help">No execution evidence for this preparation.</p>' : ''}<div class="operation-dimensions">${dimensions.map(([label,value]) => `<div class="dimension" data-dimension="${html(label.toLowerCase().replaceAll(' ','-'))}"><small>${label}</small><strong>${html(human(value))}</strong></div>`).join('')}</section>`;
  const actions = historical ? '' : `<div class="operation-actions">${reservation?.state === 'HELD_UNHANDED' ? `<button id="handoff-${html(op.actorId)}" class="button primary" type="button" data-action="handoff" data-actor="${html(op.actorId)}" data-mutating>Commit ${html(STRATEGIES[op.actorId]?.name ?? op.actorId)} handoff</button><button class="button" type="button" data-action="cancel-unused" data-reservation="${html(reservation.id)}" data-mutating>Cancel unused hold</button>` : ''}${['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING'].includes(reservation?.state) ? `<button id="observe-${html(op.actorId)}" class="button primary" type="button" data-action="observe" data-actor="${html(op.actorId)}" data-mutating>Observe external execution</button>` : ''}${reservation?.state === 'SETTLED_AWAITING_SNAPSHOT' ? `<button id="reconcile-snapshot" class="button primary" type="button" data-action="reconcile" data-actor="${html(op.actorId)}" data-mutating>Reconcile canonical snapshot</button>` : ''}<button type="button" class="button" data-export="operation" data-operation-id="${html(op.operationId)}">Download operation dossier ↓</button><button class="button" type="button" data-action="refresh-snapshot" data-mutating>Observe fresh snapshot</button></div>${['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING'].includes(reservation?.state) ? `<div class="notice warning"><div><strong>Handoff is durable. The commitment remains counted.</strong><p>Observe the external executor’s attempt here. A timeout does not release the hold or authorize a retry.</p></div></div>` : ''}`;
  return rendered + actions + (historical ? '' : preparationHistory(op)) + `<div class="operation-lower"><section class="panel"><div class="panel-heading"><div><span class="eyebrow">SHARED F1 FINDINGS</span><h2>${adverse.length ? 'What requires attention' : 'Supported checks'}</h2></div><span class="small-label">${checks.length} findings</span></div><ul class="check-list">${visibleChecks.map(check => `<li><div class="check-heading"><span>${html(human(check.checkId))}</span>${badge(check.result)}</div><p>${html(check.message)}</p><code>${html(check.reasonCode)} · ${html(check.phase)}</code></li>`).join('')}</ul><details><summary>All findings and exact raw quantities</summary><pre>${html(pretty(checks))}</pre></details></section><section class="panel"><div class="panel-heading"><div><span class="eyebrow">LINEAGE &amp; FRESHNESS</span><h2>Bound to this operation</h2></div></div><dl class="identity-list"><div><dt>Exact operation identity</dt><dd>${html(op.operationId)}</dd></div><div><dt>Current assessment time</dt><dd>${html(time(assessment?.evaluatedAt))}</dd></div><div><dt>Captured evaluation time</dt><dd>${html(time(assessment?.recordedEvaluatedAt))}</dd></div><div><dt>Preparation valid through</dt><dd>${html(assessment?.validThrough ? time(Number(assessment.validThrough)) : 'Unavailable')}</dd></div><div><dt>Owner policy digest</dt><dd>${html(feedback.references?.policyDigest)}</dd></div><div><dt>Prepared action digest</dt><dd>${html(feedback.references?.preparedDigest ?? 'Not prepared')}</dd></div><div><dt>Journal head</dt><dd>${html(op.journalHead ?? 'Separate retained record')}</dd></div><div><dt>Observation transaction</dt><dd>${html(outcome?.transactionHash ?? reservation?.transactionHashes?.join(', ') ?? 'Not observed')}</dd></div></dl>${detail(operationKey, 'Complete financial feedback · ' + op.operationId, feedback)}${reservation ? detail('reservation-' + reservation.id, 'Authoritative commitment', reservation) : ''}<p class="fine-print">Snapshot accounting is not transaction-boundary proof. A receipt alone grants neither policy PASS nor release.</p></section></div>`;
}
  return operationHtml;
}
