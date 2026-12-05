/** Offline source/runtime qualification. No networking, signing or broadcasting. */
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {AbiCoder, getCreate2Address, id, keccak256} from 'ethers';
import {parseJson} from '../../src/json.ts';
import {PUBLIC_PERMIT2_SOURCE} from './public-permit2-source.mjs';
import {
  expectedRouterImmutables, expectedPermitImmutables,
  verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime
} from './runtime-proof.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const repo = resolve(root, '../..');
const sha256 = value => '0x' + createHash('sha256').update(value).digest('hex');
const hashPattern = /^0x[0-9a-f]{64}$/;
const addressPattern = /^0x[0-9a-f]{40}$/;
const bytePattern = /^0x(?:[0-9a-f]{2})+$/;
const quantityPattern = /^0x(?:0|[1-9a-f][0-9a-f]*)$/;
const abi = AbiCoder.defaultAbiCoder();
export const PUBLIC_RUNTIME_SOURCE_REVISION = '802fe4c18f47300e0f183e2a42e9146ec2ea9fc3';
export const SEPOLIA_PUBLIC_RUNTIME = Object.freeze({
  chainId: 11155111,
  router: '0x7e4f6c5e954da5c61b3423d81e2277431ac043f3',
  factory: '0x0227628f3f023bb0b980b67d528571c95c6dac1c',
  permit2: '0x000000000022d473030f116ddee9f6b43ac78ba3',
  tokenIn: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
  tokenOut: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14',
  tokenImplementation: '0xda317c1d3e835dd5f1be459006471acaa1289068',
  implementationSlot: '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3',
  poolInitCodeHash: '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54'
});
export const SEPOLIA_ROUTER_PARAMETERS = Object.freeze({
  permit2: SEPOLIA_PUBLIC_RUNTIME.permit2, weth9: SEPOLIA_PUBLIC_RUNTIME.tokenOut,
  v2Factory: '0xb7f907f7a9ebc822a80bd25e224be42ce0a698a0',
  v3Factory: SEPOLIA_PUBLIC_RUNTIME.factory,
  pairInitCodeHash: '0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f',
  poolInitCodeHash: SEPOLIA_PUBLIC_RUNTIME.poolInitCodeHash,
  v4PoolManager: '0xe03a1074c86cfedd5c142c4f04f1a1536e203543',
  v3NFTPositionManager: '0x1238536071e1c677a632429e3655c799b22cda52',
  v4PositionManager: '0x429ba70129df741b2ca2a85bc3a2a3328e5c09b4',
  spokePool: '0x5ef6c01e11889d86803e0b23e3cb3f9e9d97b662'
});
const TOKEN_RUNTIME_SHA256 = Object.freeze({
  usdcProxy: '0x846efa39d1689bdcffea1cdabe788d0b6f81050c0667ad6444e722aed27f7e86',
  usdcImplementation: '0xeb2726ec3ac0cb69704b0d37e7076470f47e87c6eaac452f173d58c607b4265f',
  weth: '0x9bbda01ae25d1f2b4171918cc6280a5769d6d6fc5500ed01e2143697902df4e1'
});
const FEE_SPACING = new Map([[100, 1], [500, 10], [3000, 60], [10000, 200]]);

class ProofError extends Error {
  constructor(code, incomplete = false) { super(code); this.code = code; this.incomplete = incomplete; }
}
const reject = code => { throw new ProofError(code); };
const requireThat = (condition, code) => { if (!condition) reject(code); };
const lower = value => typeof value === 'string' ? value.toLowerCase() : value;
function parseAddress(value) {
  value = lower(value); requireThat(addressPattern.test(value ?? ''), 'INVALID_ADDRESS'); return value;
}
function bytes(value) {
  value = lower(value); requireThat(typeof value === 'string' && bytePattern.test(value), 'INVALID_RUNTIME_BYTES');
  return value;
}
function uint(value) {
  value = lower(value); requireThat(typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value), 'INVALID_ABI_WORD');
  return BigInt(value);
}
function addressWord(value) {
  value = lower(value); requireThat(typeof value === 'string' && /^0x0{24}[0-9a-f]{40}$/.test(value), 'INVALID_ABI_ADDRESS');
  return value.slice(0, 2) + value.slice(26);
}
const calldata = (signature, types = [], args = []) => id(signature).slice(0, 10) + abi.encode(types, args).slice(2);

