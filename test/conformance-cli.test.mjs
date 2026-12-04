import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, mkdir, rm, symlink, access, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {canonicalJson} from '../src/json-codec.ts';
import {conformanceDigest} from '../src/conformance-baseline.ts';
import {readConformanceJson, readConformanceInput, writeConformanceDirectory} from '../src/conformance-io.ts';

const root = resolve(import.meta.dirname, '..');
const example = join(root, 'examples/outcomes/accepted/outcome-package.json');
const localRevision = 'local-uniswap-2.1.2-v1';
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const exists = async path => { try { await access(path); return true; } catch { return false; } };
const source = await read(example);
const captureTime = Math.max(source.record.evaluatedAt, source.record.quote?.acquiredAt ?? 0, source.record.prepared?.preparedAt ?? 0,
  source.record.preflightState?.acquiredAt ?? 0, source.record.executionEvidence?.acquiredAt ?? 0, ...source.record.registrations.map(r => r.registeredAt));
function cli(args, env = {}) {
  return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--import', './scripts/offline-guard.mjs', 'bin/conformance.mjs', ...args],
    {cwd: root, encoding: 'utf8', env: {...process.env, ...env}, timeout: 20_000, maxBuffer: 1_000_000});
}
const message = result => result.stdout + result.stderr;
function mockedIoChild(code) {
  return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--experimental-test-module-mocks', '--import', './scripts/offline-guard.mjs', '--input-type=module', '--eval', code],
    {cwd: root, encoding: 'utf8', timeout: 10_000, maxBuffer: 1_000_000});
}
const ioModuleUrl = pathToFileURL(join(root, 'src/conformance-io.ts')).href;

