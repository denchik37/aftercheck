// Explicit local qualification orchestration. This module is never imported by
// a financial transport. All signing remains in the existing isolated executor.
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {mkdir, writeFile, readFile, mkdtemp, copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setupTowerSession} from '../control-tower/setup.mjs';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {activateDemo} from '../agent-skill/demo.mjs';
import {bindTowerAgent} from '../agent-skill/bind.mjs';
import {Client} from '../../sdks/typescript/index.mjs';
import {connectControlTowerMcp} from '../../integrations/mcp/client.mjs';
import {canonicalJson} from '../../src/json-codec.ts';
import {countsAgainstCapacity} from '../../src/capital-contracts.ts';
import {boundProcess} from './process-boundary.mjs';

export const root = resolve(import.meta.dirname, '../..');
const nodeArgs = ['--disable-warning=ExperimentalWarning','--experimental-strip-types'];
const request = (tool, args={}) => ({schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:args});
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const save = async (directory,name,value) => writeFile(join(directory,name),JSON.stringify(value,null,2)+'\n',{mode:0o600});

export function processRun(executable,args,{input='',timeout=120000,maxBytes=32_000_000,env={}}={}) {
  return new Promise((resolve_,reject)=>{
    const child=spawn(executable,args,{cwd:root,shell:false,
      env:{PATH:process.env.PATH??'',LANG:'C.UTF-8',LC_ALL:'C.UTF-8',...env},detached:true,stdio:['pipe','pipe','pipe']});
    const boundary=boundProcess(child,{timeout,timeoutCode:'OPEN_AGENTS_PROCESS_TIMEOUT',startCode:'OPEN_AGENTS_PROCESS_START'});
    const chunks=[];let size=0,stderrBytes=0;
    child.stdout.on('data',chunk=>{if(boundary.failed)return;size+=chunk.length;
      if(size>maxBytes)boundary.stop('OPEN_AGENTS_PROCESS_OUTPUT_LIMIT');else chunks.push(chunk);});
    child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes>64000)boundary.stop('OPEN_AGENTS_DIAGNOSTIC_LIMIT');});
    child.stdin.on('error',()=>{});child.stdin.end(input);
    boundary.completion.then(({code,signal,failure})=>{
      if(failure||signal||code!==0){
        // Keep only structured public reason codes when diagnosing a canonical
        // tool refusal. Never surface arbitrary child output or stderr here.
        let refusal={};
        try {const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if(value.schemaVersion==='aftercheck.agent-tool-response.v1'&&value.status==='REJECTED'&&
              /^[A-Z][A-Z0-9_]{0,127}$/.test(value.reasonCode))refusal={responseStatus:value.status,reasonCode:value.reasonCode};
        }catch{}
        return reject(Object.assign(new Error(failure??'OPEN_AGENTS_PROCESS_FAILED'),{exitCode:code,stdoutBytes:size,stderrBytes,...refusal}));
      }
      try{const stdout=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
        resolve_({value:JSON.parse(stdout),processId:child.pid,stderrPresent:stderrBytes>0,exitCode:code});}
      catch{reject(new Error('OPEN_AGENTS_PROCESS_JSON'));}});
  });
}
export async function callTransport(kind,config,req) {
  const input=canonicalJson(req)+'\n';
  if(kind==='CLI') return (await processRun(process.execPath,[...nodeArgs,join(root,'bin/control-tower-agent.mjs'),'--config',config],{input})).value;
  if(kind==='TYPESCRIPT') return (await processRun(process.execPath,[...nodeArgs,join(root,'scripts/open-agents/typescript-call.mjs'),'--root',root,'--config',config],{input})).value.response;
  if(kind==='PYTHON') return (await processRun('python3',[join(root,'scripts/open-agents/python-call.py'),'--root',root,'--config',config,'--node',process.execPath],
    {input,env:{PYTHONPATH:join(root,'sdks/python/src')}})).value.response;
  if(kind==='MCP') return (await processRun(process.execPath,[...nodeArgs,join(root,'scripts/open-agents/mcp-request.mjs'),'--config',config,'modern'],{input})).value;
  throw new Error('OPEN_AGENTS_TRANSPORT');
}
export const currentArgs=(response,key)=>({idempotencyKey:key,expectedLaneRevision:response.laneRevision,expectedJournalHead:response.journalHead});

