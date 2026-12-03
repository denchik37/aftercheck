import test from 'node:test';
import assert from 'node:assert/strict';
import {collectOutcomeEvidence} from '../src/outcome-collect.ts';
import {parseOutcomeEvidence, reconcileExecution, sealOutcomeEvidence} from '../src/outcome-reconcile.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {RpcError} from '../src/rpc.ts';
import {payload, deployment, policy, readerFor, observation, transactionHash, blockHash, otherHash, recipient} from './helpers/outcome-evidence-fixture.mjs';
const options = overrides => ({environment: 'LOCAL_EVM', acquiredAt: 2000000020, ...overrides});
async function synthetic(evidence) {
  const {digest, ...raw} = structuredClone(evidence);
  raw.environment = 'SYNTHETIC_FIXTURE';
  return sealOutcomeEvidence(raw);
}

test('Collector issues twenty bounded reads, captures twelve hash-bound states and reconciles exact synthetic oracle', async () => {
  const reader = readerFor(payload()), attempts = [];
  const captured = await collectOutcomeEvidence(reader, transactionHash, deployment(), options({onAttempt: a => attempts.push(a)}));
  assert.equal(reader.calls.length, 20); assert.equal(attempts.length, 20); assert.ok(attempts.every(a => a.sent));
  assert.equal(captured.state.length, 12); assert.equal((await parseOutcomeEvidence(captured)).digest, captured.digest);
  assert.ok(captured.state.every(s => s.params[1].blockHash === blockHash && s.params[1].requireCanonical === true));
  // Fake transport output is explicitly reclassified before replay: these are
  // synthetic RPC values, not newly observed local-chain facts.
  const r = await reconcileExecution(await synthetic(captured), policy(), deployment());
  assert.equal(r.coverage, 'COMPLETE'); assert.equal(r.effects.amountInRaw, '500'); assert.equal(r.effects.amountOutRaw, '350');
  assert.equal(r.effects.gasCostWei, '100000000000000');
});

test('Only the bounded read-only RPC methods are used; no approval or transaction submission exists', async () => {
  const reader = readerFor(payload());
  await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
  const methods = new Set(['eth_chainId','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getBlockByHash','eth_getBlockByNumber','eth_call','eth_getCode']);
  assert.ok(reader.calls.every(c => methods.has(c.method)));
  assert.ok(reader.calls.filter(c => c.method === 'eth_call' || c.method === 'eth_getCode').every(c => typeof c.params[1] === 'object'));
  assert.equal(reader.calls.filter(c => c.method === 'eth_getBlockByNumber' && c.params[0] === 'finalized').length, 1);
});

test('Wrong chain stops after one read and retains the conflict and attempt', async () => {
  const reader = readerFor(payload(), ({method}) => method === 'eth_chainId' ? '0x1' : undefined), attempts = [];
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options({onAttempt: a => attempts.push(a)}));
  assert.equal(reader.calls.length, 1); assert.equal(attempts.length, 1); assert.equal(e.rpcChainId, '0x1');
  const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.coverage, 'CONFLICTED'); assert.equal(r.effects, null);
});

test('Invalid target, deployment, environment and budgets are rejected without RPC reads', async () => {
  const reader = readerFor(payload());
  await assert.rejects(() => collectOutcomeEvidence(reader, '0x123', deployment(), options()));
  await assert.rejects(() => collectOutcomeEvidence(reader, transactionHash, deployment(), options({environment: 'PUBLIC_TESTNET'})));
  for (const budget of [0, -1, 33, 1.5, '20']) await assert.rejects(() => collectOutcomeEvidence(reader, transactionHash, deployment(), options({maxRequests: budget})));
  await assert.rejects(() => collectOutcomeEvidence(reader, transactionHash, {...deployment(), profileId: 'unknown'}, options()));
  assert.equal(reader.calls.length, 0);
});

test('Budget exhaustion counts blocked attempts separately and never exceeds actual read cap', async () => {
  const reader = readerFor(payload()), attempts = [];
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options({maxRequests: 10, onAttempt: a => attempts.push(a)}));
  assert.equal(reader.calls.length, 10); assert.equal(attempts.filter(a => a.sent).length, 10);
  assert.ok(attempts.some(a => !a.sent && a.code === 'RPC_BUDGET_EXHAUSTED'));
  assert.ok(e.state.some(s => s.error === 'RPC_BUDGET_EXHAUSTED'));
  assert.ok(e.collectionErrors.some(c => c.code === 'RPC_BUDGET_EXHAUSTED'));
  const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.effects, null); assert.equal(r.coverage, 'PARTIAL');
});

