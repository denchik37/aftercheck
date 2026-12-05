// One local command: real independent clients, atomic commitments, separate
// disposable execution, canonical snapshot incorporation, offline replay.
import assert from 'node:assert/strict';
import {fork,execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {CapitalStore,initializeCapitalStore} from '../src/capital-store.ts';
import {createSharedPolicy,createCapitalSnapshot} from '../src/capital-contracts.ts';
import {getCapitalView} from '../src/capital-engine.ts';
import {operationReferences,projectOperationJournal} from '../src/outcome-lineage.ts';
import {collectLocalCapitalObservation,validateLocalCapitalObservation} from '../src/capital-observer.ts';
import {outcomePackageFiles} from '../src/outcome-package.ts';
import {startCapitalHarness,freezeCapitalOperation,CAPITAL_DEMO_PARAMETERS,CAPITAL_DEMO_UNITS} from './outcome-local-evm/run-capital.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),executeFile=promisify(execFile),now=()=>Math.floor(Date.now()/1000);
const json=value=>JSON.stringify(value,(_k,v)=>typeof v==='bigint'?v.toString():v,2)+'\n';
const save=async(path,value)=>{await mkdir(dirname(path),{recursive:true,mode:0o700});await writeFile(path,json(value),{mode:0o600});};
async function apply(store,token,command,key){
  for(let i=0;i<8;i++){
    const state=store.read(token);
    try {const result=await store.execute(token,{...command,idempotencyKey:key+'-'+i,expectedLaneRevision:state.revision});if(result.reasonCode!=='STALE_LANE_REVISION')return result;}
    catch(error){if(!['CAPITAL_STORAGE_BUSY','CAPITAL_COMMIT_FRESHNESS_EXPIRED'].includes(error.code??error.message))throw error;}
  }throw new Error('CAPITAL_DEMO_RETRY_LIMIT');
}
function child(requestFile,barrier){
  const process_=fork(resolve(root,'scripts/capital-agent.mjs'),['--request',requestFile],{cwd:root,execArgv:['--disable-warning=ExperimentalWarning','--experimental-strip-types'],stdio:['ignore','pipe','pipe','ipc']});
  let stdout='',stderr='',boundedFailure=null;
  const stop=reason=>{boundedFailure=new Error(reason);process_.kill('SIGTERM');};
  const deadline=setTimeout(()=>stop('CAPITAL_DEMO_CHILD_DEADLINE'),90000);
  process_.stdout.on('data',d=>{if(stdout.length+d.length>2_000_000)stop('CAPITAL_DEMO_CHILD_OUTPUT_LIMIT');else stdout+=d;});
  process_.stderr.on('data',d=>{if(stderr.length+d.length>16000)stop('CAPITAL_DEMO_CHILD_ERROR_LIMIT');else stderr+=d;});
  let readyResolve,readyReject;
  const ready=new Promise((resolve_,reject_)=>{readyResolve=resolve_;readyReject=reject_;});
  process_.on('message',message=>{if(message?.type==='PREPARED')readyResolve(message);});
  const done=new Promise((resolve_,reject_)=>{process_.on('error',error=>{clearTimeout(deadline);readyReject(error);reject_(error);});process_.on('exit',code=>{
    clearTimeout(deadline);
    if(code!==0||boundedFailure){const error=boundedFailure??new Error('CAPITAL_DEMO_CHILD_FAILED: '+stderr.slice(0,200));readyReject(error);reject_(error);return;}
    try {const result=JSON.parse(stdout);if(!barrier)readyResolve({processId:process_.pid});resolve_(result);}catch(error){readyReject(error);reject_(error);}
  });});
  // Attach handlers immediately so failure before the parent reaches await does
  // not become an unhandled rejection while another independent client runs.
  ready.catch(()=>{});done.catch(()=>{});
  return {process:process_,ready,done,hold:()=>process_.send({type:'HOLD'})};
}

export async function runCapitalDemonstration(outputInput){
  const output=resolve(outputInput),sourceRevision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  await mkdir(output,{recursive:true,mode:0o700});
  const sourceFiles=['src/capital-contracts.ts','src/capital-engine.ts','src/capital-observer.ts','src/capital-observation.ts','src/capital-store.ts','src/capital-package.ts','scripts/capital-agent.mjs','scripts/capital-demo.mjs','scripts/capital-replay.mjs','scripts/outcome-local-evm/run-capital.mjs','scripts/outcome-local-evm/local-setup-gas.mjs','scripts/outcome-local-evm/capital-read.mjs'];
  const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,createHash('sha256').update(await readFile(resolve(root,f))).digest('hex')])));
  const sourceBefore=await hashes(),results=[];
  await save(resolve(output,'source-before.json'),{sourceRevision,sourceFilesSha256:sourceBefore,startedAt:new Date().toISOString(),
    workingTreeDirty:execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0});
  for(const name of ['tomorrow-is-payday','independent-race-100']){
    const race=name==='independent-race-100',directory=resolve(output,name),evidence=resolve(directory,'evidence');
    await mkdir(evidence,{recursive:true,mode:0o700});
    const treasuryRaw=race?(100n*CAPITAL_DEMO_UNITS).toString():CAPITAL_DEMO_PARAMETERS.treasuryRaw;
    const floorRaw=race?(40n*CAPITAL_DEMO_UNITS).toString():CAPITAL_DEMO_PARAMETERS.reserveRaw;
    const amounts=race?{clock:40n*CAPITAL_DEMO_UNITS,echo:35n*CAPITAL_DEMO_UNITS}:{clock:400000n*CAPITAL_DEMO_UNITS,echo:350000n*CAPITAL_DEMO_UNITS,tide:200000n*CAPITAL_DEMO_UNITS};
    console.log(`${name}: initializing disposable local treasury, 18-decimal plain test tokens.`);
    const harness=await startCapitalHarness(evidence,{treasuryRaw,coordinationDomain:name});let store;
    try{
      const {configuration}=harness,config={schemaVersion:'aftercheck.capital-config.v1',coordinationDomain:name,sourceClass:'LOCAL_EVM',environment:configuration.environment,account:configuration.account,inputAsset:configuration.qualification.tokenIn,maxOutstanding:64};
      const actors=[{actorId:'operator',role:'OPERATOR'},...Object.keys(amounts).map(actorId=>({actorId,role:'AGENT'}))];
      const storeDirectory=resolve(directory,'private-store'),initialized=await initializeCapitalStore(storeDirectory,config,actors);
      store=new CapitalStore(storeDirectory);
      const credentials=Object.fromEntries(initialized.credentials.map(c=>[c.actorId,c])),operator=credentials.operator.token;
      for(const credential of initialized.credentials)await save(resolve(directory,'private-credentials',credential.actorId+'.json'),credential);
      const journals={};
      for(const[agent,amount]of Object.entries(amounts))journals[agent]=await freezeCapitalOperation(configuration,{agentId:agent,operationId:name+'-'+agent,amountInRaw:amount.toString(),minimumOutputRaw:(amount*99n/100n).toString()});
      const first=await projectOperationJournal(journals.clock),references=await operationReferences(first.active.record,configuration.environment);
      const initial=store.read(operator),policy=await createSharedPolicy({schemaVersion:'aftercheck.shared-capital-policy.v1',laneId:initial.lane.laneId,revision:1,
        ownerActorId:'operator',profileRef:references.profile.digest,reserveFloorRaw:floorRaw,maxSnapshotAgeSeconds:300,
        permittedActors:Object.entries(amounts).map(([actorId,amount])=>({actorId,maxDebitRaw:amount.toString(),strategy:actorId.toUpperCase()})),createdAt:now(),finalityRule:'LOCAL_CANONICAL'});
      assert.equal((await apply(store,operator,{kind:'ACTIVATE_POLICY',policy},'activate')).decision,'ACCEPTED');
      const observation=await collectLocalCapitalObservation(harness.rpc,{environment:configuration.environment,account:configuration.account,inputAsset:config.inputAsset});
      const initialFacts=await validateLocalCapitalObservation(observation,config);assert.equal(initialFacts.balanceRaw,treasuryRaw);
      const snapshot=await createCapitalSnapshot({schemaVersion:'aftercheck.capital-snapshot.v1',laneId:initial.lane.laneId,previousSnapshotId:null,observation});
      assert.equal((await apply(store,operator,{kind:'RECONCILE_SNAPSHOT',snapshot,settlementReservationIds:[]},'initial-snapshot')).decision,'ACCEPTED');
      for(const journal of Object.values(journals))assert.equal((await apply(store,operator,{kind:'REGISTER_OPERATION',journal},'register-'+journal.operationId)).decision,'ACCEPTED');
      const stages=[{stage:'INITIAL',view:await getCapitalView(store.read(operator),now())}];
      const requests={};
      for(const[agent,amount]of Object.entries(amounts)){
        const trigger=agent==='clock'?{kind:'DEMO_CLOCK',dueAt:now(),intervalSeconds:86400,amountInRaw:amount.toString()}:
          agent==='echo'?{kind:'DEMO_LEADER_EVENT',eventId:'explicit-local-demo-leader',eventAt:now(),leaderAction:'EXACT_INPUT_BUY',eligible:true,amountInRaw:amount.toString()}:
          {kind:'DEMO_ALLOCATION',currentInputRaw:treasuryRaw,targetInputRaw:(BigInt(treasuryRaw)-amount).toString(),snapshotId:snapshot.id};
        const request={actorId:agent,operationId:journals[agent].operationId,storeDirectory,credentialFile:resolve(directory,'private-credentials',agent+'.json'),harness:configuration,trigger,
          barrier:race,outputFile:resolve(evidence,agent+'-decision.json')};
        requests[agent]=resolve(directory,'private-requests',agent+'.json');await save(requests[agent],request);
      }
      let decisions;
      if(race){
        const clients=[child(requests.clock,true),child(requests.echo,true)],ready=await Promise.all(clients.map(c=>c.ready));
        assert.notEqual(ready[0].processId,ready[1].processId);clients.forEach(c=>c.hold());
        decisions=await Promise.all(clients.map(c=>c.done));
        const winners=decisions.filter(r=>r.decision.decision==='ACCEPTED');assert.equal(winners.length,1);
        const accepted=store.read(operator).reservations.reduce((sum,r)=>sum+BigInt(r.requestedDebitRaw),0n);assert(accepted<=60n*CAPITAL_DEMO_UNITS);
        const expectedRemaining=winners[0].actorId==='clock'?20n:25n;
        assert.equal((await getCapitalView(store.read(operator),now())).capacity.advisoryAvailableRaw,(expectedRemaining*CAPITAL_DEMO_UNITS).toString());
        stages.push({stage:'ACTUAL_INDEPENDENT_PROCESS_RACE',processes:ready,expectedEitherWinner:true,view:await getCapitalView(store.read(operator),now())});
        // The race permits either winner. If Echo won, safely cancel its unused
        // hold and demonstrate the separately ordered required 40-unit closure.
        if(winners[0].actorId==='echo'){
          assert.equal((await apply(store,credentials.echo.token,{kind:'CANCEL_UNUSED',reservationId:winners[0].decision.reservationId},'cancel-unused-race-winner')).decision,'ACCEPTED');
          const current=store.read(operator).operations.find(o=>o.actorId==='clock');
          const retry=await apply(store,credentials.clock.token,{kind:'ASSESS_AND_HOLD',operationId:current.operationId,expectedJournalHead:current.journal.head},'clock-ordered-after-race');
          assert.equal(retry.decision,'ACCEPTED');stages.push({stage:'SEPARATE_ORDERED_CLOCK_40_AFTER_SAFE_UNUSED_CANCELLATION',decision:retry,view:await getCapitalView(store.read(operator),now())});
        }
      }else{
        decisions=[];
        for(const agent of ['clock','echo','tide']){
          const result=await child(requests[agent],false).done;decisions.push(result);
          assert.equal(result.decision.decision,agent==='echo'?'DENIED':'ACCEPTED');
          stages.push({stage:agent.toUpperCase()+'_DECISION',decision:result.decision,view:await getCapitalView(store.read(operator),now())});
          console.log(`${agent}: ${result.decision.decision} / ${result.decision.reasonCode}; advisory available ${result.decision.capacityAfter.advisoryAvailableRaw} raw.`);
        }
        assert.equal(new Set(decisions.map(d=>d.processId)).size,3);
        assert.equal((await getCapitalView(store.read(operator),now())).capacity.advisoryAvailableRaw,'0');
      }
      const beforeHandoff=store.read(operator),clockHold=beforeHandoff.reservations.find(r=>r.actorId==='clock'&&r.state==='HELD_UNHANDED');assert(clockHold);
      const operation=beforeHandoff.operations.find(o=>o.operationId===clockHold.operationId);
      const handoff=await apply(store,credentials.clock.token,{kind:'HANDOFF',reservationId:clockHold.id,expectedJournalHead:operation.journal.head,attemptId:name+'-clock-attempt'},'clock-handoff');
      assert.equal(handoff.decision,'ACCEPTED');
      // Reopen the actual persistent store before contacting the external harness.
      store.close();store=new CapitalStore(storeDirectory);
      const durable=store.read(operator),handed=durable.operations.find(o=>o.operationId===clockHold.operationId);
      assert.equal(durable.reservations.find(r=>r.id===clockHold.id).state,'HANDOFF_STARTED');
      stages.push({stage:'DURABLE_HANDOFF_AFTER_STORE_REOPEN',view:await getCapitalView(durable,now())});
      console.log(`${name}: separate local harness executes Clock only after durable handoff.`);
      const executed=await harness.execute(handed.journal);
      assert.equal((executed.after.output-executed.before.output).toString(),decisions.find(d=>d.actorId==='clock').independent.expectedOutputRaw,
        'Actual output balance increase equals the independent AMM expectation retained by the separate Clock process');
      const observed=await apply(store,operator,{kind:'OBSERVE_OPERATION',journal:executed.journal,reservationId:clockHold.id},'clock-observed');
      assert.equal(observed.decision,'ACCEPTED');
      const beforeSettlement=store.read(operator);assert.equal(beforeSettlement.reservations.find(r=>r.id===clockHold.id).state,'SETTLED_AWAITING_SNAPSHOT');
      stages.push({stage:'SUCCESSFUL_EXECUTION_STILL_HELD',view:await getCapitalView(beforeSettlement,now())});
      const block=executed.record.executionEvidence.block;
      const afterObservation=await collectLocalCapitalObservation(harness.rpc,{environment:configuration.environment,account:configuration.account,inputAsset:config.inputAsset,
        ancestorBlock:{number:initialFacts.block.number,hash:initialFacts.block.hash},terminalBlocks:[{number:BigInt(block.number).toString(),hash:block.hash}]});
      const afterFacts=await validateLocalCapitalObservation(afterObservation,config),expectedBalance=BigInt(treasuryRaw)-amounts.clock;
      assert.equal(afterFacts.balanceRaw,expectedBalance.toString(),'Actual independently read ending treasury balance');
      const afterSnapshot=await createCapitalSnapshot({schemaVersion:'aftercheck.capital-snapshot.v1',laneId:initial.lane.laneId,previousSnapshotId:snapshot.id,observation:afterObservation});
      const settlement=await apply(store,operator,{kind:'RECONCILE_SNAPSHOT',snapshot:afterSnapshot,settlementReservationIds:[clockHold.id]},'incorporate-clock');
      assert.equal(settlement.decision,'ACCEPTED');
      const final=store.read(operator),view=await getCapitalView(final,now());
      assert.equal(final.reservations.find(r=>r.id===clockHold.id).state,'CLOSED_SETTLED');
      assert.equal(view.capacity.balanceRaw,expectedBalance.toString());assert.equal(view.capacity.advisoryAvailableRaw,race?(20n*CAPITAL_DEMO_UNITS).toString():'0');
      if(!race){assert.equal(view.capacity.outstandingRaw,(200000n*CAPITAL_DEMO_UNITS).toString());assert.equal(final.reservations.find(r=>r.actorId==='tide').state,'HELD_UNHANDED');}
      stages.push({stage:'ATOMIC_CANONICAL_SNAPSHOT_INCORPORATION',decision:settlement,view});
      const package_=await store.exportEvidence(operator,{sourceRevision}),packagePath=resolve(evidence,'capital-package.json');await save(packagePath,package_);
      const operationFiles=await outcomePackageFiles(executed.record);
      const operationDirectory=resolve(evidence,'operation-dossier');await mkdir(operationDirectory,{mode:0o700});
      for(const[name_,contents]of Object.entries(operationFiles)){
        if(typeof contents==='string')await writeFile(resolve(operationDirectory,name_),contents,{mode:0o600});
      }
      await save(resolve(evidence,'operator-stages.json'),stages);
      const replay=await executeFile(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission','--allow-fs-read='+root,'--allow-fs-read='+packagePath,resolve(root,'scripts/capital-replay.mjs'),packagePath],{cwd:root,maxBuffer:2_000_000});
      const replayResult=JSON.parse(replay.stdout);assert.equal(replayResult.status,'REPRODUCED');await save(resolve(evidence,'offline-replay.json'),replayResult);
      const operationPackagePath=resolve(operationDirectory,'outcome-package.json');
      const operationReplay=await executeFile(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission','--allow-fs-read='+root,'--allow-fs-read='+operationPackagePath,
        resolve(root,'scripts/capital-replay.mjs'),'--outcome',operationPackagePath],{cwd:root,maxBuffer:2_000_000});
      const operationReplayResult=JSON.parse(operationReplay.stdout);assert.equal(operationReplayResult.status,'REPRODUCED');assert.equal(operationReplayResult.verdict,'PASS');
      await save(resolve(evidence,'operation-offline-replay.json'),operationReplayResult);
      const summary={scenario:name,environment:configuration.environment,asset:config.inputAsset,decimals:18,source:'ACTUAL_DISPOSABLE_LOCAL_EVM',
        independentClientProcesses:decisions.map(d=>({actorId:d.actorId,pid:d.processId,decision:d.decision.decision,reasonCode:d.decision.reasonCode})),
        expected:{initialBalanceRaw:treasuryRaw,reserveFloorRaw:floorRaw,clockDebitRaw:amounts.clock.toString(),finalBalanceRaw:expectedBalance.toString(),finalAvailableRaw:race?(20n*CAPITAL_DEMO_UNITS).toString():'0'},
        actualFinalView:view,settlementTransactionHash:executed.transactionHash,packageDigest:package_.digest,offlineReplay:replayResult.status,operationOfflineReplay:operationReplayResult.status,
        publicRpcRequests:0,publicTradingApiRequests:0,localHarnessReadRequests:harness.readRequests(),executionAuthority:'SEPARATE_DISPOSABLE_HARNESS',
        limitations:['Cooperative advisory commitments, no custody or onchain spending enforcement.','Local canonical observation is not public consensus finality.','Local raw-unit token balances are not USDC, WETH, USD, payroll liabilities, or savings.','Reference strategy triggers are explicit demonstration inputs.']};
      await save(resolve(evidence,'summary.json'),summary);results.push(summary);
      console.log(`${name}: actual settlement and network-guarded separate-process replay passed; balance ${view.capacity.balanceRaw}, outstanding ${view.capacity.outstandingRaw}, available ${view.capacity.advisoryAvailableRaw} raw.`);
    }finally{store?.close();await harness.close();}
  }
  const sourceAfter=await hashes();assert.deepEqual(sourceAfter,sourceBefore,'F3 source unchanged throughout recorded demonstration');
  const source={sourceRevision,sourceFilesSha256:sourceBefore,sourceUnchangedDuringRun:true,workingTreeDirty:execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0};
  await save(resolve(output,'source-manifest.json'),source);await save(resolve(output,'demonstration-summary.json'),{source,results});
  return {output,source,results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    let output;
    if(process.argv.length===2){await mkdir(resolve(root,'output'),{recursive:true,mode:0o700});output=await mkdtemp(resolve(root,'output/capital-'));}
    else if(process.argv.length===4&&process.argv[2]==='--output')output=resolve(process.argv[3]);
    else throw new Error('Usage: node scripts/capital-demo.mjs [--output <fresh directory>]');
    const result=await runCapitalDemonstration(output);console.log('Evidence available at '+result.output);
  }catch(error){console.error(error);process.exitCode=1;}
}
