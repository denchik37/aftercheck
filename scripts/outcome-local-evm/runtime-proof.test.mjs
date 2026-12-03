import test from 'node:test';
import assert from 'node:assert/strict';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {SEPOLIA_PUBLIC_RUNTIME, SEPOLIA_ROUTER_PARAMETERS} from './public-runtime-proof.mjs';

const word = n => BigInt(n).toString(16).padStart(64, '0');
const local = {router: '0x0000000000000000000000000000000000000010', tokenOut: '0x0000000000000000000000000000000000000011',
  factory: '0x0000000000000000000000000000000000000012', permit2: '0x0000000000000000000000000000000000000013',
  tokenIn: '0x0000000000000000000000000000000000000014', pool: '0x0000000000000000000000000000000000000015'};

test('public router expectations bind Sepolia chain, contract and every deployment target while preserving local defaults', () => {
  const original = expectedRouterImmutables(local);
  assert.equal(original._cachedChainId, '0x' + word(31337));
  assert.equal(original.UNISWAP_V2_FACTORY, '0x' + word(0));
  const actual = expectedRouterImmutables(SEPOLIA_PUBLIC_RUNTIME, {chainId: 11155111, parameters: SEPOLIA_ROUTER_PARAMETERS});
  assert.equal(actual._cachedChainId, '0x' + word(11155111));
  assert.equal(actual._cachedThis, '0x0000000000000000000000007e4f6c5e954da5c61b3423d81e2277431ac043f3');
  assert.equal(actual.SPOKE_POOL, '0x0000000000000000000000005ef6c01e11889d86803e0b23e3cb3f9e9d97b662');
  assert.equal(actual.V4_POSITION_MANAGER, '0x000000000000000000000000429ba70129df741b2ca2a85bc3a2a3328e5c09b4');
  assert.notEqual(actual._cachedDomainSeparator, expectedRouterImmutables(SEPOLIA_PUBLIC_RUNTIME)._cachedDomainSeparator);
  assert.throws(() => expectedRouterImmutables(local, {chainId: 0}), /chain identity/);
  assert.throws(() => expectedRouterImmutables(local, {chainId: 11155111, parameters: {}}));
});

test('Permit2 domain changes with both chain and verifying address', () => {
  const actual = expectedPermitImmutables(SEPOLIA_PUBLIC_RUNTIME.permit2, 11155111);
  assert.equal(actual._CACHED_CHAIN_ID, '0x' + word(11155111));
  assert.notEqual(actual._CACHED_DOMAIN_SEPARATOR, expectedPermitImmutables(SEPOLIA_PUBLIC_RUNTIME.permit2)._CACHED_DOMAIN_SEPARATOR);
  assert.notEqual(actual._CACHED_DOMAIN_SEPARATOR, expectedPermitImmutables(local.permit2, 11155111)._CACHED_DOMAIN_SEPARATOR);
  assert.throws(() => expectedPermitImmutables(local.permit2, Number.MAX_SAFE_INTEGER + 1), /chain identity/);
});

test('compiled runtime comparison checks exact immutable words and every other byte', () => {
  const artifact = {evm: {deployedBytecode: {object: '7f' + word(0) + '00', immutableReferences: {'7': [{start: 1, length: 32}]}}}, immutableVariables: {'7': {name: '_cachedChainId'}}};
  const observed = '0x7f' + word(11155111) + '00';
  assert.equal(verifyCompiledRuntime('test', artifact, observed, {_cachedChainId: '0x' + word(11155111)}).variables.length, 1);
  assert.throws(() => verifyCompiledRuntime('test', artifact, observed, {_cachedChainId: '0x' + word(31337)}), /immutable value/);
  assert.throws(() => verifyCompiledRuntime('test', artifact, observed.slice(0, -2) + '01', {_cachedChainId: '0x' + word(11155111)}), /outside immutable slots/);
  assert.throws(() => verifyCompiledRuntime('test', artifact, observed + 'zz', {_cachedChainId: '0x' + word(11155111)}), /hexadecimal bytes/);
  assert.throws(() => verifyCompiledRuntime('test', artifact, observed.slice(0, -1), {_cachedChainId: '0x' + word(11155111)}), /hexadecimal bytes/);
  const invalidSlot = structuredClone(artifact); invalidSlot.evm.deployedBytecode.immutableReferences['7'][0].start = 30;
  assert.throws(() => verifyCompiledRuntime('test', invalidSlot, observed, {_cachedChainId: '0x' + word(11155111)}), /bounded immutable/);
});

test('pool proof admits fee-500/spacing-10 only when explicitly selected and computes its independent liquidity bound', () => {
  const artifact = {deployedBytecode: '0x7f' + word(0) + '00'};
  const observed = '0x7f' + word(500) + '00';
  assert.throws(() => verifyPublishedPoolRuntime(artifact, observed, local), /known deployment value/);
  const proof = verifyPublishedPoolRuntime(artifact, observed, local, {fee: 500, tickSpacing: 10});
  assert.equal(proof.maximumLiquidityPerTick, '1917569901783203986719870431555990');
  assert.throws(() => verifyPublishedPoolRuntime(artifact, observed, local, {fee: 500, tickSpacing: 0}), /tick spacing/);
  assert.throws(() => verifyPublishedPoolRuntime(artifact, observed, local, {fee: 1_000_000, tickSpacing: 10}), /fee/);
});