function financialProjection(input) {
  const value=JSON.parse(JSON.stringify(input));delete value.evaluatedAt;
  const f=value.data?.feedback;
  if(f){
    // The operation-expiry finding records this invocation's actual clock.
    // Retain its bound/result/reason; verify the observation before normalizing.
    const time=f.assessment.evaluatedAt;
    for(const c of f.assessment.preflight.checks)if(c.id==='operationExpiry'){
      assert.equal(c.observed,String(time));c.observed='INVOCATION_EVALUATION_TIME';
    }
    for(const c of f.checks)if(c.phase==='PREFLIGHT'&&c.checkId==='operationExpiry'){
      assert.equal(c.observed,String(time));c.observed='INVOCATION_EVALUATION_TIME';
    }
    delete f.digest;delete f.assessment.assessmentRef;delete f.assessment.evaluatedAt;delete f.assessment.preflight.evaluatedAt;
  }
  return value;
}

export async function newScenario(directory,label) {
  await mkdir(directory,{mode:0o700,recursive:true});
  const setup=await setupTowerSession(join(directory,'private-session'));
  const runtime=await openTowerRuntime(setup.directory);
  await activateDemo(runtime,label);
  const bindings={};
  for(const actorId of ['clock','echo','tide'])bindings[actorId]=await bindTowerAgent({sessionDirectory:setup.directory,actorId,
    defaultPreparationMode:actorId==='clock'?'GAP':'OWNER_FLOOR'});
  return {setup,runtime,bindings};
}

export async function replay(kind,file) {
  const output=await processRun(process.execPath,[...nodeArgs,'--permission','--allow-fs-read='+root,'--allow-fs-read='+dirname(file),
    join(root,'scripts/control-tower/replay.mjs'),kind,file],{timeout:90000});
  assert.equal(output.value.status,'REPRODUCED');
  return {kind,status:output.value.status,historicalOnly:output.value.historicalOnly,executionAuthorized:output.value.executionAuthorized,
    network:'COMMON_NETWORK_ENTRYPOINTS_DISABLED',filesystem:'READ_ONLY_NODE_PERMISSIONS',sourceSha256:sha256(await readFile(file)),
    ...(kind==='operation'?{verdict:output.value.result.outcome.verdict,binding:output.value.result.outcome.binding,preflight:output.value.result.preflight.decision}:{})};
}

