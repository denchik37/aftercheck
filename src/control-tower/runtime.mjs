// Application adapter over F1/F3. Only read-only local acquisition and fixed
// reference-client processes are available here. The executor is a separate CLI.
import {fork, execFileSync} from 'node:child_process';
import {readdir, access} from 'node:fs/promises';
import {dirname, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalJson, parseJson} from '../json-codec.ts';
import {CapitalStore} from '../capital-store.ts';
import {capitalStateDigest} from '../capital-package.ts';
import {getCapitalView} from '../capital-engine.ts';
import {createCapitalSnapshot, countsAgainstCapacity} from '../capital-contracts.ts';
import {collectLocalCapitalObservation, validateLocalCapitalObservation} from '../capital-observer.ts';
import {captureOperationRecord, projectOperationJournal} from '../outcome-lineage.ts';
import {registerExecution} from '../outcome-contracts.ts';
import {collectOutcomeEvidence} from '../outcome-collect.ts';
import {operationFeedback} from '../outcome-feedback.ts';
import {outcomePackageFiles} from '../outcome-package.ts';
import {capitalReadClient} from '../../scripts/outcome-local-evm/capital-read.mjs';
import {TOWER_ACTORS, TOWER_AMOUNTS, loadTowerSession, readPrivateJson, writePrivateJson, safeIdentifier, towerActor, towerNow} from '../../scripts/control-tower/session.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const fileExists = async path => {try {await access(path); return true;} catch (error) {if (error.code === 'ENOENT') return false; throw error;}};
function safeReason(error) {return /^[A-Z][A-Z0-9_]{0,100}$/.test(error?.message) ? error.message : 'TOWER_LOCAL_CLIENT_FAILED';}
function runIndependentClient(requestFile) {
  return new Promise((resolve_, reject) => {
    const child = fork(join(root, 'scripts/capital-agent.mjs'), ['--request', requestFile], {cwd: root, execArgv: ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'], stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
    let stdout = '', stderr = '', failure = null;
    const stop = reason => {failure = new Error(reason); child.kill('SIGTERM');};
    const deadline = setTimeout(() => stop('TOWER_CLIENT_DEADLINE'), 90000);
    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
    child.stdout.on('data', data => {if (Buffer.byteLength(stdout) + Buffer.byteLength(data) > 2_000_000) stop('TOWER_CLIENT_OUTPUT_LIMIT'); else stdout += data;});
    child.stderr.on('data', data => {if (Buffer.byteLength(stderr) + Buffer.byteLength(data) > 16000) stop('TOWER_CLIENT_ERROR_LIMIT'); else stderr += data;});
    child.once('error', () => {clearTimeout(deadline); reject(new Error('TOWER_CLIENT_START_FAILED'));});
    child.once('close', code => {
      clearTimeout(deadline);
      if (failure) return reject(failure);
      if (code !== 0) return reject(new Error(/^[A-Z][A-Z0-9_]+\s*$/.test(stderr) ? stderr.trim() : 'TOWER_CLIENT_FAILED'));
      try {resolve_(parseJson(stdout,2_000_000));} catch {reject(new Error('TOWER_CLIENT_INVALID_RESULT'));}
    });
  });
}

export async function openTowerRuntime(directoryInput) {
  const {directory, session, operator, storeDirectory} = await loadTowerSession(directoryInput);
  const configuration = session.configuration, operatorToken = operator.token;
  const withStore = async fn => {const store = new CapitalStore(storeDirectory); try {return await fn(store);} finally {store.close();}};
  const readState = () => withStore(store => store.read(operatorToken));
  const guard = (state, expectedLaneRevision) => {
    if (!Number.isSafeInteger(expectedLaneRevision) || expectedLaneRevision < 0 || state.revision !== expectedLaneRevision) throw new Error('TOWER_STALE_LANE_REVISION');
  };
  const initialObservation = await readPrivateJson(join(directory, 'preview-observation.json'));
  const initialFacts = await validateLocalCapitalObservation(initialObservation, (await readState()).config);
  const context = Object.freeze({sessionId: session.sessionId, environment: configuration.environment, account: configuration.account,
    inputAsset: configuration.qualification.tokenIn, outputAsset: configuration.qualification.tokenOut, decimals: 18,
    inputSymbol: 'TEST-IN', outputSymbol: 'TEST-OUT', sourceClass: 'LOCAL_EVM', sourceLabel: 'Actual disposable local EVM · plain test assets · fictional obligations',
    profileRef: session.profileRef, ownerChoices: session.ownerChoices, initialBalanceRaw: initialFacts.balanceRaw,
    candidateSnapshot: {status: 'OBSERVED_NOT_ACCEPTED', facts: initialFacts}, executionAuthority: 'NONE', publicRpcRequests: 0, publicTradingApiRequests: 0});

  async function getInitialJournals() {
    return Object.fromEntries(await Promise.all(TOWER_ACTORS.map(async actorId => [actorId, await readPrivateJson(join(directory, 'initial-operations', actorId + '.json'))])));
  }
  async function execute(kind, expectedLaneRevision, idempotencyKey, payload = {}) {
    safeIdentifier(idempotencyKey);
    return withStore(async store => {
      const state = store.read(operatorToken); guard(state, expectedLaneRevision);
      return store.execute(operatorToken, {...payload, kind, expectedLaneRevision, idempotencyKey});
    });
  }
  async function registerOperations(expectedLaneRevision, idempotencyKey) {
    const initial = await readState(); guard(initial, expectedLaneRevision); safeIdentifier(idempotencyKey);
    const journals = await getInitialJournals(), results = [];
    const activePolicy=initial.policies.find(p=>p.id===initial.lane.activePolicyId);
    if(!activePolicy)return {decision:'UNAVAILABLE',reasonCode:'SHARED_POLICY_UNAVAILABLE',executionAuthorized:false};
    const permittedActors=TOWER_ACTORS.filter(actorId=>activePolicy.permittedActors.some(a=>a.actorId===actorId));
    for (const actorId of permittedActors) {
      const state = await readState();
      if (state.operations.some(o => o.operationId === journals[actorId].operationId)) continue;
      const result = await execute('REGISTER_OPERATION', state.revision, idempotencyKey + '-' + actorId, {journal: journals[actorId]});
      results.push(result);
      if (result.decision !== 'ACCEPTED') return {...result, results};
    }
    return {decision: 'ACCEPTED', reasonCode: 'OWNER_OPERATIONS_REGISTERED', revision: (await readState()).revision, results, executionAuthorized: false};
  }
  async function agentResults() {
    const names = (await readdir(join(directory, 'runs'))).filter(name => /^result-[a-zA-Z0-9_-]+\.json$/.test(name));
    if (names.length > 512) throw new Error('TOWER_CLIENT_HISTORY_LIMIT');
    const results = await Promise.all(names.map(name => readPrivateJson(join(directory, 'runs', name))));
    return results.sort((a, b) => a.completedLaneRevision - b.completedLaneRevision || (a.completedAtMs??a.completedAt*1000) - (b.completedAtMs??b.completedAt*1000) || a.startedLaneRevision - b.startedLaneRevision || a.startedAt - b.startedAt);
  }
  async function state() {
    const evaluatedAt = towerNow();
    const data = await withStore(async store => {
      for(let attempt=0;attempt<4;attempt++) {
        const capitalState = store.read(operatorToken), events = [];
        let afterSequence = 0;
        for (let page = 0; page < 6; page++) {
          const batch = store.events(operatorToken, {afterSequence, limit: 100});
          events.push(...batch); if (batch.length < 100) break; afterSequence = batch.at(-1).sequence;
        }
        const digest=await capitalStateDigest(capitalState);
        if(events.length?events.at(-1).afterStateDigest!==digest:capitalState.revision!==0)continue;
        return {capitalState, view: await getCapitalView(capitalState, evaluatedAt), events};
      }
      throw new Error('TOWER_COHERENT_SNAPSHOT_UNAVAILABLE');
    });
    // A client may finish between the coherent capital read and this file read.
    // Its newer response belongs to the next state projection, never this one.
    const results = (await agentResults()).filter(result=>result.completedLaneRevision<=data.capitalState.revision);
    const toolNames = (await readdir(join(directory, 'runs'))).filter(name => /^agent-tool-[a-f0-9-]{36}\.json$/.test(name));
    if (toolNames.length > 512) throw new Error('TOWER_TOOL_ACTIVITY_LIMIT');
    const toolActivity = (await Promise.all(toolNames.map(async name => ({id: name.slice(0, -5), ...await readPrivateJson(join(directory, 'runs', name), 4000)}))))
      .filter(event => event.schemaVersion === 'aftercheck.agent-tool-activity.v1' && event.source === 'ACTUAL_LOCAL_ADAPTER_INVOCATION' &&
        Number.isSafeInteger(event.completionRevision) && event.completionRevision <= data.capitalState.revision &&
        data.capitalState.operations.some(o => o.actorId === event.actorId && o.operationId === event.operationId))
      .sort((a,b) => a.completedAtMs - b.completedAtMs || a.id.localeCompare(b.id));
    const operations = await Promise.all(data.capitalState.operations.map(async operation => {
      const projected = await projectOperationJournal(operation.journal);
      const feedback = await operationFeedback(projected.active.record, {evaluatedAt});
      return {operationId: operation.operationId, actorId: operation.actorId, journalHead: operation.journal.head,
        journal: operation.journal, feedback, hold: data.capitalState.reservations.find(r => r.operationId === operation.operationId && countsAgainstCapacity(r.state)) ?? data.capitalState.reservations.findLast(r => r.operationId === operation.operationId) ?? null};
    }));
    const agents = TOWER_ACTORS.map(actorId => ({actorId, requestedInputRaw: TOWER_AMOUNTS[actorId], ownerMinimumRaw: session.ownerChoices.minimumOutputsRaw[actorId],
      integration: toolActivity.some(e => e.actorId === actorId) ? {type: 'LOCAL_JSON_CLI', source: 'ACTUAL_ADAPTER_INVOCATIONS',
        invocationCount: toolActivity.filter(e => e.actorId === actorId).length, latestTool: toolActivity.findLast(e => e.actorId === actorId),
        latestFinancialActivity: toolActivity.findLast(e => e.actorId === actorId && ['propose_swap', 'assess_and_reserve'].includes(e.tool)) ?? null,
        latestAssessment: toolActivity.findLast(e => e.actorId === actorId && e.tool === 'assess_and_reserve') ?? null} : null,
      latestResult: results.findLast(value => value.actorId === actorId) ?? null,
      results: results.filter(value => value.actorId === actorId), operationId: data.capitalState.operations.find(o => o.actorId === actorId)?.operationId ?? null}));
    return {...data, agents, operations, toolActivity, context, evaluatedAt};
  }
  async function runAgent(actorInput, expectedLaneRevision, idempotencyKey, {protectionMode = 'OWNER_FLOOR', trigger: suppliedTrigger, expectedJournalHead} = {}) {
    const actorId = towerActor(actorInput), key = safeIdentifier(idempotencyKey);
    if (protectionMode === 'PROTECTION_GAP') protectionMode = 'GAP';
    if (!['GAP', 'OWNER_FLOOR'].includes(protectionMode) || (protectionMode === 'GAP' && actorId !== 'clock')) throw new Error('TOWER_PREPARATION_MODE');
    const state = await readState(); guard(state, expectedLaneRevision);
    const startedAt = towerNow(), startedAtMs = Date.now();
    const requestFile = join(directory, 'runs', 'request-' + key + '.json'), resultFile = join(directory, 'runs', 'result-' + key + '.json');
    if (await fileExists(resultFile)) return {status: 'HISTORICAL_ONLY', reasonCode: 'TOWER_RECORDED_CLIENT_RESULT', result: await readPrivateJson(resultFile), executionAuthorized: false};
    if((await readdir(join(directory,'runs'))).filter(name=>name.startsWith('result-')).length>=512)throw new Error('TOWER_CLIENT_HISTORY_LIMIT');
    const operation = state.operations.find(o => o.actorId === actorId);
    const early = async result => {
      await writePrivateJson(resultFile,{schemaVersion:'aftercheck.control-tower-agent-run.v1',requestId:key,actorId,operationId:operation?.operationId??null,
        startedAt,startedAtMs,completedAt:towerNow(),completedAtMs:Date.now(),startedLaneRevision:expectedLaneRevision,completedLaneRevision:state.revision,result},{exclusive:true});
      return result;
    };
    if(state.lane.status!=='ACTIVE')return early({actorId,status:'WAITING',reasonCode:state.lane.status==='FROZEN'?'LANE_FROZEN':'LANE_PAUSED',executionAuthorized:false});
    const activePolicy=state.policies.find(p=>p.id===state.lane.activePolicyId);
    if(!activePolicy?.permittedActors.some(a=>a.actorId===actorId))return early({actorId,status:'WAITING',reasonCode:'ACTOR_NOT_PERMITTED',executionAuthorized:false});
    if (!operation) throw new Error('TOWER_REGISTER_OPERATIONS_FIRST');
    if(expectedJournalHead!==undefined&&expectedJournalHead!==operation.journal.head)throw new Error('TOWER_STALE_OPERATION_REVISION');
    const commitment=state.reservations.find(r => r.operationId === operation.operationId && countsAgainstCapacity(r.state));
    if (commitment) return early({actorId, status: 'WAITING', reasonCode: commitment.state==='HELD_UNHANDED'?'EXISTING_COMMITMENT_REQUIRES_SEPARATE_RESOLUTION':'HANDED_ACTION_IS_FROZEN', executionAuthorized: false});
    const projected = await projectOperationJournal(operation.journal);
    if (projected.attempt) return early({actorId, status: 'WAITING', reasonCode: 'EXISTING_ATTEMPT_REQUIRES_RECONCILIATION', executionAuthorized: false});
    if (await fileExists(requestFile)) return early({actorId,status: 'WAITING', reasonCode: 'TOWER_CLIENT_RESPONSE_UNCERTAIN', executionAuthorized: false});
    const trigger = suppliedTrigger ?? (actorId === 'clock' ? {kind: 'DEMO_CLOCK', dueAt: startedAt, intervalSeconds: 86400, amountInRaw: TOWER_AMOUNTS.clock} :
      actorId === 'echo' ? {kind: 'DEMO_LEADER_EVENT', eventId: 'explicit-local-leader-' + key, eventAt: startedAt, leaderAction: 'EXACT_INPUT_BUY', eligible: true, amountInRaw: TOWER_AMOUNTS.echo} :
      {kind: 'DEMO_ALLOCATION', currentInputRaw: session.initialBalanceRaw, targetInputRaw: (BigInt(session.initialBalanceRaw) - BigInt(TOWER_AMOUNTS.tide)).toString(), snapshotId: state.lane.snapshotId});
    const request = {actorId, operationId: operation.operationId, storeDirectory, credentialFile: join(directory, 'credentials', actorId + '.json'),
      harness: configuration, trigger, requestId: key, expectedLaneRevision, expectedJournalHead:operation.journal.head, strictLaneRevision:true, protectionMode};
    await writePrivateJson(requestFile, request, {exclusive: true});
    let result;
    try {result = await runIndependentClient(requestFile);} catch (error) {
      const failure = {schemaVersion: 'aftercheck.control-tower-agent-run.v1', requestId: key, actorId, operationId: operation.operationId,
        startedAt, startedAtMs, completedAt: towerNow(), completedAtMs: Date.now(), startedLaneRevision: expectedLaneRevision, completedLaneRevision: (await readState()).revision,
        result: {status: 'UNAVAILABLE', reasonCode: safeReason(error), executionAuthorized: false}};
      await writePrivateJson(resultFile, failure, {exclusive: true}); throw new Error(safeReason(error));
    }
    const completed = {schemaVersion: 'aftercheck.control-tower-agent-run.v1', requestId: key, actorId, operationId: operation.operationId,
      startedAt, startedAtMs, completedAt: towerNow(), completedAtMs: Date.now(), startedLaneRevision: expectedLaneRevision, completedLaneRevision: (await readState()).revision, result};
    await writePrivateJson(resultFile, completed, {exclusive: true});
    return completed;
  }
  async function refreshAgent(actorId, expectedLaneRevision, key) {
    // Refresh never releases an existing commitment. The owner must use the
    // separate explicit cancellation command for a qualified unused hold.
    safeIdentifier(key);
    return runAgent(actorId, expectedLaneRevision, key + '-fresh', {protectionMode: 'OWNER_FLOOR'});
  }
  async function handoff(actorInput, expectedLaneRevision, key) {
    const actorId = towerActor(actorInput), state = await readState(); guard(state, expectedLaneRevision); safeIdentifier(key);
    const operation = state.operations.find(o => o.actorId === actorId), reservation = state.reservations.find(r => r.operationId === operation?.operationId && countsAgainstCapacity(r.state));
    if (!operation || !reservation) throw new Error('TOWER_COMMITMENT_REQUIRED');
    const result = await execute('HANDOFF', expectedLaneRevision, key, {reservationId: reservation.id, expectedJournalHead: operation.journal.head, attemptId: session.sessionId + '-' + actorId + '-attempt'});
    if (result.decision === 'ACCEPTED') {
      const durable = await readState(), hold = durable.reservations.find(r => r.id === reservation.id);
      if (hold?.state !== 'HANDOFF_STARTED') throw new Error('TOWER_DURABLE_HANDOFF_UNAVAILABLE');
    }
    return result;
  }
  async function observe(actorInput, expectedLaneRevision, key) {
    const actorId = towerActor(actorInput), state = await readState(); guard(state, expectedLaneRevision); safeIdentifier(key);
    const operation = state.operations.find(o => o.actorId === actorId), hold = state.reservations.find(r => r.operationId === operation?.operationId && countsAgainstCapacity(r.state));
    if (!operation || !hold || !['HANDOFF_STARTED', 'SUBMISSION_UNCERTAIN', 'PENDING'].includes(hold.state)) throw new Error('TOWER_OBSERVATION_REQUIRES_HANDOFF');
    const referenceFile = join(directory, 'external', actorId + '-execution.json');
    if (!await fileExists(referenceFile)) return {decision: 'UNAVAILABLE', reasonCode: 'AWAITING_SEPARATE_LOCAL_EXECUTION', executionAuthorized: false};
    const reference = await readPrivateJson(referenceFile), projected = await projectOperationJournal(operation.journal), record = projected.active.record;
    // The executor's reference names the immutable handoff event, not the head
    // after a later pending observation. The capture below still compares and
    // appends against the actual latest head. Replacement execution is outside
    // this local adapter: an already associated transaction cannot be changed.
    const handoffEvent = operation.journal.events.find(event => event.kind === 'HANDOFF_STARTED' && event.attemptId === hold.attemptId);
    const handoffSnapshot = handoffEvent && operation.journal.snapshots.find(snapshot => snapshot.digest === handoffEvent.snapshotDigest);
    if (reference.schemaVersion !== 'aftercheck.control-tower-external-execution.v1' || reference.sessionId !== session.sessionId ||
        reference.actorId !== actorId || reference.operationId !== operation.operationId || reference.attemptId !== hold.attemptId ||
        projected.attempt?.attemptId !== hold.attemptId || reference.preparedDigest !== record.prepared?.digest ||
        reference.preparedDigest !== handoffSnapshot?.record.prepared?.digest || reference.journalHead !== handoffEvent?.digest ||
        !reference.environment || canonicalJson(reference.environment) !== canonicalJson(configuration.environment) ||
        !/^0x[0-9a-f]{64}$/.test(reference.transactionHash) ||
        record.registrations.some(registration => registration.transactionHash !== reference.transactionHash)) throw new Error('TOWER_EXECUTION_REFERENCE_MISMATCH');
    const client = capitalReadClient(configuration);
    try {
      const evidence = await collectOutcomeEvidence(client.rpc, reference.transactionHash, configuration.qualification, {environment: 'LOCAL_EVM', acquiredAt: towerNow()});
      const registrations = await registerExecution(record.operation, record.prepared, reference.transactionHash, towerNow(), record.registrations);
      const observed = {...record, registrations, executionEvidence: evidence};
      const journal = await captureOperationRecord(operation.journal, observed, {expectedHead: operation.journal.head, recordedAt: towerNow(), idempotencyKey: key + '-observation'});
      return execute('OBSERVE_OPERATION', expectedLaneRevision, key, {journal, reservationId: hold.id});
    } finally {client.close();}
  }
  async function refreshSnapshot(expectedLaneRevision, key, {settlementReservationIds = []} = {}) {
    const state = await readState(); guard(state, expectedLaneRevision); safeIdentifier(key);
    const previous = state.snapshots.find(s => s.id === state.lane.snapshotId);
    const previousFacts = previous ? await validateLocalCapitalObservation(previous.observation, state.config) : null;
    const terminalBlocks = settlementReservationIds.map(id => {
      const hold = state.reservations.find(r => r.id === id);
      if (!hold || hold.state !== 'SETTLED_AWAITING_SNAPSHOT' || !hold.settlement?.blockHash || hold.settlement.blockNumber === null) throw new Error('TOWER_SETTLEMENT_NOT_QUALIFIED');
      return {number: BigInt(hold.settlement.blockNumber).toString(), hash: hold.settlement.blockHash};
    });
    const client = capitalReadClient(configuration);
    try {
      const observation = await collectLocalCapitalObservation(client.rpc, {environment: configuration.environment, account: configuration.account, inputAsset: state.config.inputAsset,
        ...(previousFacts ? {ancestorBlock: {number: previousFacts.block.number, hash: previousFacts.block.hash}} : {}), terminalBlocks});
      const snapshot = await createCapitalSnapshot({schemaVersion: 'aftercheck.capital-snapshot.v1', laneId: state.lane.laneId, previousSnapshotId: state.lane.snapshotId, observation});
      return execute('RECONCILE_SNAPSHOT', expectedLaneRevision, key, {snapshot, settlementReservationIds});
    } finally {client.close();}
  }
  async function reconcile(expectedLaneRevision, key, {actorId = 'clock'} = {}) {
    towerActor(actorId); const state = await readState(); guard(state, expectedLaneRevision);
    const hold = state.reservations.find(r => r.actorId === actorId && r.state === 'SETTLED_AWAITING_SNAPSHOT');
    if (!hold) throw new Error('TOWER_SETTLEMENT_NOT_QUALIFIED');
    return refreshSnapshot(expectedLaneRevision, key, {settlementReservationIds: [hold.id]});
  }
  async function exportOperation(operationId) {
    const state = await readState(), operation = state.operations.find(o => o.operationId === operationId || o.actorId === operationId);
    if (!operation) throw new Error('TOWER_OPERATION_NOT_FOUND');
    return outcomePackageFiles((await projectOperationJournal(operation.journal)).active.record);
  }
  async function exportCapital() {
    let sourceRevision = 'UNRECORDED';
    try {sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8', timeout: 5000}).trim();} catch {}
    return withStore(store => store.exportEvidence(operatorToken, {sourceRevision}));
  }
  return {sessionId: session.sessionId, configuration, operatorToken, storeDirectory, context, getInitialJournals, readState, state, execute,
    activatePolicy: (policy, expectedLaneRevision, key) => execute('ACTIVATE_POLICY', expectedLaneRevision, key, {policy}),
    registerOperations, runAgent, refreshAgent, handoff, observe, reconcile, refreshSnapshot, exportOperation, exportCapital, agentResults};
}
