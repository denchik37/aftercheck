// App Platform adds untracked build tools to its checkout. Assemble the public
// release from an exact, clean Git worktree instead of ignoring source changes.
import {constants, lstatSync, readFileSync, readdirSync, mkdirSync, mkdtempSync,
  openSync, closeSync, fstatSync, writeFileSync, renameSync, rmSync, realpathSync, chmodSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {validateManifest, assertAsset} from './release/core.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceSha = process.env.PUBLIC_RELEASE_SOURCE_SHA;
const requireValue = (condition, code) => {if (!condition) throw new Error(code);};
function stat(path) {
  try {return lstatSync(path);} catch (error) {if (error.code === 'ENOENT') return null; throw error;}
}
function git(args, code, cwd = root) {
  const result = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', ...args],
    {cwd, encoding:'utf8', timeout:30_000, maxBuffer:512_000});
  requireValue(result.status === 0, code);
  return result.stdout.trim();
}
function sourceIdentity() {
  requireValue(git(['rev-parse', '--verify', 'HEAD^{commit}'], 'PUBLIC_PROVIDER_GIT_UNAVAILABLE') === sourceSha,
    'PUBLIC_PROVIDER_SOURCE_MISMATCH');
  requireValue(git(['status', '--porcelain=v1', '--untracked-files=no', '--ignore-submodules=none'],
    'PUBLIC_PROVIDER_STATUS_UNAVAILABLE') === '', 'PUBLIC_PROVIDER_TRACKED_SOURCE_DIRTY');
}
function requireOutputAbsent(build, output) {
  const parent = stat(build);
  requireValue(parent === null || parent.isDirectory() && !parent.isSymbolicLink(), 'PUBLIC_PROVIDER_OUTPUT_PARENT');
  requireValue(stat(output) === null, 'PUBLIC_PROVIDER_OUTPUT_EXISTS');
}
function regularBytes(path, maximum) {
  const descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(descriptor);
    requireValue(info.isFile() && info.size > 0 && info.size <= maximum, 'PUBLIC_PROVIDER_FILE_LIMIT');
    const bytes = readFileSync(descriptor);
    requireValue(bytes.length === info.size, 'PUBLIC_PROVIDER_FILE_CHANGED');
    return bytes;
  } finally {closeSync(descriptor);}
}
function reviewedOutput(isolated) {
  const directory = join(isolated, 'build/public');
  for (const path of [join(isolated, 'build'), directory]) {
    const info = stat(path);
    requireValue(info?.isDirectory() && !info.isSymbolicLink(), 'PUBLIC_PROVIDER_BUILD_OUTPUT');
  }
  const manifestBytes = regularBytes(join(directory, 'release.json'), 512_000);
  const manifest = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(manifestBytes));
  const validated = validateManifest(manifest, sourceSha);
  const expected = new Map(validated.files.map(file => [file.path, file]));
  const directories = new Set(['']);
  for (const path of expected.keys()) {
    const parts = path.split('/');
    for (let count = 1; count < parts.length; count++) directories.add(parts.slice(0, count).join('/'));
  }
  const bytes = new Map([['release.json', manifestBytes]]);
  let visited = 0;
  function walk(path, prefix = '') {
    for (const entry of readdirSync(path, {withFileTypes:true})) {
      requireValue(++visited <= 1_024, 'PUBLIC_PROVIDER_FILE_COUNT');
      const name = prefix + entry.name;
      const absolute = join(path, entry.name);
      requireValue(!entry.isSymbolicLink(), 'PUBLIC_PROVIDER_OUTPUT_SYMLINK');
      if (entry.isDirectory()) {
        requireValue(directories.has(name), 'PUBLIC_PROVIDER_UNLISTED_DIRECTORY');
        walk(absolute, name + '/');
      } else {
        requireValue(entry.isFile(), 'PUBLIC_PROVIDER_OUTPUT_TYPE');
        if (name === 'release.json') continue;
        const binding = expected.get(name);
        requireValue(binding !== undefined, 'PUBLIC_PROVIDER_UNLISTED_FILE');
        const data = regularBytes(absolute, 8_000_000);
        assertAsset(data, binding);
        bytes.set(name, data);
      }
    }
  }
  walk(directory);
  requireValue(bytes.size === expected.size + 1, 'PUBLIC_PROVIDER_MISSING_FILE');
  return {bytes, totalBytes:validated.totalBytes};
}

