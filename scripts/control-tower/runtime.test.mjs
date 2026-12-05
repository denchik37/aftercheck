// Actual F4 runtime acceptance. A separate, explicitly authorized local signer
// runs only after an acknowledged durable handoff. No public network acquisition.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile} from 'node:fs/promises';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createSharedPolicy} from '../../src/capital-contracts.ts';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {setupTowerSession} from './setup.mjs';
import {TOWER_AMOUNTS, towerNow, readPrivateJson, writePrivateJson} from './session.mjs';
import {capitalReadClient, localEndpoint} from '../outcome-local-evm/capital-read.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const exec = promisify(execFile), unit = 10n ** 18n;
const json = value => JSON.stringify(value, null, 2) + '\n';

test('local read adapter rejects external endpoints and every execution or mining method before sending a request',async()=>{
  for(const endpoint of ['https://127.0.0.1:8545/','http://localhost:8545/','http://192.0.2.1:8545/',
    'http://user:secret@127.0.0.1:8545/','http://127.0.0.1:8545/private','http://127.0.0.1:8545/?key=x','http://127.0.0.1:8545/#x'])
    assert.throws(()=>localEndpoint(endpoint),/CAPITAL_HARNESS_LOOPBACK_ONLY/);
  const client=capitalReadClient({endpoint:'http://127.0.0.1:1/'});
  try{
    for(const method of ['eth_sendTransaction','eth_sendRawTransaction','eth_sign','personal_sign','evm_mine','anvil_setBalance','eth_estimateGas'])
      await assert.rejects(client.rpc.call(method,[]),/CAPITAL_READ_SCOPE_OR_LIMIT/);
    assert.equal(client.calls(),0,'Disallowed calls never reach even a local endpoint');
  }finally{client.close();}
});

test('real-time local block production makes a genuinely fresh observation possible without an app write', {timeout: 50000}, async () => {
  await mkdir(join(root, 'output'), {recursive: true});
  const output = await mkdtemp(join(root, 'output/tower-block-production-'));
  const setup = await setupTowerSession(join(output, 'private-session'));
  try {
    const runtime = await openTowerRuntime(setup.directory), client = capitalReadClient(runtime.configuration);
    try {
      const before = await client.rpc.call('eth_getBlockByNumber', ['latest', false]);
      const started = Date.now(); let after;
      while (Date.now() - started < 35000) {
        after = await client.rpc.call('eth_getBlockByNumber', ['latest', false]);
        if (BigInt(after.number) > BigInt(before.number)) break;
        await new Promise(done => setTimeout(done, 500));
      }
      assert(BigInt(after.number) > BigInt(before.number));
      assert.deepEqual(after.transactions, []);
      assert(Number(BigInt(after.timestamp)) >= Number(BigInt(before.timestamp)));
      assert(Math.abs(Number(BigInt(after.timestamp)) - towerNow()) < 4);
      assert.equal((await runtime.state()).capitalState.revision, 0, 'Reading newer blocks neither activates a mandate nor mutates the coordinator');
      await writeFile(join(output, 'block-production.json'), json({source: 'ACTUAL_DISPOSABLE_LOCAL_EVM', before, after, localReadCalls: client.calls(), appWrites: 0, publicRpcRequests: 0}));
    } finally {client.close();}
  } finally {await setup.close();}
});