test('CLI lists and exports only release-reviewed compatibility baselines without network access', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    let result = cli(['baseline']);
    assert.equal(result.status, 0, message(result));
    assert.match(result.stdout, /sepolia-usdc-weth-500-2026-12-03.v1/);
    assert.match(result.stdout, /sepolia-usdc-weth-100-2026-12-04.v1/);
    result = cli(['baseline', localRevision, join(dir, 'baseline')]);
    assert.equal(result.status, 0, message(result));
    const baseline = await read(join(dir, 'baseline/baseline.json'));
    assert.equal(baseline.profileRevision, localRevision);
    result = cli(['baseline', 'self-qualified-deployment']);
    assert.equal(result.status, 1); assert.match(result.stderr, /CONFORMANCE_UNREVIEWED_PROFILE/);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('CLI inspects actual retained local evidence and exports a complete portable report without rewriting F1', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const before = await readFile(example, 'utf8');
    const result = cli(['inspect', example, join(dir, 'inspect'), '--at', String(captureTime)]);
    assert.equal(result.status, 0, message(result));
    const files = await readdir(join(dir, 'inspect'));
    assert.deepEqual(files.sort(), ['README.txt', 'baseline.json', 'compatibility-view.json', 'compatibility.html', 'compatibility.md', 'conformance-package.json', 'conformance.json', 'observation.json'].sort());
    const p = await read(join(dir, 'inspect/conformance-package.json'));
    assert.equal(p.report.semantic.status, 'COMPATIBLE');
    assert.equal(p.report.freshness.status, 'FRESH');
    assert.equal(p.observation.provenance, 'CONTROLLED_EVM');
    assert.deepEqual(p.report.f1.preflight, source.preflight);
    assert.deepEqual(p.report.f1.outcome, source.outcome);
    assert.equal(p.report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
    assert.equal(await readFile(example, 'utf8'), before);
    assert.match(await readFile(join(dir, 'inspect/compatibility.html'), 'utf8'), /Content-Security-Policy/);
    assert.equal((await readFile(join(dir, 'inspect/compatibility.html'), 'utf8')).includes('<script'), false);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('CLI defaults to current comparison time and keeps historical success visibly stale', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const result = cli(['inspect', example, join(dir, 'current')]);
    assert.equal(result.status, 3, message(result));
    const p = await read(join(dir, 'current/conformance-package.json'));
    assert.equal(p.report.freshness.status, 'STALE');
    assert.deepEqual(p.report.f1.preflight, source.preflight);
    assert.equal(p.report.f1.preflight.decision, 'ALLOW_ADVISORY');
    assert.equal(p.report.f1.outcome.verdict, 'PASS');
    assert.match(result.stdout, /freshness=STALE/);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('CLI replay reproduces every exported byte and its original diagnostic exit with networking disabled', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const inspected = cli(['inspect', example, join(dir, 'original'), '--at', String(captureTime + 7200)]);
    assert.equal(inspected.status, 3, message(inspected));
    const replay = cli(['replay', join(dir, 'original'), join(dir, 'replayed')]);
    assert.equal(replay.status, 3, message(replay));
    assert.match(replay.stdout, /Offline replay verified/);
    for (const name of await readdir(join(dir, 'original'))) assert.equal(await readFile(join(dir, 'original', name), 'utf8'), await readFile(join(dir, 'replayed', name), 'utf8'), name);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('CLI previous-observation comparison preserves source history and uses a separate new report', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    let result = cli(['inspect', example, join(dir, 'previous'), '--at', String(captureTime)]);
    assert.equal(result.status, 0, message(result));
    const old = await readFile(join(dir, 'previous/conformance-package.json'), 'utf8');
    result = cli(['inspect', example, join(dir, 'compared'), '--at', String(captureTime), '--previous', join(dir, 'previous')]);
    assert.equal(result.status, 0, message(result));
    const compared = await read(join(dir, 'compared/conformance-package.json'));
    assert.equal(compared.report.comparison.status, 'UNCHANGED');
    assert.equal(compared.report.comparison.basis, 'PREVIOUS_OBSERVATION');
    assert.equal(compared.previousObservation.digest, JSON.parse(old).observation.digest);
    assert.equal(await readFile(join(dir, 'previous/conformance-package.json'), 'utf8'), old);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('Retained inspection cannot claim fresh acquisition and rejects unknown/repeated CLI options', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    for (const options of [
      ['--provenance', 'FRESH_TRADING_API'], ['--endpoint', 'https://untrusted.invalid'], ['--at', '1e10'],
      ['--at', '1', '--at', '2'], ['--source-sha', 'not-a-commit']
    ]) {
      const out = join(dir, 'invalid-' + options[0].slice(2));
      const result = cli(['inspect', example, out, ...options]);
      assert.equal(result.status, 1, message(result));
      assert.equal(await exists(out), false);
    }
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('Tampered supplied F2 report is rejected even when the attacker updates its outer package hash', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const result = cli(['inspect', example, join(dir, 'original'), '--at', String(captureTime)]);
    assert.equal(result.status, 0, message(result));
    const p = await read(join(dir, 'original/conformance-package.json'));
    p.report.semantic.status = 'INCOMPATIBLE';
    const {digest, ...payload} = p;
    p.digest = await conformanceDigest('package', payload);
    const tampered = join(dir, 'tampered.json'); await writeFile(tampered, canonicalJson(p));
    const replay = cli(['replay', tampered, join(dir, 'rejected')]);
    assert.equal(replay.status, 1, message(replay));
    assert.match(replay.stderr, /CONFORMANCE_SUPPLIED_REPORT_MISMATCH/);
    assert.equal(await exists(join(dir, 'rejected')), false);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('CLI malformed JSON, unknown schemas, symlinks and existing destinations fail without overwriting inputs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const duplicate = join(dir, 'duplicate.json'); await writeFile(duplicate, '{"operation":{},"operation":{}}');
    let result = cli(['inspect', duplicate, join(dir, 'out')]); assert.equal(result.status, 1); assert.match(result.stderr, /DUPLICATE_JSON_KEY/);
    const link = join(dir, 'source-link.json'); await symlink(example, link);
    result = cli(['inspect', link, join(dir, 'out')]); assert.equal(result.status, 1); assert.match(result.stderr, /CONFORMANCE_INVALID_INPUT_FILE/);
    const existing = join(dir, 'existing'); await mkdir(existing); await writeFile(join(existing, 'owner-file.txt'), 'unchanged');
    result = cli(['inspect', example, existing, '--at', String(captureTime)]); assert.equal(result.status, 1); assert.match(result.stderr, /CONFORMANCE_OUTPUT_ALREADY_EXISTS/);
    assert.equal(await readFile(join(existing, 'owner-file.txt'), 'utf8'), 'unchanged');
    const unknown = join(dir, 'unknown.json'); await writeFile(unknown, '{"schemaVersion":"untrusted","endpoint":"https://untrusted.invalid"}');
    result = cli(['inspect', unknown, join(dir, 'out')]); assert.equal(result.status, 1); assert.equal(await exists(join(dir, 'out')), false);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('Probe CLI requires a dedicated fresh grant before accessing a credential or dispatching', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-cli-'));
  try {
    const operation = join(dir, 'operation.json'); await writeFile(operation, JSON.stringify(source.record.operation));
    const env = {AFTERCHECK_CONFORMANCE_GRANT_FILE: '', AFTERCHECK_CONFORMANCE_LEDGER_FILE: '', AFTERCHECK_UNISWAP_API_KEY: '', AFTERCHECK_REQUEST_GRANT_FILE: 'old-f1-grant.json'};
    const result = cli(['probe', 'sepolia-usdc-weth-500-2026-12-03.v1', operation, join(dir, 'out')], env);
    assert.equal(result.status, 1); assert.match(result.stderr, /AFTERCHECK_CONFORMANCE_GRANT_FILE_REQUIRED/);
    assert.equal(await exists(join(dir, 'out')), false);
    const occupied = join(dir, 'occupied'); await mkdir(occupied);
    const rejected = cli(['probe', 'sepolia-usdc-weth-500-2026-12-03.v1', operation, occupied], env);
    assert.equal(rejected.status, 1); assert.match(rejected.stderr, /CONFORMANCE_OUTPUT_ALREADY_EXISTS/);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('File adapters use fixed names, strict UTF-8/JSON and bounded regular files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-io-'));
  try {
    await assert.rejects(writeConformanceDirectory(join(dir, 'traversal'), {'../outside.json': '{}'}), /CONFORMANCE_INVALID_OUTPUT_FILES/);
    await assert.rejects(writeConformanceDirectory(join(dir, 'unknown'), {'arbitrary-script.mjs': 'execute()'}), /CONFORMANCE_INVALID_OUTPUT_FILES/);
    const invalid = join(dir, 'invalid.json'); await writeFile(invalid, Uint8Array.from([0xff, 0xfe, 0xfd]));
    await assert.rejects(readConformanceJson(invalid));
    const tooBig = join(dir, 'too-big.json'); await writeFile(tooBig, ' '.repeat(64));
    await assert.rejects(readConformanceJson(tooBig, 32), /CONFORMANCE_INVALID_INPUT_FILE/);
    const empty = join(dir, 'empty'); await mkdir(empty);
    await assert.rejects(readConformanceInput(empty), /CONFORMANCE_REPLAY_INPUT_NOT_FOUND/);
    const artifactDir = join(dir, 'artifact'); await mkdir(artifactDir);
    await writeFile(join(artifactDir, 'outcome-record.json'), JSON.stringify(source.record));
    await writeFile(join(artifactDir, 'acquisition-log.json'), '{"tradingAttempts":[],"errors":[]}');
    await writeFile(join(artifactDir, 'unrelated-secret.txt'), 'not-imported');
    const imported = await readConformanceInput(artifactDir);
    assert.equal(imported.value.operation.intent.operationId, source.record.operation.intent.operationId);
    assert.deepEqual(JSON.parse(JSON.stringify(imported.acquisitionLog)), {tradingAttempts: [], errors: []});
    assert.equal(JSON.stringify(imported).includes('not-imported'), false);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('Exclusive publication preserves a destination created after the last availability observation', () => {
  const result = mockedIoChild(`
    import {mock} from 'node:test';
    import {tmpdir} from 'node:os';
    import {join, resolve} from 'node:path';
    const fs = await import('node:fs/promises');
    const dir = await fs.mkdtemp(join(tmpdir(), 'aftercheck-f2-destination-race-'));
    const output = join(dir, 'report');
    let checks = 0, interveningInode = null;
    const mocked = Object.fromEntries(Object.entries(fs).filter(([name]) => name !== 'default'));
    mocked.lstat = async path => {
      if (resolve(String(path)) === output && ++checks === 2) {
        try { return await fs.lstat(path); }
        catch (error) {
          if (error.code !== 'ENOENT') throw error;
          await fs.mkdir(output, {mode: 0o701});
          interveningInode = (await fs.lstat(output)).ino;
          throw error;
        }
      }
      return fs.lstat(path);
    };
    mock.module('node:fs/promises', {namedExports: mocked});
    try {
      const {writeConformanceDirectory} = await import(${JSON.stringify(ioModuleUrl)});
      let code = 'SUCCEEDED';
      try { await writeConformanceDirectory(output, {'README.txt': 'synthetic-only complete staging bytes'}); }
      catch (error) { code = error.message; }
      const final = await fs.lstat(output);
      const stages = (await fs.readdir(dir)).filter(name => name.startsWith('.aftercheck-conformance-'));
      console.log(JSON.stringify({code, checks, sameInode: interveningInode === final.ino, entries: await fs.readdir(output), stages: stages.length,
        stageIntact: stages.length === 1 && await fs.readFile(join(dir, stages[0], 'README.txt'), 'utf8') === 'synthetic-only complete staging bytes'}));
    } finally { mock.restoreAll(); await fs.rm(dir, {recursive: true, force: true}); }
  `);
  assert.equal(result.status, 0, message(result));
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.code, 'CONFORMANCE_OUTPUT_ALREADY_EXISTS');
  assert.equal(evidence.checks, 2);
  assert.equal(evidence.sameInode, true);
  assert.deepEqual(evidence.entries, []);
  assert.equal(evidence.stages, 1);
  assert.equal(evidence.stageIntact, true);
});

test('Interrupted publication is explicitly incomplete, retains full staging and never overwrites an intervening file', () => {
  const result = mockedIoChild(`
    import {mock} from 'node:test';
    import {tmpdir} from 'node:os';
    import {join, basename} from 'node:path';
    const fs = await import('node:fs/promises');
    const dir = await fs.mkdtemp(join(tmpdir(), 'aftercheck-f2-publication-interruption-'));
    const output = join(dir, 'report');
    const mocked = Object.fromEntries(Object.entries(fs).filter(([name]) => name !== 'default'));
    mocked.copyFile = async (source, target, flags) => {
      if (basename(String(target)) === 'README.txt') await fs.writeFile(target, 'intervening-owner-file', {flag: 'wx'});
      return fs.copyFile(source, target, flags);
    };
    mock.module('node:fs/promises', {namedExports: mocked});
    try {
      const {writeConformanceDirectory, readConformanceInput} = await import(${JSON.stringify(ioModuleUrl)});
      let code = 'SUCCEEDED', importCode = 'IMPORTED';
      const files = {'conformance-package.json': '{}', 'compatibility.html': '<p>synthetic-only report</p>', 'README.txt': 'new report instructions'};
      try { await writeConformanceDirectory(output, files); } catch (error) { code = error.message; }
      try { await readConformanceInput(output); } catch (error) { importCode = error.message; }
      const stages = (await fs.readdir(dir)).filter(name => name.startsWith('.aftercheck-conformance-'));
      const entries = await fs.readdir(output);
      console.log(JSON.stringify({code, importCode, entries, stages: stages.length,
        ownerFile: await fs.readFile(join(output, 'README.txt'), 'utf8'),
        stageComplete: stages.length === 1 && (await fs.readdir(join(dir, stages[0]))).length === 3}));
    } finally { mock.restoreAll(); await fs.rm(dir, {recursive: true, force: true}); }
  `);
  assert.equal(result.status, 0, message(result));
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.code, 'CONFORMANCE_OUTPUT_PUBLICATION_INCOMPLETE');
  assert.equal(evidence.importCode, 'CONFORMANCE_OUTPUT_INCOMPLETE');
  assert.ok(evidence.entries.includes('publication.pending'));
  assert.ok(!evidence.entries.includes('conformance-package.json'));
  assert.equal(evidence.ownerFile, 'intervening-owner-file');
  assert.equal(evidence.stages, 1);
  assert.equal(evidence.stageComplete, true);
});

test('Regular-file to FIFO race rejects promptly instead of blocking before the type check', {skip: process.platform === 'win32' ? 'POSIX FIFO race; Windows has no mkfifo pathname type' : false}, () => {
  const result = mockedIoChild(`
    import {mock} from 'node:test';
    import {execFileSync} from 'node:child_process';
    import {tmpdir} from 'node:os';
    import {join, resolve} from 'node:path';
    const fs = await import('node:fs/promises');
    const dir = await fs.mkdtemp(join(tmpdir(), 'aftercheck-f2-input-fifo-'));
    const input = join(dir, 'input.json');
    await fs.writeFile(input, '{}');
    let replaced = false;
    const mocked = Object.fromEntries(Object.entries(fs).filter(([name]) => name !== 'default'));
    mocked.lstat = async path => {
      const observed = await fs.lstat(path);
      if (!replaced && resolve(String(path)) === input) {
        replaced = true; await fs.unlink(input); execFileSync('mkfifo', [input]);
      }
      return observed;
    };
    mock.module('node:fs/promises', {namedExports: mocked});
    try {
      const {readConformanceJson} = await import(${JSON.stringify(ioModuleUrl)});
      let timer;
      const evidence = await Promise.race([readConformanceJson(input).then(() => ({settled: true}), error => ({settled: true, code: error.message})),
        new Promise(resolve => { timer = setTimeout(() => resolve({settled: false}), 1000); })]);
      clearTimeout(timer); console.log(JSON.stringify(evidence));
    } finally { mock.restoreAll(); await fs.rm(dir, {recursive: true, force: true}); }
    process.exit(0);
  `);
  assert.equal(result.status, 0, message(result));
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.settled, true);
  assert.equal(evidence.code, 'CONFORMANCE_INPUT_FILE_CHANGED');
});
