// Disposable local-chain coordination only. Application verifiers never import
// this module. Recorded instruction and acquisition times always use real host
// time; this helper sets the next actual Anvil block instead of editing evidence.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';

const now = () => Math.floor(Date.now() / 1000);
const MAX_WAIT_MS = 5000;

export async function scheduleLocalInclusion(rpc, preparationFloor) {
  assert(Number.isSafeInteger(preparationFloor) && preparationFloor >= 0, 'Valid recorded preparation time');
  assert.equal(await rpc('eth_chainId', []), '0x7a69', 'Clock control is restricted to the disposable chain');
  const parent = await rpc('eth_getBlockByNumber', ['latest', false]);
  assert(parent && /^0x[0-9a-f]+$/.test(parent.timestamp), 'Actual latest block timestamp is required');
  const parentTimestamp = Number(BigInt(parent.timestamp));
  assert(Number.isSafeInteger(parentTimestamp) && parentTimestamp < Number.MAX_SAFE_INTEGER, 'Bounded local block timestamp');
  const scheduledTimestamp = Math.max(preparationFloor, now(), parentTimestamp + 1);
  const started = performance.now();
  // An immediate next block can be one second ahead of the host's whole-second
  // clock. Wait for the real clock so subsequent acquisition is never invented
  // or postdated merely to accommodate a synthetic block timestamp.
  while (now() < scheduledTimestamp) {
    assert(performance.now() - started < MAX_WAIT_MS, 'Local chain clock exceeds the bounded host-clock wait');
    await delay(25);
  }
  const hostTimestampBeforeScheduling = now();
  assert(hostTimestampBeforeScheduling >= preparationFloor && hostTimestampBeforeScheduling >= scheduledTimestamp);
  await rpc('evm_setNextBlockTimestamp', [scheduledTimestamp]);
  return {
    schemaVersion: 'aftercheck.local-clock-plan.v1', environment: 'LOCAL_EVM',
    parentBlock: {hash: parent.hash, number: parent.number, timestamp: parent.timestamp},
    preparationFloor, scheduledTimestamp, hostTimestampBeforeScheduling,
    method: 'evm_setNextBlockTimestamp'
  };
}