let temporary = null;
let isolated = null;
let registered = false;
let staging = null;
try {
  requireValue(process.argv.length === 2, 'PUBLIC_PROVIDER_USAGE');
  requireValue(Number(process.versions.node.split('.')[0]) === 24, 'PUBLIC_PROVIDER_REQUIRES_NODE_24');
  requireValue(typeof sourceSha === 'string' && /^[a-f0-9]{40}$/.test(sourceSha), 'PUBLIC_PROVIDER_SOURCE_INVALID');
  requireValue(realpathSync(git(['rev-parse', '--show-toplevel'], 'PUBLIC_PROVIDER_GIT_UNAVAILABLE')) === realpathSync(root),
    'PUBLIC_PROVIDER_REPOSITORY_ROOT');
  sourceIdentity();
  // The wrapper itself must belong to this committed source, including its bytes.
  requireValue(git(['show', sourceSha + ':scripts/build-public-provider.mjs'], 'PUBLIC_PROVIDER_WRAPPER_UNCOMMITTED') ===
    readFileSync(fileURLToPath(import.meta.url), 'utf8').trim(), 'PUBLIC_PROVIDER_WRAPPER_MISMATCH');
  const build = join(root, 'build'), output = join(build, 'public');
  requireOutputAbsent(build, output);
  temporary = mkdtempSync(join(tmpdir(), 'aftercheck-public-provider-'));
  isolated = join(temporary, 'source');
  git(['worktree', 'add', '--quiet', '--detach', isolated, sourceSha], 'PUBLIC_PROVIDER_WORKTREE_FAILED');
  registered = true;
  const built = spawnSync(process.execPath, ['scripts/build-public-release.mjs'],
    {cwd:isolated, env:process.env, encoding:'utf8', timeout:60_000, maxBuffer:512_000});
  requireValue(built.status === 0, 'PUBLIC_PROVIDER_INNER_BUILD_FAILED');
  requireValue(git(['status', '--porcelain=v1', '--untracked-files=normal'], 'PUBLIC_PROVIDER_ISOLATED_STATUS', isolated) === '',
    'PUBLIC_PROVIDER_ISOLATED_SOURCE_DIRTY');
  const reviewed = reviewedOutput(isolated);
  sourceIdentity();
  requireOutputAbsent(build, output);
  if (stat(build) === null) mkdirSync(build, {mode:0o755});
  staging = mkdtempSync(join(build, '.public-provider-'));
  for (const [path, bytes] of reviewed.bytes) {
    const destination = resolve(staging, path);
    requireValue(relative(staging, destination) === path, 'PUBLIC_PROVIDER_COPY_PATH');
    mkdirSync(dirname(destination), {recursive:true, mode:0o755});
    writeFileSync(destination, bytes, {flag:'wx', mode:0o644});
  }
  // Clean up source metadata before making the completed static directory visible.
  git(['worktree', 'remove', '--force', isolated], 'PUBLIC_PROVIDER_CLEANUP_FAILED');
  registered = false;
  rmSync(temporary, {recursive:true, force:true}); temporary = null;
  sourceIdentity();
  requireOutputAbsent(build, output);
  chmodSync(staging, 0o755);
  renameSync(staging, output); staging = null;
  console.log(JSON.stringify({schemaVersion:'aftercheck.provider-static-build.v1', sourceSha,
    uncommittedCandidate:false, files:reviewed.bytes.size, bytes:reviewed.totalBytes,
    output:'build/public', sourceIsolation:'EXACT_CLEAN_GIT_WORKTREE'}));
} catch (error) {
  const code = /^PUBLIC_PROVIDER_[A-Z0-9_]+$/.test(error?.message) ? error.message : 'PUBLIC_PROVIDER_BUILD_REJECTED';
  console.error(code);
  process.exitCode = 1;
} finally {
  if (staging !== null) {
    try {rmSync(staging, {recursive:true, force:true});}
    catch {console.error('PUBLIC_PROVIDER_CLEANUP_FAILED'); process.exitCode = 1;}
  }
  if (registered) {
    try {git(['worktree', 'remove', '--force', isolated], 'PUBLIC_PROVIDER_CLEANUP_FAILED');}
    catch {console.error('PUBLIC_PROVIDER_CLEANUP_FAILED'); process.exitCode = 1;}
  }
  if (temporary !== null) {
    try {rmSync(temporary, {recursive:true, force:true});}
    catch {console.error('PUBLIC_PROVIDER_CLEANUP_FAILED'); process.exitCode = 1;}
  }
}
