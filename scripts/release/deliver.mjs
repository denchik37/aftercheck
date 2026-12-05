#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, mkdtempSync, rmSync, lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {REPOSITORY, PUBLIC_ORIGIN, RELEASE_REF, ACCEPTED_REF, PREVIOUS_REF,
  assertSourceContext, assertRollbackContext, assertBootstrapContext, assertVerifiedRun, assertCompletedVerifiedRun,
  readPolicy, validateManifest, assertAsset, refPushArguments, deliver, bootstrapInitial, rollbackPrevious, recoverAccepted} from './core.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const policy = JSON.parse(readFileSync(join(root, '.do/release-policy.json'), 'utf8'));
const enabled = readPolicy(policy) && process.env.AFTERCHECK_AUTO_DEPLOY_PAUSED !== 'true';
if (process.argv.slice(2).join(' ') === '--check-policy') {
  console.log('enabled=' + enabled);
  process.exit(0);
}
const rollback = process.argv.slice(2).join(' ') === '--rollback';
const bootstrap = process.argv.slice(2).join(' ') === '--bootstrap';
if (process.argv.length !== 2 && !rollback && !bootstrap) throw new Error('Unsupported delivery arguments');

const out = join(root, 'output/release');
mkdirSync(out, {recursive: true});
const log = join(out, 'events.jsonl');
function record(event) {
  const entry = {observedAt: new Date().toISOString(), ...event};
  appendFileSync(log, JSON.stringify(entry) + '\n');
  writeFileSync(join(out, 'result.json'), JSON.stringify(entry, null, 2) + '\n');
  console.log(JSON.stringify(entry));
}
if (!enabled && !rollback && !bootstrap) {
  record({status: 'SKIPPED_DISABLED', reason: 'Reviewed release policy or emergency pause disables automatic delivery'});
  process.exit(0);
}

const remote = 'https://github.com/' + REPOSITORY + '.git';
const env = process.env;
const scratch = mkdtempSync(join(tmpdir(), 'aftercheck-release-'));
const askpass = join(scratch, 'askpass.sh');
writeFileSync(askpass, '#!/bin/sh\ncase "$1" in\n  *Username*) printf "x-access-token\\n" ;;\n  *) printf "%s\\n" "$GITHUB_TOKEN" ;;\nesac\n', {mode: 0o700});
const gitEnv = {...env, GIT_ASKPASS: askpass, GIT_TERMINAL_PROMPT: '0'};
const publicEnv = {...env};
delete publicEnv.GITHUB_TOKEN;
delete publicEnv.GH_TOKEN;
delete publicEnv.NODE_OPTIONS;
const worktrees = new Map();

function git(args, cwd = root) {
  const result = spawnSync('git', args, {cwd, env: gitEnv, encoding: 'utf8', timeout: 60_000, maxBuffer: 2 * 1024 * 1024});
  if (result.status !== 0) throw new Error('Git ' + args[0] + ' failed (exit ' + result.status + ')');
  return result.stdout.trim();
}
function readRemote(refNames) {
  const output = git(['ls-remote', '--refs', remote, ...refNames]);
  const result = new Map();
  if (!output) return result;
  for (const line of output.split('\n')) {
    const [sha, ref] = line.split('\t');
    if (!/^[0-9a-f]{40}$/.test(sha) || !refNames.includes(ref) || result.has(ref)) throw new Error('Unexpected remote ref response');
    result.set(ref, sha);
  }
  return result;
}
const refs = {
  async read() {
    const found = readRemote(['refs/heads/main', RELEASE_REF, ACCEPTED_REF, PREVIOUS_REF]);
    return {main: found.get('refs/heads/main') ?? null, release: found.get(RELEASE_REF) ?? null,
      accepted: found.get(ACCEPTED_REF) ?? null, previous: found.get(PREVIOUS_REF) ?? null};
  },
  isAncestor(older, newer) {
    const result = spawnSync('git', ['merge-base', '--is-ancestor', older, newer], {cwd: root, env: gitEnv, timeout: 10_000});
    if (result.status !== 0 && result.status !== 1) throw new Error('Cannot establish release ancestry');
    return result.status === 0;
  },
  async readTag(ref) { return readRemote([ref]).get(ref) ?? null; },
  async update(updates) {
    git(refPushArguments(updates, remote));
  }
};