export async function conformance(directory,evidence) {
  const s=await newScenario(directory,'oa-parity'), rows=[];
  try{
    const c=s.bindings.clock.configFile;
    const kinds=['CLI','PYTHON','TYPESCRIPT','MCP'];
    for(const tool of ['get_capabilities','get_mandate','get_capacity','get_operation_status','get_evidence']){
      const responses=[];
      for(const kind of kinds)responses.push({transport:kind,response:await callTransport(kind,c,request(tool))});
      for(const row of responses)assert.deepEqual(financialProjection(row.response),financialProjection(responses[0].response),tool+' '+row.transport);
      rows.push({tool,status:'EQUIVALENT',transports:kinds,financialProjectionSha256:sha256(canonicalJson(financialProjection(responses[0].response)))});
    }
    const before=await s.runtime.readState();
    let status=await callTransport('PYTHON',c,request('get_operation_status'));
    const proposal=request('propose_swap',{...currentArgs(status,'cross-proposal'),preparation:'DEFAULT'});
    const p=await callTransport('PYTHON',c,proposal);assert.equal(p.data.preparationCommitted,true);assert.equal(p.data.feedback.assessment.preflight.decision,'DENY');
    const after=await s.runtime.readState();assert.equal(after.revision,before.revision+1);
    for(const kind of ['CLI','TYPESCRIPT','MCP']){
      const repeat=await callTransport(kind,c,proposal);assert.equal(repeat.status,'HISTORICAL_ONLY');
      assert.deepEqual(repeat.data.historicalResponse,p);
    }
    assert.equal((await s.runtime.readState()).revision,after.revision);
    const conflict=await callTransport('TYPESCRIPT',c,{...proposal,arguments:{...proposal.arguments,preparation:'OWNER_FLOOR'}});
    assert.equal(conflict.status,'REJECTED');assert.equal(conflict.reasonCode,'AGENT_IDEMPOTENCY_CONFLICT');
    status=await callTransport('MCP',c,request('get_operation_status'));
    const denial=await callTransport('MCP',c,request('assess_and_reserve',currentArgs(status,'cross-gap')));
    assert.equal(denial.data.result.decision,'DENIED');assert(denial.data.feedback.preflightReasonCodes.includes('PROTECTION_GAP'));
    status=await callTransport('CLI',c,request('get_operation_status'));
    const fixed=await callTransport('TYPESCRIPT',c,request('propose_swap',{...currentArgs(status,'cross-floor'),preparation:'OWNER_FLOOR'}));
    assert.equal(fixed.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    status=await callTransport('PYTHON',c,request('get_operation_status'));
    const holdRequest=request('assess_and_reserve',currentArgs(status,'cross-hold'));
    const hold=await callTransport('CLI',c,holdRequest);assert.equal(hold.data.result.decision,'ACCEPTED');
    const count=(await s.runtime.readState()).reservations.length;
    for(const kind of ['PYTHON','TYPESCRIPT','MCP']){
      const h=await callTransport(kind,c,holdRequest);assert.equal(h.status,'HISTORICAL_ONLY');assert.deepEqual(h.data.historicalResponse,hold);
    }
    assert.equal((await s.runtime.readState()).reservations.length,count);assert.equal(count,1);
    const stale=await callTransport('MCP',s.bindings.echo.configFile,request('assess_and_reserve',{
      ...currentArgs(await callTransport('CLI',s.bindings.echo.configFile,request('get_operation_status')),'cross-stale'),expectedLaneRevision:before.revision}));
    assert.equal(stale.status,'UNAVAILABLE');assert.equal(stale.reasonCode,'STALE_LANE_REVISION');
    const restarted=await openTowerRuntime(s.setup.directory);assert.deepEqual((await restarted.readState()).reservations,(await s.runtime.readState()).reservations);
    await save(evidence,'conformance-capital-package.json',await s.runtime.exportCapital());
    const result={status:'VERIFIED_CONTROLLED',readEquivalence:rows,proposalAndHoldIdempotency:'FOUR_TRANSPORTS_ONE_EFFECT',
      changedPayload:conflict.reasonCode,financialDenial:denial.data.result,hold:hold.data.result,staleReason:stale.reasonCode,
      persistedReservationCount:count,restartPreserved:true,laneId:hold.laneId,environment:hold.environment,
      replay:await replay('capital',join(evidence,'conformance-capital-package.json'))};
    await save(evidence,'conformance.json',result);return result;
  }finally{await s.setup.close();}
}

export async function adoption(directory,evidence,{condorRoot,condorPython}) {
  const s=await newScenario(directory,'oa-adopt');
  try{
    const nontrigger=(await processRun('python3',[join(root,'examples/hummingbot/consumer.py'),'--root',root,'--config',s.bindings.clock.configFile,
      '--node',process.execPath,'--prefix','oa-no-trigger','--target','0.5'],{timeout:180000})).value;
    assert.equal(nontrigger.reasonCode,'UPSTREAM_PRICE_THRESHOLD_NOT_MET');
    assert(!nontrigger.strategyEvents.some(e=>e.event==='ACTUAL_UPSTREAM_PLACEMENT_DECISION'));
    assert.equal((await s.runtime.state()).view.capacity.outstandingRaw,'0');
    await save(evidence,'hummingbot-no-trigger.json',nontrigger);
    const h=(await processRun('python3',[join(root,'examples/hummingbot/consumer.py'),'--root',root,'--config',s.bindings.clock.configFile,
      '--node',process.execPath,'--prefix','oa-hummingbot'],{timeout:180000})).value;
    await save(evidence,'hummingbot-run.json',h);
    assert.equal(h.status,'COMMITTED');assert.equal(h.strategyClaimedExecution,false);assert.equal(h.ownerMinimumChanged,false);
    assert.equal(h.gapReservation.data.result.decision,'DENIED');assert.equal(h.ownerMinimumRaw,'396000000000000000000000');
    assert.equal(h.gapEvidence.preflight.decision,'DENY');assert.equal(h.prepared.data.feedback.comparison.effectiveEncodedMinimum.amountRaw,h.ownerMinimumRaw);
    assert.equal(h.reservation.data.result.requestedDebitRaw,'400000000000000000000000');
    const condorOutput=join(directory,'condor');
    const condor=(await processRun(condorPython,[join(root,'examples/condor/qualify.py'),'--condor-root',condorRoot,
      '--aftercheck-root',root,'--node',process.execPath,'--config',s.bindings.echo.configFile,'--output',condorOutput,
      '--prefix','oa-condor-echo','--expect','WAIT_INSUFFICIENT_CAPITAL'],{timeout:180000})).value;
    await copyFile(join(condorOutput,'condor-run.json'),join(evidence,'condor-run.json'));
    await copyFile(join(condorOutput,'journal.md'),join(evidence,'condor-journal.md'));
    const tide=new Client({aftercheckRoot:root,configFile:s.bindings.tide.configFile});
    let status=await tide.get_operation_status();
    const prepared=await tide.propose_swap({...currentArgs(status,'oa-tide-propose'),preparation:'OWNER_FLOOR'});
    assert.equal(prepared.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    const mcp=await connectControlTowerMcp(s.bindings.tide.configFile,{era:'modern'});
    let t;
    try {status=await mcp.call('get_operation_status');t=await mcp.call('assess_and_reserve',currentArgs(status,'oa-tide-hold'));}
    finally{await mcp.close();}
    assert.equal(t.data.result.decision,'ACCEPTED');assert.equal(t.data.result.requestedDebitRaw,'200000000000000000000000');
    let state=await s.runtime.state();assert.equal(state.view.capacity.outstandingRaw,'600000000000000000000000');
    assert.equal((await callTransport('TYPESCRIPT',s.bindings.clock.configFile,h.reservationRequest)).status,'HISTORICAL_ONLY');
    assert.equal((await s.runtime.handoff('clock',state.view.revision,'oa-handoff')).decision,'ACCEPTED');
    const restarted=await openTowerRuntime(s.setup.directory);state=await restarted.state();
    assert.equal(state.operations.find(o=>o.actorId==='clock').hold.state,'HANDOFF_STARTED');
    const execution=(await processRun(process.execPath,[...nodeArgs,join(root,'scripts/control-tower/executor.mjs'),
      '--session',s.setup.directory,'--agent','clock'],{timeout:90000})).value;
    assert.equal(execution.actualInputDebitRaw,'400000000000000000000000');
    assert.equal(execution.actualOutputCreditRaw,h.prepared.data.independent.expectedOutputRaw);
    state=await restarted.state();assert.equal(state.view.capacity.outstandingRaw,'600000000000000000000000');
    assert.equal((await restarted.observe('clock',state.view.revision,'oa-observe')).decision,'ACCEPTED');
    state=await restarted.state();assert.equal(state.operations.find(o=>o.actorId==='clock').hold.state,'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(state.view.capacity.outstandingRaw,'600000000000000000000000');
    assert.equal((await restarted.reconcile(state.view.revision,'oa-reconcile')).decision,'ACCEPTED');
    state=await restarted.state();
    assert.equal(state.view.capacity.balanceRaw,'600000000000000000000000');assert.equal(state.view.capacity.reserveFloorRaw,'400000000000000000000000');
    assert.equal(state.view.capacity.outstandingRaw,'200000000000000000000000');assert.equal(state.view.capacity.advisoryAvailableRaw,'0');
    const final=await callTransport('PYTHON',s.bindings.clock.configFile,request('get_evidence'));
    assert.equal(final.data.package.outcome.verdict,'PASS');assert.equal(final.data.package.outcome.binding,'MATCH');
    await save(evidence,'gap-outcome-package.json',h.gapEvidence);await save(evidence,'outcome-package.json',final.data.package);
    await save(evidence,'capital-package.json',await restarted.exportCapital());await save(evidence,'execution.json',execution);
    await save(evidence,'tide-transports.json',{typescriptPreparation:prepared,mcpReservation:t});
    const replays=[];for(const [kind,name] of [['operation','gap-outcome-package.json'],['operation','outcome-package.json'],['capital','capital-package.json']])
      replays.push(await replay(kind,join(evidence,name)));
    const result={status:'VERIFIED_CONTROLLED',upstreamStrategy:h.source,participants:[
      {actorId:'clock',consumer:'HUMMINGBOT_DEXTRADE_ADAPTED_BOUNDARY',transport:'PYTHON',decision:h.reservation.data.result.decision},
      {actorId:'echo',consumer:'CONDOR_DETERMINISTIC_ROUTINE',transport:'MCP',decision:condor.action},
      {actorId:'tide',consumer:'TYPESCRIPT_AND_OFFICIAL_MCP_CLIENT',transport:'TYPESCRIPT/MCP',decision:t.data.result.decision}],
      laneId:state.view.laneId,environment:state.context.environment,initialCapacityRaw:'600000000000000000000000',distinctDemandRaw:'950000000000000000000000',
      ownerMinimumRaw:h.ownerMinimumRaw,ownerMinimumUnchanged:true,actualFinalCapacity:state.view.capacity,
      outcome:{binding:final.data.package.outcome.binding,verdict:final.data.package.outcome.verdict,transactionHash:execution.reference.transactionHash,
        actualInputDebitRaw:execution.actualInputDebitRaw,actualOutputCreditRaw:execution.actualOutputCreditRaw},
      executor:'EXISTING_SEPARATE_DISPOSABLE_LOCAL_EXECUTOR',receiptAloneRetainedHold:true,snapshotClosureDidNotDoubleDebit:true,
      modelDrivenInvocation:false,executionAuthorizedByAdapter:false,replays};
    await save(evidence,'adoption.json',result);return result;
  }finally{await s.setup.close();}
}

export async function runQualification({outputDirectory,condorRoot,condorPython}) {
  const output=outputDirectory?resolve(outputDirectory):await mkdtemp(join(tmpdir(),'aftercheck-open-agents-'));
  await mkdir(output,{recursive:true,mode:0o700});
  const evidence=join(output,'evidence');await mkdir(evidence,{mode:0o700});
  // Private stores, bindings, request receipts and native runtime state never
  // enter an artifact-output directory, even when the caller uses output/.
  const privateWorkspace=await mkdtemp(join(tmpdir(),'aftercheck-oa-private-'));
  const sourceSha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const sourceTree=execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim();
  const sourceDirty=Boolean(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim());
  const summary={schemaVersion:'aftercheck.open-agents-qualification.v1',sourceSha,sourceTree,sourceDirty,node:process.version,
    startedAt:new Date().toISOString(),publicRpcRequests:0,publicTradingApiRequests:0};
  try{
    summary.conformance=await conformance(join(privateWorkspace,'conformance'),evidence);
    summary.adoption=await adoption(join(privateWorkspace,'adoption'),evidence,{condorRoot,condorPython});
    const {contention}=await import('./contention.mjs');
    summary.contention=await contention(join(privateWorkspace,'race'),evidence,{root,newScenario,callTransport,currentArgs,save,replay});
    summary.status='VERIFIED_CONTROLLED';
  }catch(error){summary.status='FAILED';summary.failure={code:error.code??error.name,message:/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'QUALIFICATION_ASSERTION_FAILED'};throw error;}
  finally{summary.completedAt=new Date().toISOString();await save(evidence,'acceptance.json',summary);}
  return {output,evidence,summary};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2), options={};
    for(let i=0;i<args.length;i+=2){if(!['--output','--condor-root','--condor-python'].includes(args[i])||!args[i+1])throw new Error('OPEN_AGENTS_USAGE');options[args[i]]=args[i+1];}
    if(!options['--condor-root']||!options['--condor-python'])throw new Error('OPEN_AGENTS_CONDOR_PREREQUISITE');
    const result=await runQualification({outputDirectory:options['--output'],condorRoot:options['--condor-root'],condorPython:options['--condor-python']});
    process.stdout.write(JSON.stringify({status:result.summary.status,sourceSha:result.summary.sourceSha,sourceDirty:result.summary.sourceDirty,
      finalCapacity:result.summary.adoption.actualFinalCapacity})+'\n');
  }catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'OPEN_AGENTS_QUALIFICATION_FAILED')+'\n');
    if(process.env.AFTERCHECK_TEST_DIAGNOSTICS==='1')console.error(error);process.exitCode=1;}
}
