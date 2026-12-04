// Application integration against the actual SQLite coordinator and disposable
// local Quoter. Authoring/transport authority is independent of signing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTowerApp, parseTowerCommand} from '../../src/control-tower/app.mjs';
import {TowerAuthoringStore} from '../../src/control-tower/authoring.ts';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {setupTowerSession} from './setup.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), units = 10n ** 18n;
const raw = value => (BigInt(value) * units).toString();
const command = (kind, key, revision, fields = {}) => ({kind, idempotencyKey: key, expectedLaneRevision: revision, ...fields});

test('operator command grammar rejects executor, arbitrary endpoint/path, role, owner-policy and caller-time authority', () => {
  const valid = command('RUN_AGENT', 'request', 0, {actorId: 'clock', protectionMode: 'OWNER_FLOOR'});
  assert.deepEqual(JSON.parse(JSON.stringify(parseTowerCommand(valid))), valid);
  for (const patch of [{kind: 'EXECUTE'}, {kind: 'BROADCAST'}, {endpoint: 'http://127.0.0.1:8545'}, {sessionDirectory: '/tmp/store'},
    {operatorToken: 'value'}, {role: 'OPERATOR'}, {ownerMinimumRaw: '0'}, {now: 1}, {expectedJournalHead: 'caller'}, {actorId: 'operator'},
    {protectionMode: 'EDIT_CALL'}, {idempotencyKey: '../request'}, {expectedLaneRevision: -1}, {expectedLaneRevision: 1.5}]) assert.throws(() => parseTowerCommand({...valid, ...patch}));
  assert.throws(() => parseTowerCommand({...valid, expectedLaneRevision: Number.MAX_SAFE_INTEGER + 1}));
});