/** Fixed reviewed targets; does not execute these requests. Additional metadata,
 * balances, allowances, liquidity and account eligibility remain the caller's
 * per-action acquisition responsibility. */
export function publicRuntimeRequests(blockHash, pool, fee) {
  blockHash = lower(blockHash); pool = parseAddress(pool);
  requireThat(hashPattern.test(blockHash ?? ''), 'INVALID_BLOCK_HASH');
  requireThat(FEE_SPACING.has(fee), 'UNSUPPORTED_FEE');
  const d = SEPOLIA_PUBLIC_RUNTIME, block = {blockHash, requireCanonical: true};
  const code = (key, address) => ({key, method: 'eth_getCode', params: [address, block]});
  const call = (key, to, data) => ({key, method: 'eth_call', params: [{to, data}, block]});
  return [
    ...[['router', d.router], ['factory', d.factory], ['permit2', d.permit2], ['tokenIn', d.tokenIn],
      ['tokenOut', d.tokenOut], ['pool', pool], ['tokenImplementation', d.tokenImplementation]].map(([key, target]) => code(key + '.code', target)),
    call('tokenImplementation.address', d.tokenIn, calldata('implementation()')),
    {key: 'tokenImplementation.storage', method: 'eth_getStorageAt', params: [d.tokenIn, d.implementationSlot, block]},
    call('factory.pool', d.factory, calldata('getPool(address,address,uint24)', ['address', 'address', 'uint24'], [d.tokenIn, d.tokenOut, fee])),
    call('pool.factory', pool, calldata('factory()')),
    call('pool.token0', pool, calldata('token0()')),
    call('pool.token1', pool, calldata('token1()')),
    call('pool.fee', pool, calldata('fee()')),
    call('pool.tickSpacing', pool, calldata('tickSpacing()')),
    call('pool.maxLiquidityPerTick', pool, calldata('maxLiquidityPerTick()')),
    call('tokenIn.decimals', d.tokenIn, calldata('decimals()')),
    call('tokenOut.decimals', d.tokenOut, calldata('decimals()'))
  ];
}

function normalizeRows(capture) {
  const raw = capture?.observations ?? capture?.state;
  const rows = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.entries(raw).map(([key, row]) => ({...row, key})) : null;
  requireThat(rows !== null && rows.length <= 150, 'INVALID_OBSERVATION_COLLECTION');
  const map = new Map();
  for (const row of rows) {
    requireThat(row && typeof row === 'object' && typeof row.key === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(row.key), 'INVALID_OBSERVATION_KEY');
    requireThat(!map.has(row.key), 'DUPLICATE_OBSERVATION_KEY'); map.set(row.key, row);
  }
  return map;
}
function rowValue(map, key, method, params) {
  const row = map.get(key);
  if (!row || row.error !== undefined || !Object.hasOwn(row, 'result') || row.result === null) throw new ProofError('MISSING_OBSERVATION', true);
  requireThat(row.method === method && Array.isArray(row.params), 'OBSERVATION_METHOD_MISMATCH');
  const canonical = value => JSON.stringify(value, (key, child) => typeof child === 'string' && /^0x[0-9a-fA-F]+$/.test(child) ? child.toLowerCase() : child);
  // Expected fixed object insertion order is normalized separately. Extra
  // fields (from, state override, provider URL, etc.) cannot hide in a request.
  const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
  requireThat(canonical(ordered(row.params)) === canonical(ordered(params)), 'OBSERVATION_REQUEST_MISMATCH');
  return row.result;
}
function verifyTokenRuntime(observed, expected, name) {
  observed = bytes(observed); expected = bytes(expected);
  requireThat(sha256(Buffer.from(expected.slice(2), 'hex')) === TOKEN_RUNTIME_SHA256[name], 'TOKEN_SOURCE_REFERENCE_CHANGED');
  requireThat(observed === expected, 'TOKEN_RUNTIME_MISMATCH');
  return {comparison: 'EXACT_RETAINED_AUTHENTICATED_RUNTIME', runtimeSha256: TOKEN_RUNTIME_SHA256[name], bytes: (observed.length - 2) / 2,
    reference: 'docs/evidence/sepolia-token-semantics.json',
    sourceQualification: name === 'usdcImplementation' ? 'RECOMPILED_EXECUTABLE_PREFIX_WITH_RECORDED_METADATA_ONLY_MISMATCH' : 'RECOMPILED_FULL_RUNTIME_MATCH'};
}

