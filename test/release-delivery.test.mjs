import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {REPOSITORY, REQUIRED_JOBS, RELEASE_REF, ACCEPTED_REF, PREVIOUS_REF,
  readPolicy, assertSourceContext, assertRollbackContext, assertBootstrapContext, assertVerifiedRun,
  assertCompletedVerifiedRun, validateManifest, assertAsset,
  planPromotion, refPushArguments, deliver, bootstrapInitial, rollbackPrevious, recoverAccepted} from '../scripts/release/core.mjs';

const old = '1'.repeat(40), candidate = '2'.repeat(40), newer = '3'.repeat(40);
const env = {GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: REPOSITORY, GITHUB_SHA: candidate, GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1'};
const event = {repository: {full_name: REPOSITORY, fork: false}, ref: 'refs/heads/main', deleted: false, after: candidate};
const gate = {id: 123, run_attempt: 1, head_sha: candidate, head_branch: 'main', event: 'push',
  repository: {full_name: REPOSITORY}, head_repository: {full_name: REPOSITORY}, path: '.github/workflows/ci.yml'};
const jobs = REQUIRED_JOBS.map(name => ({name, head_sha: candidate, status: 'completed', conclusion: 'success'}));

test('automatic delivery rejects fork, PR, non-main, unknown repository and mismatched source contexts', () => {
  assert.equal(assertSourceContext(env, event, candidate), candidate);
  for (const [changedEnv, changedEvent, head] of [
    [{...env, GITHUB_EVENT_NAME: 'pull_request'}, event, candidate],
    [{...env, GITHUB_REF: 'refs/heads/topic'}, event, candidate],
    [{...env, GITHUB_REPOSITORY: 'someone/aftercheck'}, event, candidate],
    [env, {...event, repository: {...event.repository, fork: true}}, candidate],
    [env, {...event, after: newer}, candidate], [env, event, newer],
    [{...env, GITHUB_RUN_ID: '123;write'}, event, candidate]
  ]) assert.throws(() => assertSourceContext(changedEnv, changedEvent, head));
});

test('every existing verification job must complete successfully on the exact candidate', () => {
  const context = {sourceSha: candidate, runId: '123', runAttempt: '1'};
  assertVerifiedRun(gate, jobs, context);
  for (const name of REQUIRED_JOBS) {
    for (const conclusion of ['failure', 'cancelled', 'skipped', null]) {
      assert.throws(() => assertVerifiedRun(gate, jobs.map(job => job.name === name ? {...job, conclusion} : job), context));
    }
    assert.throws(() => assertVerifiedRun(gate, jobs.filter(job => job.name !== name), context));
    assert.throws(() => assertVerifiedRun(gate, jobs.map(job => job.name === name ? {...job, head_sha: old} : job), context));
  }
  assert.throws(() => assertVerifiedRun({...gate, head_sha: old}, jobs, context));
  assert.throws(() => assertVerifiedRun({...gate, run_attempt: 2}, jobs, context));
  assert.throws(() => assertVerifiedRun({...gate, path: '.github/workflows/untrusted.yml'}, jobs, context));
});

test('delivery policy is explicit and fails closed on malformed or expanded configuration', () => {
  assert.equal(readPolicy({schemaVersion: 'aftercheck.release-policy.v1', enabled: false}), false);
  assert.equal(readPolicy({schemaVersion: 'aftercheck.release-policy.v1', enabled: true}), true);
  for (const value of [null, {}, {schemaVersion: 'other', enabled: true},
    {schemaVersion: 'aftercheck.release-policy.v1', enabled: 'true'},
    {schemaVersion: 'aftercheck.release-policy.v1', enabled: true, origin: 'https://other.invalid'}]) assert.throws(() => readPolicy(value));
});

test('initial acceptance requires a main dispatch, disabled policy, and bounded exact-source inputs', () => {
  const dispatch = {...env, GITHUB_EVENT_NAME: 'workflow_dispatch'};
  const request = {...event, inputs: {source_sha: old, verification_run_id: '456'}};
  const policy = {schemaVersion: 'aftercheck.release-policy.v1', enabled: false};
  assert.deepEqual(assertBootstrapContext(dispatch, request, candidate, policy), {sourceSha: old, verificationRunId: '456'});
  for (const [changedEnv, changedEvent, head, changedPolicy] of [
    [env, request, candidate, policy],
    [{...dispatch, GITHUB_REF: 'refs/heads/topic'}, request, candidate, policy],
    [{...dispatch, GITHUB_REPOSITORY: 'someone/aftercheck'}, request, candidate, policy],
    [{...dispatch, AFTERCHECK_AUTO_DEPLOY_PAUSED: 'true'}, request, candidate, policy],
    [dispatch, {...request, repository: {...event.repository, fork: true}}, candidate, policy],
    [dispatch, request, newer, policy],
    [dispatch, request, candidate, {...policy, enabled: true}],
    [dispatch, {...request, inputs: {...request.inputs, source_sha: 'main'}}, candidate, policy],
    [dispatch, {...request, inputs: {...request.inputs, verification_run_id: '456;command'}}, candidate, policy],
    [dispatch, {...request, inputs: {...request.inputs, verification_run_id: '9'.repeat(21)}}, candidate, policy],
    [dispatch, {...request, inputs: {...request.inputs, origin: 'https://other.invalid'}}, candidate, policy],
    [dispatch, {...request, inputs: {source_sha: old}}, candidate, policy]
  ]) assert.throws(() => assertBootstrapContext(changedEnv, changedEvent, head, changedPolicy));
});

test('initial acceptance rejects incomplete, unsuccessful, mismatched and unrelated verification runs', () => {
  const complete = {...gate, status: 'completed', conclusion: 'success'};
  const context = {sourceSha: candidate, runId: '123', runAttempt: '1'};
  assertCompletedVerifiedRun(complete, jobs, context);
  for (const change of [{status: 'in_progress'}, {conclusion: 'failure'}, {conclusion: 'cancelled'},
    {conclusion: 'skipped'}, {head_sha: old}, {head_branch: 'topic'}, {event: 'pull_request'},
    {id: 456}, {run_attempt: 2}, {path: '.github/workflows/bootstrap-public.yml'}]) {
    assert.throws(() => assertCompletedVerifiedRun({...complete, ...change}, jobs, context));
  }
  for (const name of REQUIRED_JOBS) {
    assert.throws(() => assertCompletedVerifiedRun(complete, jobs.filter(job => job.name !== name), context));
    assert.throws(() => assertCompletedVerifiedRun(complete, jobs.map(job => job.name === name ? {...job, conclusion: 'skipped'} : job), context));
  }
});

function manifest() {
  return {schemaVersion: 'aftercheck.public-release.v1', sourceSha: candidate, version: '0.2.0',
    uncommittedCandidate: false, financialAuthority: 'NONE', liveCoordination: false, publicFinancialAcquisition: false,
    mode: 'RETAINED_EVIDENCE_BROWSER_VERIFICATION', files: ['index.html', 'inspector.html', 'outcomes.html', 'report-viewer.html']
      .map(path => ({path, bytes: 1, sha256: createHash('sha256').update('x').digest('hex')}))};
}
test('public acceptance binds exact source, entry points, lengths and hashes with bounded inert paths', () => {
  const expected = manifest();
  assert.equal(validateManifest(expected, candidate).totalBytes, 4);
  assertAsset(Buffer.from('x'), expected.files[0]);
  assert.throws(() => assertAsset(Buffer.from('y'), expected.files[0]));
  assert.throws(() => assertAsset(Buffer.from('xx'), expected.files[0]));
  assert.throws(() => validateManifest(expected, old));
  for (const [field, value] of [['uncommittedCandidate', true], ['financialAuthority', 'SIGN'], ['liveCoordination', true], ['publicFinancialAcquisition', true]]) {
    assert.throws(() => validateManifest({...expected, [field]: value}, candidate));
  }
  for (const path of ['../secret', '/root', 'https://other.invalid/file', 'a?url=secret', '%2e%2e/x', '.env', 'release.json']) {
    const changed = structuredClone(expected); changed.files.push({...changed.files[0], path});
    assert.throws(() => validateManifest(changed, candidate));
  }
  const duplicate = structuredClone(expected); duplicate.files.push(duplicate.files[0]);
  assert.throws(() => validateManifest(duplicate, candidate));
  const oversized = structuredClone(expected); oversized.files[0].bytes = 9 * 1024 * 1024;
  assert.throws(() => validateManifest(oversized, candidate));
  assert.throws(() => validateManifest({...expected, files: expected.files.slice(1)}, candidate));
});

function state(overrides = {}) {
  const current = {main: candidate, release: old, accepted: old, previous: null, ...overrides};
  const writes = [], records = [], tags = new Map();
  const map = new Map([[RELEASE_REF, 'release'], [ACCEPTED_REF, 'accepted'], [PREVIOUS_REF, 'previous']]);
  const refs = {
    read: async () => ({...current}), isAncestor: (a, b) => a === old && b === candidate,
    readTag: async key => tags.get(key) ?? null,
    async update(updates) {
      for (const value of updates) assert.equal(map.has(value.ref) ? current[map.get(value.ref)] : tags.get(value.ref) ?? null, value.old, 'conditional write');
      writes.push(structuredClone(updates));
      for (const value of updates) {
        if (map.has(value.ref)) current[map.get(value.ref)] = value.next;
        else tags.set(value.ref, value.next);
      }
    }
  };
  return {current, writes, records, refs, tags, options: {sourceSha: candidate, refs,
    verifyGate: async () => {}, verifyPublic: async sha => ({sourceSha: sha}),
    verifyBrowser: async sha => ({sourceSha: sha}), record: value => records.push(value)}};
}
function initial(overrides = {}) {
  const s = state({release: old, accepted: null, previous: null, ...overrides});
  s.options.sourceSha = old;
  s.options.workflowSha = candidate;
  return s;
}
test('initial external acceptance records only its exact verified source and absence-leased tag atomically', async () => {
  const s = initial(); const observations = [];
  s.options.verifyGate = async () => { observations.push(['ci', old]); };
  s.options.verifyPublic = async sha => { observations.push(['bytes', sha]); return {status: 'PASS'}; };
  s.options.verifyBrowser = async sha => { observations.push(['browser', sha]); return {status: 'PASS'}; };
  const result = await bootstrapInitial(s.options);
  assert.equal(result.status, 'INITIAL_RELEASE_ACCEPTED');
  assert.equal(result.sourceSha, old);
  assert.equal(result.workflowSourceSha, candidate, 'Historical source and current workflow identity remain distinct');
  assert.equal(result.previousSourceSha, null);
  assert.deepEqual(observations, [['ci', old], ['bytes', old], ['browser', old]]);
  assert.deepEqual(s.current, {main: candidate, release: old, accepted: old, previous: null});
  assert.deepEqual(s.writes, [[{ref: ACCEPTED_REF, old: null, next: old},
    {ref: 'refs/tags/control-tower/' + old, old: null, next: old}]]);
  assert.equal(s.tags.get('refs/tags/control-tower/' + old), old);
});
test('initial acceptance refuses an existing baseline, unknown source branch, stale main or non-ancestor', async () => {
  for (const overrides of [{accepted: old}, {previous: old}, {release: null}, {release: newer}, {main: newer}]) {
    const s = initial(overrides);
    let inspected = false;
    s.options.verifyPublic = async () => { inspected = true; };
    await assert.rejects(bootstrapInitial(s.options));
    assert.equal(inspected, false);
    assert.equal(s.writes.length, 0);
  }
  const tagged = initial(); tagged.tags.set('refs/tags/control-tower/' + old, old);
  await assert.rejects(bootstrapInitial(tagged.options), /tag already exists/);
  assert.equal(tagged.writes.length, 0);
  const unrelated = initial(); unrelated.refs.isAncestor = () => false;
  await assert.rejects(bootstrapInitial(unrelated.options), /ancestor/);
  assert.equal(unrelated.writes.length, 0);
});
test('initial verification failures never establish refs or pretend an unavailable baseline was restored', async () => {
  for (const stage of ['verifyGate', 'verifyPublic', 'verifyBrowser']) {
    const s = initial();
    s.options[stage] = async () => { throw new Error('Controlled initial verification failure'); };
    await assert.rejects(bootstrapInitial(s.options), /Controlled initial verification failure/);
    assert.equal(s.writes.length, 0);
    assert.equal(s.current.accepted, null);
    assert.equal(s.tags.size, 0);
    assert.equal(s.records.at(-1).status, 'INITIAL_ACCEPTANCE_FAILED');
    assert.equal(s.records.at(-1).acceptanceRefsWriteAttempted, false);
    assert.equal(s.records.at(-1).rollbackAttempted, false);
    assert.equal(s.records.some(record => /ROLLBACK|RESTORED/.test(record.phase ?? record.status)), false);
  }
});
test('ref changes during initial public checks cannot create or overwrite accepted identities', async () => {
  for (const field of ['main', 'release', 'accepted', 'previous', 'tag']) {
    const s = initial();
    s.options.verifyBrowser = async () => {
      if (field === 'tag') s.tags.set('refs/tags/control-tower/' + old, newer);
      else s.current[field] = newer;
    };
    await assert.rejects(bootstrapInitial(s.options));
    assert.equal(s.writes.length, 0);
    assert.equal(s.records.at(-1).status, 'INITIAL_ACCEPTANCE_FAILED');
  }
});
test('initial acceptance lease rejection and post-write intervention remain explicit failures', async () => {
  const raced = initial(); const update = raced.refs.update;
  raced.refs.update = async updates => {
    raced.tags.set('refs/tags/control-tower/' + old, newer);
    return update(updates);
  };
  await assert.rejects(bootstrapInitial(raced.options), /conditional write/);
  assert.equal(raced.current.accepted, null, 'The tag lease rejects the entire acceptance update');
  assert.equal(raced.writes.length, 0);
  assert.equal(raced.records.at(-1).acceptanceRefsWriteAttempted, true);
  const changed = initial(); const write = changed.refs.update;
  changed.refs.update = async updates => { await write(updates); changed.current.release = newer; };
  await assert.rejects(bootstrapInitial(changed.options), /refs changed/);
  assert.equal(changed.records.at(-1).status, 'INITIAL_ACCEPTANCE_FAILED');
  assert.equal(changed.records.at(-1).acceptanceRefsWriteAttempted, true);
  assert.equal(changed.records.at(-1).rollbackAttempted, false);
  assert.equal(changed.writes.length, 1, 'No compensating overwrite of an external writer');
  assert.equal(changed.current.release, newer);
});
test('older successful workflows cannot promote a newer unverified main or overwrite accepted source', async () => {
  const s = state({main: newer});
  const result = await deliver(s.options);
  assert.equal(result.status, 'SKIPPED_SUPERSEDED');
  assert.equal(s.writes.length, 0);
  const missing = state({accepted: null});
  await assert.rejects(deliver(missing.options), /Initial externally accepted/);
  assert.equal(missing.writes.length, 0);
  assert.throws(() => planPromotion({main: candidate, release: newer, accepted: newer}, candidate, () => false), /descend/);
});
test('a changing main or unknown pending deployment prevents promotion', async () => {
  const s = state(); let reads = 0;
  const read = s.refs.read;
  s.refs.read = async () => { if (++reads === 2) s.current.main = newer; return read(); };
  assert.equal((await deliver(s.options)).status, 'SKIPPED_SUPERSEDED');
  assert.equal(s.writes.length, 0);
  const pending = state({release: newer});
  await assert.rejects(deliver(pending.options), /pending release/);
  assert.equal(pending.writes.length, 0);
});
test('complete external acceptance atomically records current, previous and immutable recovery identity', async () => {
  const s = state(); const observations = [];
  s.options.verifyPublic = async sha => { observations.push(['bytes', sha]); return {status: 'PASS'}; };
  s.options.verifyBrowser = async sha => { observations.push(['browser', sha]); return {status: 'PASS'}; };
  assert.equal((await deliver(s.options)).status, 'ACCEPTED');
  assert.deepEqual(observations, [['bytes', candidate], ['browser', candidate]]);
  assert.deepEqual(s.current, {main: candidate, release: candidate, accepted: candidate, previous: old});
  assert.equal(s.writes.length, 2);
  assert.equal(s.writes[1].length, 3);
  assert.equal(s.tags.get('refs/tags/control-tower/' + candidate), candidate);
});
test('failed public bytes or functionality triggers only a leased rollback and requires its actual reacceptance', async () => {
  for (const stage of ['verifyPublic', 'verifyBrowser']) {
    const s = state(); const observations = [];
    s.options[stage] = async sha => { observations.push(sha); if (sha === candidate) throw new Error('Controlled public failure'); return {status: 'PASS'}; };
    await assert.rejects(deliver(s.options), /prior accepted release was restored and reverified/);
    assert.deepEqual(observations, [candidate, old]);
    assert.equal(s.current.release, old);
    assert.equal(s.current.accepted, old);
    assert.equal(s.current.previous, null);
    assert.equal(s.tags.size, 0);
    assert.equal(s.records.at(-1).status, 'ROLLED_BACK_AFTER_FAILURE');
  }
});
test('a failed rollback or competing deployment is never reported as recovery', async () => {
  const unavailable = state(); unavailable.options.verifyPublic = async () => { throw new Error('Still unavailable'); };
  await assert.rejects(deliver(unavailable.options), /Still unavailable/);
  assert.equal(unavailable.records.some(x => x.status === 'ROLLED_BACK_AFTER_FAILURE'), false);
  const competing = state(); competing.options.verifyPublic = async () => { competing.current.release = newer; throw new Error('Mismatch'); };
  await assert.rejects(deliver(competing.options), /later ref change prevents/);
  assert.equal(competing.writes.length, 1);
  assert.equal(competing.current.release, newer);
});

test('manual rollback accepts only its previously accepted immutable source and verifies restoration', async () => {
  const dispatch = {...env, GITHUB_EVENT_NAME: 'workflow_dispatch'};
  assertRollbackContext(dispatch, event, candidate);
  assert.throws(() => assertRollbackContext(env, event, candidate));
  assert.throws(() => assertRollbackContext({...dispatch, GITHUB_REF: 'refs/heads/topic'}, event, candidate));
  const s = state({release: candidate, accepted: candidate, previous: old});
  await assert.rejects(rollbackPrevious(s.options), /immutable source tag/);
  assert.equal(s.writes.length, 0);
  s.tags.set('refs/tags/control-tower/' + old, old);
  assert.equal((await rollbackPrevious(s.options)).status, 'MANUAL_ROLLBACK_ACCEPTED');
  assert.deepEqual(s.current, {main: candidate, release: old, accepted: old, previous: candidate});
  assert.equal(s.writes.at(-1).length, 2);
});
test('manual rollback verification failure restores current release without switching acceptance pointers', async () => {
  const s = state({release: candidate, accepted: candidate, previous: old});
  s.tags.set('refs/tags/control-tower/' + old, old);
  s.options.verifyPublic = async sha => { if (sha === old) throw new Error('Unavailable old release'); };
  await assert.rejects(rollbackPrevious(s.options), /existing accepted release was restored/);
  assert.deepEqual(s.current, {main: candidate, release: candidate, accepted: candidate, previous: old});
  assert.equal(s.records.at(-1).status, 'MANUAL_ROLLBACK_REFUSED_CURRENT_RESTORED');
});
test('interrupted releases recover only to the recorded accepted source without changing accounting history', async () => {
  const s = state({release: candidate});
  s.tags.set('refs/tags/control-tower/' + old, old);
  assert.equal((await recoverAccepted(s.options)).status, 'LAST_ACCEPTED_RELEASE_REVERIFIED');
  assert.deepEqual(s.current, {main: candidate, release: old, accepted: old, previous: null});
  assert.deepEqual(s.writes, [[{ref: RELEASE_REF, old: candidate, next: old}]]);
});

test('actual Git atomic lease rejects a stale write without partially advancing recovery refs', t => {
  const directory = mkdtempSync(join(tmpdir(), 'aftercheck-release-cas-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const repository = join(directory, 'repo'), remote = join(directory, 'remote.git');
  function git(args, cwd = directory, success = true) {
    const result = spawnSync('git', args, {cwd, encoding: 'utf8', env: {...process.env,
      GIT_AUTHOR_NAME: 'Release test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Release test', GIT_COMMITTER_EMAIL: 'test@example.invalid'}});
    if (success) assert.equal(result.status, 0, result.stderr);
    return result;
  }
  git(['init', '--bare', remote]); git(['init', repository]);
  writeFileSync(join(repository, 'file.txt'), 'original\n');
  git(['add', '.'], repository); git(['commit', '-m', 'Initial disposable test revision'], repository);
  const a = git(['rev-parse', 'HEAD'], repository).stdout.trim();
  writeFileSync(join(repository, 'file.txt'), 'candidate\n');
  git(['commit', '-am', 'Candidate disposable test revision'], repository);
  const b = git(['rev-parse', 'HEAD'], repository).stdout.trim();
  git(refPushArguments([{ref: RELEASE_REF, old: null, next: a}, {ref: ACCEPTED_REF, old: null, next: a}], remote), repository);
  // Another accepted writer advances the release. The stale attempt includes a
  // second ref, which must remain absent when the first lease is rejected.
  git(refPushArguments([{ref: RELEASE_REF, old: a, next: b}], remote), repository);
  const stale = git(refPushArguments([{ref: RELEASE_REF, old: a, next: a}, {ref: PREVIOUS_REF, old: null, next: a}], remote), repository, false);
  assert.notEqual(stale.status, 0);
  const actual = git(['ls-remote', '--refs', remote], repository).stdout;
  assert.match(actual, new RegExp(b + '\\s+' + RELEASE_REF));
  assert.doesNotMatch(actual, /refs\/heads\/release\/previous/);
  assert.throws(() => refPushArguments([{ref: 'refs/heads/main', old: a, next: b}], remote));
  const tag = 'refs/tags/control-tower/' + b;
  // Bootstrap creates both identities in one push. An intervening tag writer
  // must reject an otherwise valid new accepted ref without partial mutation.
  const otherRemote = join(directory, 'initial.git');
  git(['init', '--bare', otherRemote]);
  git(refPushArguments([{ref: tag, old: null, next: a}], otherRemote), repository);
  const raced = git(refPushArguments([{ref: ACCEPTED_REF, old: null, next: b},
    {ref: tag, old: null, next: b}], otherRemote), repository, false);
  assert.notEqual(raced.status, 0);
  const untouched = git(['ls-remote', '--refs', otherRemote], repository).stdout;
  assert.doesNotMatch(untouched, /refs\/heads\/release\/accepted/);
  assert.match(untouched, new RegExp(a + '\\s+' + tag));
});

test('write permission is scoped to the gated main-only release job and financial acquisition remains absent', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const release = workflow.match(/^  release:\n([\s\S]*?)(?=^  [a-z][a-z-]+:\n|(?![\s\S]))/m)?.[1];
  assert.ok(release);
  assert.match(release, /needs: \[test, browser, outcome-evm\]/);
  assert.match(release, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  assert.match(release, /github\.repository == 'denchik37\/aftercheck'/);
  assert.match(release, /group: aftercheck-public-release\s+cancel-in-progress: false/);
  assert.match(release, /ref: \$\{\{ github.sha \}\}/);
  assert.match(release, /persist-credentials: false/);
  assert.match(release, /node scripts\/release\/deliver.mjs --check-policy/);
  assert.doesNotMatch(release, /secrets\.|CRE_API_KEY|UNISWAP_API_KEY|RPC_URL|workflow_run/);
  assert.equal((workflow.match(/contents: write/g) ?? []).length, 1);
});

test('initial acceptance workflow keeps a fixed repository, main checkout, serialized lock and no input shell interpolation', () => {
  const workflow = readFileSync(new URL('../.github/workflows/bootstrap-public.yml', import.meta.url), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /github\.repository == 'denchik37\/aftercheck'/);
  assert.match(workflow, /group: aftercheck-public-release\s+cancel-in-progress: false/);
  assert.match(workflow, /ref: \$\{\{ github.sha \}\}/);
  assert.match(workflow, /fetch-depth: 0\s+persist-credentials: false/);
  assert.match(workflow, /contents: write\s+actions: read/);
  assert.match(workflow, /run: node scripts\/release\/deliver.mjs --bootstrap/);
  assert.match(workflow, /GITHUB_TOKEN: \$\{\{ github.token \}\}/);
  assert.doesNotMatch(workflow, /\$\{\{\s*(?:github\.event\.)?inputs\.|secrets\.|CRE_API_KEY|UNISWAP_API_KEY|RPC_URL|workflow_run/);
  assert.equal((workflow.match(/contents: write/g) ?? []).length, 1);
});