test('Failed requests and cancellations are retained without retries', async () => {
  for (const reason of ['RPC_TIMEOUT', 'RPC_TRANSPORT_ERROR', 'RPC_REMOTE_ERROR', 'RPC_CANCELLED']) {
    const reader = readerFor(payload(), ({method}) => {if (method === 'eth_getCode') throw new RpcError(reason);}), attempts = [];
    const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options({onAttempt: a => attempts.push(a)}));
    assert.equal(reader.calls.length, 20); assert.equal(e.state.filter(s => s.error === reason).length, 7);
    assert.equal(attempts.filter(a => !a.success && a.code === reason).length, 7);
    const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.effects, null); assert.equal(r.coverage, 'PARTIAL');
  }
});

test('Hash-bound historical state failures never cause latest-state or number-only fallback', async () => {
  const reader = readerFor(payload(), ({method}) => {if (method === 'eth_call') throw new RpcError('RPC_REMOTE_ERROR');});
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
  assert.equal(e.state.filter(s => s.error === 'RPC_REMOTE_ERROR').length, 5);
  assert.ok(reader.calls.filter(c => c.method === 'eth_call').every(c => c.params[1].blockHash === blockHash && c.params[1].requireCanonical === true));
  const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.effects, null); assert.equal(r.coverage, 'PARTIAL');
});

test('Provider messages, URL-like error bodies and unexpected metadata are absent from retained evidence', async () => {
  const source = payload(); source.transaction.providerSecret = 'private-provider-key'; source.receipt.providerUrl = 'https://invalid/?key=secret';
  const reader = readerFor(source, ({method}) => {if (method === 'eth_getCode') throw new RpcError('https://invalid/?key=secret');});
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
  assert.doesNotMatch(canonicalJson(e), /private-provider|invalid\/|key=secret/);
  assert.ok(e.state.filter(s => s.method === 'eth_getCode').every(s => s.error === 'RPC_READ_FAILED'));
});

test('Malformed state values are sanitized into explicit incomplete observations', async () => {
  const reader = readerFor(payload(), ({method}) => method === 'eth_call' ? 'malformed-secret-bearing-provider-response' : undefined);
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
  assert.ok(e.state.some(s => s.error === 'MALFORMED_STATE_RESULT')); assert.doesNotMatch(canonicalJson(e), /secret-bearing/);
  assert.equal((await reconcileExecution(e, policy(), deployment())).coverage, 'PARTIAL');
});

test('Malformed transaction, receipt, block and finality values are recorded with safe stage codes', async () => {
  for (const [method, target, expected] of [['eth_getTransactionByHash', 'transaction', 'MALFORMED_TRANSACTION'],
    ['eth_getTransactionReceipt', 'receipt', 'MALFORMED_RECEIPT'], ['eth_getBlockByHash', 'block', 'MALFORMED_BLOCK']]) {
    const reader = readerFor(payload(), ({method: called}) => called === method ? {bad: 'secret'} : undefined);
    const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
    assert.equal(e[target], null); assert.ok(e.collectionErrors.some(c => c.code === expected)); assert.doesNotMatch(canonicalJson(e), /secret/);
  }
  const finalReader = readerFor(payload(), ({method, params}) => method === 'eth_getBlockByNumber' && params[0] === 'finalized' ? {bad:'secret'} : undefined);
  const e = await collectOutcomeEvidence(finalReader, transactionHash, deployment(), options());
  assert.equal(e.finalizedBlock, null); assert.ok(e.collectionErrors.some(c => c.code === 'MALFORMED_FINALITY_BLOCK'));
  assert.equal((await reconcileExecution(e, policy(), deployment())).coverage, 'COMPLETE');
});

