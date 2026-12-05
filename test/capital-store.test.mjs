import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, rm, writeFile, chmod, symlink, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {initializeCapitalStore, CapitalStore} from '../src/capital-store.ts';
import {replayCapitalPackage, sealCapitalEvent, sealCapitalPackage} from '../src/capital-package.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {captureOperationRecord} from '../src/outcome-lineage.ts';
import {fixtureCapital, fixtureSnapshot, initialBlock, T, UNIT, H, q} from './helpers/capital-fixture.mjs';

const helper = fileURLToPath(new URL('./helpers/capital-process.mjs', import.meta.url));
async function worker(t) {
  const child = fork(helper, [], {execArgv: ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'],
    stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  t.after(() => {if (child.exitCode === null) child.kill();});
  let stderr = '', answer;
  child.stderr.on('data', chunk => {stderr += chunk;});
  const ready = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.on('message', message => {if (message.ready) resolve(); else answer = message;});
    child.once('exit', code => {if (!answer && code !== 86) reject(new Error('worker exited before ready: ' + code + ' ' + stderr));});
  });
  const done = new Promise((resolve, reject) => {
    child.once('error', reject); child.once('exit', code => resolve({code, answer, stderr, pid: child.pid}));
  });
  await ready;
  return {child, done, send: request => child.send(request), message: async request => {
    const response = new Promise(resolve => child.once('message', resolve)); child.send(request); return response;
  }};
}
async function initialized(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'aftercheck-capital-test-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const directory = join(root, 'ledger'), fixture = await fixtureCapital(options);
  const actors = [{actorId: 'operator', role: 'OPERATOR'}, ...fixture.operations.map(o => ({actorId: o.actorId, role: 'AGENT'}))];
  const initialized = await initializeCapitalStore(directory, fixture.config, actors);
  const tokens = Object.fromEntries(initialized.credentials.map(c => [c.actorId, c.token]));
  const store = new CapitalStore(directory, {clock: () => T});
  const command = (kind, fields, key) => ({kind, ...fields, idempotencyKey: key, expectedLaneRevision: store.read(tokens.operator).revision});
  const run = async (actor, kind, fields, key) => store.execute(tokens[actor], command(kind, fields, key));
  assert.equal((await run('operator', 'ACTIVATE_POLICY', {policy: fixture.policy}, 'activate')).decision, 'ACCEPTED');
  assert.equal((await run('operator', 'RECONCILE_SNAPSHOT', {snapshot: fixture.snapshot, settlementReservationIds: []}, 'initial-snapshot')).decision, 'ACCEPTED');
  for (const operation of fixture.operations) {
    assert.equal((await run('operator', 'REGISTER_OPERATION', {journal: operation.initial}, 'register-' + operation.actorId)).decision, 'ACCEPTED');
    assert.equal((await run(operation.actorId, 'UPDATE_OPERATION', {journal: operation.prepared}, 'prepare-' + operation.actorId)).decision, 'ACCEPTED');
  }
  return {root, directory, fixture, tokens, store, command, run, dbPath: initialized.dbPath};
}
function holdRequest(x, index, key) {
  const operation = x.fixture.operations[index];
  return x.command('ASSESS_AND_HOLD', {operationId: operation.prepared.operationId, expectedJournalHead: operation.prepared.head}, key);
}
function activeTotal(state) {
  return state.reservations.filter(r => !r.state.startsWith('CLOSED_')).reduce((n, r) => n + BigInt(r.requestedDebitRaw), 0n);
}

