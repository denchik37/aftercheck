// Actual native Gateway adoption and local execution qualification. This explicit
// harness invokes the separate existing executor; no financial tool can do so.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, copyFile, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {root, newScenario, callTransport, currentArgs, processRun, save, replay, sha256} from './harness.mjs';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {Client} from '../../sdks/typescript/index.mjs';
import {connectControlTowerMcp} from '../../integrations/mcp/client.mjs';
import {projectOperationJournal} from '../../src/outcome-lineage.ts';
import {countsAgainstCapacity} from '../../src/capital-contracts.ts';
import {readPrivateJson} from '../control-tower/session.mjs';
import {captureGatewayPreparation} from '../../integrations/gateway/capture.mjs';
import {participant} from './contention.mjs';

const flags = ['--disable-warning=ExperimentalWarning','--experimental-strip-types'];
const request = (tool, args={}) => ({schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:args});
const units = 10n ** 18n;

async function condorRun(s, directory, evidence, options, {actor='echo',label='condor',resume=false,resumeFrom}={}) {
  const output = join(directory, label);
  const args = [join(root,'examples/condor/qualify.py'),'--condor-root',options.condorRoot,
    '--aftercheck-root',root,'--node',process.execPath,'--config',s.bindings[actor].configFile,'--output',output,
    '--prefix',actor === 'echo' ? 'gateway-condor-echo' : 'gateway-condor-follow'];
  if (resume) args.push('--resume');
  if (resumeFrom) args.push('--resume-from',resumeFrom);
  if (!resume) args.push('--expect','WAIT_INSUFFICIENT_CAPITAL');
  const result = (await processRun(options.condorPython,args,{timeout:180000})).value;
  await copyFile(join(output,'condor-run.json'),join(evidence,label+'-run.json'));
  await copyFile(join(output,'journal.md'),join(evidence,label+'-journal.md'));
  return {result,output};
}

