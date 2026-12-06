// Explicit disposable operator qualification. Agent-facing commands never gain
// the handoff, execution, observation or reconciliation authority used here.
import assert from 'node:assert/strict';
import {execFile, execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setupTowerSession} from '../control-tower/setup.mjs';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {activateDemo} from './demo.mjs';
import {bindTowerAgent} from './bind.mjs';
import {invokeAgentTool} from './consumer.mjs';
import {COMPOSITION_SOURCE} from './clock-composition.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const exec=promisify(execFile),nodeArgs=['--disable-warning=ExperimentalWarning','--experimental-strip-types'];
const sha=x=>createHash('sha256').update(x).digest('hex');
const json=x=>JSON.stringify(x,null,2)+'\n';
const expected={input:'400000000000000000000000',minimum:'396000000000000000000000',
  encoded:'388000000000000000000000',gap:'8000000000000000000000',
  quote:'398784096490231969549054',initial:'1000000000000000000000000',
  reserve:'400000000000000000000000',capacity:'600000000000000000000000',tide:'200000000000000000000000'};

export async function qualifyClockComposition(outputInput) {
  const output=resolve(outputInput);await mkdir(dirname(output),{recursive:true,mode:0o700});await mkdir(output,{mode:0o700});
  const evidence=join(output,'evidence');await mkdir(evidence,{mode:0o700});
  const save=async(name,value)=>writeFile(join(evidence,name),json(value),{mode:0o600});
  const startedAt=new Date().toISOString();
  const sourceRevision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const sourceDirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
  const sourceFiles=['scripts/agent-skill/clock-composition.mjs','scripts/agent-skill/qualify-composition.mjs',
    'scripts/agent-skill/consumer.mjs','scripts/agent-skill/bind.mjs','scripts/agent-skill/demo.mjs',
    'src/agent-tools/runtime.mjs','src/agent-tools/contract.mjs','src/json-codec.ts'];
  const fileHashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async path=>[path,sha(await readFile(join(root,path)))])));
  const initialFileHashes=await fileHashes();
  const setup=await setupTowerSession(join(output,'private-session'));
  let summary;
  try {
    const runtime=await openTowerRuntime(setup.directory);
    await activateDemo(runtime,'f6-clock-cycle');
    const binding=await bindTowerAgent({sessionDirectory:setup.directory,actorId:'clock',defaultPreparationMode:'GAP'});
    const stateFile=join(output,'private-strategy','clock-state.json');
    const run=async()=>{
      const {stdout}=await exec(process.execPath,[...nodeArgs,join(root,'scripts/agent-skill/clock-composition.mjs'),
        '--config',binding.configFile,'--state',stateFile],{cwd:root,timeout:180000,maxBuffer:16_000_000});
      return JSON.parse(stdout);
    };
    // Two actual independent process wakes contend for this one client cycle.
    // Shared treasury atomicity is still solely the original F3 store's job.
    const wakes=await Promise.all([run(),run()]);
    assert.equal(new Set(wakes.map(x=>x.processId)).size,2);
    const committed=wakes.filter(x=>x.status==='COMMITTED'),busy=wakes.filter(x=>x.reasonCode==='CLOCK_RUN_ALREADY_CLAIMED');
    assert.equal(committed.length,1);assert.equal(busy.length,1);
    const first=committed[0],client=first.consumer;
    assert.equal(first.state.lastBuyPeriod,null);assert.equal(first.buyRecorded,false);
    assert.equal(client.status,'COMMITTED');assert.equal(client.ownerMinimumChanged,false);
    assert.equal(client.ownerMinimumRaw,expected.minimum);
    const gap=client.actions.find(a=>a.reasonCode==='PROTECTION_GAP');assert(gap);
    assert.equal(gap.ownerMinimumRaw,expected.minimum);assert.equal(gap.encodedMinimumRaw,expected.encoded);assert.equal(gap.protectionGapRaw,expected.gap);
    assert.equal(client.gapReservation.data.feedback.comparison.quotedOutput.amountRaw,expected.quote);
    assert.equal(client.gapReservation.data.result.decision,'DENIED');assert.equal(client.gapReservation.data.result.reservationId,null);
    assert.equal(client.gapEvidence.preflight.decision,'DENY');assert.equal(client.gapEvidence.outcome.verdict,'UNKNOWN');
    assert.equal(client.prepared.data.feedback.references.policyDigest,client.policyDigest);
    assert.equal(client.prepared.data.feedback.comparison.effectiveEncodedMinimum.amountRaw,expected.minimum);
    await save('initial-independent-wakes.json',wakes);
    await save('gap-outcome-package.json',client.gapEvidence);
    let before=await runtime.state();const revision=before.view.revision;
    const repeat=await run();assert.equal(repeat.status,'WAITING');assert.equal(repeat.state.lastBuyPeriod,null);
    assert.equal(repeat.reasonCode,'EXISTING_OPERATION_REQUIRES_OWNER_LIFECYCLE');
    assert.equal((await runtime.state()).view.revision,revision);
    await save('repeat-before-handoff.json',repeat);
    assert.equal(before.view.capacity.outstandingRaw,expected.input);
    const echo=await runtime.runAgent('echo',before.view.revision,'f6-composition-echo');
    assert.equal(echo.result.decision.decision,'DENIED');assert.equal(echo.result.decision.reasonCode,'INSUFFICIENT_CAPITAL');
    before=await runtime.state();const tide=await runtime.runAgent('tide',before.view.revision,'f6-composition-tide');
    assert.equal(tide.result.decision.decision,'ACCEPTED');
    before=await runtime.state();assert.equal(before.view.capacity.balanceRaw,expected.initial);assert.equal(before.view.capacity.outstandingRaw,expected.capacity);
    await save('shared-clients.json',{echo,tide});
    await save('capacity-before-execution.json',before.view.capacity);
    assert.equal((await runtime.handoff('clock',before.view.revision,'f6-composition-handoff')).decision,'ACCEPTED');
    const handed=await run();assert.equal(handed.status,'WAITING');assert.equal(handed.state.lastBuyPeriod,null);await save('repeat-after-handoff.json',handed);
    const execution=JSON.parse((await exec(process.execPath,[...nodeArgs,join(root,'scripts/control-tower/executor.mjs'),
      '--session',setup.directory,'--agent','clock'],{cwd:root,timeout:60000,maxBuffer:2_000_000})).stdout);
    assert.equal(execution.actualInputDebitRaw,expected.input);assert.equal(execution.actualOutputCreditRaw,expected.quote);
    before=await runtime.state();assert.equal(before.view.capacity.outstandingRaw,expected.capacity);
    assert.equal((await runtime.observe('clock',before.view.revision,'f6-composition-observe')).decision,'ACCEPTED');
    before=await runtime.state();assert.equal(before.operations.find(o=>o.actorId==='clock').hold.state,'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(before.view.capacity.balanceRaw,expected.initial);assert.equal(before.view.capacity.outstandingRaw,expected.capacity);
    const receipt=await run();assert.equal(receipt.status,'WAITING');assert.equal(receipt.state.lastBuyPeriod,null);await save('repeat-after-receipt.json',receipt);
    assert.equal((await runtime.reconcile(before.view.revision,'f6-composition-reconcile')).decision,'ACCEPTED');
    const final=await runtime.state();assert.equal(final.view.capacity.balanceRaw,expected.capacity);
    assert.equal(final.view.capacity.reserveFloorRaw,expected.reserve);assert.equal(final.view.capacity.outstandingRaw,expected.tide);
    assert.equal(final.view.capacity.advisoryAvailableRaw,'0');
    const settled=await run();assert.equal(settled.status,'SETTLED');assert.equal(settled.state.lastBuyPeriod,first.period);
    assert.equal(settled.state.lastObservedTransactionHash,execution.reference.transactionHash);
    assert.equal(settled.settlement.policyVerdict,'PASS');assert.equal(settled.newOperationRequiresOwnerRegistration,true);
    const afterRevision=final.view.revision,again=await run();assert.equal(again.status,'SETTLED');
    assert.equal((await runtime.state()).view.revision,afterRevision);
    await save('settled-client-observation.json',settled);await save('repeat-after-settlement.json',again);await save('execution.json',execution);
    const exported=await invokeAgentTool(binding.configFile,{schemaVersion:'aftercheck.agent-tool-request.v1',tool:'get_evidence',arguments:{}});
    assert.equal(exported.response.status,'CURRENT');const operation=exported.response.data.package;
    assert.equal(operation.outcome.binding,'MATCH');assert.equal(operation.outcome.verdict,'PASS');
    await save('outcome-package.json',operation);await save('capital-package.json',await runtime.exportCapital());
    await save('final-operator-state.json',final);
    const replayResults=[];
    for (const [kind,file] of [['operation','gap-outcome-package.json'],['operation','outcome-package.json'],['capital','capital-package.json']]) {
      const {stdout}=await exec(process.execPath,[...nodeArgs,'--permission','--allow-fs-read='+root,'--allow-fs-read='+evidence,
        join(root,'scripts/control-tower/replay.mjs'),kind,join(evidence,file)],{cwd:root,timeout:60000,maxBuffer:8_000_000});
      const replay=JSON.parse(stdout);assert.equal(replay.status,'REPRODUCED');assert.equal(replay.executionAuthorized,false);
      await save(file.replace('.json','-replay.json'),replay);
      replayResults.push({kind,file,status:replay.status,inputSha256:sha(await readFile(join(evidence,file))),
        reportSha256:sha(stdout),networking:'COMMON_NETWORK_ENTRYPOINTS_DISABLED_BY_EXISTING_REPLAY_GUARD',
        processPermissions:'NODE_READ_ONLY_FILESYSTEM_NO_CHILDREN',kernelNetworkIsolationClaimed:false});
    }
    const finalRevision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
    const finalDirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
    const finalFileHashes=await fileHashes();assert.deepEqual(finalFileHashes,initialFileHashes,'Composition implementation changed during qualification');
    summary={schemaVersion:'aftercheck.f6-clock-composition-qualification.v1',status:'VERIFIED_CONTROLLED',sourceRevision,sourceDirty,startedAt,completedAt:new Date().toISOString(),
      sourceAtCompletion:{revision:finalRevision,dirty:finalDirty},qualificationFileHashes:initialFileHashes,
      exactSourceQualified:!sourceDirty&&!finalDirty&&finalRevision===sourceRevision,
      runtime:{node:process.version,platform:process.platform,architecture:process.arch,consumer:'DETERMINISTIC_STANDALONE_CONSUMER'},
      composition:COMPOSITION_SOURCE,environment:final.context.environment,laneId:final.view.laneId,policyDigest:client.policyDigest,
      expected,actual:{quote:client.gapReservation.data.feedback.comparison.quotedOutput.amountRaw,gap:gap.protectionGapRaw,
        freshEncodedMinimum:client.prepared.data.feedback.comparison.effectiveEncodedMinimum.amountRaw,
        finalCapacity:final.view.capacity,transactionHash:execution.reference.transactionHash,output:execution.actualOutputCreditRaw},
      independentInitialProcessIds:wakes.map(x=>x.processId),newWakeProcessIds:[repeat,handed,receipt,settled,again].map(x=>x.processId),
      actualLockContenders:2,acceptedInitialCycles:1,duplicateWakeCreatedNewFinancialEvent:false,
      buyRecordedOnReservation:false,buyRecordedBeforeReconciliation:false,settlementObserved:true,
      policyUnchanged:true,externalExecutionRequestedByConsumer:false,externalLlmRuntimeQualified:false,
      publicRpcRequests:0,publicTradingApiRequests:0,replayResults,
      limitations:['One owner-registered fixed-size Clock operation. A new cycle needs a new owner-approved assignment.',
        'Manual independent wakes demonstrate the daily-period guard; no recurring scheduler or multi-day live bot is qualified.',
        'Uses official guidance as engineering input; does not execute an unchanged official Trading API workflow.',
        'Same-OS cooperative private-filesystem model; local client state is not a shared-capital ledger or spending enforcement.']};
    await save('acceptance.json',summary);
    return{outputDirectory:output,evidenceDirectory:evidence,summary};
  } catch(e) {await save('failure.json',{sourceRevision,sourceDirty,startedAt,failedAt:new Date().toISOString(),
    code:/^[A-Z][A-Z0-9_]{1,100}$/.test(e?.message)?e.message:'F6_COMPOSITION_QUALIFICATION_FAILED',assertion:e?.code==='ERR_ASSERTION',
    actual:typeof e?.actual==='string'?e.actual:null,expected:typeof e?.expected==='string'?e.expected:null});throw e;}
  finally {await setup.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [flag,path,...extra]=process.argv.slice(2);if(flag!=='--output'||!path||extra.length)throw new Error('F6_COMPOSITION_QUALIFICATION_USAGE');
    const result=await qualifyClockComposition(path);process.stdout.write(json({status:result.summary.status,sourceRevision:result.summary.sourceRevision,
      sourceDirty:result.summary.sourceDirty,evidenceDirectory:result.evidenceDirectory,finalCapacity:result.summary.actual.finalCapacity,
      externalLlmRuntimeQualified:false,officialTradingApiWorkflow:false}));
  } catch(e) {process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(e?.message)?e.message:'F6_COMPOSITION_QUALIFICATION_FAILED')+'\n');process.exitCode=1;
    if(process.env.AFTERCHECK_TEST_DIAGNOSTICS==='1')console.error(e);}
}