test('CR-01/IN-04 independent processes race 40 + 35 against 60 and the loser rereads an actual capacity refusal', {timeout: 30000}, async t => {
  const x = await initialized(t), a = await worker(t), b = await worker(t);
  const commands = [holdRequest(x, 0, 'clock-race'), holdRequest(x, 1, 'echo-race')];
  assert.equal(commands[0].expectedLaneRevision, commands[1].expectedLaneRevision);
  a.send({mode: 'execute', directory: x.directory, token: x.tokens.clock, command: commands[0], now: T});
  b.send({mode: 'execute', directory: x.directory, token: x.tokens.echo, command: commands[1], now: T});
  const responses = await Promise.all([a.done, b.done]);
  assert.notEqual(responses[0].pid, responses[1].pid);
  for (const r of responses) {assert.equal(r.code, 0, r.stderr); assert.ok(r.answer.result, r.answer.error);}
  const results = responses.map(r => r.answer.result);
  assert.equal(results.filter(r => r.decision === 'ACCEPTED').length, 1);
  const winner = results.findIndex(r => r.decision === 'ACCEPTED'), loser = 1 - winner;
  const denied = await x.store.execute(x.tokens[x.fixture.operations[loser].actorId], holdRequest(x, loser, 'loser-current-capacity'));
  assert.equal(denied.decision, 'DENIED'); assert.match(denied.reasonCode, /CAPACITY|CAPITAL/);
  const state = x.store.read(x.tokens.operator), total = activeTotal(state);
  assert.equal(state.reservations.length, 1);
  assert.equal(total, winner === 0 ? 40n * UNIT : 35n * UNIT);
  assert.ok(total <= 60n * UNIT);
  assert.equal(BigInt(results[winner].capacityAfter.advisoryAvailableRaw), winner === 0 ? 20n * UNIT : 25n * UNIT);
  const sql = new DatabaseSync(x.dbPath, {readOnly: true});
  assert.equal(sql.prepare('SELECT typeof(amount_raw) AS kind FROM reservations').get().kind, 'text');
  assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []); sql.close();
  x.store.close();
});

test('CR-16 committed hold survives lost response and idempotent retry reports current closed state separately', {timeout: 30000}, async t => {
  const x = await initialized(t), child = await worker(t), command = holdRequest(x, 0, 'lost-committed-response');
  child.send({mode: 'execute', directory: x.directory, token: x.tokens.clock, command, now: T, loseResponse: true});
  assert.equal((await child.done).code, 86);
  x.store.close();
  const reopened = new CapitalStore(x.directory, {clock: () => T});
  assert.equal(reopened.read(x.tokens.operator).reservations.length, 1);
  const retry = await reopened.execute(x.tokens.clock, command);
  assert.equal(retry.idempotentReplay, true); assert.equal(retry.current.reservationState, 'HELD_UNHANDED');
  assert.equal(reopened.read(x.tokens.operator).reservations.length, 1);
  const closed = await reopened.execute(x.tokens.clock, {kind: 'CANCEL_UNUSED', reservationId: retry.reservationId,
    expectedLaneRevision: reopened.read(x.tokens.operator).revision, idempotencyKey: 'cancel-unused'});
  assert.equal(closed.decision, 'ACCEPTED');
  const historical = await reopened.execute(x.tokens.clock, command);
  assert.equal(historical.idempotentReplay, true); assert.equal(historical.current.reservationState, 'CLOSED_UNUSED');
  assert.equal(historical.historicalResult.decision, 'ACCEPTED'); assert.equal(historical.executionAuthorized, false);
  await assert.rejects(reopened.execute(x.tokens.clock, {...command, expectedJournalHead: H('fe')}), /IDEMPOTENCY_CONFLICT/);
  reopened.close();
});

test('CR-09 durable handoff and its F1 journal survive restart and cannot expire after a lost response', {timeout: 30000}, async t => {
  const x = await initialized(t), held = await x.store.execute(x.tokens.clock, holdRequest(x, 0, 'hold-before-handoff'));
  const handoff = x.command('HANDOFF', {reservationId: held.reservationId, expectedJournalHead: x.fixture.operations[0].prepared.head,
    attemptId: 'clock-first-attempt'}, 'handoff-response-lost');
  const child = await worker(t);
  child.send({mode: 'execute', directory: x.directory, token: x.tokens.clock, command: handoff, now: T, loseResponse: true});
  assert.equal((await child.done).code, 86); x.store.close();
  const reopened = new CapitalStore(x.directory, {clock: () => T + 3600});
  const state = reopened.read(x.tokens.operator), reservation = state.reservations[0];
  assert.equal(reservation.state, 'HANDOFF_STARTED'); assert.equal(activeTotal(state), 40n * UNIT);
  assert.equal(state.operations[0].journal.events.at(-1).kind, 'HANDOFF_STARTED');
  const expired = await reopened.execute(x.tokens.clock, {kind: 'EXPIRE_UNUSED', reservationId: reservation.id,
    expectedLaneRevision: state.revision, idempotencyKey: 'never-expire-handed-off'});
  assert.notEqual(expired.decision, 'ACCEPTED');
  assert.equal(activeTotal(reopened.read(x.tokens.operator)), 40n * UNIT);
  reopened.close();
});