test('CT-04/06/07/08 actual F4 clients retain protection refusal, use fixed owner policy, settle only through canonical snapshot and replay', {timeout: 180000}, async () => {
  await mkdir(join(root, 'output'), {recursive: true});
  const output = await mkdtemp(join(root, 'output/tower-runtime-'));
  const setup = await setupTowerSession(join(output, 'private-session'));
  try {
    let runtime = await openTowerRuntime(join(output, 'private-session'));
    let state = await runtime.state();
    assert.equal(state.view.capacity, null);
    assert.equal(runtime.context.candidateSnapshot.status, 'OBSERVED_NOT_ACCEPTED');
    assert.equal(runtime.context.candidateSnapshot.facts.balanceRaw, (1000000n * unit).toString());
    const frozen = await runtime.getInitialJournals();
    for (const journal of Object.values(frozen)) {
      assert.equal(journal.events[0].kind, 'INTENT_RECORDED');
      assert.equal(journal.snapshots[0].record.quote, null);
    }
    const policy = await createSharedPolicy({schemaVersion: 'aftercheck.shared-capital-policy.v1', laneId: state.capitalState.lane.laneId, revision: 1,
      ownerActorId: 'operator', profileRef: runtime.context.profileRef, reserveFloorRaw: (400000n * unit).toString(), maxSnapshotAgeSeconds: 600,
      permittedActors: Object.entries(TOWER_AMOUNTS).map(([actorId, maxDebitRaw]) => ({actorId, maxDebitRaw, strategy: actorId.toUpperCase()})), createdAt: towerNow(), finalityRule: 'LOCAL_CANONICAL'});
    assert.equal((await runtime.activatePolicy(policy, state.view.revision, 'activate')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal((await runtime.refreshSnapshot(state.view.revision, 'initial-snapshot')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.view.capacity.advisoryAvailableRaw, (600000n * unit).toString());
    assert.equal((await runtime.registerOperations(state.view.revision, 'register')).decision, 'ACCEPTED');
    state = await runtime.state();
    const initialClockPolicy = state.operations.find(o => o.actorId === 'clock').feedback.references.policyDigest;
    const early = await runtime.runAgent('clock', state.view.revision, 'early-wait', {trigger: {kind: 'DEMO_CLOCK', dueAt: towerNow() + 100, intervalSeconds: 86400, amountInRaw: TOWER_AMOUNTS.clock}});
    assert.equal(early.result.status, 'WAITING'); assert.equal(early.result.decision, undefined); assert.equal(early.result.preflight, undefined);
    state = await runtime.state();
    const gap = await runtime.runAgent('clock', state.view.revision, 'clock-gap', {protectionMode: 'PROTECTION_GAP'});
    assert.equal(gap.result.preflight.decision, 'DENY'); assert.equal(gap.result.decision.decision, 'DENIED');
    assert.equal(gap.result.consumedFeedback.action, 'WAIT_FOR_PROTECTED_PROPOSAL');
    assert(gap.result.consumedFeedback.reasonCodes.includes('PROTECTION_GAP'));
    assert.equal(gap.result.ownerMinimumChanged, false);
    state = await runtime.state();
    assert.equal(state.view.capacity.outstandingRaw, '0');
    const gapComparison = state.operations.find(o => o.actorId === 'clock').feedback.comparison;
    assert.equal(gapComparison.favorableQuoteProtectionGap, true);
    assert.equal(gapComparison.ownerMinimum.amountRaw, (396000n * unit).toString());
    assert.equal(gapComparison.effectiveEncodedMinimum.amountRaw, (388000n * unit).toString());
    assert.equal(gapComparison.protectionGap.amountRaw, (8000n * unit).toString());
    assert.equal(gapComparison.observedOutput.amountRaw, null);
    const clock = await runtime.runAgent('clock', state.view.revision, 'clock-protected');
    assert.equal(clock.result.preflight.decision, 'ALLOW_ADVISORY'); assert.equal(clock.result.decision.decision, 'ACCEPTED');
    state = await runtime.state();
    const protectedClock = state.operations.find(o => o.actorId === 'clock');
    assert.equal(protectedClock.feedback.references.policyDigest, initialClockPolicy);
    assert.equal(protectedClock.feedback.references.quoteRevision, 2);
    assert(protectedClock.journal.snapshots.some(s => s.record.quote?.revision === 1));
    assert.equal(state.view.capacity.advisoryAvailableRaw, (200000n * unit).toString());
    const blockedRefresh=await runtime.refreshAgent('clock',state.view.revision,'refresh-held-clock');
    assert.equal(blockedRefresh.status,'WAITING');assert.equal(blockedRefresh.reasonCode,'EXISTING_COMMITMENT_REQUIRES_SEPARATE_RESOLUTION');
    const afterRefresh=await runtime.state();
    assert.equal(afterRefresh.view.revision,state.view.revision);assert.deepEqual(afterRefresh.view.capacity,state.view.capacity);
    assert.equal(afterRefresh.operations.find(o=>o.actorId==='clock').hold.id,protectedClock.hold.id);
    assert.equal(afterRefresh.operations.find(o=>o.actorId==='clock').journalHead,protectedClock.journalHead);
    assert.equal(afterRefresh.agents.find(a=>a.actorId==='clock').latestResult.result.status,'WAITING');
    const echo = await runtime.runAgent('echo', state.view.revision, 'echo');
    assert.equal(echo.result.decision.decision, 'DENIED');
    assert.equal(echo.result.decision.capacityBefore.advisoryAvailableRaw, (200000n * unit).toString());
    assert.equal(echo.result.consumedFeedback.action, 'WAIT_UNCHANGED_OWNER_POLICY');
    state = await runtime.state();
    const tide = await runtime.runAgent('tide', state.view.revision, 'tide');
    assert.equal(tide.result.decision.decision, 'ACCEPTED');
    assert.equal(new Set([clock, echo, tide].map(result => result.result.processId)).size, 3);
    state = await runtime.state();
    assert.equal(state.view.capacity.outstandingRaw, (600000n * unit).toString()); assert.equal(state.view.capacity.advisoryAvailableRaw, '0');
    const historySize = state.events.length;
    await assert.rejects(runtime.runAgent('echo', state.view.revision - 1, 'stale'), /TOWER_STALE_LANE_REVISION/);
    assert.equal((await runtime.state()).events.length, historySize);
    const {id: _policyId, ...payload} = policy;
    const amendment = await runtime.activatePolicy(await createSharedPolicy({...payload, revision: 2}), state.view.revision, 'outstanding-policy');
    assert.equal(amendment.reasonCode, 'OUTSTANDING_HOLDS_BLOCK_POLICY_CHANGE');
    state = await runtime.state();
    assert.equal((await runtime.execute('PAUSE', state.view.revision, 'pause')).decision, 'ACCEPTED');
    state = await runtime.state();
    const paused = await runtime.runAgent('echo', state.view.revision, 'paused-echo');
    assert.equal(paused.status, 'WAITING'); assert.equal(paused.reasonCode, 'LANE_PAUSED');
    assert.equal((await runtime.execute('RESUME', state.view.revision, 'resume')).decision, 'ACCEPTED');
    state = await runtime.state();
    const unauthorizedBeforeHandoff = await exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', join(root, 'scripts/control-tower/executor.mjs'), '--session', setup.directory, '--agent', 'clock'], {cwd: root, timeout: 10000}).catch(error => error);
    assert.notEqual(unauthorizedBeforeHandoff.code, undefined);
    assert.match(unauthorizedBeforeHandoff.stderr, /TOWER_EXECUTOR_REQUIRES_ACTIVE_DURABLE_HANDOFF/);
    assert.equal((await runtime.handoff('clock', state.view.revision, 'clock-handoff')).decision, 'ACCEPTED');
    runtime = await openTowerRuntime(setup.directory);
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'HANDOFF_STARTED');
    assert.equal((await runtime.refreshAgent('clock',state.view.revision,'refresh-handed-clock')).reasonCode,'HANDED_ACTION_IS_FROZEN');
    assert.equal((await runtime.readState()).revision,state.view.revision);
    assert.equal((await runtime.observe('clock', state.view.revision, 'before-external')).reasonCode, 'AWAITING_SEPARATE_LOCAL_EXECUTION');
    const external = await exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', join(root, 'scripts/control-tower/executor.mjs'), '--session', setup.directory, '--agent', 'clock'], {cwd: root, timeout: 30000});
    const executed = JSON.parse(external.stdout);
    assert.equal(executed.actualInputDebitRaw, (400000n * unit).toString());
    assert.equal(executed.actualOutputCreditRaw, clock.result.independent.expectedOutputRaw);
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'HANDOFF_STARTED');
    assert.equal(state.view.capacity.outstandingRaw, (600000n * unit).toString());
    assert.equal((await runtime.observe('clock', state.view.revision, 'observe-clock')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(state.operations.find(o => o.actorId === 'clock').feedback.reports.outcome.verdict, 'PASS');
    assert.equal(state.view.capacity.outstandingRaw, (600000n * unit).toString());
    assert.equal((await runtime.reconcile(state.view.revision, 'close-clock')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.view.capacity.balanceRaw, (600000n * unit).toString());
    assert.equal(state.view.capacity.reserveFloorRaw, (400000n * unit).toString());
    assert.equal(state.view.capacity.outstandingRaw, (200000n * unit).toString());
    assert.equal(state.view.capacity.advisoryAvailableRaw, '0');
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'CLOSED_SETTLED');
    const capital = await runtime.exportCapital(), files = await runtime.exportOperation('clock');
    const evidence = join(output, 'evidence'); await mkdir(evidence);
    await writeFile(join(evidence, 'capital-package.json'), json(capital));
    for (const [name, content] of Object.entries(files)) await writeFile(join(evidence, name), content);
    const replay = async (name, outcome = false) => {
      const {stdout} = await exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--permission', '--allow-fs-read=' + root,
        join(root, 'scripts/capital-replay.mjs'), ...(outcome ? ['--outcome'] : []), join(evidence, name)], {cwd: root, timeout: 30000, maxBuffer: 8_000_000});
      const result = JSON.parse(stdout); assert.equal(result.status, 'REPRODUCED'); return result;
    };
    const capitalReplay = await replay('capital-package.json'), operationReplay = await replay('outcome-package.json', true);
    assert.equal(operationReplay.verdict, 'PASS');
    await writeFile(join(evidence, 'runtime-acceptance.json'), json({status: 'VERIFIED_CONTROLLED', environment: runtime.context.environment,
      actualIndependentProcesses: [clock, echo, tide].map(value => value.result.processId), expectedFinal: {balanceRaw: '600000000000000000000000', reserveFloorRaw: '400000000000000000000000', outstandingRaw: '200000000000000000000000', availableRaw: '0'},
      actualFinalView: state.view, gapComparison, capitalReplay, operationReplay, publicRpcRequests: 0, publicTradingApiRequests: 0}));
    console.log('F4 runtime acceptance evidence: ' + evidence);
  } finally {await setup.close();}
});

test('a genuine pending transaction can be observed again from its original immutable handoff without releasing its commitment', {timeout: 90000}, async () => {
  await mkdir(join(root, 'output'), {recursive: true});
  const output = await mkdtemp(join(root, 'output/tower-pending-'));
  const setup = await setupTowerSession(join(output, 'private-session'));
  let external;
  try {
    const runtime = await openTowerRuntime(setup.directory);
    let state = await runtime.state();
    const policy = await createSharedPolicy({schemaVersion: 'aftercheck.shared-capital-policy.v1', laneId: state.capitalState.lane.laneId, revision: 1,
      ownerActorId: 'operator', profileRef: runtime.context.profileRef, reserveFloorRaw: (400000n * unit).toString(), maxSnapshotAgeSeconds: 600,
      permittedActors: [{actorId: 'clock', maxDebitRaw: TOWER_AMOUNTS.clock, strategy: 'CLOCK'}], createdAt: towerNow(), finalityRule: 'LOCAL_CANONICAL'});
    assert.equal((await runtime.activatePolicy(policy, state.view.revision, 'activate-pending')).decision, 'ACCEPTED');
    assert.equal((await runtime.refreshSnapshot((await runtime.readState()).revision, 'snapshot-pending')).decision, 'ACCEPTED');
    assert.equal((await runtime.registerOperations((await runtime.readState()).revision, 'register-pending')).decision, 'ACCEPTED');
    const prepared = await runtime.runAgent('clock', (await runtime.readState()).revision, 'prepare-pending');
    assert.equal(prepared.result.decision.decision, 'ACCEPTED');
    assert.equal((await runtime.handoff('clock', (await runtime.readState()).revision, 'handoff-pending')).decision, 'ACCEPTED');
    const handoffHead = (await runtime.state()).operations[0].journalHead;
    // Explicit test-only controls of this disposable node. The app and runtime
    // cannot call these RPC methods. No timestamp or captured evidence is edited.
    const miningControl = async (method, params) => {
      assert.equal(new URL(runtime.configuration.endpoint).hostname, '127.0.0.1');
      const response = await fetch(runtime.configuration.endpoint, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})});
      const value = await response.json(); assert.equal(value.error, undefined); return value.result;
    };
    await miningControl('anvil_setIntervalMining', [0]);
    await miningControl('evm_setAutomine', [false]);
    external = exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', join(root, 'scripts/control-tower/executor.mjs'),
      '--session', setup.directory, '--agent', 'clock'], {cwd: root, timeout: 30000});
    external.catch(() => {});
    const referencePath = join(setup.directory, 'external', 'clock-execution.json');
    let reference;
    for (let attempt = 0; attempt < 160; attempt++) {
      try {reference = await readPrivateJson(referencePath); break;} catch (error) {if (error.code !== 'ENOENT') throw error;}
      await new Promise(done => setTimeout(done, 50));
    }
    assert(reference, 'The separate executor must record the submitted transaction before observation');
    assert.equal(reference.journalHead, handoffHead);
    assert.equal((await runtime.observe('clock', (await runtime.readState()).revision, 'observe-pending')).decision, 'ACCEPTED');
    state = await runtime.state();
    const pending = state.operations[0];
    assert.equal(pending.hold.state, 'PENDING');
    assert.equal(pending.feedback.reports.outcome.execution, 'PENDING');
    assert.notEqual(pending.journalHead, handoffHead);
    assert.equal(state.view.capacity.balanceRaw, (1000000n * unit).toString());
    assert.equal(state.view.capacity.outstandingRaw, TOWER_AMOUNTS.clock);
    const registration = pending.journal.snapshots.at(-1).record.registrations[0];
    for (const [field, replacement] of [
      ['journalHead', pending.journalHead], ['actorId', 'echo'], ['attemptId', reference.attemptId + '-changed'],
      ['environment', {...reference.environment, genesisHash: '0x' + '0'.repeat(64)}], ['transactionHash', '0x' + '0'.repeat(64)]
    ]) {
      await writePrivateJson(referencePath, {...reference, [field]: replacement});
      await assert.rejects(runtime.observe('clock', state.view.revision, 'mismatched-' + field), /TOWER_EXECUTION_REFERENCE_MISMATCH/);
      assert.equal((await runtime.readState()).revision, state.view.revision, 'A conflicting reference cannot mutate the journal or release capital');
    }
    await writePrivateJson(referencePath, reference);
    await miningControl('evm_mine', []);
    const execution = JSON.parse((await external).stdout);
    assert.equal(execution.actualInputDebitRaw, TOWER_AMOUNTS.clock);
    assert.equal((await runtime.observe('clock', state.view.revision, 'observe-included')).decision, 'ACCEPTED');
    state = await runtime.state();
    const included = state.operations[0], registrations = included.journal.snapshots.at(-1).record.registrations;
    assert.equal(included.hold.state, 'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(included.feedback.reports.outcome.verdict, 'PASS');
    assert.equal(registrations.length, 1);
    assert.deepEqual(registrations[0], registration, 'Re-observation reuses the exact original registration');
    assert.equal(state.view.capacity.outstandingRaw, TOWER_AMOUNTS.clock);
    assert.equal((await runtime.reconcile(state.view.revision, 'close-pending')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.view.capacity.balanceRaw, (600000n * unit).toString());
    assert.equal(state.view.capacity.outstandingRaw, '0');
    assert.equal(state.view.capacity.advisoryAvailableRaw, (200000n * unit).toString());
    const evidence = join(output, 'evidence'); await mkdir(evidence);
    const capital = await runtime.exportCapital(), files = await runtime.exportOperation('clock');
    await writeFile(join(evidence, 'capital-package.json'), json(capital));
    for (const [name, content] of Object.entries(files)) await writeFile(join(evidence, name), content);
    const replay = JSON.parse((await exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--permission', '--allow-fs-read=' + root,
      join(root, 'scripts/capital-replay.mjs'), join(evidence, 'capital-package.json')], {cwd: root, timeout: 30000, maxBuffer: 8_000_000})).stdout);
    assert.equal(replay.status, 'REPRODUCED');
    await writeFile(join(evidence, 'pending-acceptance.json'), json({status: 'VERIFIED_CONTROLLED', environment: runtime.context.environment,
      handoffHead, pendingJournalHead: pending.journalHead, pendingState: pending.hold.state, includedState: included.hold.state,
      registration, execution, finalView: state.view, replay, publicRpcRequests: 0, publicTradingApiRequests: 0}));
    console.log('F4 pending-observation acceptance evidence: ' + evidence);
  } finally {if (external) await external.catch(() => {}); await setup.close();}
});
