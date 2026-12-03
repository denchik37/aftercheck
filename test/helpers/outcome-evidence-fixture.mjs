// Artificial RPC-shaped regression data. No addresses, code or events here claim
// an actual public or local blockchain execution. Runtime hashes are test oracles.
import {createHash} from 'node:crypto';
import {encodeOutcomeRouter, OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {canonicalJson} from '../../src/json-codec.ts';

export const sender = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export const recipient = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
export const tokenIn = '0x1111111111111111111111111111111111111111';
export const tokenOut = '0x2222222222222222222222222222222222222222';
export const router = '0x9999999999999999999999999999999999999999';
export const factory = '0x7777777777777777777777777777777777777777';
export const permit2 = '0x8888888888888888888888888888888888888888';
export const pool = '0x4444444444444444444444444444444444444444';
export const transactionHash = '0x' + 'a'.repeat(64), blockHash = '0x' + 'b'.repeat(64), otherHash = '0x' + 'c'.repeat(64), parentHash = '0x' + 'd'.repeat(64);
export const uint = value => BigInt.asUintN(256, BigInt(value)).toString(16).padStart(64, '0');
export const aw = who => who.slice(2).padStart(64, '0');
export const ar = who => '0x' + aw(who);
export const transferTopic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const swapTopic = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
export const approvalTopic = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const code = '0x6001600055';
const codeHash = '0x' + createHash('sha256').update(Buffer.from(code.slice(2), 'hex')).digest('hex');
export function deployment({reverse = false, ...overrides} = {}) {
  return {chainId: 31337, router, factory, permit2, tokenIn: reverse ? tokenOut : tokenIn, tokenOut: reverse ? tokenIn : tokenOut,
    pool, fee: 3000, profileId: OUTCOME_PROFILE, environment: 'LOCAL_EVM',
    runtimeHashes: Object.fromEntries(['router','factory','permit2','tokenIn','tokenOut','pool'].map(k => [k, codeHash])), ...overrides};
}
export function policy({reverse = false, ...overrides} = {}) {
  return {chainId: 31337, account: sender, recipient, tokenIn: reverse ? tokenOut : tokenIn, tokenOut: reverse ? tokenIn : tokenOut,
    maxInputRaw: '500', minOutputRaw: '350', expiresAt: 2000000200, ...overrides};
}
export function payload({amountIn = 500n, amountOut = 350n, reverse = false, minimum = 300n, minHopPriceX36 = null} = {}) {
  amountIn = BigInt(amountIn); amountOut = BigInt(amountOut);
  const input = reverse ? tokenOut : tokenIn, output = reverse ? tokenIn : tokenOut;
  const baseLog = {transactionHash, blockHash, blockNumber: '0x80', transactionIndex: '0x1', removed: false};
  const logs = [
    {...baseLog, logIndex: '0x17', address: output, topics: [transferTopic, ar(pool), ar(recipient)], data: '0x' + uint(amountOut)},
    {...baseLog, logIndex: '0x18', address: input, topics: [transferTopic, ar(sender), ar(pool)], data: '0x' + uint(amountIn)},
    {...baseLog, logIndex: '0x19', address: pool, topics: [swapTopic, ar(router), ar(recipient)], data: '0x'
      + uint(reverse ? -amountOut : amountIn) + uint(reverse ? amountIn : -amountOut) + uint(1n << 96n) + uint(1000000n) + uint(0n)}
  ];
  const context = () => ({blockHash, requireCanonical: true});
  const observeCode = (key, who) => ({key, method: 'eth_getCode', params: [who, context()], result: key === 'sender.code' ? '0x' : code});
  const call = (key, to, data, result) => ({key, method: 'eth_call', params: [{to, data}, context()], result});
  return {
    schemaVersion: 'aftercheck.execution-evidence.v1', environment: 'SYNTHETIC_FIXTURE', chainId: 31337,
    transactionHash, acquiredAt: 2000000020, rpcChainId: '0x7a69', canonicalBlockHash: blockHash, finalizedBlock: null, collectionErrors: [],
    transaction: {hash: transactionHash, from: sender, to: router,
      input: encodeOutcomeRouter({tokenIn: input, tokenOut: output, recipient, fee: 3000, amountInRaw: amountIn.toString(), amountOutMinimumRaw: minimum.toString(), deadline: '2000000100', minHopPriceX36}),
      value: '0x0', blockHash, blockNumber: '0x80', transactionIndex: '0x1', chainId: '0x7a69', type: '0x2'},
    receipt: {transactionHash, from: sender, to: router, blockHash, blockNumber: '0x80', transactionIndex: '0x1', status: '0x1', logs,
      gasUsed: '0x186a0', effectiveGasPrice: '0x3b9aca00'},
    block: {hash: blockHash, number: '0x80', parentHash, timestamp: '0x77359400', transactions: [otherHash, transactionHash]},
    state: [observeCode('sender.code', sender), observeCode('router.code', router), observeCode('factory.code', factory),
      observeCode('permit2.code', permit2), observeCode('tokenIn.code', input), observeCode('tokenOut.code', output), observeCode('pool.code', pool),
      call('factory.pool', factory, '0x1698ee82' + aw(tokenIn) + aw(tokenOut) + uint(3000), ar(pool)),
      call('pool.factory', pool, '0xc45a0155', ar(factory)), call('pool.token0', pool, '0x0dfe1681', ar(tokenIn)),
      call('pool.token1', pool, '0xd21220a7', ar(tokenOut)), call('pool.fee', pool, '0xddca3f43', '0x' + uint(3000))]
  };
}
export const observation = (e, key) => e.state.find(s => s.key === key);
export function readerFor(e, mutate = () => {}) {
  return {calls: [], async call(method, params) {
    this.calls.push({method, params: structuredClone(params)});
    let result;
    if (method === 'eth_chainId') result = e.rpcChainId;
    else if (method === 'eth_getTransactionByHash') result = e.transaction;
    else if (method === 'eth_getTransactionReceipt') result = e.receipt;
    else if (method === 'eth_getBlockByHash') result = e.block;
    else if (method === 'eth_getBlockByNumber') result = params[0] === 'finalized' ? e.finalizedBlock : e.block;
    else result = e.state.find(s => s.method === method && canonicalJson(s.params) === canonicalJson(params))?.result;
    const replacement = mutate({method, params, result, calls: this.calls});
    return structuredClone(replacement === undefined ? result : replacement);
  }};
}