test('CR-15 concurrent snapshot adoption and hold serialize under expected revisions without stale overwrite', {timeout: 30000}, async t => {
  const x = await initialized(t), a = await worker(t), b = await worker(t);
  const nextBlock = {...initialBlock, number: q(BigInt(initialBlock.number) + 1n), hash: H('66'), parentHash: initialBlock.hash, transactions: []};
  const snapshot = await fixtureSnapshot(x.fixture.policy.laneId, 75n * UNIT, x.fixture.snapshot.id, nextBlock, [initialBlock]);
  const heldCommand = holdRequest(x, 0, 'racing-hold');
  const snapshotCommand = x.command('RECONCILE_SNAPSHOT', {snapshot, settlementReservationIds: []}, 'racing-snapshot');
  a.send({mode: 'execute', directory: x.directory, token: x.tokens.clock, command: heldCommand, now: T});
  b.send({mode: 'execute', directory: x.directory, token: x.tokens.operator, command: snapshotCommand, now: T});
  const out = await Promise.all([a.done, b.done]);
  for (const r of out) {assert.equal(r.code, 0, r.stderr); assert.ok(r.answer.result, r.answer.error);}
  assert.equal(out.filter(r => r.answer.result.decision === 'ACCEPTED').length, 1);
  const state = x.store.read(x.tokens.operator);
  if (state.lane.snapshotId === snapshot.id) {
    assert.equal(activeTotal(state), 0n);
    const denied = await x.store.execute(x.tokens.clock, holdRequest(x, 0, 'after-new-balance'));
    assert.equal(denied.decision, 'DENIED');
    assert.equal(denied.capacityBefore.advisoryAvailableRaw, (35n * UNIT).toString());
  } else {
    assert.equal(activeTotal(state), 40n * UNIT);
    const adopted = await x.run('operator', 'RECONCILE_SNAPSHOT', {snapshot, settlementReservationIds: []}, 'snapshot-after-hold');
    assert.equal(adopted.decision, 'ACCEPTED');
    assert.equal(adopted.capacityAfter.deficitRaw, (5n * UNIT).toString());
    assert.equal(activeTotal(x.store.read(x.tokens.operator)), 40n * UNIT);
  }
  x.store.close();
});

