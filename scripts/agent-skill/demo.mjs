// Explicit disposable operator harness. Agent decisions go through independent
// CLI processes; signing remains in the existing separate local executor.
import assert from 'node:assert/strict';
import {execFile, execFileSync, fork} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir, mkdtemp, writeFile, readFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {setupTowerSession} from '../control-tower/setup.mjs';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {createSharedPolicy, countsAgainstCapacity} from '../../src/capital-contracts.ts';
import {TOWER_AMOUNTS, towerNow, writePrivateJson} from '../control-tower/session.mjs';
import {bindTowerAgent} from './bind.mjs';
import {invokeAgentTool} from './consumer.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const exec = promisify(execFile), unit = 10n ** 18n;
const nodeArgs = ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'];
const json = value => JSON.stringify(value, null, 2) + '\n';
const digest = value => '0x' + createHash('sha256').update(typeof value === 'string' ? value : json(value)).digest('hex');

async function save(directory, name, value) {await writeFile(join(directory, name), json(value), {mode: 0o600});}

export async function activateDemo(runtime, prefix = 'skill-demo') {
  let state = await runtime.state();
  const policy = await createSharedPolicy({schemaVersion: 'aftercheck.shared-capital-policy.v1', laneId: state.view.laneId,
    revision: 1, ownerActorId: 'operator', profileRef: runtime.context.profileRef, reserveFloorRaw: '400000000000000000000000',
    maxSnapshotAgeSeconds: 600, permittedActors: Object.entries(TOWER_AMOUNTS).map(([actorId, maxDebitRaw]) => ({actorId, maxDebitRaw, strategy: actorId.toUpperCase()})),
    createdAt: towerNow(), finalityRule: 'LOCAL_CANONICAL'});
  assert.equal((await runtime.activatePolicy(policy, state.view.revision, prefix + '-activate')).decision, 'ACCEPTED');
  assert.equal((await runtime.refreshSnapshot((await runtime.readState()).revision, prefix + '-snapshot')).decision, 'ACCEPTED');
  assert.equal((await runtime.registerOperations((await runtime.readState()).revision, prefix + '-register')).decision, 'ACCEPTED');
  state = await runtime.state();
  assert.equal(state.view.capacity.advisoryAvailableRaw, '600000000000000000000000');
  return state;
}

async function consumerProcess(configFile, mode, prefix) {
  const result = await exec(process.execPath, [...nodeArgs, join(root, 'scripts/agent-skill/consumer.mjs'),
    '--config', configFile, '--mode', mode, '--prefix', prefix], {cwd: root, timeout: 120000, maxBuffer: 8_000_000});
  return JSON.parse(result.stdout);
}

async function replayFile(kind, path) {
  // The existing replay guard disables common networking entry points. Node's
  // permission model additionally restricts filesystem/child-process access; it
  // is not a network namespace or a hostile-code security boundary.
  const result = await exec(process.execPath, [...nodeArgs, '--permission', '--allow-fs-read=' + root,
    '--allow-fs-read=' + dirname(path), join(root, 'scripts/control-tower/replay.mjs'), kind, path],
  {cwd: root, timeout: 60000, maxBuffer: 8_000_000});
  const replay = JSON.parse(result.stdout);
  assert.equal(replay.status, 'REPRODUCED');
  return {status: replay.status, kind, networking: 'COMMON_NETWORK_ENTRYPOINTS_DISABLED_BY_REPLAY_GUARD',
    processPermissions: 'NODE_PERMISSION_MODEL_FILESYSTEM_READ_ONLY_NO_CHILDREN', exitCode: 0,
    historicalOnly: replay.historicalOnly, executionAuthorized: replay.executionAuthorized,
    ...(kind === 'operation' ? {preflightDecision: replay.result.preflight.decision, outcomeVerdict: replay.result.outcome.verdict,
      outcomeBinding: replay.result.outcome.binding, feedbackDigest: replay.result.feedback.digest} : {}),
    inputSha256: digest(await readFile(path, 'utf8'))};
}

