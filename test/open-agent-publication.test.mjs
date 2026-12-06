import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, symlink, rm, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {reviewEvidence} from '../scripts/open-agents/review-evidence.mjs';

test('publication gate rejects private values, unknown files and symlinks before exposing an artifact', {skip: process.platform !== 'linux'}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'aftercheck-publication-test-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  for (const [label, name, value] of [
    ['secret-key', 'acceptance.json', '{"apiKey":"private-value"}'],
    ['private-path', 'condor-journal.md', 'source /home/private/runtime'],
    ['credential-file', 'credential.json', '{}'],
  ]) {
    const source = join(directory, label), output = source + '-reviewed';
    await mkdir(source); await writeFile(join(source, name), value);
    await assert.rejects(reviewEvidence(source, output));
    await assert.rejects(stat(output), {code: 'ENOENT'});
  }
  const source = join(directory, 'symlink'), output = source + '-reviewed';
  await mkdir(source); await writeFile(join(directory, 'private.json'), '{}');
  await symlink(join(directory, 'private.json'), join(source, 'acceptance.json'));
  await assert.rejects(reviewEvidence(source, output));
  await assert.rejects(stat(output), {code: 'ENOENT'});
});

test('reviewed partial evidence remains partial and preserves exact original bytes', {skip: process.platform !== 'linux'}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'aftercheck-publication-test-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const source = join(directory, 'source'), output = join(directory, 'reviewed');
  await mkdir(source);
  const text = '{"status":"FAILED","reason":"TEST_FAILURE"}\n';
  await writeFile(join(source, 'acceptance.json'), text);
  const result = await reviewEvidence(source, output);
  assert.equal(result.status, 'REVIEWED_PARTIAL');
  assert.equal(result.files.length, 1);
  assert.equal(await readFile(join(output, 'acceptance.json'), 'utf8'), text);
  assert(result.missing.includes('kernel-replay.json'));
  await assert.rejects(reviewEvidence(source, output));
});
