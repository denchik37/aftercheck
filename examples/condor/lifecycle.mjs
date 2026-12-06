// Separate local Condor component regression. The shared harness provisions the
// disposable EVM; only the existing explicit executor signs. No model is used.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir,mkdtemp,writeFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {newScenario,processRun,root,callTransport,replay,sha256} from '../../scripts/open-agents/harness.mjs';

export async function qualifyCondorLifecycle({condorRoot,python,outputDirectory}) {
  const output=resolve(outputDirectory),privateDirectory=await mkdtemp(join(tmpdir(),'aftercheck-condor-lifecycle-'));
  await mkdir(output,{mode:0o700});
  const source={aftercheckBaseSha:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    workingTreeDirty:Boolean(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim()),
    harnessSha256:sha256(await readFile(import.meta.filename))};
  const scenario=await newScenario(join(privateDirectory,'scenario'),'condor-lifecycle');
  const first=join(privateDirectory,'initial'),checkpoints=[];
  async function qualify(name,expect,resume=false) {
    const destination=join(privateDirectory,name);
    const args=[join(root,'examples/condor/qualify.py'),'--condor-root',resolve(condorRoot),'--aftercheck-root',root,
      '--node',process.execPath,'--config',scenario.bindings.clock.configFile,'--output',destination,
      '--prefix','condor-lifecycle-clock','--expect',expect,...(resume?['--resume','--resume-from',first]:[])];
    const invocation=await processRun(resolve(python),args,{timeout:360000});
    const evidence=JSON.parse(await readFile(join(destination,'condor-run.json'),'utf8'));
    assert.equal(evidence.cooperation.action,expect);
    assert.equal(evidence.cooperation.journalTickCountBefore,checkpoints.length);
    assert.equal(evidence.cooperation.journalTickCountAfter,checkpoints.length+1);
    if(resume){
      assert.equal(evidence.resume.financialMutationCalls,0);
      assert.equal(evidence.resume.ownerPolicyUnchanged,true);
      assert.equal(evidence.resume.previousJournalSha256,checkpoints.at(-1).journalSha256);
    }
    await copyFile(join(destination,'condor-run.json'),join(output,name+'-condor-run.json'));
    await copyFile(join(destination,'journal.md'),join(output,name+'-journal.md'));
    checkpoints.push({name,action:evidence.cooperation.action,ticksBefore:evidence.cooperation.journalTickCountBefore,
      ticksAfter:evidence.cooperation.journalTickCountAfter,financialMutationCalls:evidence.resume.financialMutationCalls,
      negotiation:evidence.cooperation.capabilityNegotiation,journalSha256:evidence.journalSha256,
      transcriptSha256:sha256(await readFile(join(destination,'condor-run.json'))),
      invocation:{processId:invocation.processId,exitCode:invocation.exitCode,stderrPresent:invocation.stderrPresent}});
    return evidence;
  }
  try {
    const initial=await qualify('initial','AWAIT_SEPARATE_OPERATOR_HANDOFF');
    assert(initial.cooperation.decisions.some(row=>row.action==='REQUEST_FRESH_OWNER_FLOOR_PREPARATION'));
    let state=await scenario.runtime.state();
    assert.equal(state.view.capacity.outstandingRaw,'400000000000000000000000');
    const heldRevision=state.view.revision;
    await qualify('held','WAIT_FOR_OPERATOR_HANDOFF',true);
    assert.equal((await scenario.runtime.state()).view.revision,heldRevision);
    assert.equal((await scenario.runtime.handoff('clock',heldRevision,'condor-lifecycle-handoff')).decision,'ACCEPTED');
    await qualify('handoff','WAIT_FOR_EXECUTION_OBSERVATION',true);
    const execution=(await processRun(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types',
      join(root,'scripts/control-tower/executor.mjs'),'--session',scenario.setup.directory,'--agent','clock'],{timeout:120000})).value;
    assert.equal(execution.actualInputDebitRaw,'400000000000000000000000');
    state=await scenario.runtime.state();
    assert.equal((await scenario.runtime.observe('clock',state.view.revision,'condor-lifecycle-observe')).decision,'ACCEPTED');
    state=await scenario.runtime.state();
    assert.equal(state.view.capacity.outstandingRaw,'400000000000000000000000');
    const observedRevision=state.view.revision;
    await qualify('observed','WAIT_FOR_CANONICAL_SNAPSHOT',true);
    assert.equal((await scenario.runtime.state()).view.revision,observedRevision);
    assert.equal((await scenario.runtime.reconcile(observedRevision,'condor-lifecycle-final-snapshot')).decision,'ACCEPTED');
    const closedRevision=(await scenario.runtime.state()).view.revision;
    await qualify('closed','OBSERVED_SETTLEMENT_CLOSED',true);
    assert.equal((await scenario.runtime.state()).view.revision,closedRevision);
    const final=await callTransport('CLI',scenario.bindings.clock.configFile,
      {schemaVersion:'aftercheck.agent-tool-request.v1',tool:'get_evidence',arguments:{}});
    assert.equal(final.data.package.outcome.verdict,'PASS');
    assert.equal(final.data.package.outcome.binding,'MATCH');
    const capital=(await scenario.runtime.state()).view.capacity;
    assert.equal(capital.balanceRaw,'600000000000000000000000');
    assert.equal(capital.reserveFloorRaw,'400000000000000000000000');
    assert.equal(capital.outstandingRaw,'0');
    assert.equal(capital.advisoryAvailableRaw,'200000000000000000000000');
    for(const [name,value] of [['execution.json',execution],['outcome-package.json',final.data.package],
                              ['capital-package.json',await scenario.runtime.exportCapital()]])
      await writeFile(join(output,name),JSON.stringify(value,null,2)+'\n',{mode:0o600});
    const replays=[await replay('operation',join(output,'outcome-package.json')),await replay('capital',join(output,'capital-package.json'))];
    const result={schemaVersion:'aftercheck.condor-lifecycle-qualification.v1',status:'VERIFIED_CONTROLLED',
      classification:'SEPARATE_LOCAL_PATH_A_CONDOR_LIFECYCLE_REGRESSION',source,checkpoints,
      nativeGatewayPreparationExercised:false,modelInvocation:false,fullAgentTickQualified:false,
      receiptAloneRetainedHold:true,resumesCreatedNoFinancialMutation:true,nativeJournalSurvivedProcessRestart:true,
      finalOutcome:{verdict:final.data.package.outcome.verdict,binding:final.data.package.outcome.binding,
                    transactionHash:execution.reference.transactionHash},finalCapital:capital,replays};
    await writeFile(join(output,'condor-lifecycle.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
    return result;
  }catch(error){
    await writeFile(join(output,'failure.json'),JSON.stringify({status:'FAILED',source,
      reasonCode:/^[A-Z_]{1,96}$/.test(error.message??'')?error.message:'CONDOR_LIFECYCLE_FAILED',
      checkpointsCompleted:checkpoints.map(row=>row.name)},null,2)+'\n',{mode:0o600});
    throw error;
  }finally{await scenario.setup.close();}
}

if(import.meta.url===new URL(process.argv[1]??'', 'file:').href){
  const args=process.argv.slice(2), options={};
  for(let i=0;i<args.length;i+=2){
    if(!['--condor-root','--python','--output'].includes(args[i])||!args[i+1]||options[args[i]])throw new Error('CONDOR_LIFECYCLE_ARGUMENTS');
    options[args[i]]=args[i+1];
  }
  if(Object.keys(options).length!==3)throw new Error('CONDOR_LIFECYCLE_ARGUMENTS');
  const result=await qualifyCondorLifecycle({condorRoot:options['--condor-root'],python:options['--python'],outputDirectory:options['--output']});
  console.log(JSON.stringify({status:result.status,checkpoints:result.checkpoints.length,modelInvocation:false}));
}