test('CR-15 independent processes serialize qualified closure against a competing snapshot in both orders (synthetic financial evidence)', {timeout: 60000}, async t => {
  for (const first of ['closure', 'snapshot']) await t.test(first + ' commits first', {timeout: 30000}, async t => {
    // The processes and SQLite transactions are real. Financial RPC observations
    // and the retained one-unit F1 execution are explicitly synthetic fixtures.
    const x = await initialized(t, {amounts: [UNIT.toString()]});
    const held = await x.store.execute(x.tokens.clock, holdRequest(x, 0, 'hold-before-closure-race'));
    assert.equal(held.decision, 'ACCEPTED');
    assert.equal((await x.run('clock', 'HANDOFF', {reservationId: held.reservationId,
      expectedJournalHead: x.fixture.operations[0].prepared.head, attemptId: 'closure-race-attempt'}, 'handoff-before-closure-race')).decision, 'ACCEPTED');
    const full = x.fixture.operations[0].full;
    assert.ok(full, 'Use the retained one-unit fixture; resized fixtures have no terminal execution.');
    const now = Math.max(T, full.executionEvidence.acquiredAt);
    let journal = x.store.read(x.tokens.operator).operations[0].journal;
    journal = await captureOperationRecord(journal, {...full, executionEvidence: null},
      {expectedHead: journal.head, recordedAt: now, idempotencyKey: 'reported-transaction'});
    journal = await captureOperationRecord(journal, full,
      {expectedHead: journal.head, recordedAt: now, idempotencyKey: 'observed-execution'});
    x.store.close();
    const store = new CapitalStore(x.directory, {clock: () => now});
    t.after(() => store.close());
    const command = (fields, key) => ({...fields, idempotencyKey: key, expectedLaneRevision: store.read(x.tokens.operator).revision});
    const observed = await store.execute(x.tokens.operator, command({kind: 'OBSERVE_OPERATION', reservationId: held.reservationId, journal}, 'observe-before-race'));
    assert.equal(observed.reasonCode, 'TERMINAL_EFFECT_AWAITS_SNAPSHOT');
    assert.equal(store.read(x.tokens.operator).reservations[0].state, 'SETTLED_AWAITING_SNAPSHOT');
    assert.equal(observed.capacityAfter.outstandingRaw, UNIT.toString());

    const before = store.read(x.tokens.operator), eventCount = store.events(x.tokens.operator).length;
    const terminalBlock = full.executionEvidence.block;
    // A later synthetic observation includes the terminal block plus another
    // unassigned two-unit change. It must remain the accepted balance basis.
    const laterBlock = {...terminalBlock, number: q(BigInt(terminalBlock.number) + 1n),
      hash: H('67'), parentHash: terminalBlock.hash, transactions: [H('68')]};
    const closure = await fixtureSnapshot(before.lane.laneId, 99n * UNIT, before.lane.snapshotId, terminalBlock, [initialBlock], now);
    const snapshot = await fixtureSnapshot(before.lane.laneId, 97n * UNIT, before.lane.snapshotId, laterBlock, [terminalBlock, initialBlock], now);
    const requests = {
      closure: command({kind: 'RECONCILE_SNAPSHOT', snapshot: closure, settlementReservationIds: [held.reservationId]}, 'racing-qualified-closure'),
      snapshot: command({kind: 'RECONCILE_SNAPSHOT', snapshot, settlementReservationIds: []}, 'racing-later-snapshot')
    };
    assert.equal(requests.closure.expectedLaneRevision, requests.snapshot.expectedLaneRevision);
    const second = first === 'closure' ? 'snapshot' : 'closure', a = await worker(t), b = await worker(t);
    assert.notEqual(a.child.pid, b.child.pid);
    const gate = join(x.root, 'release-first-transaction');
    assert.equal((await a.message({mode: 'execute', directory: x.directory, token: x.tokens.operator,
      command: requests[first], now, timeoutMs: 5000, transactionGate: gate})).transactionAcquired, true);
    assert.equal((await b.message({mode: 'execute', directory: x.directory, token: x.tokens.operator,
      command: requests[second], now, timeoutMs: 5000, notifyBeforeExecute: true})).executionRequested, true);
    await writeFile(gate, 'release', {mode: 0o600});
    const responses = await Promise.all([a.done, b.done]);
    for (const response of responses) {
      assert.equal(response.code, 0, response.stderr); assert.ok(response.answer.result, response.answer.error);
    }
    assert.equal(responses[0].answer.result.decision, 'ACCEPTED');
    assert.equal(responses[1].answer.result.decision, 'UNAVAILABLE');
    assert.equal(responses[1].answer.result.reasonCode, 'STALE_LANE_REVISION');
    const raced = store.read(x.tokens.operator), racedEvents = store.events(x.tokens.operator, {afterSequence: eventCount});
    assert.equal(raced.revision, before.revision + 1);
    assert.equal(raced.snapshots.length, before.snapshots.length + 1);
    assert.equal(raced.lane.snapshotId, requests[first].snapshot.id);
    assert.equal(raced.operations[0].journal.head, journal.head);
    assert.equal(racedEvents.length, 2);
    assert.equal(racedEvents[0].command.idempotencyKey, requests[first].idempotencyKey);
    assert.equal(racedEvents[1].beforeStateDigest, racedEvents[1].afterStateDigest, 'The stale contender must not overwrite any committed state.');
    const winningCapacity = responses[0].answer.result.capacityAfter;
    if (first === 'closure') {
      assert.equal(raced.reservations[0].state, 'CLOSED_SETTLED'); assert.equal(activeTotal(raced), 0n);
      assert.equal(winningCapacity.balanceRaw, (99n * UNIT).toString());
      assert.equal(winningCapacity.advisoryAvailableRaw, (59n * UNIT).toString());
    } else {
      assert.equal(raced.reservations[0].state, 'SETTLED_AWAITING_SNAPSHOT'); assert.equal(activeTotal(raced), UNIT);
      assert.equal(winningCapacity.balanceRaw, (97n * UNIT).toString());
      assert.equal(winningCapacity.advisoryAvailableRaw, (56n * UNIT).toString());
      assert.equal(winningCapacity.conservativeDoubleCountingPossible, true);
    }
    // Reconcile from the actual committed basis. A refresh-first loser must
    // close against that newer block, never reinstate its old 99-unit snapshot.
    const rebased = await fixtureSnapshot(raced.lane.laneId, 97n * UNIT, raced.lane.snapshotId, laterBlock, [terminalBlock], now);
    const finalResult = await store.execute(x.tokens.operator, command({kind: 'RECONCILE_SNAPSHOT', snapshot: rebased,
      settlementReservationIds: first === 'closure' ? [] : [held.reservationId]}, 'retry-from-committed-snapshot'));
    assert.equal(finalResult.decision, 'ACCEPTED');
    const finalState = store.read(x.tokens.operator);
    assert.equal(finalState.revision, before.revision + 2);
    assert.equal(finalState.lane.snapshotId, rebased.id);
    assert.equal(finalState.reservations[0].state, 'CLOSED_SETTLED'); assert.equal(activeTotal(finalState), 0n);
    assert.equal(finalState.reservations[0].closedSnapshotId, first === 'closure' ? closure.id : rebased.id);
    assert.equal(finalState.reservations[0].requestedDebitRaw, UNIT.toString());
    assert.equal(finalState.operations[0].journal.head, journal.head);
    assert.equal(finalResult.capacityAfter.balanceRaw, (97n * UNIT).toString());
    assert.equal(finalResult.capacityAfter.reserveFloorRaw, (40n * UNIT).toString());
    assert.equal(finalResult.capacityAfter.outstandingRaw, '0');
    assert.equal(finalResult.capacityAfter.advisoryAvailableRaw, (57n * UNIT).toString(), 'Closure must not subtract the one-unit debit again.');
    assert.equal(finalResult.capacityAfter.conservativeDoubleCountingPossible, false);
    const sql = new DatabaseSync(x.dbPath, {readOnly: true});
    assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM executions').get().count, 1);
    assert.equal(sql.prepare('SELECT state FROM reservations').get().state, 'CLOSED_SETTLED');
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []); sql.close();
    const exported = await store.exportEvidence(x.tokens.operator);
    assert.equal(exported.config.sourceClass, 'SYNTHETIC');
    assert.equal(exported.events.filter(event => event.result.reasonCode === 'SNAPSHOT_ADOPTED_AND_SETTLEMENTS_CLOSED').length, 1);
    assert.deepEqual((await replayCapitalPackage(exported)).state, finalState);
  });
});