/** Inputs named assets must be produced locally by the pinned compile script,
 * not accepted from the public capture. This utility qualifies code at one
 * provider-observed block; it does not qualify execution or release funds. */
export function verifyPublicRuntimeCapture(capture, assets) {
  const result = {
    schemaVersion: 'aftercheck.public-runtime-proof.v1', status: 'INCOMPLETE',
    evidenceClass: ['PUBLIC_RPC_OBSERVATION', 'RETAINED_PUBLIC_RPC_OBSERVATION', 'SYNTHETIC_TEST'].includes(capture?.evidenceClass) ? capture.evidenceClass : 'UNSPECIFIED',
    chainId: SEPOLIA_PUBLIC_RUNTIME.chainId, block: null, route: null,
    source: {routerRevision: PUBLIC_RUNTIME_SOURCE_REVISION, permit2StandardInputSha256: PUBLIC_PERMIT2_SOURCE.standardInputSha256,
      tokenReference: 'docs/evidence/sepolia-token-semantics.json',
      trust: 'REVIEWED_LOCAL_BUILD_AND_PROVIDER_OBSERVATIONS'},
    checks: [], proofs: {}, runtimeHashes: {},
    limitations: ['RPC observations are provider dependent, not state or consensus proofs.',
      'Proxy implementation is established at the named block boundary, not at an arbitrary transaction boundary.',
      'This comparison does not establish liquidity, allowances, account eligibility, simulation or actual execution.',
      'The capture cannot add a supported deployment to the verifier registry.'],
    networkRequests: 0
  };
  const check = (key, action) => {
    try { const value = action(); result.checks.push({key, status: 'MATCHED'}); return value; }
    catch (error) { result.checks.push({key, status: error instanceof ProofError && error.incomplete ? 'UNAVAILABLE' : 'CONFLICT',
      code: error instanceof ProofError ? error.code : 'SOURCE_RUNTIME_COMPARISON_FAILED'}); return undefined; }
  };
  let map;
  map = check('capture.structure', () => normalizeRows(capture));
  if (!map) return finish();
  check('chain.identity', () => {
    const observed = rowValue(map, 'chain.identity', 'eth_chainId', []);
    requireThat(lower(observed) === '0xaa36a7', 'WRONG_CHAIN');
  });
  const block = check('block.observed', () => {
    const row = map.get('block.observed');
    if (!row) throw new ProofError('MISSING_OBSERVATION', true);
    const requested = row.params?.[0];
    requireThat(requested === 'latest' || typeof requested === 'string' && quantityPattern.test(lower(requested)), 'INVALID_BLOCK_REQUEST');
    const b = rowValue(map, 'block.observed', 'eth_getBlockByNumber', [requested, false]);
    requireThat(b && quantityPattern.test(lower(b.number) ?? '') && hashPattern.test(lower(b.hash) ?? ''), 'INVALID_BLOCK_IDENTITY');
    return {number: lower(b.number), hash: lower(b.hash)};
  });
  if (!block) return finish();
  result.block = block;
  check('block.canonical', () => {
    const canonical = rowValue(map, 'block.canonical', 'eth_getBlockByNumber', [block.number, false]);
    requireThat(lower(canonical?.number) === block.number && lower(canonical?.hash) === block.hash, 'CANONICAL_BLOCK_CONFLICT');
  });
  const route = check('route.identity', () => {
    const fee = capture.route?.fee, pool = parseAddress(capture.route?.pool);
    requireThat(FEE_SPACING.has(fee), 'UNSUPPORTED_FEE');
    requireThat(parseAddress(capture.route.tokenIn) === SEPOLIA_PUBLIC_RUNTIME.tokenIn && parseAddress(capture.route.tokenOut) === SEPOLIA_PUBLIC_RUNTIME.tokenOut, 'UNREVIEWED_TOKEN_PAIR');
    const salt = keccak256(abi.encode(['address', 'address', 'uint24'], [SEPOLIA_PUBLIC_RUNTIME.tokenIn, SEPOLIA_PUBLIC_RUNTIME.tokenOut, fee]));
    requireThat(lower(getCreate2Address(SEPOLIA_PUBLIC_RUNTIME.factory, salt, SEPOLIA_PUBLIC_RUNTIME.poolInitCodeHash)) === pool, 'POOL_CREATE2_IDENTITY_MISMATCH');
    return {pool, fee, tickSpacing: FEE_SPACING.get(fee), tokenIn: SEPOLIA_PUBLIC_RUNTIME.tokenIn, tokenOut: SEPOLIA_PUBLIC_RUNTIME.tokenOut};
  });
  if (!route) return finish();
  result.route = route;
  const d = {...SEPOLIA_PUBLIC_RUNTIME, pool: route.pool};
  const requests = new Map(publicRuntimeRequests(block.hash, route.pool, route.fee).map(request => [request.key, request]));
  const read = key => { const r = requests.get(key); return rowValue(map, key, r.method, r.params); };
  const proof = (key, action) => check(key, () => { const p = action(); result.proofs[key] = p; result.runtimeHashes[key] = p.runtimeSha256; return p; });
  check('build.identity', () => {
    requireThat(assets.sourceManifest?.routerRevision === PUBLIC_RUNTIME_SOURCE_REVISION, 'UNREVIEWED_BUILD_SOURCE');
    for (const [key, prefix, runs, evmVersion] of [['router', '0.8.26+', 3000, 'cancun'], ['permit2', '0.8.17+', 1000000, 'london']]) {
      const artifact = assets[key];
      requireThat(artifact?.compiler?.startsWith(prefix) && artifact.settings?.viaIR === true && artifact.settings?.optimizer?.enabled === true
        && artifact.settings.optimizer.runs === runs && artifact.settings.evmVersion === evmVersion && artifact.settings.metadata?.bytecodeHash === 'none', 'UNREVIEWED_COMPILER_SETTINGS');
    }
    requireThat(assets.permit2.sourceStandardInputSha256 === PUBLIC_PERMIT2_SOURCE.standardInputSha256
      && assets.permit2.compiler === PUBLIC_PERMIT2_SOURCE.compiler
      && sha256(Buffer.from(assets.permit2.evm.deployedBytecode.object, 'hex')) === PUBLIC_PERMIT2_SOURCE.compiledRuntimeSha256,
    'UNREVIEWED_PUBLIC_PERMIT2_BUILD');
  });
  proof('router', () => verifyCompiledRuntime('Sepolia Universal Router 2.1.2', assets.router, bytes(read('router.code')),
    expectedRouterImmutables(d, {chainId: d.chainId, parameters: SEPOLIA_ROUTER_PARAMETERS})));
  proof('permit2', () => verifyCompiledRuntime('Sepolia Permit2', assets.permit2, bytes(read('permit2.code')), expectedPermitImmutables(d.permit2, d.chainId)));
  proof('factory', () => verifyPublishedFactoryRuntime(assets.factory, bytes(read('factory.code')), d.factory));
  const poolProof = proof('pool', () => verifyPublishedPoolRuntime(assets.pool, bytes(read('pool.code')), d, {fee: route.fee, tickSpacing: route.tickSpacing}));
  for (const [key, expected] of [['factory.pool', d.pool], ['pool.factory', d.factory], ['pool.token0', d.tokenIn], ['pool.token1', d.tokenOut]]) {
    check(key, () => requireThat(addressWord(read(key)) === expected, 'POOL_METADATA_CONFLICT'));
  }
  for (const [key, expected] of [['pool.fee', BigInt(route.fee)], ['pool.tickSpacing', BigInt(route.tickSpacing)], ['tokenIn.decimals', 6n], ['tokenOut.decimals', 18n]]) {
    check(key, () => requireThat(uint(read(key)) === expected, 'METADATA_CONFLICT'));
  }
  if (poolProof) check('pool.maxLiquidityPerTick', () => requireThat(uint(read('pool.maxLiquidityPerTick')) === BigInt(poolProof.maximumLiquidityPerTick), 'POOL_LIQUIDITY_BOUND_CONFLICT'));
  for (const key of ['tokenImplementation.address', 'tokenImplementation.storage']) {
    check(key, () => requireThat(addressWord(read(key)) === d.tokenImplementation, 'PROXY_IMPLEMENTATION_CONFLICT'));
  }
  const tokenRefs = assets.tokens?.authenticatedRuntimeBytes;
  proof('tokenIn', () => verifyTokenRuntime(read('tokenIn.code'), tokenRefs?.usdcProxy, 'usdcProxy'));
  proof('tokenImplementation', () => verifyTokenRuntime(read('tokenImplementation.code'), tokenRefs?.usdcImplementation, 'usdcImplementation'));
  proof('tokenOut', () => verifyTokenRuntime(read('tokenOut.code'), tokenRefs?.weth, 'weth'));
  return finish();

  function finish() {
    result.status = result.checks.some(c => c.status === 'CONFLICT') ? 'REJECTED'
      : result.checks.some(c => c.status === 'UNAVAILABLE') ? 'INCOMPLETE' : 'MATCHED_REVIEWED_RUNTIME_SOURCES';
    return result;
  }
}

