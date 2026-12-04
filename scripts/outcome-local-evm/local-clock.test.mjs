// Real disposable Anvil transactions; never a public endpoint or credential.
// The negative control intentionally mines one second before a real recorded
// host timestamp, reproducing the chronology failure observed in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdir, mkdtemp, writeFile, readFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {JsonRpcProvider} from 'ethers';
import {scheduleLocalInclusion} from './local-clock.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const now = () => Math.floor(Date.now() / 1000);
const sha256 = value => createHash('sha256').update(value).digest('hex');

test('Actual local EVM reproduces a one-second chronology conflict and schedules a coherent replacement block', {timeout: 20000}, async () => {
  const source = {commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
    workingTreeDirty: execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {cwd: root, encoding: 'utf8'}).trim().length > 0,
    files: Object.fromEntries(await Promise.all(['local-clock.mjs', 'local-clock.test.mjs'].map(async name => [name, sha256(await readFile(resolve(root, name)))])))};
  await mkdir(resolve(root, 'output'), {recursive: true});
  const output = await mkdtemp(resolve(root, 'output/clock-regression-'));
  const save = (name, value) => writeFile(resolve(output, name), JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
  const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(done => probe.close(done));
  const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'),
    '--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--hardfork', 'cancun',
    '--timestamp', String(now() - 60), '--silent'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  anvil.stdout.resume(); anvil.stderr.resume();
  const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`, 31337, {staticNetwork: true, cacheTimeout: -1});
  provider.pollingInterval = 30;
  const rpc = (method, params) => provider.send(method, params);
  try {
    let ready = false;
    for (let tries = 0; tries < 100; tries++) {
      assert.equal(anvil.exitCode, null, 'Disposable Anvil remains running');
      try { if (await rpc('eth_chainId', []) === '0x7a69') { ready = true; break; } } catch {}
      await new Promise(done => setTimeout(done, 25));
    }
    assert(ready, 'Fresh isolated Anvil reports the local chain');
    const signer = await provider.getSigner(0), recipient = await (await provider.getSigner(1)).getAddress();
    const preparationRecordedAt = now();
    await save('recorded-before-transactions.json', {source, environment: 'LOCAL_EVM', preparationRecordedAt,
      purpose: 'Actual clock-skew regression using disposable local ETH, not a financial-outcome demonstration'});
    const execute = async label => {
      const sent = await signer.sendTransaction({to: recipient, value: 1n, gasLimit: 21000n});
      const mined = await sent.wait(); assert.equal(mined.status, 1);
      const transaction = await rpc('eth_getTransactionByHash', [sent.hash]);
      const receipt = await rpc('eth_getTransactionReceipt', [sent.hash]);
      const block = await rpc('eth_getBlockByHash', [transaction.blockHash, false]);
      const acquiredAt = now();
      const observation = {label, environment: 'LOCAL_EVM', preparationRecordedAt, acquiredAt, transaction, receipt, block};
      await save(label + '.json', observation);
      return observation;
    };
    await rpc('evm_setNextBlockTimestamp', [preparationRecordedAt - 1]);
    const skewed = await execute('intentional-skew');
    assert.equal(Number(BigInt(skewed.block.timestamp)), preparationRecordedAt - 1);
    assert.throws(() => assert(Number(BigInt(skewed.block.timestamp)) >= preparationRecordedAt),
      'Negative control must violate the unchanged chronology requirement');

    const clockPlan = await scheduleLocalInclusion(rpc, preparationRecordedAt);
    await save('clock-before-corrected-send.json', clockPlan);
    const corrected = await execute('clock-aligned');
    assert.equal(Number(BigInt(corrected.block.timestamp)), clockPlan.scheduledTimestamp);
    assert(Number(BigInt(corrected.block.timestamp)) >= preparationRecordedAt);
    assert(Number(BigInt(corrected.block.timestamp)) <= corrected.acquiredAt,
      'The real acquisition clock must already have reached the actual mined timestamp');
    assert(BigInt(corrected.block.timestamp) > BigInt(skewed.block.timestamp));
    assert.deepEqual(source.files, Object.fromEntries(await Promise.all(Object.keys(source.files).map(async name => [name, sha256(await readFile(resolve(root, name)))]))));
    await save('result.json', {schemaVersion: 'aftercheck.local-clock-regression.v1', source,
      environment: 'LOCAL_EVM', status: 'MATCHED_ACTUAL_CLOCK_REGRESSION',
      preparationRecordedAt, negativeBlockTimestamp: Number(BigInt(skewed.block.timestamp)),
      correctedBlockTimestamp: Number(BigInt(corrected.block.timestamp)), correctedAcquiredAt: corrected.acquiredAt,
      negativeTransactionHash: skewed.transaction.hash, correctedTransactionHash: corrected.transaction.hash,
      publicApiRequests: 0, publicRpcRequests: 0,
      limitations: ['Actual disposable local transactions; not public execution evidence.',
        'The negative control intentionally controls local block time; original CI evidence is preserved separately.',
        'No verifier condition or recorded acquisition timestamp is changed.']});
    console.log(`Actual local clock regression preserved at ${output}`);
  } finally {
    provider.destroy();
    if (anvil.exitCode === null) {
      const exit = once(anvil, 'exit'); anvil.kill('SIGTERM');
      await Promise.race([exit, new Promise(done => setTimeout(done, 5000))]);
    }
  }
});
