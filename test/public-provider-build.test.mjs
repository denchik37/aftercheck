import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync,
  symlinkSync, unlinkSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const wrapper = readFileSync(new URL('../scripts/build-public-provider.mjs', import.meta.url));
function command(cwd, executable, args, environment = {}) {
  const env = {...process.env, ...environment};
  if (!Object.hasOwn(environment, 'PUBLIC_RELEASE_SOURCE_SHA')) delete env.PUBLIC_RELEASE_SOURCE_SHA;
  return spawnSync(executable, args, {cwd, env, encoding:'utf8', timeout:60_000, maxBuffer:512_000});
}
function git(cwd, ...args) {
  const result = command(cwd, 'git', ['-c', 'core.hooksPath=/dev/null', ...args]);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
function commit(directory, message) {
  git(directory, '-c', 'user.name=Aftercheck test fixture', '-c', 'user.email=fixture@aftercheck.invalid',
    'commit', '--no-gpg-sign', '-m', message);
  return git(directory, 'rev-parse', 'HEAD');
}
function fixture(t) {
  const temporary = mkdtempSync(join(tmpdir(), 'aftercheck-provider-test-'));
  t.after(() => rmSync(temporary, {recursive:true, force:true}));
  const directory = join(temporary, 'repo');
  git(temporary, 'clone', '--quiet', '--shared', '--no-checkout', root, directory);
  git(directory, 'checkout', '--quiet', '--detach', 'HEAD');
  writeFileSync(join(directory, 'scripts/build-public-provider.mjs'), wrapper);
  git(directory, 'add', 'scripts/build-public-provider.mjs');
  const sourceSha = git(directory, 'diff', '--cached', '--name-only') ?
    commit(directory, 'Test fixture: exact provider wrapper') : git(directory, 'rev-parse', 'HEAD');
  return {directory, sourceSha};
}
function build(directory, sourceSha) {
  return command(directory, process.execPath, ['scripts/build-public-provider.mjs'],
    sourceSha === undefined ? {} : {PUBLIC_RELEASE_SOURCE_SHA:sourceSha});
}
function inventory(directory, prefix = '', output = new Map()) {
  for (const entry of readdirSync(directory, {withFileTypes:true})) {
    assert.equal(entry.isSymbolicLink(), false);
    const path = prefix + entry.name;
    if (entry.isDirectory()) inventory(join(directory, entry.name), path + '/', output);
    else {assert.ok(entry.isFile()); output.set(path, readFileSync(join(directory, entry.name)));}
  }
  return output;
}

test('provider tools stay outside an exact clean-source public release', t => {
  const {directory, sourceSha} = fixture(t);
  const expectedBuild = command(directory, process.execPath, ['scripts/build-public-release.mjs'],
    {PUBLIC_RELEASE_SOURCE_SHA:sourceSha});
  assert.equal(expectedBuild.status, 0, expectedBuild.stderr);
  const expected = inventory(join(directory, 'build/public'));
  rmSync(join(directory, 'build/public'), {recursive:true});
  for (const path of ['.buildpack', '.heroku', '.profile.d']) {
    mkdirSync(join(directory, path));
    writeFileSync(join(directory, path, 'provider-tool.txt'), 'UNTRACKED_PROVIDER_TOOL_MUST_NOT_BE_PUBLISHED');
  }
  writeFileSync(join(directory, 'web/unlisted-provider.json'), '{"testMarker":"UNLISTED_PROVIDER_FILE"}');
  const before = git(directory, 'status', '--porcelain=v1');
  const strict = command(directory, process.execPath, ['scripts/build-public-release.mjs'],
    {PUBLIC_RELEASE_SOURCE_SHA:sourceSha});
  assert.notEqual(strict.status, 0);
  assert.match(strict.stderr, /PUBLIC_BUILD_UNCOMMITTED_SOURCE/);
  const result = build(directory, sourceSha);
  assert.equal(result.status, 0, result.stderr);
  const actual = inventory(join(directory, 'build/public'));
  assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
  for (const [path, bytes] of expected) assert.deepEqual(actual.get(path), bytes, path);
  const manifest = JSON.parse(actual.get('release.json'));
  assert.equal(manifest.sourceSha, sourceSha);
  assert.equal(manifest.uncommittedCandidate, false);
  assert.equal(manifest.financialAuthority, 'NONE');
  assert.equal(actual.has('unlisted-provider.json'), false);
  assert.equal(git(directory, 'status', '--porcelain=v1'), before);
  assert.equal(git(directory, 'worktree', 'list', '--porcelain').split('\n').filter(line => line.startsWith('worktree ')).length, 1,
    'The temporary clean source worktree is removed');
  assert.deepEqual(readdirSync(join(directory, 'build')), ['public']);
});

test('provider wrapper rejects missing, malformed, mismatched and dirty tracked source', async t => {
  const {directory, sourceSha} = fixture(t);
  for (const identity of [undefined, 'main', 'a'.repeat(7), '1'.repeat(40)]) {
    await t.test('reject source ' + (identity === undefined ? 'missing' : identity), () => {
      const result = build(directory, identity);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /PUBLIC_PROVIDER_SOURCE_(INVALID|MISMATCH)/);
      assert.equal(existsSync(join(directory, 'build/public')), false);
    });
  }
  writeFileSync(join(directory, 'web/index.html'), readFileSync(join(directory, 'web/index.html'), 'utf8') + '\n<!-- changed tracked source -->\n');
  for (const staged of [false, true]) {
    if (staged) git(directory, 'add', 'web/index.html');
    const result = build(directory, sourceSha);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /PUBLIC_PROVIDER_TRACKED_SOURCE_DIRTY/);
    assert.equal(existsSync(join(directory, 'build/public')), false);
  }
});