test('Pending and missing transactions are retained without speculative state reads', async () => {
  const raw = payload(); raw.receipt = null; raw.transaction.blockHash = null; raw.transaction.blockNumber = null; raw.transaction.transactionIndex = null;
  const pendingReader = readerFor(raw), pending = await collectOutcomeEvidence(pendingReader, transactionHash, deployment(), options());
  assert.equal(pendingReader.calls.length, 3); assert.equal(pending.state.length, 0);
  assert.equal((await reconcileExecution(pending, policy(), deployment())).execution, 'PENDING');
  const missingReader = readerFor({...payload(), transaction: null, receipt: null});
  const absent = await collectOutcomeEvidence(missingReader, transactionHash, deployment(), options());
  assert.equal(missingReader.calls.length, 3); assert.equal((await reconcileExecution(absent, policy(), deployment())).execution, 'UNKNOWN');
});

test('Reverted and foreign-target transactions remain inspectable without supported state acquisition', async () => {
  const revert = payload(); revert.receipt.status = '0x0'; revert.receipt.logs = [];
  const reverted = await collectOutcomeEvidence(readerFor(revert), transactionHash, deployment(), options());
  assert.equal(reverted.state.length, 0); assert.equal((await reconcileExecution(reverted, policy(), deployment())).execution, 'REVERTED');
  const wrong = payload(); wrong.transaction.to = recipient; wrong.receipt.to = recipient;
  const foreign = await collectOutcomeEvidence(readerFor(wrong), transactionHash, deployment(), options());
  assert.equal(foreign.state.length, 0); assert.equal((await reconcileExecution(foreign, policy(), deployment())).support, 'UNSUPPORTED');
});

test('Contract creation does not crash capture or trigger router state acquisition', async () => {
  const e = payload(); e.transaction.to = null; e.receipt.to = null;
  const captured = await collectOutcomeEvidence(readerFor(e), transactionHash, deployment(), options());
  assert.equal(captured.transaction.to, null); assert.equal(captured.state.length, 0);
});

test('Reorg during state reads and final chain change invalidate the complete capture', async () => {
  const source = payload();
  for (const mutate of [({method,params,calls}) => method === 'eth_getBlockByNumber' && params[0] !== 'finalized' && calls.length > 10 ? {...source.block, hash: otherHash} : undefined,
    ({method,calls}) => method === 'eth_chainId' && calls.length > 10 ? '0x1' : undefined]) {
    const e = await collectOutcomeEvidence(readerFor(source, mutate), transactionHash, deployment(), options());
    const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.coverage, 'CONFLICTED'); assert.equal(r.effects, null);
  }
});

test('An initial canonical conflict is preserved even if the final canonical read matches', async () => {
  const source = payload(), reader = readerFor(source, ({method,params,calls}) =>
    method === 'eth_getBlockByNumber' && params[0] !== 'finalized' && calls.length < 10 ? {...source.block, hash: otherHash} : undefined);
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options());
  assert.equal(e.canonicalBlockHash, blockHash);
  assert.ok(e.collectionErrors.some(c => c.stage === 'canonicalBlockBeforeState' && c.code === 'CANONICAL_BLOCK_CONFLICT'));
  assert.equal((await reconcileExecution(e, policy(), deployment())).coverage, 'CONFLICTED');
});

test('Finality endpoint failure is explicitly recorded without suppressing coherent local receipt findings', async () => {
  const source = payload(), attempts = [];
  const reader = readerFor(source, ({method,params}) => {if (method === 'eth_getBlockByNumber' && params[0] === 'finalized') throw new RpcError('RPC_REMOTE_ERROR');});
  const e = await collectOutcomeEvidence(reader, transactionHash, deployment(), options({onAttempt: a => attempts.push(a)}));
  assert.equal(e.finalizedBlock, null); assert.ok(e.collectionErrors.some(c => c.stage === 'finality' && c.code === 'RPC_REMOTE_ERROR'));
  assert.equal(attempts.find(a => a.stage === 'finality').success, false);
  const r = await reconcileExecution(e, policy(), deployment()); assert.equal(r.coverage, 'COMPLETE'); assert.equal(r.observationFinality, 'LOCAL_EVM_NO_CONSENSUS_FINALITY');
});

test('No raw endpoint, authentication header or provider URL is included in attempt ledger', async () => {
  const attempts = [];
  await collectOutcomeEvidence(readerFor(payload()), transactionHash, deployment(), options({onAttempt: a => attempts.push(a)}));
  assert.ok(attempts.every(a => Object.keys(a).every(k => ['number','stage','method','sent','success','code'].includes(k))));
});
