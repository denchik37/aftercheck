// Separate adversarial local scenario. Every rejected mutation is refused before
// signing. Exactly one admitted native-prepared action is actually submitted;
// a deliberate post-send component failure then tests durable recovery.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {newScenario,callTransport,currentArgs,processRun,save,replay,root,sha256} from './harness.mjs';
import {readPrivateJson} from '../control-tower/session.mjs';
import {executeTowerOperation} from '../outcome-local-evm/tower-executor.mjs';
import {localEndpoint} from '../outcome-local-evm/capital-read.mjs';
import {projectOperationJournal} from '../../src/outcome-lineage.ts';
import {captureGatewayPreparation} from '../../integrations/gateway/capture.mjs';
const require=createRequire(new URL('../outcome-local-evm/package.json',import.meta.url));
const {JsonRpcProvider}=require('ethers');
const request=(tool,args={})=>({schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:args});
const nodeArgs=['--disable-warning=ExperimentalWarning','--experimental-strip-types'];

export async function qualifyExecutorBoundaries(output) {
  const evidence=resolve(output);await mkdir(evidence,{recursive:false,mode:0o700});
  const work=await mkdtemp(join(tmpdir(),'aftercheck-native-executor-boundaries-'));
  const s=await newScenario(join(work,'scenario'),'native-executor-boundary');let provider;
  try{
    const session=await readPrivateJson(join(s.setup.directory,'session.json'));
    const state=await s.runtime.readState(),op=state.operations.find(o=>o.actorId==='clock');
    const operation=(await projectOperationJournal(op.journal)).active.record.operation;
    const capture=await captureGatewayPreparation(session.configuration,operation,{slippageBps:50});
    let status=await callTransport('CLI',s.bindings.clock.configFile,request('get_operation_status'));
    const imported=await callTransport('CLI',s.bindings.clock.configFile,request('propose_swap',{
      ...currentArgs(status,'boundary-native-import'),preparation:'NATIVE_GATEWAY_V1',externalPreparation:capture.envelope}));
    assert.equal(imported.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
    status=await callTransport('CLI',s.bindings.clock.configFile,request('get_operation_status'));
    const hold=await callTransport('CLI',s.bindings.clock.configFile,request('assess_and_reserve',currentArgs(status,'boundary-native-hold')));
    assert.equal(hold.data.result.decision,'ACCEPTED');
    let projection=await s.runtime.state();
    assert.equal((await s.runtime.handoff('clock',projection.view.revision,'boundary-handoff')).decision,'ACCEPTED');
    provider=new JsonRpcProvider(localEndpoint(session.configuration.endpoint),31337,{staticNetwork:true,cacheTimeout:-1});
    const nonce=()=>provider.send('eth_getTransactionCount',[session.configuration.account,'latest']);
    const initialNonce=await nonce(),rejected=[];let submittedHash;
    await assert.rejects(executeTowerOperation(s.setup.directory,'clock',{dispatch:async({sendExact,transaction})=>{
      const base={to:transaction.to,data:transaction.data,value:transaction.value,gasLimit:700000n};
      const cases=[
        ['CHANGED_TARGET',{...base,to:session.configuration.qualification.tokenOut}],
        ['CHANGED_CALLDATA',{...base,data:'0xdeadbeef'}],
        ['CHANGED_NATIVE_VALUE',{...base,value:'1'}],
        ['CHANGED_SENDER',{...base,from:'0x0000000000000000000000000000000000000002'}],
        ['CHANGED_CHAIN',{...base,chainId:1}],
        ['ADDITIONAL_AUTHORIZATION',{...base,authorizationList:[]}],
        ['ADDITIONAL_ACCESS_LIST',{...base,accessList:[]}],
        ['EXTRA_COMMAND_PROPERTY',{...base,command:'approve'}],
        ['EXCESSIVE_GAS_LIMIT',{...base,gasLimit:700001n}],
        ['UNSAFE_NONCE',{...base,nonce:9007199254740992n}],
        ['UNSUPPORTED_ENVELOPE_TYPE',{...base,type:4}],
      ];
      for(const [name,mutated] of cases){
        let code;
        await assert.rejects(sendExact(mutated),error=>{code=error.message;return /^TOWER_EXECUTOR_(EXACT_ACTION_REQUIRED|TRANSACTION_ENVELOPE_UNSUPPORTED)$/.test(code);});
        assert.equal(await nonce(),initialNonce,'No rejected request consumed a nonce');
        rejected.push({case:name,reasonCode:code,broadcast:false});
      }
      const sent=await sendExact(base);submittedHash=sent.hash;
      const reference=await readPrivateJson(join(s.setup.directory,'external/clock-execution.json'));
      assert.equal(reference.transactionHash,submittedHash,'Known hash persisted before component completion');
      await assert.rejects(sendExact(base),/TOWER_EXECUTOR_EXACT_ACTION_REQUIRED/);
      rejected.push({case:'SECOND_SEND',reasonCode:'TOWER_EXECUTOR_EXACT_ACTION_REQUIRED',broadcast:false});
      // This is an explicitly injected failure of an execution component after
      // real broadcast, not a reported defect in upstream Gateway confirmation.
      throw new Error('QUALIFICATION_INJECTED_POST_SEND_COMPONENT_FAILURE');
    }}),/QUALIFICATION_INJECTED_POST_SEND_COMPONENT_FAILURE/);
    const knownReference=await readPrivateJson(join(s.setup.directory,'external/clock-execution.json'));
    const started=await readPrivateJson(join(s.setup.directory,'external/clock-submission-started.json'));
    assert.equal(knownReference.transactionHash,submittedHash);assert.equal(started.preparedDigest,knownReference.preparedDigest);
    const tx=await provider.send('eth_getTransactionByHash',[submittedHash]);
    const receipt=await provider.send('eth_getTransactionReceipt',[submittedHash]);
    assert.equal(tx.input,capture.envelope.transaction.data);assert.equal(receipt.status,'0x1');
    const afterSendNonce=await nonce();assert.equal(BigInt(afterSendNonce),BigInt(initialNonce)+1n);
    projection=await s.runtime.state();
    const heldOperation=projection.operations.find(o=>o.actorId==='clock');
    assert.equal(heldOperation.hold.state,'HANDOFF_STARTED');
    assert.equal(projection.view.capacity.outstandingRaw,'400000000000000000000000');
    const heldJournal=await projectOperationJournal(heldOperation.journal);
    assert.equal(heldOperation.hold.preparedRef,heldJournal.active.references.preparedRef);
    assert.equal(knownReference.preparedDigest,heldJournal.active.record.prepared.digest);
    assert.equal(knownReference.attemptId,heldOperation.hold.attemptId);
    const matchedHeldPreparation={operationId:heldOperation.operationId,attemptId:heldOperation.hold.attemptId,
      preparedRef:heldOperation.hold.preparedRef,preparedDigest:knownReference.preparedDigest,
      externalPreparationDigest:capture.envelope.digest};
    // A genuinely fresh executor process reopens the existing files/store. The
    // preceding failure is an injected component exception, not an OS hard kill.
    const recovery=await processRun(process.execPath,[...nodeArgs,join(root,'scripts/control-tower/executor.mjs'),
      '--session',s.setup.directory,'--agent','clock']);
    assert(Number.isSafeInteger(recovery.processId));assert.notEqual(recovery.processId,process.pid);
    const restarted=recovery.value;
    assert.equal(restarted.status,'ALREADY_RECORDED_NO_RESUBMISSION');
    assert.equal(restarted.reference.transactionHash,submittedHash);assert.equal(await nonce(),afterSendNonce);
    assert.equal(restarted.reference.preparedDigest,matchedHeldPreparation.preparedDigest);
    assert.equal(restarted.reference.attemptId,matchedHeldPreparation.attemptId);
    assert.equal((await s.runtime.observe('clock',projection.view.revision,'boundary-observe')).decision,'ACCEPTED');
    projection=await s.runtime.state();
    assert.equal(projection.operations.find(o=>o.actorId==='clock').hold.state,'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(projection.view.capacity.outstandingRaw,'400000000000000000000000');
    assert.equal((await s.runtime.reconcile(projection.view.revision,'boundary-snapshot')).decision,'ACCEPTED');
    projection=await s.runtime.state();
    assert.equal(projection.view.capacity.balanceRaw,'600000000000000000000000');
    assert.equal(projection.view.capacity.outstandingRaw,'0');assert.equal(projection.view.capacity.advisoryAvailableRaw,'200000000000000000000000');
    const pkg=(await callTransport('CLI',s.bindings.clock.configFile,request('get_evidence'))).data.package;
    assert.equal(pkg.outcome.binding,'MATCH');assert.equal(pkg.outcome.verdict,'PASS');
    await save(evidence,'gateway-executor-boundary-outcome-package.json',pkg);
    await save(evidence,'gateway-executor-boundary-capital-package.json',await s.runtime.exportCapital());
    const files=['scripts/outcome-local-evm/tower-executor.mjs','scripts/control-tower/executor.mjs',
      'scripts/open-agents/gateway-executor-boundaries.mjs',
      'integrations/gateway/capture.mjs','integrations/gateway/runtime.mjs','src/gateway-preparation.ts'];
    const source={commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
      tree:execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim(),
      workingTreeDirty:!!execFileSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'}).trim(),
      filesSha256:Object.fromEntries(await Promise.all(files.map(async file=>[file,sha256(await readFile(join(root,file)))])))};
    const summary={schemaVersion:'aftercheck.gateway-executor-boundaries.v1',status:'VERIFIED_CONTROLLED',source,
      scope:'SEPARATE_ADVERSARIAL_EXECUTOR_SCENARIO_WITH_ONE_AUTHORIZED_LOCAL_TRANSACTION',
      environment:session.configuration.environment,capture,rejected,initialNonce,afterSendNonce,
      actualBroadcasts:1,knownReference,submissionMarker:started,transaction:tx,receipt,
      injectedFailure:'QUALIFICATION_INJECTED_POST_SEND_COMPONENT_FAILURE',
      restart:restarted,initialProcessId:process.pid,recoveryProcessId:recovery.processId,
      recoveryMode:'FRESH_EXECUTOR_CLI_PROCESS_AFTER_INJECTED_POST_SEND_COMPONENT_FAILURE',matchedHeldPreparation,
      knownSubmissionNeverRetried:true,holdRetainedThroughFailureAndObservation:true,
      finalCapacity:projection.view.capacity,outcome:pkg.outcome,
      replays:[await replay('operation',join(evidence,'gateway-executor-boundary-outcome-package.json')),
        await replay('capital',join(evidence,'gateway-executor-boundary-capital-package.json'))]};
    await save(evidence,'gateway-executor-boundaries.json',summary);
    return summary;
  }finally{provider?.destroy();await s.setup.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const [flag,output,...extra]=process.argv.slice(2);if(flag!=='--output'||!output||extra.length)throw new Error('GATEWAY_EXECUTOR_BOUNDARIES_USAGE');
    const r=await qualifyExecutorBoundaries(output);process.stdout.write(JSON.stringify({status:r.status,rejected:r.rejected.length,
      actualBroadcasts:r.actualBroadcasts,transactionHash:r.knownReference.transactionHash,restart:r.restart.status})+'\n');
  }catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'GATEWAY_EXECUTOR_BOUNDARIES_FAILED')+'\n');process.exitCode=1;}
}