test('CR-16 bounded SQLite busy failure creates no mutation and recovers after independent writer release', {timeout: 30000}, async t => {
  const x = await initialized(t), locker = await worker(t);
  assert.equal((await locker.message({mode: 'lock', dbPath: x.dbPath})).locked, true);
  const blocked = new CapitalStore(x.directory, {timeoutMs: 50, clock: () => T});
  const before = x.store.read(x.tokens.operator).revision, command = holdRequest(x, 0, 'busy-safe-retry');
  const start = performance.now();
  await assert.rejects(blocked.execute(x.tokens.clock, command), /CAPITAL_STORAGE_BUSY/);
  assert.ok(performance.now() - start < 3000); assert.equal(x.store.read(x.tokens.operator).revision, before);
  assert.equal((await locker.message({mode: 'release'})).released, true); await locker.done;
  const accepted = await blocked.execute(x.tokens.clock, command);
  assert.equal(accepted.decision, 'ACCEPTED'); assert.equal(activeTotal(blocked.read(x.tokens.operator)), 40n * UNIT);
  blocked.close(); x.store.close();
});

test('CR-16 process loss inside a write transaction cannot publish half of the authoritative state', {timeout: 30000}, async t => {
  const x = await initialized(t);
  const held = await x.store.execute(x.tokens.clock, holdRequest(x, 0, 'hold-before-uncommitted-crash'));
  assert.equal(held.decision, 'ACCEPTED');
  const before = x.store.read(x.tokens.operator); x.store.close();
  const child = await worker(t); child.send({mode: 'crash-uncommitted', dbPath: x.dbPath});
  assert.equal((await child.done).code, 87);
  const reopened = new CapitalStore(x.directory, {clock: () => T});
  assert.deepEqual(reopened.read(x.tokens.operator), before);
  assert.equal(activeTotal(reopened.read(x.tokens.operator)), 40n * UNIT);
  const sql = new DatabaseSync(x.dbPath, {readOnly: true});
  assert.equal(sql.prepare('SELECT state FROM reservations').get().state, 'HELD_UNHANDED');
  assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); sql.close(); reopened.close();
});

