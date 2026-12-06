// Publication boundary: only these reviewed, portable qualification outputs may
// enter CI artifacts. Private sessions and native runtime directories stay out.
import {constants} from 'node:fs';
import {lstat, readdir, open, mkdir, mkdtemp, writeFile, rename, rm} from 'node:fs/promises';
import {resolve, join, dirname, basename} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const EVIDENCE_FILES = Object.freeze([
  'acceptance.json', 'conformance.json', 'conformance-capital-package.json',
  'hummingbot-run.json', 'hummingbot-no-trigger.json', 'condor-run.json',
  'condor-journal.md', 'tide-transports.json', 'execution.json',
  'gap-outcome-package.json', 'outcome-package.json', 'capital-package.json',
  'adoption.json', 'race-participants.json', 'race-capital-package.json',
  'contention.json', 'kernel-replay.json', 'tamper-qualification.json', 'installed-clients.json',
  'hummingbot-gateway.json', 'gateway-gap-capture.json', 'gateway-fresh-capture.json',
  'native-transport-parity.json', 'native-boundaries.json', 'native-uncertainty.json', 'race-gateway-capture.json',
  'condor-held-run.json', 'condor-held-journal.md', 'condor-observed-run.json', 'condor-observed-journal.md',
  'condor-settled-run.json', 'condor-settled-journal.md',
  'gateway-cached-source.json', 'gateway-cached-import.json', 'gateway-cached-tide.json',
  'gateway-cached-execution.json', 'gateway-cached-outcome-package.json',
  'gateway-cached-capital-package.json', 'gateway-cached-adoption.json',
  'gateway-executor-boundaries.json', 'gateway-executor-boundary-outcome-package.json',
  'gateway-executor-boundary-capital-package.json',
  'hummingbot-native-dependencies.json',
  'first-read.json',
]);
const root = resolve(import.meta.dirname, '../..');
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = () => { throw new Error('OPEN_AGENTS_PUBLICATION_REVIEW_REJECTED'); };
const sensitiveKey = /^(?:credential(?:File|Path|s)?|storeDirectory|receiptsDirectory|privateKey|secretKey|mnemonic|seedPhrase|accessToken|refreshToken|clientSecret|client_secret|apiKey|api_key|authorization|password|walletSecret)$/i;
const sensitiveText = /(?:\/(?:workspace|home|tmp|Users)\/|[A-Z]:\\Users\\|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk-proj-)[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._~+\/-]{12,}|https?:\/\/[^\s/@:]+:[^\s/@]+@)/;

function inspectJson(value, depth = 0) {
  if (depth > 64) fail();
  if (typeof value === 'string') { if (sensitiveText.test(value)) fail(); return; }
  if (Array.isArray(value)) { for (const item of value) inspectJson(item, depth + 1); return; }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (sensitiveKey.test(key) || sensitiveText.test(key)) fail();
      inspectJson(item, depth + 1);
    }
  }
}

function sourceIdentity() {
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
  return {sha: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'),
    dirty: git('status', '--porcelain', '--untracked-files=normal') !== ''};
}

export async function reviewEvidence(input, destination) {
  const source = resolve(input), target = resolve(destination);
  if (source === target || target.startsWith(source + '/')) fail();
  let names;
  try {
    const stat = await lstat(source);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail();
    names = (await readdir(source)).sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    names = [];
  }
  if (names.some(name => !EVIDENCE_FILES.includes(name))) fail();
  const files = [], contents = [];
  let total = 0;
  for (const name of names) {
    const handle = await open(join(source, name), constants.O_RDONLY | constants.O_NOFOLLOW);
    let bytes;
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 8_000_000) fail();
      bytes = await handle.readFile();
      if (bytes.length !== stat.size) fail();
    } finally { await handle.close(); }
    total += bytes.length;
    if (total > 32_000_000) fail();
    const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    if (sensitiveText.test(text)) fail();
    if (name.endsWith('.json')) inspectJson(JSON.parse(text));
    files.push({file: name, bytes: bytes.length, sha256: digest(bytes)});
    contents.push([name, bytes]);
  }
  const missing = EVIDENCE_FILES.filter(name => !names.includes(name));
  const review = {schemaVersion: 'aftercheck.open-agents-publication-review.v1',
    status: !names.length ? 'NO_EVIDENCE_AVAILABLE' : missing.length ? 'REVIEWED_PARTIAL' : 'REVIEWED_COMPLETE',
    meaning: 'Content allowlist and confidentiality checks only; financial acceptance is recorded separately.',
    source: sourceIdentity(), files, missing, totalBytes: total,
    excludes: ['credentials', 'private session state', 'executor keys', 'native runtime state', 'unreviewed logs'],
    reviewedAt: new Date().toISOString()};
  // Finish every check before making any artifact visible to upload-artifact.
  await mkdir(dirname(target), {recursive: true});
  const temporary = await mkdtemp(join(dirname(target), '.' + basename(target) + '-review-'));
  try {
    for (const [name, bytes] of contents) await writeFile(join(temporary, name), bytes, {mode: 0o600});
    await writeFile(join(temporary, 'publication-review.json'), JSON.stringify(review, null, 2) + '\n', {mode: 0o600});
    // Refuse to replace an earlier artifact set; use a fresh destination.
    try { await lstat(target); fail(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await rename(temporary, target);
  } catch (error) { await rm(temporary, {recursive: true, force: true}); throw error; }
  return review;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4) fail();
    const review = await reviewEvidence(process.argv[2], process.argv[3]);
    console.log(JSON.stringify({status: review.status, files: review.files.length, totalBytes: review.totalBytes}));
  } catch {
    console.error('OPEN_AGENTS_PUBLICATION_REVIEW_REJECTED');
    process.exitCode = 1;
  }
}
