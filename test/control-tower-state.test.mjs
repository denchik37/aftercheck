import test from 'node:test';
import assert from 'node:assert/strict';
import {createStateReader} from '../src/control-tower/state.mjs';

test('CT-10 overlapping state reads coalesce and settled reads are not retained', async () => {
  const gate = Promise.withResolvers();
  let calls = 0;
  const reader = createStateReader(async () => {calls++; await gate.promise; return calls;});
  const first = reader.read(), overlapping = reader.read();
  assert.equal(first, overlapping);
  await Promise.resolve();
  assert.equal(calls, 1);
  gate.resolve();
  assert.equal(await first, 1);
  assert.equal(await reader.read(), 2);
});

test('CT-10 a post-commit read cannot reuse a blocked pre-commit projection or lose its coalescing slot', async () => {
  let authoritativeRevision = 1;
  const captures = [];
  const reader = createStateReader(() => {
    const gate = Promise.withResolvers(), revision = authoritativeRevision;
    captures.push(gate);
    return gate.promise.then(() => ({revision}));
  });
  const beforeCommit = reader.read();
  await Promise.resolve();
  assert.equal(captures.length, 1);
  authoritativeRevision = 2;
  reader.invalidate();
  const afterCommit = reader.read();
  assert.notEqual(afterCommit, beforeCommit);
  await Promise.resolve();
  assert.equal(captures.length, 2);
  captures[0].resolve();
  assert.deepEqual(await beforeCommit, {revision:1});
  // The old finally must not clear the newer request while it is still pending.
  assert.equal(reader.read(), afterCommit);
  assert.equal(captures.length, 2);
  captures[1].resolve();
  assert.deepEqual(await afterCommit, {revision:2});
});

test('CT-10 rejected and synchronously failed state reads release their own slots', async () => {
  let calls = 0;
  const reader = createStateReader(() => {
    calls++;
    if (calls === 1) return Promise.reject(new Error('READ_UNAVAILABLE'));
    if (calls === 2) throw new Error('READ_FAILED');
    return {revision:3};
  });
  await assert.rejects(reader.read(), /READ_UNAVAILABLE/);
  await assert.rejects(reader.read(), /READ_FAILED/);
  assert.deepEqual(await reader.read(), {revision:3});
  assert.equal(calls, 3);
});

test('CT-10 an invalidated read failure cannot clear a newer in-flight read', async () => {
  const old = Promise.withResolvers(), current = Promise.withResolvers();
  let calls = 0;
  const reader = createStateReader(() => (++calls === 1 ? old.promise : current.promise));
  const oldRead = reader.read();
  const rejected = assert.rejects(oldRead, /OLD_READ_FAILED/);
  await Promise.resolve();
  reader.invalidate();
  const currentRead = reader.read();
  await Promise.resolve();
  old.reject(new Error('OLD_READ_FAILED'));
  await rejected;
  assert.equal(reader.read(), currentRead);
  assert.equal(calls, 2);
  current.resolve({revision:2});
  assert.deepEqual(await currentRead, {revision:2});
});