async function boundedResponse(response, maxBytes) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error('HTTP response unavailable (' + response.status + ')');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('HTTP response exceeds expected byte limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function github(path) {
  const response = await fetch('https://api.github.com/repos/' + REPOSITORY + path, {
    redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: {Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + env.GITHUB_TOKEN,
      'X-GitHub-Api-Version': '2022-11-28'}
  });
  const bytes = await boundedResponse(response, 2 * 1024 * 1024);
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { throw new Error('GitHub verification metadata is not valid JSON'); }
}
async function verifyGate(sourceSha) {
  const run = await github('/actions/runs/' + env.GITHUB_RUN_ID);
  const result = await github('/actions/runs/' + env.GITHUB_RUN_ID + '/jobs?filter=latest&per_page=100');
  if (result.total_count > 100) throw new Error('Verification job count exceeds supported bounded response');
  assertVerifiedRun(run, result.jobs, {sourceSha, runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT});
  record({phase: 'EXACT_SOURCE_CI_VERIFIED', sourceSha, workflowRunId: env.GITHUB_RUN_ID, workflowRunAttempt: env.GITHUB_RUN_ATTEMPT});
}

async function verifyBootstrapGate(sourceSha, verificationRunId) {
  const run = await github('/actions/runs/' + verificationRunId);
  if (!Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) throw new Error('Invalid initial verification attempt');
  // Pin the completed attempt rather than mixing a run snapshot with the jobs
  // of a concurrently requested rerun.
  const runAttempt = String(run.run_attempt);
  const result = await github('/actions/runs/' + verificationRunId + '/attempts/' + runAttempt + '/jobs?per_page=100');
  if (!Number.isSafeInteger(result.total_count) || result.total_count < 0 || result.total_count > 100 ||
      !Array.isArray(result.jobs) || result.jobs.length !== result.total_count) throw new Error('Invalid bounded initial verification jobs');
  assertCompletedVerifiedRun(run, result.jobs, {sourceSha, runId: verificationRunId, runAttempt});
  record({phase: 'INITIAL_SOURCE_CI_VERIFIED', sourceSha, verificationRunId, verificationRunAttempt: runAttempt,
    acceptanceWorkflowRunId: env.GITHUB_RUN_ID, acceptanceWorkflowRunAttempt: env.GITHUB_RUN_ATTEMPT});
}

function sourceRoot(sourceSha) {
  if (sourceSha === env.GITHUB_SHA) return root;
  if (worktrees.has(sourceSha)) return worktrees.get(sourceSha);
  const purpose = bootstrap ? 'bootstrap' : 'rollback';
  const path = join(scratch, purpose + '-' + sourceSha);
  git(['worktree', 'add', '--detach', path, sourceSha]);
  worktrees.set(sourceSha, path);
  // Rollback builds only previously accepted source; bootstrap builds only its
  // exact verified main ancestor after the CI and ref checks. No install hooks,
  // downloaded scripts, secrets or provider credentials enter this process.
  const result = spawnSync(process.execPath, ['scripts/build-public-release.mjs'], {
    cwd: path, env: {...publicEnv, PUBLIC_RELEASE_SOURCE_SHA: sourceSha}, encoding: 'utf8', timeout: 60_000, maxBuffer: 1024 * 1024
  });
  writeFileSync(join(out, purpose + '-build.log'), result.stdout + result.stderr);
  if (result.status !== 0) throw new Error('Selected source could not be rebuilt for ' + purpose + ' verification');
  return path;
}

