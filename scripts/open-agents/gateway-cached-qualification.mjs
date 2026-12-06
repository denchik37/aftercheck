// Explicit local execution qualification. This operator harness is never a tool
// transport. Financial import/admission remain separate canonical CLI processes.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {newScenario,callTransport,currentArgs,save,replay,root,sha256} from './harness.mjs';
import {executeNativeGatewayCachedAction} from '../../integrations/gateway/cached-executor.mjs';

const request=(tool,args={})=>({schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:args});
const units=10n**18n;
export async function qualifyNativeCachedExecution(output) {
  const evidence=resolve(output);await mkdir(evidence,{recursive:false,mode:0o700});
  const work=await mkdtemp(join(tmpdir(),'aftercheck-native-gateway-executor-'));
  const s=await newScenario(join(work,'scenario'),'native-cached-gateway');
  const files=['integrations/gateway/capture.mjs','integrations/gateway/runtime.mjs',
    'integrations/gateway/cached-executor.mjs','integrations/gateway/execution-runtime.mjs',
    'integrations/gateway/source.json','integrations/gateway/package.json','integrations/gateway/package-lock.json',
    'scripts/outcome-local-evm/tower-executor.mjs','scripts/open-agents/gateway-cached-qualification.mjs',
    'src/gateway-preparation.ts','src/agent-tools/runtime.mjs','scripts/outcome-local-evm/gateway-import.mjs'];
  const source={commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    tree:execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim(),
    workingTreeDirty:!!execFileSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'}).trim(),
    filesSha256:Object.fromEntries(await Promise.all(files.map(async file=>[file,sha256(await readFile(join(root,file)))])))};
  await save(evidence,'gateway-cached-source.json',source);
  const events=[];
  try {
    const native=await executeNativeGatewayCachedAction(s.setup.directory,'clock',{slippageBps:50,onPrepared:async capture=>{
      events.push({step:'NATIVE_PREPARATION_CAPTURED',digest:capture.envelope.digest});
      let state=await s.runtime.state();assert.equal(state.view.capacity.outstandingRaw,'0');
      let status=await callTransport('CLI',s.bindings.clock.configFile,request('get_operation_status'));
      const imported=await callTransport('MCP',s.bindings.clock.configFile,request('propose_swap',{
        ...currentArgs(status,'native-cache-import'),preparation:'NATIVE_GATEWAY_V1',externalPreparation:capture.envelope}));
      assert.equal(imported.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
      events.push({step:'IMPORTED_AND_INDEPENDENTLY_ASSESSED',preparedRef:imported.data.feedback.references.preparedDigest??null});
      status=await callTransport('PYTHON',s.bindings.clock.configFile,request('get_operation_status'));
      const held=await callTransport('PYTHON',s.bindings.clock.configFile,request('assess_and_reserve',currentArgs(status,'native-cache-hold')));
      assert.equal(held.data.result.decision,'ACCEPTED');
      assert.equal(held.data.result.requestedDebitRaw,(400000n*units).toString());
      await save(evidence,'gateway-cached-import.json',{imported,held});
      status=await callTransport('TYPESCRIPT',s.bindings.tide.configFile,request('get_operation_status'));
      const tidePrepared=await callTransport('TYPESCRIPT',s.bindings.tide.configFile,request('propose_swap',{
        ...currentArgs(status,'native-cache-tide-prepare'),preparation:'OWNER_FLOOR'}));
      assert.equal(tidePrepared.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
      status=await callTransport('MCP',s.bindings.tide.configFile,request('get_operation_status'));
      const tideHeld=await callTransport('MCP',s.bindings.tide.configFile,request('assess_and_reserve',currentArgs(status,'native-cache-tide-hold')));
      assert.equal(tideHeld.data.result.decision,'ACCEPTED');
      await save(evidence,'gateway-cached-tide.json',{prepared:tidePrepared,held:tideHeld});
      state=await s.runtime.state();assert.equal(state.view.capacity.outstandingRaw,(600000n*units).toString());
      const handoff=await s.runtime.handoff('clock',state.view.revision,'native-cache-handoff');
      assert.equal(handoff.decision,'ACCEPTED');
      events.push({step:'DURABLE_HANDOFF_RECORDED',holdRaw:state.view.capacity.outstandingRaw});
    }});
    await save(evidence,'gateway-cached-execution.json',native);
    assert.equal(native.nativeExecution.actualNativeCachedExecution,true);
    assert.equal(native.nativeExecution.dispatches.length,1);
    assert.equal(native.nativeExecution.dispatches[0].data,native.capture.envelope.transaction.data);
    assert.equal(native.execution.actualInputDebitRaw,(400000n*units).toString());
    assert.equal(native.execution.actualOutputCreditRaw,native.capture.envelope.quote.amountOutRaw);
    events.push({step:'NATIVE_CACHED_EXECUTE_QUOTE_CONFIRMED',transactionHash:native.execution.reference.transactionHash});
    let state=await s.runtime.state();assert.equal(state.view.capacity.outstandingRaw,(600000n*units).toString());
    assert.equal((await s.runtime.observe('clock',state.view.revision,'native-cache-observe')).decision,'ACCEPTED');
    state=await s.runtime.state();
    assert.equal(state.operations.find(o=>o.actorId==='clock').hold.state,'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(state.view.capacity.outstandingRaw,(600000n*units).toString());
    events.push({step:'INDEPENDENT_OBSERVATION_HOLD_RETAINED',outstandingRaw:state.view.capacity.outstandingRaw});
    assert.equal((await s.runtime.reconcile(state.view.revision,'native-cache-reconcile')).decision,'ACCEPTED');
    state=await s.runtime.state();
    assert.equal(state.view.capacity.balanceRaw,(600000n*units).toString());
    assert.equal(state.view.capacity.reserveFloorRaw,(400000n*units).toString());
    assert.equal(state.view.capacity.outstandingRaw,(200000n*units).toString());
    assert.equal(state.view.capacity.advisoryAvailableRaw,'0');
    events.push({step:'CANONICAL_SNAPSHOT_SETTLEMENT',capacity:state.view.capacity});
    const pkg=(await callTransport('CLI',s.bindings.clock.configFile,request('get_evidence'))).data.package;
    assert.equal(pkg.outcome.verdict,'PASS');assert.equal(pkg.outcome.binding,'MATCH');
    assert.equal(pkg.record.prepared.transaction.data,native.capture.envelope.transaction.data);
    await save(evidence,'gateway-cached-outcome-package.json',pkg);
    await save(evidence,'gateway-cached-capital-package.json',await s.runtime.exportCapital());
    const replays=[await replay('operation',join(evidence,'gateway-cached-outcome-package.json')),
      await replay('capital',join(evidence,'gateway-cached-capital-package.json'))];
    const summary={schemaVersion:'aftercheck.gateway-cached-qualification.v1',status:'VERIFIED_CONTROLLED',source,
      scope:'ADAPTED_UPSTREAM_NATIVE_CACHED_EXECUTE_QUOTE',environment:state.context.environment,
      nativePreparedBytesUnchanged:true,cacheRetainedInSameProcess:true,durableHandoffBeforeDispatch:true,
      nativeAllowanceChecksExecuted:true,additionalApprovalsSent:false,reQuoted:false,
      sourcePatch:native.nativeExecution.provenance.patch,nativeHttpGatewayStarted:false,
      externalPreparationDigest:native.capture.envelope.digest,transactionHash:native.execution.reference.transactionHash,
      actualInputDebitRaw:native.execution.actualInputDebitRaw,actualOutputCreditRaw:native.execution.actualOutputCreditRaw,
      outcome:pkg.outcome,finalCapacity:state.view.capacity,otherAgentHoldPreserved:true,receiptAloneRetainedHold:true,
      noDoubleDebit:true,events,replays};
    await save(evidence,'gateway-cached-adoption.json',summary);
    return summary;
  } finally {await s.setup.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {const [flag,output,...extra]=process.argv.slice(2);if(flag!=='--output'||!output||extra.length)throw new Error('GATEWAY_CACHED_QUALIFICATION_USAGE');
    const result=await qualifyNativeCachedExecution(output);
    process.stdout.write(JSON.stringify({status:result.status,scope:result.scope,transactionHash:result.transactionHash,
      outcome:result.outcome.verdict,actualInputDebitRaw:result.actualInputDebitRaw,actualOutputCreditRaw:result.actualOutputCreditRaw})+'\n');
  } catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'GATEWAY_CACHED_QUALIFICATION_FAILED')+'\n');process.exitCode=1;}
}