test('CR-05 commit temporal interval allows a second boundary but rolls back a quote/state/snapshot expiry during validation', {timeout: 30000}, async t => {
  const x = await initialized(t), command = holdRequest(x, 0, 'commit-time-window');
  x.store.close();
  let samples = 0;
  const within = new CapitalStore(x.directory, {clock: () => samples++ === 0 ? T : T + 1});
  const accepted = await within.execute(x.tokens.clock, command);
  assert.equal(accepted.decision, 'ACCEPTED');
  const exported = await within.exportEvidence(x.tokens.operator);
  assert.equal(exported.events.at(-1).context.now, T);
  assert.equal(exported.events.at(-1).commitObservedAt, T + 1);
  assert.equal(exported.events.at(-1).commitValidThrough, String(T + 300));
  await within.execute(x.tokens.clock, {kind: 'CANCEL_UNUSED', reservationId: accepted.reservationId,
    expectedLaneRevision: within.read(x.tokens.operator).revision, idempotencyKey: 'close-before-expiry-test'});
  const before = within.read(x.tokens.operator); within.close();
  samples = 0;
  const expiry = new CapitalStore(x.directory, {clock: () => samples++ === 0 ? T + 299 : T + 301});
  const expiring = {...command, expectedLaneRevision: before.revision, idempotencyKey: 'cross-expiry'};
  await assert.rejects(expiry.execute(x.tokens.clock, expiring), /CAPITAL_COMMIT_FRESHNESS_EXPIRED/);
  assert.deepEqual(expiry.read(x.tokens.operator), before);
  assert.equal(activeTotal(expiry.read(x.tokens.operator)), 0n);
  const retry = await expiry.execute(x.tokens.clock, expiring);
  assert.notEqual(retry.decision, 'ACCEPTED');
  assert.equal(activeTotal(expiry.read(x.tokens.operator)), 0n); expiry.close();
});

test('CR-17 credentials, trusted filesystem boundaries and immutable SQLite identities are enforced', {timeout: 30000}, async t => {
  const x = await initialized(t), before = x.store.read(x.tokens.operator).revision;
  assert.throws(() => x.store.read('clock'), /CAPITAL_UNAUTHORIZED/);
  await assert.rejects(x.store.execute('0'.repeat(64), holdRequest(x, 0, 'unauthenticated')), /CAPITAL_UNAUTHORIZED/);
  assert.equal(x.store.read(x.tokens.operator).revision, before);
  const sql = new DatabaseSync(x.dbPath);
  assert.throws(() => sql.prepare('DELETE FROM policies').run(), /IMMUTABLE_POLICY/);
  assert.throws(() => sql.prepare('UPDATE snapshots SET payload_json=?').run('{}'), /IMMUTABLE_SNAPSHOT/);
  assert.throws(() => sql.prepare('DELETE FROM events').run(), /APPEND_ONLY_EVENT/); sql.close();
  const artifact = await x.store.exportEvidence(x.tokens.operator);
  const text = canonicalJson(artifact);
  for (const token of Object.values(x.tokens)) assert.equal(text.includes(token), false);
  assert.equal(text.includes('token_hash'), false);
  if (process.platform !== 'win32') {
    assert.equal((await stat(x.directory)).mode & 0o077, 0); assert.equal((await stat(x.dbPath)).mode & 0o077, 0);
    const link = join(x.root, 'alias'); await symlink(x.directory, link);
    assert.throws(() => new CapitalStore(link), /PATH_UNSAFE/);
    x.store.close(); await chmod(x.directory, 0o755);
    assert.throws(() => new CapitalStore(x.directory), /DIRECTORY_PERMISSIONS/);
  } else x.store.close();
});

