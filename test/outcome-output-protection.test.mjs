import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeOutcomeRouter, encodeOutcomeRouter, effectiveOutcomeOutputProtection} from '../src/outcome-router.ts';

const S = 10n ** 36n;
const U = (1n << 256n) - 1n;
const C = U / S;
const sender = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
function action(input = '500', minimum = '350', hop = null) {
  const data = encodeOutcomeRouter({tokenIn: '0x1111111111111111111111111111111111111111',
    tokenOut: '0x2222222222222222222222222222222222222222', recipient: sender,
    fee: 3000, amountInRaw: input, amountOutMinimumRaw: minimum,
    minHopPriceX36: hop, deadline: '2000000000'});
  const decoded = decodeOutcomeRouter(data, sender);
  assert.equal(decoded.supported, true);
  return decoded.action;
}

// Independent predicate follows the router's original comparison order. Tests
// establish the lowest admissible integer, rather than duplicating ceil/max code.
function routerOutputChecks(a, output) {
  if (output < 0n || output >= 1n << 255n) return false;
  if (a.minHopPriceX36 !== null) {
    if (output * S > U) return false;
    if (output * S / BigInt(a.amountInRaw) < BigInt(a.minHopPriceX36)) return false;
  }
  return output >= BigInt(a.amountOutMinimumRaw);
}

test('empty hop array establishes only the ABI output minimum without changing decoded action', () => {
  const a = action(), before = structuredClone(a);
  const result = effectiveOutcomeOutputProtection(a);
  assert.deepEqual(result, {version: 'aftercheck.ur-output-protection.v1', status: 'ESTABLISHED',
    amountOutMinimumRaw: '350', minHopPriceX36: null, hopMinimumRaw: null,
    effectiveMinimumRaw: '350', maximumOutputRaw: null, reasonCode: null});
  assert.deepEqual(a, before);
  assert(Object.isFrozen(result));
});

test('all admitted hop constraints contribute, including a hop floor above the ABI minimum', () => {
  for (const [minimum, hop, expected] of [['350', 9n * S / 10n, '450'], ['475', 9n * S / 10n, '475'], ['350', 7n * S / 10n, '350']]) {
    const a = action('500', minimum, hop.toString()), result = effectiveOutcomeOutputProtection(a);
    assert.equal(result.status, 'ESTABLISHED');
    assert.equal(result.hopMinimumRaw, hop === 7n * S / 10n ? '350' : '450');
    assert.equal(result.effectiveMinimumRaw, expected);
    assert(routerOutputChecks(a, BigInt(expected)));
    assert.equal(routerOutputChecks(a, BigInt(expected) - 1n), false);
  }
});

test('nonintegral hop bounds round upward and use original fee-inclusive input', () => {
  const a = action('3', '0', (S / 2n).toString());
  const result = effectiveOutcomeOutputProtection(a);
  assert.equal(result.hopMinimumRaw, '2');
  assert.equal(result.effectiveMinimumRaw, '2');
  assert.equal(routerOutputChecks(a, 1n), false);
  assert.equal(routerOutputChecks(a, 2n), true);
  const feeCase = action('1000', '0', S.toString());
  assert.equal(effectiveOutcomeOutputProtection(feeCase).effectiveMinimumRaw, '1000');
  assert.equal(routerOutputChecks(feeCase, 997n), false);
});

test('bounded exhaustive comparison finds the first integer admitted by both encoded checks', () => {
  for (let input = 1n; input <= 17n; input++) {
    for (let priceSteps = 0n; priceSteps <= 13n; priceSteps++) {
      for (const minimum of [0n, 1n, 7n, 19n]) {
        const a = action(input.toString(), minimum.toString(), (priceSteps * S / 7n).toString());
        let expected = 0n;
        while (!routerOutputChecks(a, expected)) expected++;
        assert.equal(effectiveOutcomeOutputProtection(a).effectiveMinimumRaw, expected.toString());
      }
    }
  }
});

test('an explicit zero price keeps the checked-multiplication ceiling unlike an empty array', () => {
  const empty = effectiveOutcomeOutputProtection(action('1', (C + 1n).toString(), null));
  const zero = effectiveOutcomeOutputProtection(action('1', (C + 1n).toString(), '0'));
  assert.equal(empty.status, 'ESTABLISHED');
  assert.equal(empty.effectiveMinimumRaw, (C + 1n).toString());
  assert.equal(empty.maximumOutputRaw, null);
  assert.equal(zero.status, 'UNSUPPORTED');
  assert.equal(zero.hopMinimumRaw, '0');
  assert.equal(zero.maximumOutputRaw, C.toString());
  assert.equal(zero.effectiveMinimumRaw, null);
  assert.equal(zero.reasonCode, 'HOP_PROTECTION_ARITHMETIC_INFEASIBLE');
});

test('exact arithmetic ceiling remains admissible while rounding above it cannot claim protection', () => {
  const a = action(S.toString(), '0', C.toString());
  const boundary = effectiveOutcomeOutputProtection(a);
  assert.equal(boundary.status, 'ESTABLISHED');
  assert.equal(boundary.effectiveMinimumRaw, C.toString());
  assert.equal(routerOutputChecks(a, C), true);
  assert.equal(routerOutputChecks(a, C - 1n), false);
  assert.equal(routerOutputChecks(a, C + 1n), false);
  const impossible = effectiveOutcomeOutputProtection(action('1', '0', U.toString()));
  assert.equal(impossible.hopMinimumRaw, (C + 1n).toString());
  assert.equal(impossible.status, 'UNSUPPORTED');
  assert.equal(impossible.effectiveMinimumRaw, null);
});

test('bigint retains exact quantities above Number precision and does not wrap wide products', () => {
  const input = '90071992547409935';
  assert.equal(effectiveOutcomeOutputProtection(action(input, '0', S.toString())).effectiveMinimumRaw, input);
  const large = action(((1n << 160n) - 1n).toString(), '0', U.toString());
  const result = effectiveOutcomeOutputProtection(large);
  assert.equal(result.status, 'UNSUPPORTED');
  assert.equal(result.effectiveMinimumRaw, null);
  const h = BigInt(result.hopMinimumRaw), product = U * BigInt(large.amountInRaw);
  assert(h * S >= product && (h - 1n) * S < product);
  assert(h > U);
});

test('empty-array ABI minimum beyond the signed pool-output range is explicitly unsupported', () => {
  const maximumSigned = (1n << 255n) - 1n;
  assert.equal(effectiveOutcomeOutputProtection(action('1', maximumSigned.toString())).status, 'ESTABLISHED');
  const result = effectiveOutcomeOutputProtection(action('1', (maximumSigned + 1n).toString()));
  assert.equal(result.status, 'UNSUPPORTED');
  assert.equal(result.reasonCode, 'OUTPUT_MINIMUM_EXCEEDS_SIGNED_DELTA');
  assert.equal(result.effectiveMinimumRaw, null);
});

test('malformed quantities or input outside the decoded payment bound cannot yield an established result', () => {
  const a = action();
  for (const [key, values] of Object.entries({amountInRaw: ['0', '01', '-1', (1n << 160n).toString()],
    amountOutMinimumRaw: ['1e3', (U + 1n).toString(), 1], minHopPriceX36: [undefined, '-1', (U + 1n).toString()]})) {
    for (const value of values) assert.throws(() => effectiveOutcomeOutputProtection({...a, [key]: value}));
  }
});