function barrierProcess(script, args) {
  const child = fork(join(root, script), args, {cwd: root, execArgv: nodeArgs, stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
  let stdout = '', stderr = '', readyResolve, readyReject, completedResolve, completedReject, ready = false;
  const prepared = new Promise((resolve_, reject) => {readyResolve = resolve_; readyReject = reject;});
  const completed = new Promise((resolve_, reject) => {completedResolve = resolve_; completedReject = reject;});
  // A failure can precede awaiting the second promise; retain it without an
  // unhandled rejection while the shared barrier is being established.
  prepared.catch(() => {}); completed.catch(() => {});
  const timer = setTimeout(() => child.kill('SIGTERM'), 120000);
  child.stdout.on('data', chunk => {stdout += chunk; if (Buffer.byteLength(stdout) > 8_000_000) child.kill('SIGTERM');});
  child.stderr.on('data', chunk => {stderr += chunk; if (stderr.length > 2000) child.kill('SIGTERM');});
  child.on('message', message => {if (message?.type === 'PREPARED' && !ready) {ready = true; readyResolve(message);}});
  child.once('error', () => {const e = new Error('AGENT_RACE_PROCESS_FAILED'); readyReject(e); completedReject(e);});
  child.once('close', (code, signal) => {
    clearTimeout(timer);
    if (code !== 0 || signal || !ready) {
      const e = new Error(/^[A-Z][A-Z0-9_]+\s*$/.test(stderr) ? stderr.trim() : 'AGENT_RACE_PROCESS_FAILED');
      readyReject(e); completedReject(e); return;
    }
    try {completedResolve({value: JSON.parse(stdout), completedAtMs: Date.now(), exitCode: code});}
    catch {completedReject(new Error('AGENT_RACE_INVALID_RESPONSE'));}
  });
  return {child, prepared, completed};
}

async function raceDemo(directory) {
  const privateDirectory = join(directory, 'private-race');
  const setup = await setupTowerSession(privateDirectory), children = [];
  try {
    let runtime = await openTowerRuntime(privateDirectory);
    await activateDemo(runtime, 'race');
    const binding = await bindTowerAgent({sessionDirectory: privateDirectory, actorId: 'clock'});
    const participants = [];
    // Preparation is sequential solely to put each exact action behind the
    // reservation barrier. The capital requests below are released together.
    for (const actorId of ['echo', 'tide']) {
      const state = await runtime.state(), op = state.operations.find(o => o.actorId === actorId);
      const trigger = actorId === 'echo' ? {kind: 'DEMO_LEADER_EVENT', eventId: 'explicit-race-leader', eventAt: towerNow(),
        leaderAction: 'EXACT_INPUT_BUY', eligible: true, amountInRaw: TOWER_AMOUNTS.echo} :
        {kind: 'DEMO_ALLOCATION', currentInputRaw: TOWER_AMOUNTS.tide, targetInputRaw: '0'};
      const requestFile = join(privateDirectory, 'runs', 'request-race-' + actorId + '.json');
      await writePrivateJson(requestFile, {actorId, operationId: op.operationId, credentialFile: join(privateDirectory, 'credentials', actorId + '.json'),
        storeDirectory: join(privateDirectory, 'private-store'), harness: runtime.configuration, trigger, barrier: true,
        requestId: 'actual-race-' + actorId, protectionMode: 'OWNER_FLOOR'}, {exclusive: true});
      const process = barrierProcess('scripts/capital-agent.mjs', ['--request', requestFile]); children.push(process);
      participants.push({...await process.prepared, transport: 'EXISTING_REFERENCE_CLIENT'});
    }
    const skill = barrierProcess('scripts/agent-skill/consumer.mjs', ['--config', binding.configFile, '--mode', 'workflow', '--prefix', 'actual-race-clock', '--barrier']);
    children.push(skill); participants.push({...await skill.prepared, transport: 'AGENT_TOOL_CLI'});
    const before = await runtime.state(); assert.equal(before.view.capacity.outstandingRaw, '0');
    const releasedAtMs = Date.now();
    for (const participant of children) participant.child.send({type: 'HOLD'});
    const finished = await Promise.all(children.map(p => p.completed));
    const state = await runtime.state();
    const events = state.events.filter(e => e.command.kind === 'ASSESS_AND_HOLD');
    const outstanding = state.capitalState.reservations.filter(r => countsAgainstCapacity(r.state));
    const heldRaw = outstanding.reduce((n, r) => n + BigInt(r.requestedDebitRaw), 0n);
    assert(heldRaw <= 600000n * unit);
    assert.equal(state.view.capacity.outstandingRaw, heldRaw.toString());
    assert.equal(new Set(outstanding.map(r => r.operationId)).size, outstanding.length);
    assert.equal(new Set(participants.map(p => p.processId)).size, 3);
    const requested = state.capitalState.operations.map(o => ({operationId: o.operationId, actorId: o.actorId,
      amountInRaw: o.journal.snapshots[0].record.operation.intent.amountInRaw}));
    assert.equal(requested.reduce((n, r) => n + BigInt(r.amountInRaw), 0n), 950000n * unit);
    // Open new runtime/SQLite handles after every client has exited. No capital
    // commitment disappears just because the external runtime changed process.
    runtime = await openTowerRuntime(privateDirectory);
    const restarted = await runtime.state();
    assert.deepEqual(restarted.view.capacity, state.view.capacity);
    assert.deepEqual(restarted.capitalState.reservations, state.capitalState.reservations);
    const skillRun = finished[2].value;
    assert.equal(skillRun.runtime, 'DETERMINISTIC_STANDALONE_CONSUMER');
    assert.equal(skillRun.transcript[0].response.laneId, state.view.laneId);
    const packageFile = join(directory, 'race-capital-package.json');
    await save(directory, 'race-capital-package.json', await runtime.exportCapital());
    const replay = await replayFile('capital', packageFile);
    const report = {schemaVersion: 'aftercheck.agent-skill-race.v1', source: 'SEPARATE_ACTUAL_DISPOSABLE_LOCAL_EVM',
      laneId: state.view.laneId, environment: state.context.environment, participants, releasedAtMs,
      processCompletion: finished.map((r, i) => ({processId: participants[i].processId, completedAtMs: r.completedAtMs, exitCode: r.exitCode})),
      distinctProposals: requested, aggregateDemandRaw: '950000000000000000000000', availableCapacityRaw: '600000000000000000000000',
      actualReservationEvents: events.map(e => ({sequence: e.sequence, actorId: e.context.actorId, command: e.command.kind,
        operationId: e.command.operationId, result: e.result})),
      skillConsumer: skillRun, existingClients: finished.slice(0, 2).map(r => r.value), acceptedReservations: outstanding,
      capacity: state.view.capacity, restartPreserved: true, replay, executionAuthorized: false, publicRpcRequests: 0, publicTradingApiRequests: 0};
    await save(directory, 'race.json', report);
    return {laneId: report.laneId, aggregateDemandRaw: report.aggregateDemandRaw, acceptedRaw: heldRaw.toString(),
      acceptedActors: outstanding.map(r => r.actorId), processIds: participants.map(p => p.processId),
      actualReservationEvents: report.actualReservationEvents, restartPreserved: true, replay};
  } finally {
    for (const p of children) if (p.child.exitCode === null) p.child.kill('SIGTERM');
    await setup.close();
  }
}

export async function runAgentSkillDemo({outputDirectory, includeRace = true} = {}) {
  await mkdir(join(root, 'output'), {recursive: true});
  const output = outputDirectory ? resolve(outputDirectory) : await mkdtemp(join(root, 'output/agent-skill-'));
  if (outputDirectory) await mkdir(output, {recursive: false, mode: 0o700});
  const publicEvidence = join(output, 'evidence'); await mkdir(publicEvidence, {mode: 0o700});
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
  const sourceDirty = execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim().length > 0;
  const startedAt = towerNow(), setup = await setupTowerSession(join(output, 'private-session'));
  let summary;
  try {
    let runtime = await openTowerRuntime(setup.directory);
    await activateDemo(runtime);
    const binding = await bindTowerAgent({sessionDirectory: setup.directory, actorId: 'clock', defaultPreparationMode: 'GAP'});
    const client = await consumerProcess(binding.configFile, 'workflow', 'clock-skill-demo');
    assert.equal(client.status, 'COMMITTED'); assert.equal(client.ownerMinimumChanged, false);
    assert.equal(client.gapEvidence.preflight.decision, 'DENY'); assert.equal(client.gapEvidence.outcome.verdict, 'UNKNOWN');
    assert.equal(client.gapReservation.data.result.decision, 'DENIED');
    const gap = client.actions.find(a => a.reasonCode === 'PROTECTION_GAP');
    assert.equal(gap.ownerMinimumRaw, '396000000000000000000000');
    assert.equal(gap.encodedMinimumRaw, '388000000000000000000000');
    assert.equal(gap.protectionGapRaw, '8000000000000000000000');
    assert.equal(client.prepared.data.feedback.references.policyDigest, client.policyDigest);
    assert.equal(client.prepared.data.feedback.comparison.effectiveEncodedMinimum.amountRaw, gap.ownerMinimumRaw);
    const gapComparison = client.gapReservation.data.feedback.comparison;
    assert.equal(gapComparison.favorableQuoteProtectionGap, true);
    assert.equal(gapComparison.quotedOutput.status, 'ESTABLISHED');
    assert(BigInt(gapComparison.quotedOutput.amountRaw) >= BigInt(gap.ownerMinimumRaw));
    await save(publicEvidence, 'consumer.json', client);
    await save(publicEvidence, 'gap-outcome-package.json', client.gapEvidence);
    let state = await runtime.state();
    const echo = await runtime.runAgent('echo', state.view.revision, 'skill-demo-echo');
    assert.equal(echo.result.decision.decision, 'DENIED'); assert.equal(echo.result.decision.reasonCode, 'INSUFFICIENT_CAPITAL');
    state = await runtime.state();
    const tide = await runtime.runAgent('tide', state.view.revision, 'skill-demo-tide');
    assert.equal(tide.result.decision.decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.view.capacity.outstandingRaw, '600000000000000000000000');
    const uniqueDemand = state.capitalState.operations.reduce((n, o) => n + BigInt(o.journal.snapshots[0].record.operation.intent.amountInRaw), 0n);
    assert.equal(uniqueDemand, 950000n * unit);
    await save(publicEvidence, 'existing-clients.json', {echo, tide});
    const duplicate = await invokeAgentTool(binding.configFile, client.reservationRequest);
    assert.equal(duplicate.response.status, 'HISTORICAL_ONLY');
    assert.equal((await runtime.state()).view.capacity.outstandingRaw, '600000000000000000000000');
    await save(publicEvidence, 'duplicate-after-client-restart.json', duplicate);
    assert.equal((await runtime.handoff('clock', state.view.revision, 'skill-demo-handoff')).decision, 'ACCEPTED');
    runtime = await openTowerRuntime(setup.directory);
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'HANDOFF_STARTED');
    const execution = JSON.parse((await exec(process.execPath, [...nodeArgs, join(root, 'scripts/control-tower/executor.mjs'),
      '--session', setup.directory, '--agent', 'clock'], {cwd: root, timeout: 60000, maxBuffer: 2_000_000})).stdout);
    assert.equal(execution.actualInputDebitRaw, '400000000000000000000000');
    assert.equal(execution.actualOutputCreditRaw, client.prepared.data.independent.expectedOutputRaw);
    state = await runtime.state();
    assert.equal(state.view.capacity.outstandingRaw, '600000000000000000000000', 'A receipt alone never releases a reservation');
    assert.equal((await runtime.observe('clock', state.view.revision, 'skill-demo-observe')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(state.view.capacity.outstandingRaw, '600000000000000000000000');
    assert.equal((await runtime.reconcile(state.view.revision, 'skill-demo-reconcile')).decision, 'ACCEPTED');
    state = await runtime.state();
    assert.equal(state.operations.find(o => o.actorId === 'clock').hold.state, 'CLOSED_SETTLED');
    assert.equal(state.view.capacity.balanceRaw, '600000000000000000000000');
    assert.equal(state.view.capacity.outstandingRaw, '200000000000000000000000');
    assert.equal(state.view.capacity.advisoryAvailableRaw, '0');
    // An entirely new consumer process retrieves the actual post-execution record.
    const inspector = await consumerProcess(binding.configFile, 'inspect', 'clock-skill-inspect');
    assert.equal(inspector.status, 'INSPECTED'); assert.notEqual(inspector.processId, client.processId);
    assert.equal(inspector.evidence.outcome.verdict, 'PASS');
    assert.equal(inspector.evidence.outcome.binding, 'MATCH');
    state = await runtime.state();
    const integration = state.agents.find(a => a.actorId === 'clock').integration;
    assert.equal(integration.type, 'LOCAL_JSON_CLI');
    assert.equal(integration.source, 'ACTUAL_ADAPTER_INVOCATIONS');
    assert(integration.invocationCount >= client.transcript.length + inspector.transcript.length);
    const invokedProcessIds = new Set([...client.transcript, ...inspector.transcript, duplicate].map(row => row.processId));
    assert(state.toolActivity.every(event => event.source === 'ACTUAL_LOCAL_ADAPTER_INVOCATION' && invokedProcessIds.has(event.processId)));
    assert.equal(state.agents.find(a => a.actorId === 'echo').integration, null);
    await save(publicEvidence, 'inspector.json', inspector);
    await save(publicEvidence, 'execution.json', execution);
    await save(publicEvidence, 'outcome-package.json', inspector.evidence);
    await save(publicEvidence, 'capital-package.json', await runtime.exportCapital());
    // This is a safe retained public-data projection, never a live session file.
    await save(publicEvidence, 'operator-state.json', state);
    const replays = {
      gap: await replayFile('operation', join(publicEvidence, 'gap-outcome-package.json')),
      outcome: await replayFile('operation', join(publicEvidence, 'outcome-package.json')),
      capital: await replayFile('capital', join(publicEvidence, 'capital-package.json'))};
    assert.equal(replays.gap.preflightDecision, 'DENY'); assert.equal(replays.gap.outcomeVerdict, 'UNKNOWN');
    assert.equal(replays.outcome.outcomeVerdict, 'PASS');
    await save(publicEvidence, 'replays.json', replays);
    summary = {schemaVersion: 'aftercheck.agent-skill-acceptance.v1', status: 'VERIFIED_CONTROLLED', sourceRevision, sourceDirty,
      startedAt, runtime: {node: process.version, platform: process.platform, architecture: process.arch, consumer: 'DETERMINISTIC_STANDALONE_CONSUMER'},
      environment: state.context.environment, laneId: state.view.laneId, ownerPolicyDigest: client.policyDigest,
      gap: {...gap, quotedOutputRaw: client.gapReservation.data.feedback.comparison.quotedOutput.amountRaw,
        denialReason: client.gapReservation.data.result.reasonCode, observedLossEstablished: false},
      distinctProposalDemandRaw: uniqueDemand.toString(), availableCapacityRaw: '600000000000000000000000',
      reservationResults: [client.reservation.data.result, echo.result.decision, tide.result.decision],
      execution: {transactionHash: execution.reference.transactionHash, actualInputDebitRaw: execution.actualInputDebitRaw, actualOutputCreditRaw: execution.actualOutputCreditRaw,
        preparedDigest: inspector.evidence.record.prepared.digest, outcomeBinding: inspector.evidence.outcome.binding, verdict: inspector.evidence.outcome.verdict},
      actualFinalCapacity: state.view.capacity, reservations: state.capitalState.reservations.map(r => ({actorId: r.actorId, state: r.state, requestedDebitRaw: r.requestedDebitRaw})),
      consumerProcessId: client.processId, inspectorProcessId: inspector.processId, existingProcessIds: [echo.result.processId, tide.result.processId],
      historicalRetry: duplicate.response.status, replays, publicRpcRequests: 0, publicTradingApiRequests: 0,
      operatorIntegration: {type: integration.type, invocationCount: integration.invocationCount,
        source: integration.source, latestTool: integration.latestTool.tool},
      externalLlmRuntimeQualified: false, executionAuthorizedBySkill: false};
  } finally {await setup.close();}
  if (includeRace) {
    // Keep this separate instance and its timeline distinct from the lifecycle.
    const raceDirectory = join(output, 'race'); await mkdir(raceDirectory, {mode: 0o700});
    summary.race = await raceDemo(raceDirectory);
  }
  summary.completedAt = towerNow();
  await save(publicEvidence, 'acceptance.json', summary);
  return {outputDirectory: output, evidenceDirectory: publicEvidence, summary};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && !(args.length === 2 && args[0] === '--output')) throw new Error('AGENT_SKILL_DEMO_USAGE');
    const result = await runAgentSkillDemo({outputDirectory: args[1]});
    process.stdout.write(json({status: result.summary.status, sourceRevision: result.summary.sourceRevision,
      sourceDirty: result.summary.sourceDirty, evidenceDirectory: result.evidenceDirectory, finalCapacity: result.summary.actualFinalCapacity,
      race: result.summary.race, note: 'Actual disposable local EVM. Deterministic consumer; no external LLM integration claim.'}));
  } catch (error) {
    process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(error?.message) ? error.message : 'AGENT_SKILL_DEMO_FAILED') + '\n');
    process.exitCode = 1;
    if (process.env.AFTERCHECK_TEST_DIAGNOSTICS === '1') console.error(error);
  }
}
