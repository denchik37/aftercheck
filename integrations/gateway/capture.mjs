// Read-only producer. The authoritative import/evaluation happens in Control
// Tower. This file never requests an approval, signer, reservation or broadcast.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {createGatewayComponents, GATEWAY_SOURCE} from './runtime.mjs';
import {outcomeDigest} from '../../src/outcome-contracts.ts';

const require = createRequire(import.meta.url);
const {providers, Contract} = require('ethers');
const {CurrencyAmount, Percent, Token, TradeType} = require('@uniswap/sdk-core');
const {Protocol} = require('@uniswap/router-sdk');

const now = () => Math.floor(Date.now() / 1000);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const methods = new Set(['eth_chainId', 'net_version', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_call']);
let inUse = false;
function localEndpoint(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('GATEWAY_LOOPBACK_ONLY');
  return url.href;
}

class CaptureProvider extends providers.StaticJsonRpcProvider {
  constructor(endpoint) {super({url: localEndpoint(endpoint), timeout: 5000}, {chainId: 31337, name: 'aftercheck-disposable-local'}); this.rows = []; this.context = null;}
  async send(method, params) {
    if (!methods.has(method) || this.rows.length >= 100) throw new Error('GATEWAY_READ_SCOPE');
    const actualParams = method === 'eth_call' && this.context ? [params[0], this.context] : params;
    const row = {sequence: this.rows.length + 1, method, params: structuredClone(actualParams)}; this.rows.push(row);
    try {const result = await super.send(method, actualParams); if (Buffer.byteLength(JSON.stringify(result)) > 2_000_000) throw new Error('GATEWAY_READ_SIZE'); row.result = result; return result;}
    catch (error) {row.error = {code: typeof error.code === 'string' || typeof error.code === 'number' ? error.code : 'RPC_ERROR'}; throw error;}
  }
}

/** configuration and operation are trusted operator-supplied values, not tool
 * arguments. Gateway's result is still untrusted provider evidence at import. */
export async function withGatewayPreparation(configuration, operation, {slippageBps = 300} = {}, continuation) {
  if (typeof continuation !== 'function') throw new Error('GATEWAY_CAPTURE_CONTINUATION');
  if (inUse) throw new Error('GATEWAY_CAPTURE_ALREADY_RUNNING');
  if (!Number.isSafeInteger(slippageBps) || slippageBps < 0 || slippageBps > 10000) throw new Error('GATEWAY_SLIPPAGE_BPS');
  assert.equal(configuration.environment.kind, 'LOCAL_EVM'); assert.equal(configuration.environment.chainId, 31337);
  assert.equal(operation.policy.chainId, 31337); assert.equal(operation.intent.chainId, 31337);
  const d = configuration.qualification, intent = operation.intent;
  assert.equal(intent.account, configuration.account); assert.equal(intent.recipient, configuration.account);
  assert.equal(intent.tokenIn, d.tokenIn); assert.equal(intent.tokenOut, d.tokenOut);
  assert.equal(operation.policy.router, d.router);
  assert(/^[1-9][0-9]{0,48}$/.test(intent.amountInRaw));
  assert(BigInt(intent.amountInRaw) <= (1n << 160n) - 1n);
  assert.equal(d.fee, 3000);
  const acquiredAt = now(), deadline = Math.min(acquiredAt + 1800, intent.expiresAt, operation.policy.expiresAt);
  assert(operation.policy.createdAt <= acquiredAt && intent.createdAt <= acquiredAt && acquiredAt < deadline, 'GATEWAY_FROZEN_OPERATION_LIFETIME');
  const provider = new CaptureProvider(configuration.endpoint), logs = []; let components, cacheKey;
  inUse = true;
  try {
    assert.equal(await provider.send('eth_chainId', []), '0x7a69');
    const genesis = await provider.send('eth_getBlockByNumber', ['0x0', false]);
    assert.equal(genesis.hash, configuration.environment.genesisHash);
    const block = await provider.send('eth_getBlockByNumber', ['latest', false]);
    provider.context = {blockHash: block.hash, requireCanonical: true};
    // Both metadata calls and Gateway's native pool/Quoter calls use this same
    // canonical block. The core independently collects its own preflight state.
    const metadata = {};
    for (const [label, address] of [['tokenIn', d.tokenIn], ['tokenOut', d.tokenOut]]) {
      const contract = new Contract(address, ['function decimals() view returns(uint8)'], provider);
      const decimals = await contract.decimals(); assert.equal(decimals, 18);
      metadata[label] = {address, decimals};
    }
    components = await createGatewayComponents(configuration, (level, message) => {
      if (logs.length >= 200 || message.length > 2000) throw new Error('GATEWAY_LOG_BOUND'); logs.push({level, message});
    });
    const tokenIn = new Token(31337, d.tokenIn, metadata.tokenIn.decimals, 'TEST-IN');
    const tokenOut = new Token(31337, d.tokenOut, metadata.tokenOut.decimals, 'TEST-OUT');
    const service = new components.UniversalRouterService(provider, 31337, components.network);
    const request = {amountInRaw: intent.amountInRaw, recipient: intent.recipient, deadline, slippageBps,
      protocols: ['V3'], side: 'SELL', tokenIn: metadata.tokenIn, tokenOut: metadata.tokenOut};
    const result = await service.getQuote(tokenIn, tokenOut, CurrencyAmount.fromRawAmount(tokenIn, intent.amountInRaw), TradeType.EXACT_INPUT,
      {slippageTolerance: new Percent(slippageBps, 10000), deadline, recipient: intent.recipient, protocols: [Protocol.V3]});
    assert(result.methodParameters && result.methodParameters.calldata && result.methodParameters.to);
    assert.equal(result.trade.inputAmount.quotient.toString(), intent.amountInRaw);
    assert.equal(result.trade.swaps.length, 1); assert.equal(result.trade.swaps[0].route.pools.length, 1);
    assert.equal(result.trade.swaps[0].route.pools[0].fee, d.fee);
    const captureId = randomUUID(); cacheKey = 'aftercheck-capture-' + captureId;
    components.quoteCache.set(cacheKey, 'uniswap', {quote: result, request: {...request, inputToken: tokenIn, outputToken: tokenOut,
      amount: result.trade.inputAmount.toExact(), slippagePct: slippageBps/100}});
    const cached = components.quoteCache.get(cacheKey, 'uniswap');
    assert.equal(cached.quote, result); assert.equal(components.quoteCache.get(cacheKey, 'other'), null);
    // Copy complete native bytes without reconstructing or normalizing calldata.
    const methodParameters = Object.freeze({...cached.quote.methodParameters});
    assert.equal(methodParameters.to.toLowerCase(), d.router);
    assert.equal(BigInt(methodParameters.value), 0n);
    const canonical = await provider.send('eth_getBlockByNumber', [block.number, false]);
    assert.equal(canonical.hash, block.hash);
    const capturedAt = now();
    const payload = {schemaVersion: 'aftercheck.gateway-preparation.v1', captureId,
      source: {kind: 'HUMMINGBOT_GATEWAY_COMPONENT', version: GATEWAY_SOURCE.version, commit: GATEWAY_SOURCE.revision,
        component: 'UniversalRouterService.getQuote', routerSdkVersion: '5.10.0', routerSdkCommandVersion: '2.1.1'},
      operationId: intent.operationId, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest,
      environment: configuration.environment, capturedAt,
      quote: {block: {hash: block.hash, number: block.number, timestamp: block.timestamp},
        tokenIn: metadata.tokenIn, tokenOut: metadata.tokenOut, amountInRaw: intent.amountInRaw,
        amountOutRaw: result.trade.outputAmount.quotient.toString(), pool: d.pool, fee: d.fee,
        slippageBps, deadline: String(deadline)},
      transaction: {chainId: 31337, from: configuration.account, to: methodParameters.to.toLowerCase(),
        value: BigInt(methodParameters.value).toString(), data: methodParameters.calldata}};
    const envelope = {...payload, digest: await outcomeDigest(payload)};
    const nativeEvidence = {schemaVersion: 'aftercheck.gateway-capture.v1', captureId, acquiredAt, capturedAt,
      environment: configuration.environment, account: configuration.account, operationId: intent.operationId,
      intentDigest: operation.intentDigest, policyDigest: operation.policyDigest, request, methodParameters,
      quotedOutputRaw: result.trade.outputAmount.quotient.toString(), quoteBlock: {number: block.number, hash: block.hash, timestamp: block.timestamp},
      route: {factory: d.factory, pool: d.pool, fee: d.fee, tokenIn: d.tokenIn, tokenOut: d.tokenOut},
      producer: {name: 'hummingbot-gateway', version: GATEWAY_SOURCE.version, revision: GATEWAY_SOURCE.revision,
        component: 'UniversalRouterService.getQuote', runtimeScope: 'PINNED_UPSTREAM_COMPONENT_WITH_LOCAL_CONFIGURATION',
        routerEncodingVersion: components.routerEncodingVersion, deployedRouterVersion: '2.1.2',
        sourceSha256: GATEWAY_SOURCE.files['universal-router.ts'].sha256, calldataSha256: sha256(Buffer.from(methodParameters.calldata.slice(2), 'hex')),
        nativeQuoteCacheUsed: true, upstreamHttpQuoteId: null, cacheExpiry: 'NO_TTL_IN_PINNED_COMPONENT',
        nativeGatewayBroadcast: false, signingAttempted: false, approvalsAttempted: false},
      rpc: provider.rows, logs};
    return await continuation({envelope, nativeEvidence}, {quoteCache: components.quoteCache, cacheKey,
      quoteResult: result, network: components.network});
  } finally {if (cacheKey) components?.quoteCache.delete(cacheKey); components?.close(); provider.removeAllListeners(); inUse = false;}
}

/** Ordinary preparation returns and disposes its native cache immediately. The
 * separate explicit executor can retain a cache only inside a trusted local
 * continuation; this module itself has no signing or submission operation. */
export const captureGatewayPreparation = (configuration, operation, options = {}) =>
  withGatewayPreparation(configuration, operation, options, capture => capture);
