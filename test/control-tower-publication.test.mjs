import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const replay = (path, input) => spawnSync(process.execPath,
  ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    join(root, 'scripts/control-tower/replay.mjs'), 'operation', path],
  {cwd:root, input, encoding:'utf8', timeout:30_000, maxBuffer:8_100_000});

test('CT-09 independent file replay rejects invalid UTF-8 before JSON interpretation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'tower-replay-utf8-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const path = join(directory, 'invalid-utf8.json');
  const bytes = Buffer.concat([Buffer.from('{"marker":"'), Buffer.from([0xff]), Buffer.from('"}')]);
  await writeFile(path, bytes);
  for (const result of [replay(path), replay('-', bytes)]) {
    assert.equal(result.error, undefined);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'TOWER_REPLAY_INVALID_UTF8');
  }
});

test('CT-09 independent file replay applies the same bounded input limit as stdin', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'tower-replay-size-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const path = join(directory, 'oversize.json');
  await writeFile(path, Buffer.alloc(8_000_001, 0x20));
  const result = replay(path);
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(), 'TOWER_REPLAY_SIZE');
});

test('CT-09 the bounded strict file reader still reproduces a real retained operation package', () => {
  const result = replay(join(root, 'web/evidence/outcome-protected-positive.json'));
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const reproduced = JSON.parse(result.stdout);
  assert.equal(reproduced.status, 'REPRODUCED');
  assert.equal(reproduced.kind, 'operation');
  assert.equal(reproduced.historicalOnly, true);
  assert.equal(reproduced.executionAuthorized, false);
  assert.equal(reproduced.currentCapacityEstablished, false);
  assert.equal(reproduced.createsReservation, false);
});