export function loadPublicRuntimeAssets(compiledDirectory = resolve(root, 'output/compiled')) {
  const read = file => parseJson(readFileSync(file, 'utf8'));
  return {
    router: read(resolve(compiledDirectory, 'router.json')),
    permit2: read(resolve(compiledDirectory, 'public-permit2.json')),
    sourceManifest: read(resolve(compiledDirectory, 'source-hashes.json')),
    factory: read(resolve(root, 'node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json')),
    pool: read(resolve(root, 'node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json')),
    tokens: read(resolve(repo, 'docs/evidence/sepolia-token-semantics.json'))
  };
}

/** The acquisition script's raw format predates this utility. Explicit caller
 * classification is required; a schema string cannot authenticate provenance.
 * No response or runtime bytes are modified, and the CLI hashes original bytes. */
export function normalizeQualificationCapture(capture, evidenceClass) {
  requireThat(capture?.schemaVersion === 'aftercheck.public-qualification-observations.v1', 'UNREVIEWED_CAPTURE_SCHEMA');
  requireThat(capture.chainId === SEPOLIA_PUBLIC_RUNTIME.chainId, 'WRONG_CHAIN');
  requireThat(['PUBLIC_RPC_OBSERVATION', 'RETAINED_PUBLIC_RPC_OBSERVATION', 'SYNTHETIC_TEST'].includes(evidenceClass), 'EXPLICIT_CAPTURE_CLASS_REQUIRED');
  return {evidenceClass, route: {pool: capture.pool, fee: capture.fee,
    tokenIn: SEPOLIA_PUBLIC_RUNTIME.tokenIn, tokenOut: SEPOLIA_PUBLIC_RUNTIME.tokenOut}, observations: capture.observations};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, output, mode, extra] = process.argv.slice(2);
  if (!input || !output || extra || mode !== undefined && mode !== '--public-qualification-capture') {
    console.error('Usage: node scripts/outcome-local-evm/public-runtime-proof.mjs CAPTURE.json PROOF.json [--public-qualification-capture]');
    process.exitCode = 64;
  } else {
    try {
      const inputBytes = readFileSync(resolve(input));
      assert(inputBytes.byteLength <= 4_000_000, 'Bounded runtime capture');
      const rawCapture = parseJson(inputBytes.toString('utf8'));
      const capture = mode ? normalizeQualificationCapture(rawCapture, 'PUBLIC_RPC_OBSERVATION') : rawCapture;
      const result = verifyPublicRuntimeCapture(capture, loadPublicRuntimeAssets());
      result.captureSha256 = sha256(inputBytes);
      if (mode) result.captureNormalization = {sourceSchema: rawCapture.schemaVersion,
        sourceCaptureSha256: result.captureSha256, evidenceClassAssertion: 'EXPLICIT_OPERATOR_CLASSIFICATION',
        change: 'Added fixed reviewed USDC/WETH route identity and explicit evidence class; original RPC rows and raw capture unchanged.'};
      writeFileSync(resolve(output), JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
      console.log(`${result.status}: ${result.checks.length} offline checks; zero network requests.`);
      process.exitCode = result.status === 'MATCHED_REVIEWED_RUNTIME_SOURCES' ? 0 : result.status === 'INCOMPLETE' ? 3 : 2;
    } catch { console.error('PUBLIC_RUNTIME_PROOF_INPUT_OR_BUILD_ERROR'); process.exitCode = 2; }
  }
}
