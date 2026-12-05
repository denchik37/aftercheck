// Independent experiment arithmetic, not an application policy evaluator.
// Limited to this fee-3000, near-one-price, token0-input experiment. Its nonzero
// movement remains in one tick-bitmap word after the zero-size tick0 boundary
// step. Crossing another uninitialized bitmap boundary can change fee rounding;
// this is not a general no-initialized-crossing swap simulator. Actual QuoterV2
// and pool/balance observations must independently test these scoped limits.
import assert from 'node:assert/strict';

export const Q96 = 1n << 96n;
const MINIMUM_SCOPED_SQRT_PRICE = Q96 * 995n / 1000n;

export function constantLiquidityExactInput({amountIn, sqrtPriceX96, liquidity, feePips, token0Input, initializedTicksCrossed}) {
  assert.equal(token0Input, true, 'Oracle only admits token0 input');
  assert.equal(initializedTicksCrossed, 0n, 'Initialized tick crossings require a different oracle');
  for (const [name, value] of Object.entries({amountIn, sqrtPriceX96, liquidity})) {
    assert.equal(typeof value, 'bigint', name + ' must be exact bigint');
    assert(value > 0n, name + ' must be positive');
  }
  assert.equal(feePips, 3000, 'Oracle only admits the reviewed fee-3000 experiment');
  assert(sqrtPriceX96 >= MINIMUM_SCOPED_SQRT_PRICE && sqrtPriceX96 <= Q96, 'Starting price is outside the scoped bitmap-word range');
  const afterFeeRaw = amountIn * (1_000_000n - BigInt(feePips)) / 1_000_000n;
  const numerator = (liquidity << 96n) * sqrtPriceX96;
  const denominator = (liquidity << 96n) + afterFeeRaw * sqrtPriceX96;
  const sqrtPriceAfterX96 = (numerator + denominator - 1n) / denominator;
  assert(sqrtPriceAfterX96 >= MINIMUM_SCOPED_SQRT_PRICE, 'Resulting price leaves the scoped bitmap-word range');
  const amountOutRaw = liquidity * (sqrtPriceX96 - sqrtPriceAfterX96) / Q96;
  return {afterFeeRaw, sqrtPriceAfterX96, amountOutRaw};
}
