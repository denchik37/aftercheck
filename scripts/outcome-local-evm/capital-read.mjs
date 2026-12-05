// Read-only local preparation for cooperating clients. This module has no signer,
// deployment, approval, shell execution or transaction-submission path.
import assert from 'node:assert/strict';
import {AbiCoder, FetchRequest, Interface, JsonRpcProvider} from 'ethers';
import {createIntent, recordQuote, prepareExecution} from '../../src/outcome-contracts.ts';
import {createOperationJournal, captureOperationRecord, projectOperationJournal} from '../../src/outcome-lineage.ts';
import {encodeOutcomeRouter, OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {collectPreflightState} from '../../src/outcome-preflight-state.ts';
import {evaluatePreflight} from '../../src/outcome-engine.ts';
import {constantLiquidityExactInput} from './local-amm-oracle.mjs';
const now = () => Math.floor(Date.now() / 1000);
export const CAPITAL_DEMO_UNITS = 10n ** 18n;
export const CAPITAL_DEMO_PARAMETERS = Object.freeze({chainId: 31337, decimals: 18,
  treasuryRaw: (1_000_000n * CAPITAL_DEMO_UNITS).toString(), reserveRaw: (400_000n * CAPITAL_DEMO_UNITS).toString(),
  clockRaw: (400_000n * CAPITAL_DEMO_UNITS).toString(), echoRaw: (350_000n * CAPITAL_DEMO_UNITS).toString(),
  tideRaw: (200_000n * CAPITAL_DEMO_UNITS).toString(), liquidityRaw: (10n ** 28n).toString()});



export function localEndpoint(endpoint) {
  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error('CAPITAL_HARNESS_LOOPBACK_ONLY');
  return parsed.href;
}
/** Read-only client for reference agents. There is no signer/getSigner here. */
export function capitalReadClient(configuration) {
  const request = new FetchRequest(localEndpoint(configuration.endpoint)); request.timeout = 5000;
  const provider = new JsonRpcProvider(request, 31337, {staticNetwork: true, cacheTimeout: -1});
  const methods = new Set(['eth_chainId', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getCode', 'eth_call', 'eth_getTransactionByHash', 'eth_getTransactionReceipt']);
  let count = 0;
  return {rpc: {call: async (method, params) => {
    if (!methods.has(method) || ++count > 600) throw new Error('CAPITAL_READ_SCOPE_OR_LIMIT');
    const result = await provider.send(method, params);
    if(Buffer.byteLength(JSON.stringify(result))>2_000_000)throw new Error('CAPITAL_READ_RESPONSE_LIMIT');
    return result;
  }}, close: () => provider.destroy(), calls: () => count};
}

/** Owner-local authorization: the operation and fixed output minimum exist
 * before the independent client obtains its quote. No auth/wallet claim. */
export async function freezeCapitalOperation(configuration, {agentId, operationId, amountInRaw, minimumOutputRaw, quoteMaxAgeSeconds = 300, validitySeconds = 3600}) {
  if (!Number.isSafeInteger(validitySeconds) || validitySeconds < 60 || validitySeconds > 3600) throw new Error('CAPITAL_OPERATION_LIFETIME');
  const createdAt = now(), d = configuration.qualification;
  const operation = await createIntent({schemaVersion: 'aftercheck.outcome-policy.v1', policyId: operationId + '-policy', revision: 1,
    provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId: 31337, account: configuration.account, recipient: configuration.account,
    tokenIn: d.tokenIn, tokenOut: d.tokenOut, maxInputRaw: amountInRaw, minOutputRaw: minimumOutputRaw,
    profileId: OUTCOME_PROFILE, router: d.router, quoteMaxAgeSeconds, createdAt, expiresAt: createdAt + validitySeconds},
  {schemaVersion: 'aftercheck.agent-intent.v1', operationId, revision: 1, agentId, decisionOrigin: 'deterministic_simulator',
    chainId: 31337, account: configuration.account, recipient: configuration.account, tokenIn: d.tokenIn, tokenOut: d.tokenOut,
    amountInRaw, createdAt, expiresAt: createdAt + validitySeconds, purpose: 'Actual disposable local treasury coordination; plain test tokens have no financial value.'});
  const record = {operation, quote: null, prepared: null, preflightState: null, evaluatedAt: createdAt, registrations: [], executionEvidence: null};
  return createOperationJournal(configuration.environment, record, {coordinationDomain: configuration.coordinationDomain, recordedAt: createdAt, idempotencyKey: operationId + '-intent'});
}

/** A runnable reference agent calls the actual local Quoter and shared F1
 * evaluator. Output is local EVM evidence, never a Trading API response. */
export async function prepareCapitalOperation(configuration, initialJournal, {protectionMode = 'OWNER_FLOOR'} = {}) {
  const projection = await projectOperationJournal(initialJournal), base = projection.active.record;
  assert.equal(projection.attempt, null); assert.equal(base.executionEvidence, null); assert.equal(base.registrations.length, 0);
  if (!['OWNER_FLOOR', 'GAP'].includes(protectionMode)) throw new Error('CAPITAL_PREPARATION_MODE');
  const quoteRevision = 1 + Math.max(0, ...initialJournal.snapshots.map(s => s.record.quote?.revision ?? 0));
  const {rpc, close, calls} = capitalReadClient(configuration);
  try {
    assert.equal(await rpc.call('eth_chainId', []), '0x7a69');
    const genesis = await rpc.call('eth_getBlockByNumber', ['0x0', false]);
    assert.equal(genesis.hash, configuration.environment.genesisHash);
    const d = configuration.qualification, operation = base.operation, amount = BigInt(operation.intent.amountInRaw), floor = BigInt(operation.policy.minOutputRaw);
    const poolAbi = new Interface(['function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8,bool)', 'function liquidity() view returns(uint128)', 'function token0() view returns(address)']);
    const quoteAbi = new Interface(['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns(uint256,uint160,uint32,uint256)']);
    const block = await rpc.call('eth_getBlockByNumber', ['latest', false]), context = {blockHash: block.hash, requireCanonical: true};
    const stateRows = [];
    const poolRead = async (name) => {
      const params = [{to: d.pool, data: poolAbi.encodeFunctionData(name)}, context], result = await rpc.call('eth_call', params);
      stateRows.push({key: 'pool.' + name, method: 'eth_call', params, result}); return poolAbi.decodeFunctionResult(name, result);
    };
    const slot = await poolRead('slot0'), liquidity = (await poolRead('liquidity'))[0], token0 = (await poolRead('token0'))[0].toLowerCase();
    assert.equal(token0, d.tokenIn); assert.equal(liquidity.toString(), configuration.liquidityRaw);
    const quoteData = quoteAbi.encodeFunctionData('quoteExactInputSingle', [{tokenIn: d.tokenIn, tokenOut: d.tokenOut, amountIn: amount, fee: d.fee, sqrtPriceLimitX96: 0}]);
    const quoteResult = await rpc.call('eth_call', [{to: configuration.quoter, data: quoteData}, context]);
    const quoted = quoteAbi.decodeFunctionResult('quoteExactInputSingle', quoteResult);
    const independent = constantLiquidityExactInput({amountIn: amount, sqrtPriceX96: slot[0], liquidity, feePips: d.fee, token0Input: token0 === d.tokenIn, initializedTicksCrossed: quoted[2]});
    assert.equal(quoted[0], independent.amountOutRaw); assert.equal(quoted[1], independent.sqrtPriceAfterX96); assert.equal(quoted[2], 0n);
    const encodedFloor = protectionMode === 'GAP' ? amount * 97n / 100n : floor;
    if (protectionMode === 'GAP' && encodedFloor >= floor) throw new Error('CAPITAL_DEMO_GAP_NOT_ESTABLISHED');
    const fields = {tokenIn: d.tokenIn, tokenOut: d.tokenOut, recipient: configuration.account, fee: d.fee, amountInRaw: amount.toString(),
      amountOutMinimumRaw: encodedFloor.toString(), deadline: String(operation.intent.expiresAt), minHopPriceX36: null};
    const calldata = encodeOutcomeRouter(fields);
    const path = d.tokenIn + d.fee.toString(16).padStart(6, '0') + d.tokenOut.slice(2);
    const input = AbiCoder.defaultAbiCoder().encode(['address','uint256','uint256','bytes','bool','uint256[]'], [configuration.account, amount, encodedFloor, path, true, []]);
    const independentlyEncoded = new Interface(['function execute(bytes,bytes[],uint256) payable']).encodeFunctionData('execute', ['0x00', [input], BigInt(fields.deadline)]);
    assert.equal(calldata, independentlyEncoded.toLowerCase());
    const transaction = {chainId: 31337, from: configuration.account, to: d.router, value: '0', data: calldata};
    const response = {schemaVersion: 'aftercheck.local-quote.v1', chainId: 31337, swapper: configuration.account, recipient: configuration.account,
      tokenIn: d.tokenIn, tokenOut: d.tokenOut, amountInRaw: amount.toString(), amountOutRaw: quoted[0].toString(), pool: d.pool, fee: d.fee,
      transaction, blockHash: block.hash, blockNumber: block.number, simulation: {method: 'eth_call', to: configuration.quoter, data: quoteData, result: quoteResult}};
    const quote = await recordQuote(operation, {revision: quoteRevision, acquiredAt: now(), source: 'LOCAL_EVM_SIMULATION',
      requestText: JSON.stringify({chainId:31337,swapper:configuration.account,recipient:configuration.account,tokenIn:d.tokenIn,tokenOut:d.tokenOut,amountInRaw:amount.toString()}), responseText: JSON.stringify(response)});
    const prepared = await prepareExecution(operation, quote, transaction, now());
    const preflightState = await collectPreflightState(rpc, operation, d, now), evaluatedAt = now();
    const record = {...base, quote, prepared, preflightState, evaluatedAt};
    const preflight = await evaluatePreflight(operation, quote, prepared, {evaluatedAt, state: preflightState});
    const journal = await captureOperationRecord(initialJournal, record, {expectedHead: initialJournal.head, recordedAt: now(), idempotencyKey: operation.intent.operationId + '-prepared-' + quoteRevision});
    return {journal, preflight, independent: {amountInRaw: amount.toString(), ownerMinimumRaw: floor.toString(), encodedMinimumRaw: encodedFloor.toString(), quotedOutputRaw: quoted[0].toString(),
      expectedOutputRaw: independent.amountOutRaw.toString(), sqrtPriceBefore: slot[0].toString(), sqrtPriceAfter: independent.sqrtPriceAfterX96.toString(),
      liquidityRaw: liquidity.toString(), quoteBlock: block, stateRows, noInitializedTickCrossing: true, oracle: 'Independent exact-integer constant-liquidity oracle, scoped near-one-price fee3000 token0 input.'}, localReadRequests: calls()};
  } finally {close();}
}
