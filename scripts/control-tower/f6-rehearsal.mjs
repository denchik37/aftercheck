// Explicit F6 qualification harness. This is not imported by the application.
// It starts a disposable loopback EVM and invokes the separate local executor
// only when --allow-disposable-local-execution is explicitly supplied.
import assert from 'node:assert/strict';
import {execFile, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {performance} from 'node:perf_hooks';
import {createTowerApp} from '../../src/control-tower/app.mjs';
import {replayPublicPackage} from '../../src/public-demo.ts';
import {setupTowerSession} from './setup.mjs';
import {privateSessionLocation} from './paths.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const run=promisify(execFile), raw=n=>(BigInt(n)*10n**18n).toString();
const json=value=>JSON.stringify(value,null,2)+'\n';
const sha256=value=>createHash('sha256').update(value).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const clock=s=>s.operations.find(o=>o.actorId==='clock');
const capacity=s=>s.capital.capacity;
const financial=(s)=>({balanceRaw:capacity(s)?.balanceRaw??null,reserveFloorRaw:capacity(s)?.reserveFloorRaw??null,
  outstandingRaw:capacity(s)?.outstandingRaw??null,availableRaw:capacity(s)?.advisoryAvailableRaw??null});

export async function rehearseF6({outputDirectory,allowDisposableLocalExecution=false,expectedSource=null}) {
  assert.equal(allowDisposableLocalExecution,true,'F6_EXPLICIT_DISPOSABLE_LOCAL_EXECUTION_REQUIRED');
  const output=privateSessionLocation(outputDirectory),sourceRevision=git('rev-parse','HEAD');
  const initialStatus=git('status','--porcelain');
  if(expectedSource!==null){assert.match(expectedSource,/^[0-9a-f]{40}$/);assert.equal(sourceRevision,expectedSource);assert.equal(initialStatus,'','F6_EXACT_SOURCE_MUST_BE_CLEAN');}
  await mkdir(dirname(output),{recursive:true,mode:0o700});
  await mkdir(output,{mode:0o700});
  const evidence=join(output,'evidence');await mkdir(evidence,{mode:0o700});
  await mkdir(join(evidence,'checkpoints'),{mode:0o700});
  const startedAt=new Date().toISOString(),started=performance.now(),checks=[],commands=[],checkpoints=[],exports=[];
  const record={schemaVersion:'aftercheck.f6-financial-rehearsal.v1',status:'RUNNING',sourceRevision,
    sourceClean:initialStatus==='',sourceStatus:initialStatus.split('\n').filter(Boolean),startedAt,
    mode:'ACTUAL_DISPOSABLE_LOCAL_EVM',strategyClients:'ACTUAL_INDEPENDENT_DETERMINISTIC_PROCESSES',
    executionBoundary:'EXPLICIT_SEPARATE_LOCAL_EXECUTOR_PROCESS',publicRpcRequests:0,publicTradingApiRequests:0,
    paidResourcesCreated:0,checks,commands,checkpoints,exports};
  async function save(name,value){await writeFile(join(evidence,name),json(value));}
  function check(name,actual,expected=true){
    try {assert.deepEqual(actual,expected);checks.push({name,pass:true});}
    catch(error){checks.push({name,pass:false,actual,expected});throw error;}
  }
  let setup,app;
  try{
    setup=await setupTowerSession(join(output,'private-session'));app=await createTowerApp(setup.directory);
    record.sessionId=setup.sessionId;
    async function snapshot(name,expected){
      const state=await app.state();check(name+':no_execution_authority',state.executionAuthorized,false);
      check(name+':no_public_acquisition',state.publicAcquisitionRequests,0);
      if(expected)check(name+':independent_financial_values',financial(state),expected);
      const text=json(state),path='checkpoints/'+name+'.json';await writeFile(join(evidence,path),text);
      checkpoints.push({name,file:path,sha256:sha256(text),laneRevision:state.revision,authoringRevision:state.authoringRevision,
        elapsedSeconds:Number(((performance.now()-started)/1000).toFixed(3)),financial:financial(state)});
      return state;
    }
    let commandNumber=0;
    async function command(kind,fields={}){
      const state=await app.state(),request={kind,idempotencyKey:'f6-'+(++commandNumber)+'-'+kind.toLowerCase(),expectedLaneRevision:state.revision,...fields};
      const begin=performance.now(),response=await app.command(request);
      commands.push({kind,expectedLaneRevision:request.expectedLaneRevision,durationMs:Math.round(performance.now()-begin),response});
      return response;
    }
    const basis={balanceRaw:raw(1000000),reserveFloorRaw:raw(400000),outstandingRaw:'0',availableRaw:raw(600000)};
    let state=await snapshot('01-unactivated');
    check('unactivated_balance_is_observation_not_accepted',state.initialSnapshot.accepted,false);
    check('unactivated_no_manufactured_capacity',capacity(state),null);
    check('fictional_obligations',state.authoring.draft.obligations.map(o=>o.amountRaw),[raw(250000),raw(100000)]);
    check('fictional_buffer',state.authoring.draft.bufferRaw,raw(50000));
    check('draft_reserve',state.authoring.draft.summary.reserveFloorRaw,raw(400000));
    check('supported_fixed_actors',state.authoring.draft.input.enabledAgents,['clock','echo','tide']);
    const reviewed=await command('REVIEW_DRAFT',{expectedAuthoringRevision:state.authoringRevision});
    check('review_does_not_activate',(await app.state()).capital.mandate,null);
    await snapshot('02-reviewed');
    const activated=await command('ACTIVATE_MANDATE',{reviewId:reviewed.result.reviewId});
    check('activation_and_real_snapshot',activated.result.reasonCode,'MANDATE_ACTIVE_SNAPSHOT_ACCEPTED');
    state=await snapshot('03-active',basis);
    check('active_obligation_record',state.authoring.visibleBasis,'ACTIVE_MANDATE');
    const mandateId=state.capital.mandate.id;
    check('registration_actual_owner_command',(await command('REGISTER_OPERATIONS')).result.reasonCode,'OWNER_OPERATIONS_REGISTERED');
    state=await snapshot('04-registered',basis);
    check('three_registered_scoped_operations',state.operations.map(o=>o.actorId),['clock','echo','tide']);
    check('no_proposal_before_quote',state.authoring.summary.proposedDemandRaw,'0');
    const ownerPolicy=clock(state).feedback.references.policyDigest;
    const original=await command('RUN_AGENT',{actorId:'clock',protectionMode:'PROTECTION_GAP'});
    check('genuine_protection_denial',original.result.result.preflight.decision,'DENY');
    check('client_consumes_protection_denial',original.result.result.consumedFeedback.action,'WAIT_FOR_PROTECTED_PROPOSAL');
    check('client_did_not_change_owner_minimum',original.result.result.ownerMinimumChanged,false);
    state=await snapshot('05-protection-denied',basis);
    let comparison=clock(state).feedback.comparison;
    check('exact_independent_quote',comparison.quotedOutput.amountRaw,'398784096490231969549054');
    check('original_owner_floor',comparison.ownerMinimum.amountRaw,raw(396000));
    check('original_encoded_floor',comparison.effectiveEncodedMinimum.amountRaw,raw(388000));
    check('prospective_gap',comparison.protectionGap.amountRaw,raw(8000));
    check('denied_has_no_observed_output',comparison.observedOutput.amountRaw,null);
    const denied=await app.exportPackage('operation','clock');await writeFile(join(evidence,'clock-denied-package.json'),denied.text);
    const fresh=await command('REPREPARE_AGENT',{actorId:'clock'});
    check('fresh_protection_allowed',fresh.result.result.preflight.decision,'ALLOW_ADVISORY');
    check('clock_commitment_admitted',fresh.result.result.decision.decision,'ACCEPTED');
    state=await snapshot('06-clock-committed',{...basis,outstandingRaw:raw(400000),availableRaw:raw(200000)});
    check('owner_policy_preserved',clock(state).feedback.references.policyDigest,ownerPolicy);
    check('fresh_floor_preserves_requirement',clock(state).feedback.comparison.effectiveEncodedMinimum.amountRaw,raw(396000));
    check('both_preparations_preserved',clock(state).history.map(h=>h.feedback.comparison.effectiveEncodedMinimum.amountRaw),[raw(388000),raw(396000)]);
    const echo=await command('RUN_AGENT',{actorId:'echo',protectionMode:'OWNER_FLOOR'});
    check('echo_refused',echo.result.result.decision.decision,'DENIED');
    check('echo_waits_under_same_policy',echo.result.result.consumedFeedback.action,'WAIT_UNCHANGED_OWNER_POLICY');
    check('echo_capacity_at_refusal',echo.result.result.decision.capacityBefore.advisoryAvailableRaw,raw(200000));
    check('echo_shortfall',(BigInt(raw(350000))-BigInt(echo.result.result.decision.capacityBefore.advisoryAvailableRaw)).toString(),raw(150000));
    await snapshot('07-echo-waiting',{...basis,outstandingRaw:raw(400000),availableRaw:raw(200000)});
    const tide=await command('RUN_AGENT',{actorId:'tide',protectionMode:'OWNER_FLOOR'});
    check('tide_admitted',tide.result.result.decision.decision,'ACCEPTED');
    state=await snapshot('08-tide-committed',{...basis,outstandingRaw:raw(600000),availableRaw:'0'});
    record.independentProcessIds=[fresh,echo,tide].map(r=>r.result.result.processId);
    check('three_genuine_distinct_processes',new Set(record.independentProcessIds).size,3);
    check('actual_distinct_proposals',state.authoring.summary.proposedDemandRaw,raw(950000));
    check('counterfactual_remainder',(BigInt(raw(1000000))-BigInt(raw(950000))).toString(),raw(50000));
    check('counterfactual_reserve_shortfall',(BigInt(raw(400000))-BigInt(raw(50000))).toString(),raw(350000));
    check('counterfactual_payment_shortfall',(BigInt(raw(350000))-BigInt(raw(50000))).toString(),raw(300000));
    record.counterfactual={classification:'HYPOTHETICAL_ARITHMETIC_NOT_EXECUTED',assumption:'All three proposed input debits, without replenishment or other financial effects',
      requestedRaw:raw(950000),remainingRaw:raw(50000),reserveShortfallRaw:raw(350000),paymentOnlyShortfallRaw:raw(300000)};
    check('no_execution_before_handoff',clock(state).feedback.reports.outcome.transactionHash,null);
    check('durable_handoff',(await command('HANDOFF',{actorId:'clock'})).result.decision,'ACCEPTED');
    state=await snapshot('09-handoff',{...basis,outstandingRaw:raw(600000),availableRaw:'0'});
    check('handoff_state',clock(state).reservation.state,'HANDOFF_STARTED');
    check('observation_waits_for_separate_executor',(await command('OBSERVE',{actorId:'clock'})).result.reasonCode,'AWAITING_SEPARATE_LOCAL_EXECUTION');
    // Product and agent tools cannot invoke this process. This qualification
    // harness received a distinct explicit command-line execution authorization.
    const executed=await run(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types',
      join(root,'scripts/control-tower/executor.mjs'),'--session',setup.directory,'--agent','clock'],{cwd:root,timeout:45000,maxBuffer:2_000_000});
    const execution=JSON.parse(executed.stdout);await save('separate-executor-result.json',execution);
    check('observed_exact_input_debit',execution.actualInputDebitRaw,raw(400000));
    check('observed_exact_output',execution.actualOutputCreditRaw,'398784096490231969549054');
    check('observe_matching_execution',(await command('OBSERVE',{actorId:'clock'})).result.decision,'ACCEPTED');
    state=await snapshot('10-receipt-held',{...basis,outstandingRaw:raw(600000),availableRaw:'0'});
    check('receipt_retains_commitment',clock(state).reservation.state,'SETTLED_AWAITING_SNAPSHOT');
    const outcome=clock(state).feedback.reports.outcome;
    check('qualified_canonical_outcome',[outcome.binding,outcome.execution,outcome.support,outcome.coverage,outcome.verdict],['MATCH','SUCCEEDED','SUPPORTED','COMPLETE','PASS']);
    const beforeRestart=financial(state);app.close();app=await createTowerApp(setup.directory);
    state=await snapshot('11-restarted-held',beforeRestart);
    check('restart_preserves_mandate',state.capital.mandate.id,mandateId);
    check('restart_preserves_receipt_hold',clock(state).reservation.state,'SETTLED_AWAITING_SNAPSHOT');
    check('qualified_reconciliation',(await command('RECONCILE',{actorId:'clock'})).result.decision,'ACCEPTED');
    state=await snapshot('12-reconciled',{balanceRaw:raw(600000),reserveFloorRaw:raw(400000),outstandingRaw:raw(200000),availableRaw:'0'});
    check('only_clock_settles',state.operations.map(o=>[o.actorId,o.reservation?.state??null]),[['clock','CLOSED_SETTLED'],['echo',null],['tide','HELD_UNHANDED']]);
    check('closure_uses_accepted_snapshot',clock(state).reservation.closedSnapshotId,state.capital.snapshot.id);
    check('remaining_uncommitted_reserve',(BigInt(capacity(state).balanceRaw)-BigInt(capacity(state).outstandingRaw)).toString(),raw(400000));
    check('no_double_debit',capacity(state).balanceRaw,raw(600000));
    for(const kind of ['operation','capital','conformance']){
      const exported=await app.exportPackage(kind,kind==='capital'?null:clock(state).operationId);
      const text=exported.text??json(exported.package),name='current-'+kind+'-package.json';await writeFile(join(evidence,name),text);
      const independent=await run(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission','--allow-fs-read='+root,
        '--allow-fs-read='+evidence,join(root,'scripts/control-tower/replay.mjs'),kind,join(evidence,name)],{cwd:root,timeout:60000,maxBuffer:8_000_000});
      const replayed=JSON.parse(independent.stdout),browserCore=await replayPublicPackage(text);
      check(kind+':independent_replay',replayed.status,'REPRODUCED');
      // The untrusted-input browser core deliberately uses null-prototype maps.
      // CLI transport is JSON: compare every serialized field and array entry at
      // that same public boundary, without treating an internal prototype as data.
      check(kind+':full_shared_browser_core_equality',JSON.parse(JSON.stringify(browserCore)),replayed);
      await writeFile(join(evidence,kind+'-independent-replay.json'),independent.stdout);
      exports.push({kind,file:name,bytes:Buffer.byteLength(text),sha256:sha256(text),replayFile:kind+'-independent-replay.json',replaySha256:sha256(independent.stdout),
        comparison:'FULL_JSON_DATA_EQUALITY_WITH_BROWSER_COMPATIBLE_CORE',isolation:'APPLICATION_NETWORK_GUARDS_AND_NODE_READ_ONLY_PERMISSION_NOT_OS_SECCOMP'});
    }
    record.adverseCase={classification:'SEPARATE_RETAINED_CONTROLLED_EXPERIMENT_NOT_THIS_NEW_TREASURY',file:'web/demo-evidence/evidence/retained-protection-gap.json'};
    const adverseBytes=await readFile(join(root,record.adverseCase.file));record.adverseCase.sha256=sha256(adverseBytes);
    const adverse=await replayPublicPackage(adverseBytes.toString('utf8')),af=adverse.result.feedback;
    check('separate_adverse_identity',af.references.operationId!==clock(state).operationId);
    check('separate_adverse_result',[af.reports.outcome.binding,af.reports.outcome.execution,af.reports.outcome.verdict],['MATCH','SUCCEEDED','VIOLATION']);
    check('separate_adverse_quantities',[af.comparison.quotedOutput.amountRaw,af.comparison.ownerMinimum.amountRaw,af.comparison.effectiveEncodedMinimum.amountRaw,af.comparison.observedOutput.amountRaw],
      ['996997017979937173','996000000000000000','990000000000000000','991059641994297716']);
    await save('separate-retained-adverse-replay.json',adverse);
    record.finalScope='Recorded controlled scenario obligations covered after outstanding Tide commitment; no payroll/supplier payment or future guarantee.';
    record.sourceUnchangedDuringRun=git('rev-parse','HEAD')===sourceRevision&&git('status','--porcelain')===initialStatus;
    if(expectedSource!==null)check('exact_source_unchanged_during_run',record.sourceUnchangedDuringRun);
    record.status='PASS';record.completedAt=new Date().toISOString();record.elapsedSeconds=Number(((performance.now()-started)/1000).toFixed(3));
    record.checkCount=checks.length;await save('f6-financial-rehearsal.json',record);
    return {status:record.status,sourceRevision,sourceClean:record.sourceClean,checks:checks.length,evidenceDirectory:relative(root,evidence),
      elapsedSeconds:record.elapsedSeconds,privateSessionExcludedFromDeliverables:true};
  }catch(error){
    record.status='FAIL';record.completedAt=new Date().toISOString();record.failure=error.message;record.checkCount=checks.length;
    await save('f6-financial-rehearsal.json',record);throw error;
  }finally{app?.close();await setup?.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2);
    if(args[0]!=='--output'||!args[1]||args[2]!=='--allow-disposable-local-execution'||
      !(args.length===3||(args.length===5&&args[3]==='--expected-source')))throw new Error('F6_REHEARSAL_USAGE');
    const result=await rehearseF6({outputDirectory:resolve(args[1]),allowDisposableLocalExecution:true,expectedSource:args[4]??null});
    process.stdout.write(json(result));
  }catch(error){process.stderr.write(error.stack+'\n');process.exitCode=1;}
}