test('F4 persisted activity API authenticates, orders and bounds pages without changing state', {timeout: 30000}, async t => {
  const x = await initialized(t), before = x.store.read(x.tokens.operator);
  const complete = x.store.events(x.tokens.operator);
  assert.equal(complete.length, 6);
  assert.deepEqual(complete.map(event => event.sequence), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(complete.map(event => event.command.kind),
    ['ACTIVATE_POLICY', 'RECONCILE_SNAPSHOT', 'REGISTER_OPERATION', 'UPDATE_OPERATION', 'REGISTER_OPERATION', 'UPDATE_OPERATION']);
  const first = x.store.events(x.tokens.clock, {limit: 2});
  const second = x.store.events(x.tokens.clock, {afterSequence: first.at(-1).sequence, limit: 2});
  const third = x.store.events(x.tokens.clock, {afterSequence: second.at(-1).sequence, limit: 100});
  assert.deepEqual([...first, ...second, ...third], complete);
  assert.deepEqual(x.store.events(x.tokens.clock, {afterSequence: 6}), []);
  assert.throws(() => x.store.events('clock', {limit: 0}), /CAPITAL_UNAUTHORIZED/);
  for (const options of [{limit: 0}, {limit: 101}, {limit: 1.5}, {afterSequence: -1},
    {afterSequence: Number.MAX_SAFE_INTEGER + 1}, {afterSequence: null}, {limit: '2'}])
    assert.throws(() => x.store.events(x.tokens.clock, options), /CAPITAL_EVENT_PAGINATION/);
  assert.throws(() => x.store.events(x.tokens.clock, {unknown: true}));
  first[0].result.reasonCode = 'CLIENT_CHANGED_COPY';
  assert.notEqual(x.store.events(x.tokens.clock, {limit: 1})[0].result.reasonCode, 'CLIENT_CHANGED_COPY');
  assert.deepEqual(x.store.read(x.tokens.operator), before);
  assert.equal(x.store.events(x.tokens.operator).length, complete.length);
  x.store.close();
});

test('CR-18/IN-07 independent network-guarded replay reconstructs exact historical decisions without opening the store', {timeout: 30000}, async t => {
  const x = await initialized(t);
  const held = await x.store.execute(x.tokens.clock, holdRequest(x, 0, 'replay-held'));
  assert.equal(held.decision, 'ACCEPTED');
  await x.store.execute(x.tokens.echo, holdRequest(x, 1, 'replay-refused'));
  const artifact = await x.store.exportEvidence(x.tokens.operator);
  assert.equal(artifact.sourceRevision, 'UNRECORDED'); // Fixture assertions do not claim a delivered source revision.
  const expected = x.store.read(x.tokens.operator), path = join(x.root, 'coordinator-evidence.json');
  await writeFile(path, canonicalJson(artifact), {mode: 0o600}); x.store.close();
  const child = await worker(t); child.send({mode: 'replay', path});
  const r = await child.done; assert.equal(r.code, 0, r.stderr); assert.equal(r.answer.status, 'REPRODUCED', r.answer.error);
  assert.deepEqual(r.answer.state, JSON.parse(canonicalJson(expected)));
  assert.equal(r.answer.trust.currentCapacityEstablished, false); assert.equal(r.answer.trust.createsReservation, false);
  const reopened = new CapitalStore(x.directory, {clock: () => T + 1000});
  assert.equal(reopened.read(x.tokens.operator).revision, expected.revision); reopened.close();
  // Hash recomputation cannot conceal a forged favorable result: replay executes the actual rules.
  const tampered = structuredClone(artifact), event = tampered.events.at(-1);
  event.result.decision = 'ACCEPTED';
  const {digest: oldEvent, ...eventPayload} = event;
  tampered.events[tampered.events.length - 1] = await sealCapitalEvent(eventPayload);
  tampered.head = tampered.events.at(-1).digest;
  const {schemaVersion, evaluatorVersion, trust, digest, ...packagePayload} = tampered;
  const resealed = await sealCapitalPackage(packagePayload);
  await assert.rejects(replayCapitalPackage(resealed), /DECISION_MISMATCH/);
  const weakened = structuredClone(artifact), holdIndex = weakened.events.findIndex(e => e.command.kind === 'ASSESS_AND_HOLD' && e.result.decision === 'ACCEPTED');
  weakened.events[holdIndex].commitValidThrough = null;
  for (let i = holdIndex; i < weakened.events.length; i++) {
    const {digest: discarded, ...payload} = weakened.events[i];
    payload.previousDigest = i ? weakened.events[i - 1].digest : null;
    weakened.events[i] = await sealCapitalEvent(payload);
  }
  weakened.head = weakened.events.at(-1).digest;
  const {schemaVersion: schema2, evaluatorVersion: evaluator2, trust: trust2, digest: digest2, ...payload2} = weakened;
  await assert.rejects(replayCapitalPackage(await sealCapitalPackage(payload2)), /COMMIT_FRESHNESS/);
});