test('provider wrapper never follows or replaces an existing output path', t => {
  const {directory, sourceSha} = fixture(t);
  const outside = join(directory, 'outside-output-must-not-be-created');
  symlinkSync(outside, join(directory, 'build'), 'dir');
  let result = build(directory, sourceSha);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PUBLIC_PROVIDER_OUTPUT_PARENT/);
  assert.equal(existsSync(outside), false);
  unlinkSync(join(directory, 'build'));
  mkdirSync(join(directory, 'build'));
  symlinkSync(outside, join(directory, 'build/public'), 'dir');
  result = build(directory, sourceSha);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PUBLIC_PROVIDER_OUTPUT_EXISTS/);
  assert.equal(existsSync(outside), false);
  unlinkSync(join(directory, 'build/public'));
  mkdirSync(join(directory, 'build/public'));
  const prior = 'EXISTING_OUTPUT_MUST_BE_PRESERVED';
  writeFileSync(join(directory, 'build/public/existing.txt'), prior);
  result = build(directory, sourceSha);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PUBLIC_PROVIDER_OUTPUT_EXISTS/);
  assert.equal(readFileSync(join(directory, 'build/public/existing.txt'), 'utf8'), prior);
});

// Committed synthetic builders exercise the wrapper's separate copy boundary.
// The real release builder above remains unchanged and independently strict.
function syntheticBuilder(mode) {
  return `import {mkdirSync,writeFileSync,symlinkSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
mkdirSync('build/public',{recursive:true});
const paths=['index.html','inspector.html','outcomes.html','report-viewer.html'];
const files=paths.map(path=>{const bytes=Buffer.from('fixture '+path);writeFileSync('build/public/'+path,bytes);return{path,bytes:bytes.length,sha256:sha(bytes)};});
const mode=${JSON.stringify(mode)};
if(mode==='extra')writeFileSync('build/public/unlisted.json','UNLISTED_OUTPUT');
if(mode==='symlink'){unlinkSync('build/public/index.html');symlinkSync('../outside.txt','build/public/index.html');}
if(mode==='traversal')files[0].path='../outside.txt';
if(mode==='hash')files[0].sha256='0'.repeat(64);
if(mode==='missing')unlinkSync('build/public/index.html');
writeFileSync('build/public/release.json',JSON.stringify({schemaVersion:'aftercheck.public-release.v1',sourceSha:process.env.PUBLIC_RELEASE_SOURCE_SHA,version:'fixture',mode:'RETAINED_EVIDENCE_BROWSER_VERIFICATION',uncommittedCandidate:false,financialAuthority:'NONE',liveCoordination:false,publicFinancialAcquisition:false,files}));
`;
}
test('provider copy boundary rejects unlisted, linked, traversing, missing and corrupt output', async t => {
  const {directory} = fixture(t);
  for (const mode of ['extra', 'symlink', 'traversal', 'hash', 'missing']) {
    await t.test(mode, () => {
      writeFileSync(join(directory, 'scripts/build-public-release.mjs'), syntheticBuilder(mode));
      git(directory, 'add', 'scripts/build-public-release.mjs');
      const sourceSha = commit(directory, 'Test fixture: rejected ' + mode + ' output');
      const result = build(directory, sourceSha);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /PUBLIC_PROVIDER_(UNLISTED_FILE|OUTPUT_SYMLINK|BUILD_REJECTED|MISSING_FILE)/);
      assert.equal(existsSync(join(directory, 'build/public')), false);
      assert.equal(git(directory, 'worktree', 'list', '--porcelain').split('\n').filter(line => line.startsWith('worktree ')).length, 1);
    });
  }
});
