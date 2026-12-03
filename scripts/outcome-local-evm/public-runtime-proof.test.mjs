/** Constructed captures test rejection, never live provider acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {expectedRouterImmutables, expectedPermitImmutables} from './runtime-proof.mjs';
import {loadPublicRuntimeAssets, publicRuntimeRequests, verifyPublicRuntimeCapture, normalizeQualificationCapture, SEPOLIA_PUBLIC_RUNTIME as d, SEPOLIA_ROUTER_PARAMETERS} from './public-runtime-proof.mjs';
import {PUBLIC_PERMIT2_SOURCE} from './public-permit2-source.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const assets = loadPublicRuntimeAssets();
const historical = JSON.parse(inflateSync(Buffer.from(assets.tokens.historicalReplay.evidenceZlibBase64, 'base64'), {maxOutputLength: 1_000_000}));
const pool = '0x3289680dd4d6c10bb19b899729cda5eef58aeff1';
const hash = '0x' + '11'.repeat(32);
const number = '0x100';
const word = n => '0x' + BigInt(n).toString(16).padStart(64, '0');
function populated(artifact, values) {
  const code = Buffer.from(artifact.evm.deployedBytecode.object, 'hex');
  for (const [key, slots] of Object.entries(artifact.evm.deployedBytecode.immutableReferences)) {
    const name = artifact.immutableVariables[key].name;
    for (const slot of slots) Buffer.from(values[name].slice(2), 'hex').copy(code, slot.start);
  }
  return '0x' + code.toString('hex');
}
function fixture() {
  const returns = {
    'router.code': populated(assets.router, expectedRouterImmutables(d, {chainId: d.chainId, parameters: SEPOLIA_ROUTER_PARAMETERS})),
    'permit2.code': populated(assets.permit2, expectedPermitImmutables(d.permit2, d.chainId)),
    'factory.code': historical.state.find(row => row.key === 'factory.code').result,
    'pool.code': historical.state.find(row => row.key === 'pool.code').result,
    'tokenIn.code': assets.tokens.authenticatedRuntimeBytes.usdcProxy,
    'tokenImplementation.code': assets.tokens.authenticatedRuntimeBytes.usdcImplementation,
    'tokenOut.code': assets.tokens.authenticatedRuntimeBytes.weth,
    'tokenImplementation.address': word(d.tokenImplementation), 'tokenImplementation.storage': word(d.tokenImplementation),
    'factory.pool': word(pool), 'pool.factory': word(d.factory), 'pool.token0': word(d.tokenIn), 'pool.token1': word(d.tokenOut),
    'pool.fee': word(500), 'pool.tickSpacing': word(10), 'pool.maxLiquidityPerTick': word('1917569901783203986719870431555990'),
    'tokenIn.decimals': word(6), 'tokenOut.decimals': word(18)
  };
  return {
    evidenceClass: 'SYNTHETIC_TEST', route: {pool, fee: 500, tokenIn: d.tokenIn, tokenOut: d.tokenOut},
    observations: [
      {key: 'chain.identity', method: 'eth_chainId', params: [], result: '0xaa36a7'},
      {key: 'block.observed', method: 'eth_getBlockByNumber', params: ['latest', false], result: {number, hash}},
      ...publicRuntimeRequests(hash, pool, 500).map(request => ({...request, result: returns[request.key]})),
      {key: 'block.canonical', method: 'eth_getBlockByNumber', params: [number, false], result: {number, hash}}
    ]
  };
}
const row = (capture, key) => capture.observations.find(r => r.key === key);

test('constructed matching capture recomputes all public code/identity checks and retains synthetic provenance', () => {
  const result = verifyPublicRuntimeCapture(fixture(), assets);
  assert.equal(result.status, 'MATCHED_REVIEWED_RUNTIME_SOURCES');
  assert.equal(result.evidenceClass, 'SYNTHETIC_TEST');
  assert.equal(result.networkRequests, 0);
  assert.equal(result.runtimeHashes.factory, '0xf4e0ac5ddb8b0ed6b47df04645557d13af2a8b7a1bc9583acd08b0788440928b');
  assert.equal(result.runtimeHashes.pool, '0x599dcec0f812863fc9160404704f8d9d789431d62eb7e561fe22cdf48fbc376e');
  assert.equal(result.proofs.tokenImplementation.sourceQualification, 'RECOMPILED_EXECUTABLE_PREFIX_WITH_RECORDED_METADATA_ONLY_MISMATCH');
});

test('proxy bytecode alone cannot qualify mutable USDC implementation', () => {
  for (const key of ['tokenImplementation.address', 'tokenImplementation.storage', 'tokenImplementation.code']) {
    const capture = fixture(); capture.observations = capture.observations.filter(r => r.key !== key);
    const result = verifyPublicRuntimeCapture(capture, assets);
    assert.equal(result.status, 'INCOMPLETE', key);
    assert(result.checks.some(c => c.status === 'UNAVAILABLE'));
  }
  const capture = fixture(); row(capture, 'tokenImplementation.storage').result = word(1);
  assert.equal(verifyPublicRuntimeCapture(capture, assets).status, 'REJECTED');
});

test('wrong chain, reorg, non-hash-bound read and state override are conflicts', () => {
  for (const mutate of [
    c => { row(c, 'chain.identity').result = '0x1'; },
    c => { row(c, 'block.canonical').result.hash = '0x' + '22'.repeat(32); },
    c => { row(c, 'router.code').params[1] = 'latest'; },
    c => { row(c, 'router.code').params[1].requireCanonical = false; },
    c => { row(c, 'pool.fee').params.push({}); },
    c => { row(c, 'pool.fee').params[0].from = d.router; }
  ]) {
    const capture = fixture(); mutate(capture);
    assert.equal(verifyPublicRuntimeCapture(capture, assets).status, 'REJECTED');
  }
});

test('wrong route, extra duplicate observations, changed compiler settings and malformed code cannot qualify', () => {
  for (const mutate of [
    c => { c.route.pool = d.router; },
    c => { c.route.tokenIn = d.permit2; },
    c => { row(c, 'pool.fee').result = word(3000); },
    c => { c.observations.push(structuredClone(row(c, 'router.code'))); },
    c => { row(c, 'tokenOut.code').result += 'zz'; },
    c => { row(c, 'tokenOut.code').result = row(c, 'tokenOut.code').result.slice(0, -2) + '00'; }
  ]) {
    const capture = fixture(); mutate(capture);
    assert.equal(verifyPublicRuntimeCapture(capture, assets).status, 'REJECTED');
  }
  const changedBuild = structuredClone(assets); changedBuild.router.settings.optimizer.runs = 4444;
  assert.equal(verifyPublicRuntimeCapture(fixture(), changedBuild).status, 'REJECTED');
  const localPermit = structuredClone(assets); delete localPermit.permit2.sourceStandardInputSha256;
  assert.equal(verifyPublicRuntimeCapture(fixture(), localPermit).status, 'REJECTED');
});

test('unavailable PublicNode read remains incomplete and its remote error text is never reflected', () => {
  const capture = fixture(), unavailable = row(capture, 'router.code');
  unavailable.error = 'upstream error with an unwanted secret'; delete unavailable.result;
  const result = verifyPublicRuntimeCapture(capture, assets);
  assert.equal(result.status, 'INCOMPLETE');
  assert(!JSON.stringify(result).includes('unwanted secret'));
  assert(!Object.hasOwn(result.runtimeHashes, 'router'));
});

test('public Permit2 input and reproduced program remain independently pinned', () => {
  const input = readFileSync(new URL(PUBLIC_PERMIT2_SOURCE.file, import.meta.url));
  assert.equal('0x' + createHash('sha256').update(input).digest('hex'), PUBLIC_PERMIT2_SOURCE.standardInputSha256);
  assert.equal(assets.permit2.sourceStandardInputSha256, PUBLIC_PERMIT2_SOURCE.standardInputSha256);
  const changedBuild = structuredClone(assets);
  const code = changedBuild.permit2.evm.deployedBytecode;
  code.object = '00' + code.object.slice(2);
  const capture = fixture(); row(capture, 'permit2.code').result = '0x00' + row(capture, 'permit2.code').result.slice(4);
  const result = verifyPublicRuntimeCapture(capture, changedBuild);
  assert.equal(result.status, 'REJECTED', 'Changing both observed and purported compiled code cannot replace the reviewed public build');
  assert(result.checks.some(c => c.key === 'build.identity' && c.code === 'UNREVIEWED_PUBLIC_PERMIT2_BUILD'));
});

test('qualification capture normalization retains rows and requires explicit provenance, schema and chain', () => {
  const expected = fixture(), raw = {schemaVersion: 'aftercheck.public-qualification-observations.v1', chainId: d.chainId,
    pool, fee: 500, observations: expected.observations};
  const before = JSON.stringify(raw);
  const normalized = normalizeQualificationCapture(raw, 'SYNTHETIC_TEST');
  assert.deepEqual(normalized, expected);
  assert.strictEqual(normalized.observations, raw.observations);
  assert.equal(JSON.stringify(raw), before);
  assert.throws(() => normalizeQualificationCapture(raw));
  assert.throws(() => normalizeQualificationCapture({...raw, chainId: 1}, 'PUBLIC_RPC_OBSERVATION'));
  assert.throws(() => normalizeQualificationCapture({...raw, schemaVersion: 'unknown'}, 'PUBLIC_RPC_OBSERVATION'));
});