test('CT-02/03/10 actual app authoring, selected actors, duplicate/lost responses, restart and busy storage preserve financial authority', {timeout: 180000}, async () => {
  await mkdir(join(root, 'output'), {recursive: true});
  const output = await mkdtemp(join(root, 'output/tower-app-')), setup = await setupTowerSession(join(output, 'private-session'));
  let app;
  try {
    app = await createTowerApp(setup.directory);
    let state = await app.state();
    assert.equal(state.capital.capacity, null); assert.equal(state.initialSnapshot.accepted, false);
    const identity = {environmentId: state.identity.environmentId, chainId: 31337, address: state.identity.inputAsset.address, decimals: 18};
    const draft = structuredClone(state.authoring.draft.input); draft.enabledAgents = ['clock', 'tide'];
    const invalid = structuredClone(draft); invalid.asset.address = '0x' + '99'.repeat(20);
    await assert.rejects(app.command(command('SAVE_DRAFT', 'mixed-denomination', state.revision, {expectedAuthoringRevision: state.authoringRevision, draft: invalid})), /TOWER_UNSUPPORTED_DENOMINATION/);
    assert.equal((await app.state()).authoringRevision, state.authoringRevision);
    const saved = await app.command(command('SAVE_DRAFT', 'save-selected', state.revision, {expectedAuthoringRevision: state.authoringRevision, draft}));
    assert.equal(saved.result.decision, 'ACCEPTED');
    state = await app.state();
    assert.equal(state.authoring.summary.reserveFloorRaw, raw(400000));
    assert.equal(state.capital.mandate, null, 'Saving a draft is not activation');
    const reviewed = await app.command(command('REVIEW_DRAFT', 'review-selected', state.revision, {expectedAuthoringRevision: state.authoringRevision}));
    state = await app.state();
    const activation = command('ACTIVATE_MANDATE', 'activate-selected', state.revision, {reviewId: reviewed.result.reviewId});
    assert.equal((await app.command(activation)).result.decision, 'ACCEPTED');
    state = await app.state();
    const activePolicyId = state.capital.mandate.id;
    assert.equal(state.capital.capacity.advisoryAvailableRaw, raw(600000));
    assert.deepEqual(state.capital.mandate.permittedActors.map(value => value.actorId), ['clock', 'tide']);
    const revision = state.revision;
    const repeat = await app.command(activation);
    assert.equal(repeat.reasonCode, 'IDEMPOTENT_RESULT_HISTORICAL_ONLY'); assert.equal(repeat.executionAuthorized, false);
    assert.equal((await app.state()).revision, revision);
    await assert.rejects(app.command({...activation, reviewId: '0x' + 'aa'.repeat(32)}), /TOWER_IDEMPOTENCY_CONFLICT/);
    await app.command(command('REGISTER_OPERATIONS', 'register-selected', state.revision));
    state = await app.state();
    assert.deepEqual(state.operations.map(value => value.actorId), ['clock', 'tide']);
    const echo = await app.command(command('RUN_AGENT', 'echo-not-permitted', state.revision, {actorId: 'echo', protectionMode: 'OWNER_FLOOR'}));
    assert.equal(echo.result.status, 'WAITING'); assert.equal(echo.result.reasonCode, 'ACTOR_NOT_PERMITTED');
    assert.equal((await app.state()).revision, state.revision, 'Disabled client creates neither quote nor capital mutation');
    const run = command('RUN_AGENTS', 'run-selected', state.revision);
    const running = app.command(run);
    await assert.rejects(app.command(command('PAUSE', 'busy-pause', state.revision)), /TOWER_COMMAND_BUSY/);
    const evaluated = await running;
    assert.equal(evaluated.result.results.length, 2);
    assert(evaluated.result.results.every(result => result.result.decision.decision === 'ACCEPTED'));
    state = await app.state();
    assert.equal(state.capital.capacity.outstandingRaw, raw(600000)); assert.equal(state.capital.capacity.advisoryAvailableRaw, '0');
    assert(state.operations.every(value => value.reservation.state === 'HELD_UNHANDED'));
    assert(state.operations.every(value => value.feedback.reports.outcome.execution === 'UNKNOWN'&&value.feedback.reports.outcome.transactionHash===null&&value.feedback.reports.outcome.observationFinality==='NOT_OBSERVED'));
    await app.command(command('REFRESH_SNAPSHOT','verify-no-hidden-debit',state.revision));
    state=await app.state();
    assert.equal(state.capital.capacity.balanceRaw,raw(1000000),'Independent canonical read confirms Run agents submitted no input spend');
    const retryRun = await app.command(run);
    assert.equal(retryRun.reasonCode, 'IDEMPOTENT_RESULT_HISTORICAL_ONLY'); assert.equal((await app.state()).revision, state.revision);
    const amendmentDraft = structuredClone(state.authoring.draft.input); amendmentDraft.bufferDecimal = '60000';
    await app.command(command('SAVE_DRAFT', 'save-amendment', state.revision, {expectedAuthoringRevision: state.authoringRevision, draft: amendmentDraft}));
    state = await app.state();
    const secondReview = await app.command(command('REVIEW_DRAFT', 'review-amendment', state.revision, {expectedAuthoringRevision: state.authoringRevision}));
    state = await app.state();
    const deniedAmendment = await app.command(command('ACTIVATE_MANDATE', 'blocked-amendment', state.revision, {reviewId: secondReview.result.reviewId}));
    assert.equal(deniedAmendment.result.reasonCode, 'OUTSTANDING_HOLDS_BLOCK_POLICY_CHANGE');
    state = await app.state();
    assert.equal(state.capital.mandate.id, activePolicyId); assert.equal(state.capital.capacity.reserveFloorRaw, raw(400000));
    await app.command(command('PAUSE', 'pause-selected', state.revision));
    state = await app.state();
    assert.equal(state.capital.status, 'PAUSED'); assert.equal(state.capital.capacity.outstandingRaw, raw(600000));
    const paused = await app.command(command('RUN_AGENT', 'clock-paused', state.revision, {actorId: 'clock', protectionMode: 'OWNER_FLOOR'}));
    assert.equal(paused.result.reasonCode, 'LANE_PAUSED');
    const pausedState=await app.state();
    assert.equal(pausedState.agents.find(a=>a.actorId==='clock').result.status,'WAITING');
    assert.equal(pausedState.agents.find(a=>a.actorId==='clock').result.preflight,undefined,'An early WAITING response does not reuse prior populated acceptance fields');
    await app.command(command('RESUME', 'resume-selected', state.revision));
    state = await app.state();
    const beforeRestart = state.capital;
    app.close(); app = null;
    const authoring = new TowerAuthoringStore(join(setup.directory, 'authoring'), identity);
    const uncertainCommand = command('RUN_AGENTS', 'response-lost', state.revision);
    authoring.beginRequest('response-lost', uncertainCommand); authoring.close();
    app = await createTowerApp(setup.directory);
    const uncertain = await app.command(uncertainCommand);
    assert.equal(uncertain.reasonCode, 'REQUEST_UNCERTAIN_RECONCILE_STATE'); assert.equal(uncertain.historicalResult, null);
    state = await app.state(); assert.deepEqual(state.capital, beforeRestart);
    assert.equal(state.authoring.history.find(value => value.policyId === activePolicyId).status, 'ACTIVE');
    const locked = new DatabaseSync(join(setup.directory, 'authoring', 'authoring.sqlite')); locked.exec('BEGIN IMMEDIATE');
    try {await assert.rejects(app.command(command('PAUSE', 'locked-authoring', state.revision)), /locked|busy/i);} finally {locked.exec('ROLLBACK'); locked.close();}
    assert.equal((await app.state()).revision, state.revision, 'Busy authoring records cause no capital mutation');
    const runtime = await openTowerRuntime(setup.directory);
    const invalidated = await runtime.execute('INVALIDATE', state.revision, 'freeze-for-test', {reservationId: null, reasonCode: 'CONTROLLED_RECOVERY_UNAVAILABLE_TEST'});
    assert.equal(invalidated.decision, 'ACCEPTED');
    state = await app.state(); assert.equal(state.capital.status, 'FROZEN');
    const resumeFrozen = await app.command(command('RESUME', 'resume-frozen', state.revision));
    assert.equal(resumeFrozen.result.reasonCode, 'FROZEN_RECONSTRUCTION_UNSUPPORTED');
    state = await app.state();
    assert.equal(state.capital.status, 'FROZEN'); assert.equal(state.capital.capacity.outstandingRaw, raw(600000));
    const frozenRun = await app.command(command('RUN_AGENT', 'frozen-clock', state.revision, {actorId: 'clock', protectionMode: 'OWNER_FLOOR'}));
    assert.equal(frozenRun.result.reasonCode, 'LANE_FROZEN');
    await writeFile(join(output, 'app-acceptance.json'), JSON.stringify({status: 'VERIFIED_CONTROLLED', source: 'ACTUAL_LOCAL_APPLICATION_WITH_EXPLICIT_RECOVERY_FAILURE_TEST',
      sessionId: state.sessionId, finalCapital: state.capital, activePolicyId, selectedActors: ['clock', 'tide'], publicAcquisitionRequests: 0, executionRequests: 0}, null, 2) + '\n');
    console.log('F4 app acceptance evidence: ' + join(output, 'app-acceptance.json'));
  } finally {app?.close(); await setup.close();}
});
