import {createHash} from 'node:crypto';

export const REPOSITORY = 'denchik37/aftercheck';
export const PUBLIC_ORIGIN = 'https://aftercheck-control-tower-p5fhe.ondigitalocean.app/';
export const RELEASE_REF = 'refs/heads/release/digitalocean';
export const ACCEPTED_REF = 'refs/heads/release/accepted';
export const PREVIOUS_REF = 'refs/heads/release/previous';
export const REQUIRED_JOBS = ['test', 'browser', 'outcome-evm'];
const SHA = /^[0-9a-f]{40}$/;
const HASH = /^[0-9a-f]{64}$/;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

export function readPolicy(value) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), 'Invalid release policy');
  requireValue(Object.keys(value).sort().join(',') === 'enabled,schemaVersion', 'Unexpected release policy fields');
  requireValue(value.schemaVersion === 'aftercheck.release-policy.v1' && typeof value.enabled === 'boolean', 'Unsupported release policy');
  return value.enabled;
}

export function assertSourceContext(env, event, checkoutSha) {
  requireValue(env.GITHUB_ACTIONS === 'true', 'Delivery requires GitHub Actions');
  requireValue(env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/main', 'Only a main push may promote');
  requireValue(env.GITHUB_REPOSITORY === REPOSITORY && event?.repository?.full_name === REPOSITORY, 'Unexpected delivery repository');
  requireValue(event.repository.fork === false && event.ref === 'refs/heads/main' && event.deleted === false, 'Unexpected push context');
  requireValue(SHA.test(env.GITHUB_SHA ?? '') && event.after === env.GITHUB_SHA && checkoutSha === env.GITHUB_SHA, 'Source revision mismatch');
  requireValue(/^\d+$/.test(env.GITHUB_RUN_ID ?? '') && /^[1-9]\d*$/.test(env.GITHUB_RUN_ATTEMPT ?? ''), 'Invalid workflow identity');
  return env.GITHUB_SHA;
}

export function assertRollbackContext(env, event, checkoutSha) {
  requireValue(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF === 'refs/heads/main', 'Manual rollback requires a main-branch workflow dispatch');
  requireValue(env.GITHUB_REPOSITORY === REPOSITORY && event?.repository?.full_name === REPOSITORY && event.repository.fork === false, 'Unexpected rollback repository');
  requireValue(SHA.test(env.GITHUB_SHA ?? '') && checkoutSha === env.GITHUB_SHA, 'Rollback workflow source mismatch');
  requireValue(/^\d+$/.test(env.GITHUB_RUN_ID ?? '') && /^[1-9]\d*$/.test(env.GITHUB_RUN_ATTEMPT ?? ''), 'Invalid rollback workflow identity');
}

export function assertBootstrapContext(env, event, checkoutSha, policy) {
  assertRollbackContext(env, event, checkoutSha);
  requireValue(readPolicy(policy) === false, 'Initial acceptance requires the reviewed automatic-delivery policy to remain disabled');
  requireValue(env.AFTERCHECK_AUTO_DEPLOY_PAUSED !== 'true', 'Initial acceptance is blocked by the emergency pause');
  requireValue(event.inputs && Object.keys(event.inputs).sort().join(',') === 'source_sha,verification_run_id', 'Unexpected initial acceptance inputs');
  requireValue(SHA.test(event.inputs.source_sha ?? ''), 'Initial acceptance requires an exact source SHA');
  requireValue(/^[1-9]\d{0,19}$/.test(event.inputs.verification_run_id ?? ''), 'Initial acceptance requires an exact verification run ID');
  return {sourceSha: event.inputs.source_sha, verificationRunId: event.inputs.verification_run_id};
}

export function assertVerifiedRun(run, jobs, {sourceSha, runId, runAttempt}) {
  requireValue(String(run.id) === String(runId) && String(run.run_attempt) === String(runAttempt), 'Workflow run identity mismatch');
  requireValue(run.head_sha === sourceSha && run.head_branch === 'main' && run.event === 'push', 'Workflow did not verify this main source');
  requireValue(run.repository?.full_name === REPOSITORY && run.head_repository?.full_name === REPOSITORY, 'Untrusted workflow repository');
  requireValue(run.path === '.github/workflows/ci.yml', 'Unexpected verification workflow');
  requireValue(Array.isArray(jobs) && jobs.length <= 100, 'Invalid verification jobs');
  for (const name of REQUIRED_JOBS) {
    const matches = jobs.filter(job => job.name === name);
    requireValue(matches.length === 1 && matches[0].status === 'completed' && matches[0].conclusion === 'success', 'Required verification failed or missing: ' + name);
    requireValue(matches[0].head_sha === sourceSha, 'Verification job source mismatch: ' + name);
  }
}

export function assertCompletedVerifiedRun(run, jobs, context) {
  assertVerifiedRun(run, jobs, context);
  requireValue(run.status === 'completed' && run.conclusion === 'success', 'Initial acceptance requires a completed successful verification run');
}

export function validateManifest(value, sourceSha) {
  requireValue(value?.schemaVersion === 'aftercheck.public-release.v1' && value.sourceSha === sourceSha && SHA.test(sourceSha), 'Public manifest source mismatch');
  requireValue(typeof value.version === 'string' && value.version.length > 0 && value.version.length <= 80, 'Invalid application version');
  requireValue(value.mode === 'RETAINED_EVIDENCE_BROWSER_VERIFICATION', 'Unsupported public authority mode');
  requireValue(value.uncommittedCandidate === false && value.financialAuthority === 'NONE' &&
    value.liveCoordination === false && value.publicFinancialAcquisition === false, 'Public release authority or source boundary mismatch');
  requireValue(Array.isArray(value.files) && value.files.length > 0 && value.files.length <= 512, 'Invalid public asset inventory');
  const paths = new Set();
  let total = 0;
  for (const file of value.files) {
    requireValue(file && typeof file.path === 'string' && /^[a-zA-Z0-9_-]+(?:[./][a-zA-Z0-9_-]+)*$/.test(file.path), 'Unsafe public asset path');
    requireValue(file.path !== 'release.json' && !paths.has(file.path), 'Duplicate or recursive manifest asset');
    requireValue(HASH.test(file.sha256 ?? '') && Number.isSafeInteger(file.bytes) && file.bytes > 0 && file.bytes <= 8_000_000, 'Invalid public asset identity');
    paths.add(file.path);
    total += file.bytes;
  }
  requireValue(total <= 12 * 1024 * 1024, 'Public distribution exceeds delivery byte limit');
  requireValue(paths.has('index.html') && paths.has('inspector.html') && paths.has('outcomes.html') && paths.has('report-viewer.html'), 'Required public entry points are missing');
  return {files: value.files, totalBytes: total};
}

export function assertAsset(bytes, expected) {
  requireValue(bytes.length === expected.bytes && createHash('sha256').update(bytes).digest('hex') === expected.sha256, 'Public asset byte mismatch: ' + expected.path);
}

export function refPushArguments(updates, remote) {
  requireValue(Array.isArray(updates) && updates.length > 0 && updates.length <= 3, 'Invalid release update set');
  const allowed = [RELEASE_REF, ACCEPTED_REF, PREVIOUS_REF];
  const names = new Set();
  for (const item of updates) {
    requireValue(item && (allowed.includes(item.ref) || /^refs\/tags\/control-tower\/[0-9a-f]{40}$/.test(item.ref)) &&
      SHA.test(item.next) && (item.old === null || SHA.test(item.old)), 'Invalid release ref update');
    requireValue(!names.has(item.ref), 'Duplicate release ref update');
    names.add(item.ref);
  }
  return ['push', '--atomic', '--porcelain',
    ...updates.map(item => '--force-with-lease=' + item.ref + ':' + (item.old ?? '')),
    remote, ...updates.map(item => item.next + ':' + item.ref)];
}

export function planPromotion(refs, candidate, isAncestor) {
  requireValue(SHA.test(candidate), 'Invalid candidate revision');
  if (refs.main !== candidate) return {status: 'SKIPPED_SUPERSEDED'};
  requireValue(SHA.test(refs.accepted ?? ''), 'Initial externally accepted release must be recorded before automatic delivery');
  requireValue(refs.release === refs.accepted, 'Release branch is not at the last accepted revision; reconcile the pending release first');
  if (candidate === refs.accepted) return {status: 'ALREADY_ACCEPTED'};
  requireValue(isAncestor(refs.accepted, candidate), 'Candidate must descend from the last accepted release');
  return {status: 'PROMOTE', from: refs.accepted, to: candidate};
}

// This only accepts a separately deployed initial source. It never creates or
// advances the provider's branch and cannot invent a rollback target. The
// selected source may be an earlier verified main ancestor; the workflow and
// public source identities remain separate in the retained acceptance record.
export async function bootstrapInitial({sourceSha, workflowSha, refs, verifyGate, verifyPublic, verifyBrowser, record}) {
  requireValue(SHA.test(sourceSha) && SHA.test(workflowSha), 'Invalid initial acceptance source');
  const tag = 'refs/tags/control-tower/' + sourceSha;
  let acceptanceRefsWriteAttempted = false;
  function requireInitialState(current) {
    requireValue(current.main === workflowSha, 'Main changed since initial acceptance was dispatched');
    requireValue(current.release === sourceSha, 'Initial deployment branch does not match the selected source');
    requireValue(current.accepted === null && current.previous === null, 'Initial acceptance refs already exist');
  }
  try {
    await verifyGate();
    const before = await refs.read();
    requireInitialState(before);
    requireValue(sourceSha === workflowSha || refs.isAncestor(sourceSha, workflowSha), 'Initial source must be a verified ancestor of current main');
    requireValue(await refs.readTag(tag) === null, 'Initial source acceptance tag already exists');
    record({phase: 'INITIAL_ACCEPTANCE_STARTED', sourceSha, workflowSourceSha: workflowSha});
    const content = await verifyPublic(sourceSha);
    const browser = await verifyBrowser(sourceSha);
    requireInitialState(await refs.read());
    requireValue(await refs.readTag(tag) === null, 'Initial acceptance tag changed during verification');
    acceptanceRefsWriteAttempted = true;
    await refs.update([
      {ref: ACCEPTED_REF, old: null, next: sourceSha},
      {ref: tag, old: null, next: sourceSha}
    ]);
    // The shared workflow lock serializes cooperating release jobs. Manual
    // repository writers remain a trust boundary, so also inspect post-write
    // refs and never report acceptance after observing an intervening change.
    const after = await refs.read();
    requireValue(after.main === workflowSha && after.release === sourceSha && after.accepted === sourceSha &&
      after.previous === null && await refs.readTag(tag) === sourceSha, 'Initial acceptance refs changed; reconcile the observed state before delivery');
    const result = {status: 'INITIAL_RELEASE_ACCEPTED', sourceSha, workflowSourceSha: workflowSha,
      previousSourceSha: null, content, browser};
    record(result);
    return result;
  } catch (error) {
    record({status: 'INITIAL_ACCEPTANCE_FAILED', sourceSha, workflowSourceSha: workflowSha,
      acceptanceRefsWriteAttempted, rollbackAttempted: false, reason: error.message});
    throw error;
  }
}

// Every ref mutation is leased. The adapter implements one atomic Git push for
// an update set, so a competing writer cannot be silently overwritten.
export async function deliver({sourceSha, refs, verifyGate, verifyPublic, verifyBrowser, record}) {
  await verifyGate();
  const before = await refs.read();
  const plan = planPromotion(before, sourceSha, (a, b) => refs.isAncestor(a, b));
  record({phase: 'PLAN', ...plan});
  if (plan.status !== 'PROMOTE') return plan;
  // Repeat after the gate and immediately before the conditional push. A new
  // main commit can never be substituted for sourceSha.
  const ready = await refs.read();
  if (ready.main !== sourceSha) {
    const result = {status: 'SKIPPED_SUPERSEDED'};
    record(result);
    return result;
  }
  requireValue(ready.accepted === before.accepted && ready.release === before.release, 'Release changed before promotion');
  await refs.update([{ref: RELEASE_REF, old: before.release, next: sourceSha}]);
  record({phase: 'PROMOTED', sourceSha, rollbackSourceSha: before.accepted});
  try {
    const content = await verifyPublic(sourceSha);
    const browser = await verifyBrowser(sourceSha);
    const after = await refs.read();
    requireValue(after.release === sourceSha && after.accepted === before.accepted, 'Release changed during public acceptance');
    const tag = 'refs/tags/control-tower/' + sourceSha;
    const priorTag = await refs.readTag(tag);
    requireValue(priorTag === null || priorTag === sourceSha, 'Accepted release tag conflicts');
    const updates = [
      {ref: ACCEPTED_REF, old: before.accepted, next: sourceSha},
      {ref: PREVIOUS_REF, old: after.previous, next: before.accepted}
    ];
    if (priorTag === null) updates.push({ref: tag, old: null, next: sourceSha});
    await refs.update(updates);
    const result = {status: 'ACCEPTED', sourceSha, previousSourceSha: before.accepted, content, browser};
    record(result);
    return result;
  } catch (error) {
    record({phase: 'ACCEPTANCE_FAILED', sourceSha, reason: error.message});
    const current = await refs.read();
    if (current.release !== sourceSha || current.accepted !== before.accepted) {
      record({status: 'FAILED_INTERVENING_RELEASE', sourceSha, rollbackAttempted: false});
      throw new Error('Public acceptance failed; a later ref change prevents automatic rollback');
    }
    await refs.update([{ref: RELEASE_REF, old: sourceSha, next: before.accepted}]);
    record({phase: 'ROLLBACK_REQUESTED', sourceSha: before.accepted});
    // The existing immutable source can be rebuilt in a detached worktree by
    // the production adapter. Public bytes and browser functionality must both
    // be re-established; moving a branch is not a successful rollback claim.
    await verifyPublic(before.accepted);
    await verifyBrowser(before.accepted);
    record({status: 'ROLLED_BACK_AFTER_FAILURE', failedSourceSha: sourceSha, sourceSha: before.accepted});
    throw new Error('Public acceptance failed; the prior accepted release was restored and reverified');
  }
}

// The manual recovery workflow chooses only the previously accepted source.
// It has no arbitrary branch/SHA input and shares the automatic-delivery lock.
export async function rollbackPrevious({refs, verifyPublic, verifyBrowser, record}) {
  const before = await refs.read();
  requireValue(SHA.test(before.accepted ?? '') && SHA.test(before.previous ?? '') && before.accepted !== before.previous, 'Two distinct accepted releases are required for rollback');
  requireValue(before.release === before.accepted, 'A pending release must be reconciled before manual rollback');
  requireValue(await refs.readTag('refs/tags/control-tower/' + before.previous) === before.previous, 'Previous release lacks its accepted immutable source tag');
  await refs.update([{ref: RELEASE_REF, old: before.release, next: before.previous}]);
  record({phase: 'MANUAL_ROLLBACK_REQUESTED', sourceSha: before.previous, priorSourceSha: before.accepted});
  try {
    await verifyPublic(before.previous);
    await verifyBrowser(before.previous);
    const current = await refs.read();
    requireValue(current.release === before.previous && current.accepted === before.accepted && current.previous === before.previous, 'Release changed during rollback verification');
    await refs.update([
      {ref: ACCEPTED_REF, old: before.accepted, next: before.previous},
      {ref: PREVIOUS_REF, old: before.previous, next: before.accepted}
    ]);
    const result = {status: 'MANUAL_ROLLBACK_ACCEPTED', sourceSha: before.previous, previousSourceSha: before.accepted};
    record(result);
    return result;
  } catch (error) {
    record({phase: 'MANUAL_ROLLBACK_FAILED', reason: error.message});
    const current = await refs.read();
    requireValue(current.release === before.previous && current.accepted === before.accepted, 'Intervening release prevents rollback recovery');
    await refs.update([{ref: RELEASE_REF, old: before.previous, next: before.accepted}]);
    await verifyPublic(before.accepted);
    await verifyBrowser(before.accepted);
    record({status: 'MANUAL_ROLLBACK_REFUSED_CURRENT_RESTORED', sourceSha: before.accepted});
    throw new Error('Requested rollback failed verification; the existing accepted release was restored');
  }
}

export async function recoverAccepted({refs, verifyPublic, verifyBrowser, record}) {
  const before = await refs.read();
  requireValue(SHA.test(before.accepted ?? '') && SHA.test(before.release ?? ''), 'Accepted source and current release are required for recovery');
  requireValue(await refs.readTag('refs/tags/control-tower/' + before.accepted) === before.accepted, 'Accepted recovery source lacks its immutable tag');
  if (before.release !== before.accepted) {
    await refs.update([{ref: RELEASE_REF, old: before.release, next: before.accepted}]);
    record({phase: 'INTERRUPTED_RELEASE_RECOVERY_REQUESTED', sourceSha: before.accepted, interruptedSourceSha: before.release});
  }
  await verifyPublic(before.accepted);
  await verifyBrowser(before.accepted);
  const current = await refs.read();
  requireValue(current.release === before.accepted && current.accepted === before.accepted, 'Release changed during recovery verification');
  const result = {status: 'LAST_ACCEPTED_RELEASE_REVERIFIED', sourceSha: before.accepted};
  record(result);
  return result;
}