function localBuild(sourceSha) {
  const checkout = sourceRoot(sourceSha);
  const directory = join(checkout, 'build/public');
  const manifestBytes = readFileSync(join(directory, 'release.json'));
  if (manifestBytes.length > 512 * 1024) throw new Error('Release manifest exceeds byte limit');
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const inventory = validateManifest(manifest, sourceSha);
  for (const file of inventory.files) {
    const path = resolve(directory, file.path);
    if (!path.startsWith(directory + '/') || !lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) throw new Error('Unsafe local release artifact');
    assertAsset(readFileSync(path), file);
  }
  return {checkout, directory, manifestBytes, ...inventory};
}
async function publicGet(path, sourceSha, maxBytes) {
  const url = new URL(path, PUBLIC_ORIGIN);
  if (url.origin !== new URL(PUBLIC_ORIGIN).origin) throw new Error('Public verification origin changed');
  url.searchParams.set('release_check', sourceSha + '-' + env.GITHUB_RUN_ID + '-' + env.GITHUB_RUN_ATTEMPT);
  return boundedResponse(await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: {'Cache-Control': 'no-cache', Accept: '*/*'}}), maxBytes);
}
async function verifyPublic(sourceSha) {
  const build = localBuild(sourceSha);
  let visible = false;
  for (let attempt = 1; attempt <= 40; attempt++) {
    try {
      const actual = await publicGet('release.json', sourceSha, 512 * 1024);
      if (actual.equals(build.manifestBytes)) { visible = true; break; }
      record({phase: 'WAITING_FOR_RELEASE', sourceSha, attempt, reason: 'Expected release manifest is not yet served'});
    } catch (error) {
      record({phase: 'WAITING_FOR_RELEASE', sourceSha, attempt, reason: error.message});
    }
    if (attempt < 40) await delay(15_000);
  }
  if (!visible) throw new Error('Expected public release did not become available within the bounded deployment window');
  const verified = [];
  for (let start = 0; start < build.files.length; start += 4) {
    const results = await Promise.allSettled(build.files.slice(start, start + 4).map(async file => {
      const actual = await publicGet(file.path, sourceSha, file.bytes);
      assertAsset(actual, file);
      return {path: file.path, bytes: actual.length, sha256: createHash('sha256').update(actual).digest('hex')};
    }));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
      verified.push(result.value);
    }
  }
  const result = {status: 'PASS', sourceSha, origin: PUBLIC_ORIGIN, files: verified.length, totalBytes: build.totalBytes};
  writeFileSync(join(out, 'assets-' + sourceSha + '.json'), JSON.stringify({...result, assets: verified}, null, 2) + '\n');
  record({phase: 'PUBLIC_BYTES_VERIFIED', ...result});
  return result;
}
async function verifyBrowser(sourceSha) {
  const checkout = sourceRoot(sourceSha);
  const python = env.AFTERCHECK_PUBLIC_BROWSER_PYTHON;
  if (!python || !python.startsWith('/') || !existsSync(python)) throw new Error('Pinned public browser runtime is unavailable');
  const label = bootstrap ? 'bootstrap-browser' : sourceSha === env.GITHUB_SHA ? 'browser' : 'rollback-browser';
  const directory = join(out, label);
  const result = spawnSync(python, ['scripts/test-public-control-tower.py', '--url', PUBLIC_ORIGIN,
    '--expected-revision', sourceSha, '--out', directory], {
    cwd: checkout, env: {...publicEnv, PUBLIC_RELEASE_SOURCE_SHA: sourceSha}, encoding: 'utf8', timeout: 600_000, maxBuffer: 4 * 1024 * 1024
  });
  writeFileSync(join(out, label + '.log'), (result.stdout ?? '') + (result.stderr ?? ''));
  if (result.status !== 0) throw new Error('External public browser acceptance failed (exit ' + result.status + ')');
  if (!existsSync(join(directory, 'summary.json'))) throw new Error('Public browser acceptance summary is missing');
  const summary = JSON.parse(readFileSync(join(directory, 'summary.json'), 'utf8'));
  if (summary.result !== 'PASS' || summary.sourceRevision !== sourceSha || summary.expectedReleaseRevision !== sourceSha ||
      summary.workingTreeDirty !== false || summary.acceptanceScope !== 'PUBLIC_HTTPS') throw new Error('Public browser acceptance did not record exact-source HTTPS PASS');
  record({phase: 'PUBLIC_BROWSER_VERIFIED', sourceSha, status: 'PASS'});
  return {status: 'PASS', sourceSha};
}

try {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  if (!env.GITHUB_TOKEN) throw new Error('Built-in repository token is unavailable');
  if (bootstrap) {
    const {sourceSha, verificationRunId} = assertBootstrapContext(env, event, git(['rev-parse', 'HEAD']), policy);
    await bootstrapInitial({sourceSha, workflowSha: env.GITHUB_SHA, refs,
      verifyGate: () => verifyBootstrapGate(sourceSha, verificationRunId), verifyPublic, verifyBrowser, record});
  } else if (rollback) {
    assertRollbackContext(env, event, git(['rev-parse', 'HEAD']));
    const target = event.inputs?.target ?? 'previous';
    if (target !== 'previous' && target !== 'accepted') throw new Error('Unsupported rollback target');
    await (target === 'accepted' ? recoverAccepted : rollbackPrevious)({refs, verifyPublic, verifyBrowser, record});
  } else {
    const sourceSha = assertSourceContext(env, event, git(['rev-parse', 'HEAD']));
    localBuild(sourceSha);
    await deliver({sourceSha, refs, verifyGate: () => verifyGate(sourceSha), verifyPublic, verifyBrowser, record});
  }
} catch (error) {
  record({phase: 'DELIVERY_ERROR', reason: error.message});
  process.exitCode = 1;
} finally {
  for (const path of worktrees.values()) {
    try { git(['worktree', 'remove', '--force', path]); } catch { /* retained job artifact records the failure */ }
  }
  rmSync(scratch, {recursive: true, force: true});
}
