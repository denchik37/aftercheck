// Static developer reference. This page never invokes financial tools or reads
// operator credentials. All examples come from reviewed retained transcripts.
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty = value => JSON.stringify(value, null, 2);
const tools = ['get_capabilities','get_mandate','get_capacity','propose_swap','assess_and_reserve','get_operation_status','get_evidence'];
const descriptions = {
  get_capabilities: {title:'Discover the assigned scope', purpose:'Read interface versions, available tools, the supported environment and execution profile. Check native preparation extensions before using one.', next:'Read the mandate and compare the actual account, contracts and profile with your assignment.', meaning:'Discovery describes the assigned service. A supported tool name or provider does not establish that a particular route or action is admissible.', error:'A missing assignment or unavailable runtime is a setup failure. Do not invent another account, network or binding.'},
  get_mandate: {title:'Understand owner requirements', purpose:'Read the frozen owner intent and policy plus the shared mandate projection. These requirements belong to the operator.', next:'Keep exact amounts as integer strings. Evaluate your existing strategy trigger under this unchanged policy.', meaning:'The owner policy and shared reserve are separate requirements. The strategy cannot lower the output floor or widen its registered operation.', error:'Missing, conflicting or stale owner references do not provide permission to prepare or spend.'},
  get_capacity: {title:'Inspect common capital', purpose:'Read the current canonical lane, accepted snapshot and outstanding commitments for the actual environment, account and input contract.', next:'Use current operation status before asking for atomic admission. Another client can change capacity after this read.', meaning:'Capacity is an observation. It neither creates a reservation nor guarantees that a later request will fit.', error:'Unavailable or stale snapshot evidence cannot establish fresh capacity. A shared token symbol does not establish a shared asset.'},
  propose_swap: {title:'Present a supported exact action', purpose:'Obtain a supported preparation of the assigned operation. Where the advertised native Gateway extension is qualified, import the exact unsigned Gateway action through the same proposal capability.', next:'Inspect current preflight and reasons. On a protection gap, preserve the denial and request a fresh compliant preparation or wait.', meaning:'The preparation can be recorded while financial preflight says DENY. The quoted output, owner minimum, encoded protection and observed output are separate values.', error:'Unsupported semantics, stale preparation, conflicting identity or missing evidence cannot become favorable financial findings. A fresh quote invalidates the old assessment.'},
  assess_and_reserve: {title:'Request advisory capital admission', purpose:'Ask the existing atomic coordinator to assess the current preparation and reserve its independently established maximum debit.', next:'Inspect the actual F3 decision. If accepted, wait for the separate operator handoff. If capital is insufficient, wait for a real capacity change.', meaning:'ACCEPTED means this exact cooperative hold exists. It does not sign, broadcast, lock wallet funds or guarantee policy satisfaction after execution.', error:'Use current lane revision and journal head with a stable idempotency key. A lost response may have committed; never retry automatically with a new key.'},
  get_operation_status: {title:'Follow findings and lifecycle', purpose:'Read current assessment, own commitments, attempt state and next actions without changing the owner policy or releasing exposure.', next:'Follow the existing attempt through handoff, external execution, independent observation and accepted snapshot settlement.', meaning:'Keep execution, binding, support, completeness, finality and policy verdict separate. A successful receipt or PASS alone cannot release a hold.', error:'Preserve pending or uncertain exposure through restart and timeouts. HISTORICAL_ONLY returns a prior result, not a renewed financial decision.'},
  get_evidence: {title:'Retrieve portable evidence', purpose:'Retrieve the assigned operation’s portable F1 package. It preserves original inputs and capture-time references for independent recomputation.', next:'Save the denial before superseding a preparation. Retrieve later outcome evidence and replay it in a separate process.', meaning:'Evidence retrieval does not establish current lane capacity or create a reservation. The full-lane F3 package is separately operator-controlled.', error:'Replay recomputes findings. Producer verdicts, a valid digest and transport success never substitute for sufficient financial evidence.'}
};
const paths = {
  cli: {title:'JSON CLI', prerequisite:'No optional SDK package. Use Node 24 and the reviewed financial runtime on Linux.', setup:'npm run tower:bind-agent -- --session /absolute/private/session --agent clock', code:'node --disable-warning=ExperimentalWarning --experimental-strip-types \\\n  /absolute/aftercheck/bin/control-tower-agent.mjs \\\n  --config /absolute/private/session/agent-clock/binding.json <<\'JSON\'\n{"schemaVersion":"aftercheck.agent-tool-request.v1","tool":"get_capabilities","arguments":{}}\nJSON', note:'The operator runs the binding command after activation and registration. One strict JSON request goes to stdin; one canonical response returns on stdout.'},
  python: {title:'Python client', prerequisite:'Python 3.12 plus Node 24 and the reviewed financial runtime. The thin package has no runtime Python dependencies.', setup:'python3 -m venv /absolute/private/client-venv\n/absolute/private/client-venv/bin/pip install /absolute/aftercheck/sdks/python', code:'from aftercheck_client import Client\n\nclient = Client(\n    aftercheck_root="/absolute/aftercheck",\n    config_file="/absolute/private/session/agent-clock/binding.json",\n    node_executable="/absolute/path/to/node",\n)\nresponse = client.get_capabilities()\nprint(response)', note:'Use the virtual environment’s Python interpreter. Paths are trusted operator startup configuration, never model-generated tool arguments.'},
  typescript: {title:'TypeScript / JavaScript client', prerequisite:'Node 24 on Linux and the reviewed financial runtime. Install the package in your own client project.', setup:'npm install /absolute/aftercheck/sdks/typescript', code:'import {Client} from "@aftercheck/local-client";\n\nconst client = new Client({\n  aftercheckRoot: "/absolute/aftercheck",\n  configFile: "/absolute/private/session/agent-clock/binding.json",\n});\nconst response = await client.get_capabilities();\nconsole.log(response);', note:'Save as an ES module in the installed client project. Raw financial amounts remain strings; use BigInt for exact client-side arithmetic.'},
  mcp: {title:'Local stdio MCP', prerequisite:'Node 24, the reviewed financial runtime and a compatible local host. Install the optional pinned MCP dependencies.', setup:'npm --prefix /absolute/aftercheck/integrations/mcp ci --ignore-scripts', code:'{\n  "command": "/absolute/path/to/node",\n  "args": [\n    "--disable-warning=ExperimentalWarning",\n    "--experimental-strip-types",\n    "/absolute/aftercheck/integrations/mcp/server.mjs",\n    "--config",\n    "/absolute/private/session/agent-clock/binding.json"\n  ]\n}', note:'Place this command and argument array in the host’s trusted startup settings, then call get_capabilities with {}. This is local stdio; no public MCP endpoint or wallet tools are exposed.'}
};
const labels = {get_capabilities:'Discover supported operations',get_mandate:'Read the owner policy',get_capacity:'Check shared capital',propose_swap:'Propose a trade',assess_and_reserve:'Assess and reserve',get_operation_status:'Track the outcome',get_evidence:'Get replayable evidence'};
const state = {data:null,tool:'get_capabilities',reference:'request',example:null};
function renderPath(path) {
  const entry=paths[path]; if(!entry)return;
  document.querySelectorAll('[data-path]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.path===path)));
  $('path-content').innerHTML=`<h3>${escape(entry.title)}</h3><p>${escape(entry.prerequisite)}</p><div class="code-heading"><span>PREPARE YOUR CLIENT</span><button type="button" class="text-button" data-copy="path-setup">Copy setup</button></div><pre id="path-setup" class="developer-code">${escape(entry.setup)}</pre><div class="code-heading"><span>${path==='mcp'?'TRUSTED HOST CONFIGURATION':'FIRST READ'}</span><button type="button" class="text-button" data-copy="path-request">Copy ${path==='mcp'?'configuration':'example'}</button></div><pre id="path-request" class="developer-code">${escape(entry.code)}</pre><p class="download-info">${escape(entry.note)}</p>`;
}
function selection() {return state.example ? state.data.cases[state.example] : state.data.examples[state.tool];}
function renderReference() {
  if(!state.data)return;
  const entry=selection(), response=entry.response, desc=descriptions[state.tool], mutation=['propose_swap','assess_and_reserve'].includes(state.tool);
  document.querySelectorAll('[data-tool]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tool===state.tool)));
  document.querySelectorAll('[data-reference]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.reference===state.reference)));
  const argumentSchema=state.data.schemas.request.oneOf.find(schema=>schema.properties.tool.const===state.tool).properties.arguments;
  const required=argumentSchema.required??[],extensionFields=[...new Set((argumentSchema.oneOf??[]).flatMap(schema=>schema.required??[]))].filter(field=>!required.includes(field));
  $('capability-detail').innerHTML=`<div class="capability-heading"><div><p class="eyebrow">${escape(desc.title)}</p><h3>${escape(labels[state.tool])}</h3></div><span class="badge ${mutation?'warning':'neutral'}">${mutation?'MUTATION':'READ'}</span></div><p class="capability-purpose">${escape(desc.purpose)}</p><p class="argument-list"><strong>Required arguments:</strong> <code>${escape(required.length?required.join(', '):'{}')}</code>${extensionFields.length?`<br>Extension fields: <code>${escape(extensionFields.join(', '))}</code>; inspect the conditional schema.`:''}</p><div class="capability-next"><strong>Next action</strong> · ${escape(desc.next)}</div>`;
  let value;
  if(state.reference==='schema') {
    value=state.data.schemas.request.oneOf.filter(schema=>schema.properties.tool.const===state.tool);
    if(value.length===1)value=value[0];
    $('reference-context').textContent='Current canonical request schema, generated from src/agent-tools/schemas.json. Extra fields are rejected. Native imports require the advertised extension.';
  } else {
    value=entry[state.reference];
    $('reference-context').textContent=`Retained ${entry.consumer} / ${entry.transport} ${state.reference}. CURRENT means current at capture, ${new Date(response.evaluatedAt*1000).toISOString()}. These references do not authorize a new request.`;
  }
  $('reference-code').textContent=pretty(value);
  const result=response.data?.result, preflight=response.data?.feedback?.assessment?.preflight;
  const fact=result?`Recorded financial result: ${result.decision} · ${result.reasonCode}.`:preflight?`Recorded preflight: ${preflight.decision}.`:'Read the complete response for assigned scope and evidence references.';
  $('response-meaning').innerHTML=`<p><strong>${escape(fact)}</strong></p><p>${escape(desc.meaning)}</p><p><strong>Error and uncertainty:</strong> ${escape(desc.error)}</p><p>All examples retain <code>executionAuthorized: false</code>. No result on this page is a new financial decision.</p>`;
}
function rawAmount(value) {
  if(typeof value!=='string'||!/^(0|[1-9][0-9]*)$/.test(value))return 'Unavailable';
  const padded=value.padStart(19,'0'),whole=padded.slice(0,-18).replace(/\B(?=(\d{3})+(?!\d))/g,','),fraction=padded.slice(-18).replace(/0+$/,'');
  return whole+(fraction?'.'+fraction:'');
}
function renderCases() {
  const gap=state.data.cases.protectionGap.response.data.feedback.comparison, capital=state.data.cases.insufficientCapital.response.data.result;
  $('evidence-cases').innerHTML=`<article class="evidence-case"><span class="badge danger">ACTUAL RETAINED DENIAL</span><h3>A good quote. An insufficient floor.</h3><div class="case-metrics"><div><strong>${escape(rawAmount(gap.ownerMinimum.amountRaw))}</strong><span>Owner minimum · TEST-OUT</span></div><div><strong>${escape(rawAmount(gap.effectiveEncodedMinimum.amountRaw))}</strong><span>Encoded minimum · TEST-OUT</span></div><div><strong>${escape(rawAmount(gap.protectionGap.amountRaw))}</strong><span>Protection gap · TEST-OUT</span></div></div><p>The upstream strategy consumed the refusal and requested a fresh preparation under the unchanged owner policy. No realized loss is implied.</p><button class="text-button" type="button" data-case="protectionGap">Inspect actual proposal response →</button></article><article class="evidence-case"><span class="badge warning">ACTUAL RETAINED CAPITAL REFUSAL</span><h3>Another agent shares the same treasury.</h3><div class="case-metrics"><div><strong>${escape(rawAmount(capital.requestedDebitRaw))}</strong><span>Condor request · TEST-IN</span></div><div><strong>${escape(rawAmount(capital.capacityBefore.advisoryAvailableRaw))}</strong><span>Available capacity · TEST-IN</span></div></div><p>The deterministic Condor routine consumed INSUFFICIENT_CAPITAL and recorded a wait. This capture does not establish a model-driven turn.</p><button class="text-button" type="button" data-case="insufficientCapital">Inspect actual reservation response →</button></article>`;
  $('evidence-cases').hidden=false;
}
async function loadReference() {
  $('reference-load').hidden=false;
  try {
    const response=await fetch('./developer-reference.json',{credentials:'omit',cache:'no-cache'});
    if(!response.ok)throw new Error('REFERENCE_UNAVAILABLE');
    const reader=response.body.getReader(),chunks=[];let total=0;
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>2_000_000){await reader.cancel();throw new Error('REFERENCE_SIZE');}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(data.schemaVersion!=='aftercheck.developer-reference.v1'||!Array.isArray(data.schemas?.request?.oneOf)||tools.some(tool=>data.examples?.[tool]?.response?.tool!==tool||data.examples[tool].response.executionAuthorized!==false))throw new Error('REFERENCE_SCHEMA');
    if(data.cases?.protectionGap?.response?.tool!=='propose_swap'||data.cases?.insufficientCapital?.response?.tool!=='assess_and_reserve')throw new Error('REFERENCE_CASE');
    state.data=data;
    $('capability-list').innerHTML=tools.map((tool,index)=>`<button type="button" class="capability-button" data-tool="${tool}" aria-pressed="${tool===state.tool}"><span class="capability-number">0${index+1}</span><span><strong>${escape(labels[tool])}</strong><small>${tool}</small></span></button>`).join('');
    $('reference-source').textContent=`Recorded source ${data.retainedSource.commit} · local EVM · source archive SHA-256 ${data.retainedSource.archiveSha256}. Current schemas are shipped separately. Original response values are preserved; no new run is implied.`;
    $('reference-load').hidden=true;$('reference').hidden=false;
    renderReference();renderCases();
  } catch {
    state.data=null;$('reference').hidden=true;$('evidence-cases').hidden=true;
    $('reference-load').className='notice reference-error';
    $('reference-load').innerHTML='<div><strong>The retained reference is unavailable.</strong><p>No financial result has been created. Download the quickstart and canonical schemas, or retry loading the reviewed asset.</p></div><button class="button" type="button" data-retry>Retry reference</button>';
  }
}
async function copyText(id) {
  const element=$(id);if(!element)return;
  $('copy-status').textContent='Copying the selected text…';
  try {await navigator.clipboard.writeText(element.textContent);$('copy-status').textContent='Copied. Replace trusted example paths with your operator-provided values; retain exact response references as historical evidence.';}
  catch {const range=document.createRange();range.selectNodeContents(element);const selection_=window.getSelection();selection_?.removeAllRanges();selection_?.addRange(range);$('copy-status').textContent='Clipboard access is unavailable. The text is selected for manual copying.';}
}
function downloadResponse() {
  if(!state.data)return;
  const blob=new Blob([pretty(selection().response)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='retained-'+state.tool+'-response.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  $('copy-status').textContent='Downloaded a retained response. The original source archive preserves the original file bytes.';
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.path)renderPath(button.dataset.path);
  else if(button.dataset.tool){state.tool=button.dataset.tool;state.example=null;renderReference();}
  else if(button.dataset.reference){state.reference=button.dataset.reference;renderReference();}
  else if(button.dataset.copy)void copyText(button.dataset.copy);
  else if(button.dataset.case&&state.data){state.example=button.dataset.case;state.tool=selection().response.tool;state.reference='response';renderReference();$('reference-code').scrollIntoView({block:'center',behavior:'smooth'});$('reference-code').focus({preventScroll:true});}
  else if(button.hasAttribute('data-retry'))void loadReference();
  else if(button.id==='download-response')downloadResponse();
});
renderPath('cli');
void loadReference();