export async function nativeAdoption(directory,evidence,options) {
  const s = await newScenario(directory,'gateway-adoption');
  try {
    const h = (await processRun(options.hummingbotPython??'python3',[join(root,'examples/hummingbot/gateway_consumer.py'),
      '--root',root,'--config',s.bindings.clock.configFile,'--node',process.execPath,'--prefix','native-gateway',
      ...(options.hummingbotRoot?['--native-hummingbot-root',options.hummingbotRoot]:[])],{timeout:180000})).value;
    await save(evidence,'hummingbot-gateway.json',h);
    assert.equal(h.status,'COMMITTED'); assert.equal(h.ownerMinimumChanged,false); assert.equal(h.strategyClaimedExecution,false);
    assert.equal(h.nativeGatewayCaptures.length,2);
    const [gap,fresh] = h.nativeGatewayCaptures;
    assert.notEqual(gap.envelope.captureId,fresh.envelope.captureId);
    assert.notEqual(gap.envelope.digest,fresh.envelope.digest);
    assert.equal(h.gapReservation.data.result.decision,'DENIED');
    assert(h.gapReservation.data.feedback.preflightReasonCodes.includes('PROTECTION_GAP'));
    assert.equal(h.gapEvidence.preflight.decision,'DENY');
    assert.equal(h.reservation.data.result.requestedDebitRaw,(400000n*units).toString());
    assert(BigInt(h.prepared.data.feedback.comparison.effectiveEncodedMinimum.amountRaw) >= BigInt(h.ownerMinimumRaw));
    assert.equal(h.ownerMinimumRaw,(396000n*units).toString());
    for (const [label,capture] of [['gap',gap],['fresh',fresh]]) {
      assert.equal(capture.envelope.transaction.data,capture.nativeEvidence.methodParameters.calldata);
      assert.equal(capture.nativeEvidence.producer.signingAttempted,false);
      await save(evidence,'gateway-'+label+'-capture.json',capture);
    }
    const crossTransport = [];
    // The identical native mutation/key crosses every transport with one effect.
    const nativeRequest = h.transcript.find(row => row.request?.tool === 'propose_swap' &&
      row.request.arguments.preparation === 'NATIVE_GATEWAY_V1')?.request;
    assert(nativeRequest,'GATEWAY_TRANSCRIPT_REQUEST_REQUIRED');
    for (const kind of ['CLI','TYPESCRIPT','MCP']) {
      const repeated = await callTransport(kind,s.bindings.clock.configFile,nativeRequest);
      assert.equal(repeated.status,'HISTORICAL_ONLY');
      crossTransport.push({transport:kind,response:repeated});
    }
    await save(evidence,'native-transport-parity.json',{sourceTransport:'PYTHON',request:nativeRequest,duplicates:crossTransport});
    const condor = await condorRun(s,directory,evidence,options);
    assert.equal(condor.result.action,'WAIT_INSUFFICIENT_CAPITAL');
    const followHeld = await condorRun(s,directory,evidence,options,{actor:'clock',label:'condor-held',resume:true});
    const tide = new Client({aftercheckRoot:root,configFile:s.bindings.tide.configFile});
    let status = await tide.get_operation_status();
    const tidePrepared = await tide.propose_swap({...currentArgs(status,'native-tide-prepare'),preparation:'OWNER_FLOOR'});
    assert.equal(tidePrepared.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    const mcp = await connectControlTowerMcp(s.bindings.tide.configFile,{era:'modern'});
    let tideHeld;
    try {status = await mcp.call('get_operation_status'); tideHeld = await mcp.call('assess_and_reserve',currentArgs(status,'native-tide-hold'));}
    finally {await mcp.close();}
    assert.equal(tideHeld.data.result.decision,'ACCEPTED');
    let state = await s.runtime.state();
    assert.equal(state.view.capacity.outstandingRaw,(600000n*units).toString());
    const beforeHandoff = state.view.capacity;
    assert.equal((await s.runtime.handoff('clock',state.view.revision,'native-handoff')).decision,'ACCEPTED');
    const restarted = await openTowerRuntime(s.setup.directory);
    state = await restarted.state(); assert.equal(state.operations.find(o=>o.actorId==='clock').hold.state,'HANDOFF_STARTED');
    const execution = (await processRun(process.execPath,[...flags,join(root,'scripts/control-tower/executor.mjs'),
      '--session',s.setup.directory,'--agent','clock'],{timeout:90000})).value;
    await save(evidence,'execution.json',execution);
    assert.equal(execution.actualInputDebitRaw,(400000n*units).toString());
    assert.equal(execution.actualOutputCreditRaw,h.prepared.data.independent.expectedOutputRaw);
    state = await restarted.state(); assert.equal(state.view.capacity.outstandingRaw,beforeHandoff.outstandingRaw);
    assert.equal((await restarted.observe('clock',state.view.revision,'native-observe')).decision,'ACCEPTED');
    state = await restarted.state();
    assert.equal(state.operations.find(o=>o.actorId==='clock').hold.state,'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(state.view.capacity.outstandingRaw,beforeHandoff.outstandingRaw);
    const followObserved = await condorRun(s,directory,evidence,options,{actor:'clock',label:'condor-observed',resume:true,resumeFrom:followHeld.output});
    assert.equal(followObserved.result.action,'WAIT_FOR_CANONICAL_SNAPSHOT');
    assert.equal((await restarted.reconcile(state.view.revision,'native-reconcile')).decision,'ACCEPTED');
    state = await restarted.state();
    assert.equal(state.view.capacity.balanceRaw,(600000n*units).toString());
    assert.equal(state.view.capacity.reserveFloorRaw,(400000n*units).toString());
    assert.equal(state.view.capacity.outstandingRaw,(200000n*units).toString());
    assert.equal(state.view.capacity.advisoryAvailableRaw,'0');
    const followSettled = await condorRun(s,directory,evidence,options,{actor:'clock',label:'condor-settled',resume:true,resumeFrom:followHeld.output});
    const final = await callTransport('PYTHON',s.bindings.clock.configFile,request('get_evidence'));
    const pkg = final.data.package;
    assert.equal(pkg.outcome.verdict,'PASS'); assert.equal(pkg.outcome.binding,'MATCH');
    assert.equal(pkg.record.prepared.transaction.data,fresh.envelope.transaction.data);
    await save(evidence,'gap-outcome-package.json',h.gapEvidence);
    await save(evidence,'outcome-package.json',pkg);
    await save(evidence,'capital-package.json',await restarted.exportCapital());
    await save(evidence,'tide-transports.json',{typescriptPreparation:tidePrepared,mcpReservation:tideHeld});
    const replays=[];
    for (const [kind,name] of [['operation','gap-outcome-package.json'],['operation','outcome-package.json'],['capital','capital-package.json']])
      replays.push(await replay(kind,join(evidence,name)));
    const result = {status:'VERIFIED_CONTROLLED',source:'FRESH_NATIVE_GATEWAY_LOCAL_LIFECYCLE',
      upstreamStrategy:h.source,participants:[
        {actorId:'clock',runtime:h.nativeHummingbotRuntime?.scope??'UNCHANGED_HUMMINGBOT_DEXTRADE_ADAPTED_PORTS',preparation:'PINNED_NATIVE_GATEWAY_COMPONENT',transport:'PYTHON'},
        {actorId:'echo',runtime:'ACTUAL_CONDOR_ROUTINE_STORE',transport:'MCP',action:condor.result.action},
        {actorId:'tide',runtime:'TYPESCRIPT_AND_OFFICIAL_MCP_CLIENT',preparation:'ASSIGNED_OPERATION',transport:'TYPESCRIPT/MCP'}],
      laneId:state.view.laneId,environment:state.context.environment,initialCapacityRaw:(600000n*units).toString(),
      distinctDemandRaw:(950000n*units).toString(),ownerMinimumUnchanged:true,ownerMinimumRaw:h.ownerMinimumRaw,
      comparison:{denied:h.gapReservation.data.feedback.comparison,accepted:h.prepared.data.feedback.comparison},
      nativeActionDigest:fresh.envelope.digest,nativeCalldataSha256:fresh.nativeEvidence.producer.calldataSha256,
      exactNativeBytesExecuted:true,nativeGatewayBroadcastPerformedInThisRun:false,executor:'EXISTING_SEPARATE_DISPOSABLE_LOCAL_EXECUTOR',
      outcome:pkg.outcome,actualInputDebitRaw:execution.actualInputDebitRaw,actualOutputCreditRaw:execution.actualOutputCreditRaw,
      actualFinalCapacity:state.view.capacity,receiptAloneRetainedHold:true,snapshotClosureDidNotDoubleDebit:true,
      condorLifecycleActions:[followHeld.result.action,followObserved.result.action,followSettled.result.action],
      modelDrivenInvocation:false,executionAuthorizedByAdapter:false,replays};
    await save(evidence,'adoption.json',result);
    return result;
  } finally {await s.setup.close();}
}

export async function nativeContention(directory,evidence) {
  const s = await newScenario(directory,'gateway-race'), children=[];
  try {
    const session = await readPrivateJson(join(s.setup.directory,'session.json'));
    const state = await s.runtime.readState(), clock = state.operations.find(o=>o.actorId==='clock');
    const operation = (await projectOperationJournal(clock.journal)).active.record.operation;
    const capture = await captureGatewayPreparation(session.configuration,operation,{slippageBps:50});
    let status = await callTransport('CLI',s.bindings.clock.configFile,request('get_operation_status'));
    const imported = await callTransport('MCP',s.bindings.clock.configFile,request('propose_swap',{
      ...currentArgs(status,'race-native-import'),preparation:'NATIVE_GATEWAY_V1',externalPreparation:capture.envelope}));
    assert.equal(imported.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    await save(evidence,'race-gateway-capture.json',capture);
    for (const [actor,kind] of [['echo','MCP'],['tide','TYPESCRIPT']]) {
      status = await callTransport(kind,s.bindings[actor].configFile,request('get_operation_status'));
      const prepared = await callTransport(kind,s.bindings[actor].configFile,request('propose_swap',{
        ...currentArgs(status,'race-prepare-'+actor),preparation:'OWNER_FLOOR'}));
      assert.equal(prepared.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    }
    const ready=[];
    for (const [actor,kind] of [['clock','TYPESCRIPT'],['echo','MCP'],['tide','TYPESCRIPT']]) {
      const child=participant(root,process.execPath,[...flags,join(root,'scripts/open-agents/race-client.mjs'),kind,s.bindings[actor].configFile,'gw-race-'+actor]);
      children.push(child);ready.push(await child.prepared);
    }
    assert.equal((await s.runtime.state()).view.capacity.outstandingRaw,'0');
    const releasedAtMs=Date.now(); for(const c of children)c.child.stdin.end('{"type":"HOLD"}\n');
    const finished=await Promise.all(children.map(c=>c.completed));
    const after=await s.runtime.state(), holds=after.capitalState.reservations.filter(r=>countsAgainstCapacity(r.state));
    const sum=holds.reduce((n,r)=>n+BigInt(r.requestedDebitRaw),0n);
    assert(sum>0n && sum<=600000n*units);assert.equal(new Set(ready.map(r=>r.processId)).size,3);
    assert.equal(after.view.capacity.outstandingRaw,sum.toString());
    assert.equal(after.view.capacity.advisoryAvailableRaw,(600000n*units-sum).toString());
    for(const f of finished){assert.equal(f.response.status,'CURRENT');assert(['ACCEPTED','DENIED'].includes(f.response.data.result.decision));
      if(f.response.data.result.decision==='DENIED')assert.equal(f.response.data.result.reasonCode,'INSUFFICIENT_CAPITAL');}
    const restarted=await openTowerRuntime(s.setup.directory);assert.deepEqual((await restarted.state()).view.capacity,after.view.capacity);
    await save(evidence,'race-capital-package.json',await restarted.exportCapital());
    await save(evidence,'race-participants.json',finished);
    const result={status:'VERIFIED_CONTROLLED',source:'SEPARATE_NATIVE_GATEWAY_AND_PATH_A_RACE',
      environment:after.context.environment,laneId:after.view.laneId,participants:ready,releasedAtMs,
      winningOrderPrescribed:false,acceptedActors:holds.map(r=>r.actorId),acceptedRaw:sum.toString(),capacity:after.view.capacity,
      results:finished.map(f=>({actorId:f.response.actorId,result:f.response.data.result})),restartPreserved:true,
      replay:await replay('capital',join(evidence,'race-capital-package.json'))};
    await save(evidence,'contention.json',result);return result;
  } finally {await Promise.all(children.map(c=>c.close()));await s.setup.close();}
}

export async function runNativeQualification(options) {
  const output=resolve(options.output), evidence=join(output,'evidence');
  await mkdir(dirname(output),{recursive:true,mode:0o700});
  try {await mkdir(output,{mode:0o700});}
  catch(error) {if(error.code==='EEXIST')throw new Error('GATEWAY_HARNESS_OUTPUT_EXISTS');throw error;}
  await mkdir(evidence,{mode:0o700});
  const privateDirectory=await mkdtemp(join(tmpdir(),'aftercheck-native-private-'));
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const summary={schemaVersion:'aftercheck.native-gateway-qualification.v1',sourceSha:git('rev-parse','HEAD'),
    sourceTree:git('rev-parse','HEAD^{tree}'),sourceDirty:Boolean(git('status','--porcelain')),node:process.version,
    startedAt:new Date().toISOString(),publicRpcRequests:0,publicTradingApiRequests:0};
  try {
    const {nativeConformance}=await import('./gateway-checks.mjs');
    summary.conformance=await nativeConformance(join(privateDirectory,'conformance'),evidence);
    summary.adoption=await nativeAdoption(join(privateDirectory,'adoption'),evidence,options);
    summary.contention=await nativeContention(join(privateDirectory,'race'),evidence);
    summary.status='VERIFIED_CONTROLLED';
  } catch(error) {summary.status='FAILED';summary.failure={code:error.code??error.name,
    reason:/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'QUALIFICATION_ASSERTION_FAILED'};throw error;}
  finally {summary.completedAt=new Date().toISOString();await save(evidence,'acceptance.json',summary);}
  return {output,evidence,summary};
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const a=process.argv.slice(2), options={};
    for(let i=0;i<a.length;i+=2){if(!['--output','--condor-root','--condor-python','--hummingbot-python','--native-hummingbot-root'].includes(a[i])||!a[i+1])throw new Error('GATEWAY_HARNESS_USAGE');options[a[i]]=a[i+1];}
    if(!options['--output']||!options['--condor-root']||!options['--condor-python']||Boolean(options['--hummingbot-python'])!==Boolean(options['--native-hummingbot-root']))throw new Error('GATEWAY_HARNESS_USAGE');
    const r=await runNativeQualification({output:options['--output'],condorRoot:options['--condor-root'],condorPython:options['--condor-python'],
      hummingbotPython:options['--hummingbot-python'],hummingbotRoot:options['--native-hummingbot-root']});
    process.stdout.write(JSON.stringify({status:r.summary.status,sourceSha:r.summary.sourceSha,sourceDirty:r.summary.sourceDirty,
      finalCapacity:r.summary.adoption.actualFinalCapacity})+'\n');
  } catch(error) {process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'GATEWAY_QUALIFICATION_FAILED')+'\n');
    if(process.env.AFTERCHECK_TEST_DIAGNOSTICS==='1')console.error(error);process.exitCode=1;}
}
