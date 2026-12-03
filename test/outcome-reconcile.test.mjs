import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sealOutcomeEvidence, parseOutcomeEvidence, reconcileExecution, outcomeStateRequests} from '../src/outcome-reconcile.ts';
import {encodeOutcomeRouter} from '../src/outcome-router.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {payload, policy, deployment, observation, sender, recipient, tokenIn, tokenOut, router, factory, permit2, pool,
  transactionHash, blockHash, otherHash, parentHash, uint, ar, approvalTopic} from './helpers/outcome-evidence-fixture.mjs';

const check = (r, id) => r.checks.find(c => c.id === id);
async function result(mutate, p = policy(), d = deployment(), input = payload()) {
  mutate?.(input);
  return reconcileExecution(await sealOutcomeEvidence(input), p, d);
}
function noFindings(r) {assert.equal(r.effects, null); assert.deepEqual(r.checks, []); assert.notEqual(r.coverage, 'COMPLETE');}
function calldata(e, overrides) {
  e.transaction.input = encodeOutcomeRouter({tokenIn, tokenOut, recipient, fee: 3000, amountInRaw: '500',
    amountOutMinimumRaw: '300', deadline: '2000000100', ...overrides});
}
function finalBlock(overrides = {}) {return {hash: blockHash, number: '0x80', parentHash, timestamp: '0x77359400', ...overrides};}

test('Execution evidence digest matches independent Node SHA256 over canonical payload bytes', async () => {
  const p = payload(), e = await sealOutcomeEvidence(p);
  const expected = '0x' + createHash('sha256').update(canonicalJson(p)).digest('hex');
  assert.equal(e.digest, expected); assert.equal((await parseOutcomeEvidence(e)).digest, expected);
  assert.ok(Object.isFrozen(e)); assert.ok(Object.isFrozen(e.receipt.logs));
});

test('Evidence hashing and reconciliation snapshot inputs before asynchronous work', async () => {
  const raw = payload(), pending = sealOutcomeEvidence(raw); raw.transactionHash = otherHash;
  const e = await pending; assert.equal(e.transactionHash, transactionHash);
  const p = policy(), d = deployment();
  const evaluation = reconcileExecution(e, p, d); p.minOutputRaw = '999999'; d.runtimeHashes.router = otherHash;
  const r = await evaluation; assert.equal(check(r, 'minOutputRaw').result, 'PASS'); assert.equal(r.support, 'SUPPORTED');
});

test('Tampered digest, unknown fields, unknown schema and incompatible environment reject before findings', async () => {
  const e = structuredClone(await sealOutcomeEvidence(payload())); e.transaction.value = '0x1';
  await assert.rejects(() => parseOutcomeEvidence(e), /DIGEST_MISMATCH/);
  for (const change of [p => {p.schemaVersion = 'unknown';}, p => {p.surprise = true;}, p => {p.environment = 'MAINNET';},
    p => {p.chainId = 1;}, p => {p.environment = 'PUBLIC_TESTNET';}, p => {p.transaction.secretField = 'redact';}]) {
    const raw = payload(); change(raw); await assert.rejects(() => sealOutcomeEvidence(raw));
  }
});

test('Qualified synthetic receipt yields exact independently expected 500 input, 350 output and 1e14 wei gas', async () => {
  const r = await result();
  assert.equal(r.execution, 'SUCCEEDED'); assert.equal(r.support, 'SUPPORTED'); assert.equal(r.coverage, 'COMPLETE');
  assert.equal(r.effects.amountInRaw, '500'); assert.equal(r.effects.amountOutRaw, '350');
  assert.equal(r.effects.encodedMinimumRaw, '300'); assert.equal(r.effects.gasCostWei, '100000000000000');
  assert.ok(r.checks.every(c => c.result === 'PASS'));
  assert.match(r.limitations.join(' '), /synthetic regression fixture/);
});

test('Unqualified deployment or nonmatching runtime never produces complete financial checks', async () => {
  const absent = await result(undefined, policy(), null); noFindings(absent);
  assert.equal(absent.support, 'UNSUPPORTED'); assert.ok(absent.reasonCodes.includes('DEPLOYMENT_NOT_QUALIFIED'));
  for (const key of ['router','factory','permit2','tokenIn','tokenOut','pool']) {
    const r = await result(e => {observation(e, key + '.code').result = '0x6002600055';});
    noFindings(r); assert.equal(r.support, 'UNSUPPORTED'); assert.ok(r.reasonCodes.includes('RUNTIME_IDENTITY_NOT_QUALIFIED'));
  }
});

test('Factory-selected pool, fee, token ordering and independent runtime identities must all match', async () => {
  for (const [key, value] of [['factory.pool', ar(recipient)], ['pool.factory', ar(recipient)], ['pool.token0', ar(tokenOut)],
    ['pool.token1', ar(tokenIn)], ['pool.fee', '0x' + uint(500)]]) {
    const r = await result(e => {observation(e, key).result = value;}); noFindings(r);
    assert.equal(r.coverage, 'CONFLICTED'); assert.ok(r.reasonCodes.includes('POOL_FACTORY_IDENTITY_CONFLICT'));
  }
});

test('Opposite token direction uses signed pool deltas instead of assuming token0 input', async () => {
  const r = await result(undefined, policy({reverse: true}), deployment({reverse: true}), payload({reverse: true}));
  assert.equal(r.effects.tokenIn, tokenOut); assert.equal(r.effects.amountInRaw, '500'); assert.equal(r.effects.amountOutRaw, '350');
  assert.ok(r.checks.every(c => c.result === 'PASS'));
});

test('A successful execution can violate the frozen wider output minimum while satisfying encoded minimum', async () => {
  const r = await result(undefined, policy({minOutputRaw: '351'}));
  assert.equal(r.execution, 'SUCCEEDED'); assert.equal(r.coverage, 'COMPLETE');
  assert.equal(check(r, 'minOutputRaw').result, 'VIOLATION');
  assert.equal(check(r, 'minOutputRaw').required, '351'); assert.equal(check(r, 'minOutputRaw').observed, '350');
  assert.equal(r.effects.encodedMinimumRaw, '300');
});

test('Exact input cap detects one-unit violations above JavaScript safe integer range', async () => {
  const r = await result(undefined, policy({maxInputRaw: '90071992547409934', minOutputRaw: '90071992547409932'}), deployment(),
    payload({amountIn: 90071992547409935n, amountOut: 90071992547409931n}));
  assert.equal(r.effects.amountInRaw, '90071992547409935'); assert.equal(check(r, 'maxInputRaw').result, 'VIOLATION');
  assert.equal(check(r, 'minOutputRaw').result, 'VIOLATION');
});

test('Wrong owner, recipient, allowed chain and token pair remain independent policy failures', async () => {
  for (const [override, id] of [[{account: recipient}, 'account'], [{recipient: sender}, 'recipient'], [{chainId: 11155111}, 'chainId'], [{tokenIn: tokenOut, tokenOut: tokenIn}, 'tokenPair']]) {
    const r = await result(undefined, policy(override)); assert.equal(check(r, id).result, 'VIOLATION');
    assert.equal(r.coverage, 'COMPLETE');
  }
});

test('Reserve floor including zero remains UNKNOWN and never hides an established violation', async () => {
  for (const reserveFloorRaw of ['0', '200']) {
    const r = await result(undefined, policy({reserveFloorRaw, minOutputRaw: '351'}));
    assert.equal(r.coverage, 'PARTIAL'); assert.equal(check(r, 'reserveFloorRaw').result, 'UNKNOWN');
    assert.equal(check(r, 'minOutputRaw').result, 'VIOLATION');
  }
});

test('Required allowance restrictions stay UNKNOWN without transaction-boundary allowance observations', async () => {
  const r = await result(undefined, policy({approvalRequirement: 'EXISTING_PERMIT2_ALLOWANCE'}));
  assert.equal(r.coverage, 'PARTIAL'); assert.equal(check(r, 'approvalRequirement').result, 'UNKNOWN');
});

test('Actual gas cost uses gasUsed times effectiveGasPrice with exact one-wei boundaries', async () => {
  const exact = await result(undefined, policy({maxGasCostWei: '100000000000000'}));
  const less = await result(undefined, policy({maxGasCostWei: '99999999999999'}));
  assert.equal(check(exact, 'maxGasCostWei').result, 'PASS'); assert.equal(check(less, 'maxGasCostWei').result, 'VIOLATION');
  for (const field of ['gasUsed', 'effectiveGasPrice']) {
    const missing = await result(e => {delete e.receipt[field];}, policy({maxGasCostWei: '100000000000000'}));
    assert.equal(check(missing, 'maxGasCostWei').result, 'UNKNOWN'); assert.equal(missing.effects.gasCostWei, null);
  }
});

test('Impossible gas zero and uint256 cost overflow conflict with retained receipt', async () => {
  for (const mutate of [e => {e.receipt.gasUsed = '0x0';}, e => {e.receipt.gasUsed = '0x' + 'f'.repeat(64); e.receipt.effectiveGasPrice = '0x2';}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Expiration is checked against captured inclusion time and equality is valid', async () => {
  assert.equal(check(await result(undefined, policy({expiresAt: 2000000000})), 'operationExpiration').result, 'PASS');
  assert.equal(check(await result(undefined, policy({expiresAt: 1999999999})), 'operationExpiration').result, 'VIOLATION');
  const late = await result(e => calldata(e, {deadline: '1999999999'})); noFindings(late);
  assert.ok(late.reasonCodes.includes('SUCCESS_AFTER_ROUTER_DEADLINE'));
});

test('Pending, absent, mined-without-receipt and reverted executions never yield completed financial findings', async () => {
  const pending = await result(e => {e.receipt = null; e.transaction.blockHash = null; e.transaction.blockNumber = null; e.transaction.transactionIndex = null;});
  noFindings(pending); assert.equal(pending.execution, 'PENDING');
  const absent = await result(e => {e.transaction = null; e.receipt = null;}); noFindings(absent); assert.equal(absent.execution, 'UNKNOWN');
  const noReceipt = await result(e => {e.receipt = null;}); noFindings(noReceipt); assert.equal(noReceipt.execution, 'UNKNOWN');
  const reverted = await result(e => {e.receipt.status = '0x0'; e.receipt.logs = [];}); noFindings(reverted); assert.equal(reverted.execution, 'REVERTED');
});

test('Conflicting receipt, block, transaction and log identity suppress all financial findings', async () => {
  for (const mutate of [e => {e.transaction.hash = otherHash;}, e => {e.receipt.transactionHash = otherHash;},
    e => {e.receipt.blockHash = otherHash;}, e => {e.receipt.transactionIndex = '0x0';}, e => {e.receipt.from = recipient;},
    e => {e.block.hash = otherHash;}, e => {e.block.transactions = [transactionHash, otherHash];}, e => {e.block.transactions[0] = transactionHash;},
    e => {e.receipt.logs[0].transactionHash = otherHash;}, e => {e.receipt.logs[0].removed = true;},
    e => {e.receipt.logs[1].logIndex = e.receipt.logs[0].logIndex;}, e => {e.rpcChainId = '0x1';}, e => {e.transaction.chainId = '0x1';}]) {
    const r = await result(mutate, policy({minOutputRaw: '351'})); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Missing chain, block, canonical or state evidence stays incomplete', async () => {
  for (const mutate of [e => {e.rpcChainId = null;}, e => {e.block = null;}, e => {e.canonicalBlockHash = null;},
    e => {e.state.pop();}, e => {const s = observation(e, 'factory.pool'); delete s.result; s.error = 'RPC_REMOTE_ERROR';}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'PARTIAL');
  }
});

test('Canonical reorg and chain changes remain conflicted even if a later read appeared normal', async () => {
  for (const mutate of [e => {e.canonicalBlockHash = otherHash;},
    e => {e.collectionErrors.push({stage: 'canonicalBlockBeforeState', code: 'CANONICAL_BLOCK_CONFLICT'});},
    e => {e.collectionErrors.push({stage: 'chainAfterState', code: 'CHAIN_ID_CONFLICT'});}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Duplicate and conflicting state observations cannot masquerade as complete evidence', async () => {
  for (const mutate of [e => {e.state.push(structuredClone(e.state[0]));},
    e => {e.state.push({...e.state[0], result: '0xef0100'});},
    e => {observation(e, 'factory.pool').params[1].blockHash = otherHash;},
    e => {observation(e, 'pool.fee').params[1] = 'latest';},
    e => {observation(e, 'pool.token0').params[0].to = recipient;}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Delegated-code sender, type4 and authorization-list execution are excluded independently', async () => {
  for (const mutate of [e => {observation(e, 'sender.code').result = '0xef0100' + recipient.slice(2);},
    e => {e.transaction.type = '0x4'; e.transaction.authorizationList = [];}, e => {e.transaction.authorizationList = [{}];}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.support, 'UNSUPPORTED');
  }
});

test('Wrong target, native value, unsupported command and unqualified fee never receive policy checks', async () => {
  for (const mutate of [e => {e.transaction.to = recipient; e.receipt.to = recipient;}, e => {e.transaction.value = '0x1';},
    e => {e.transaction.input = '0x24856bc3' + e.transaction.input.slice(10);}, e => calldata(e, {fee: 500})]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.support, 'UNSUPPORTED');
  }
});

test('Pool events and transfers must reconcile exact amounts, parties, emitter and V3 ordering', async () => {
  for (const mutate of [e => {e.receipt.logs[2].address = recipient;}, e => {e.receipt.logs[2].topics[1] = ar(sender);},
    e => {e.receipt.logs[0].data = '0x' + uint(351);}, e => {e.receipt.logs[1].topics[1] = ar(recipient);},
    e => {e.receipt.logs[0].topics[2] = ar(sender);},
    e => {const [output,input,swap] = e.receipt.logs; input.logIndex = '0x17'; output.logIndex = '0x18'; e.receipt.logs = [input,output,swap];}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Partial exact-input fills, extra swaps and extra transfers remain outside the supported profile', async () => {
  for (const mutate of [e => calldata(e, {amountInRaw: '501'}), e => {e.receipt.logs.push({...e.receipt.logs[2], logIndex: '0x1a'});},
    e => {e.receipt.logs.push({...e.receipt.logs[0], logIndex: '0x1a'});}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.support, 'UNSUPPORTED');
  }
});

test('A receipt claiming success below encoded minimum or per-hop protection is conflicted', async () => {
  const belowMinimum = await result(e => calldata(e, {amountOutMinimumRaw: '351'})); noFindings(belowMinimum);
  assert.ok(belowMinimum.reasonCodes.includes('SUCCESS_BELOW_ENCODED_MINIMUM'));
  const floor = 350n * (10n ** 36n) / 500n;
  const pass = await result(e => calldata(e, {minHopPriceX36: floor.toString()})); assert.equal(pass.effects.amountOutRaw, '350');
  const fail = await result(e => calldata(e, {minHopPriceX36: (floor + 1n).toString()})); noFindings(fail);
  assert.ok(fail.reasonCodes.includes('SUCCESS_BELOW_HOP_PRICE_OR_ARITHMETIC_OVERFLOW'));
});

test('Nonempty hop-price arrays preserve Solidity checked multiplication overflow semantics', async () => {
  const impossibleOut = ((1n << 256n) - 1n) / (10n ** 36n) + 1n;
  const e = payload({amountOut: impossibleOut, minHopPriceX36: '0'});
  const r = await result(undefined, policy({minOutputRaw: '1'}), deployment(), e);
  noFindings(r); assert.ok(r.reasonCodes.includes('SUCCESS_BELOW_HOP_PRICE_OR_ARITHMETIC_OVERFLOW'));
});

test('Only an optional input-token Approval to Permit2 inside the payment callback is admitted', async () => {
  const insert = e => {
    e.receipt.logs[1].logIndex = '0x19'; e.receipt.logs[2].logIndex = '0x1a';
    e.receipt.logs.splice(1, 0, {...e.receipt.logs[0], logIndex: '0x18', address: tokenIn,
      topics: [approvalTopic, ar(sender), ar(permit2)], data: '0x' + uint(1234)});
  };
  assert.equal((await result(insert)).coverage, 'COMPLETE');
  const wrong = await result(e => {insert(e); e.receipt.logs[1].topics[2] = ar(router);}); noFindings(wrong); assert.equal(wrong.support, 'UNSUPPORTED');
});

test('Impossible Swap sign, price, liquidity or tick encodings are conflicted', async () => {
  for (const [index, raw] of [[0, -500n], [1, 350n], [2, 1n], [3, 1n << 128n], [4, 887273n]]) {
    const r = await result(e => {
      const data = e.receipt.logs[2].data;
      e.receipt.logs[2].data = data.slice(0, 2 + index * 64) + uint(raw) + data.slice(2 + (index + 1) * 64);
    }); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
});

test('Finality missing or unsupported is independent from supported receipt findings', async () => {
  const r = await result(e => {e.collectionErrors.push({stage: 'finality', code: 'RPC_REMOTE_ERROR'});});
  assert.equal(r.coverage, 'COMPLETE'); assert.equal(r.observationFinality, 'UNAVAILABLE');
  assert.ok(r.reasonCodes.includes('FINALITY_UNAVAILABLE'));
  const local = await result(e => {e.environment = 'LOCAL_EVM';}); assert.equal(local.observationFinality, 'LOCAL_EVM_NO_CONSENSUS_FINALITY');
});

test('Conflicting finalized header height/hash/time/parent cannot elevate finality or financial results', async () => {
  for (const header of [finalBlock({hash: otherHash}), finalBlock({parentHash: otherHash}), finalBlock({timestamp: '0x77359401'}),
    finalBlock({number: '0x81', hash: otherHash, parentHash: otherHash, timestamp: '0x77359401'}),
    finalBlock({number: '0x82', hash: otherHash, timestamp: '0x77359400'}),
    finalBlock({number: '0x7f', hash: otherHash, timestamp: '0x773593ff'})]) {
    const r = await result(e => {e.finalizedBlock = header;}); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
    assert.ok(r.reasonCodes.includes('FINALITY_HEADER_CONFLICT'));
  }
});

test('Consistent synthetic finality is visibly synthetic and local mining never becomes consensus finality', async () => {
  const synthetic = await result(e => {e.finalizedBlock = finalBlock();});
  assert.equal(synthetic.observationFinality, 'SYNTHETIC_FINALITY_OBSERVATION'); assert.equal(synthetic.coverage, 'COMPLETE');
  const local = await result(e => {e.environment = 'LOCAL_EVM'; e.finalizedBlock = finalBlock();});
  assert.equal(local.observationFinality, 'LOCAL_EVM_NO_CONSENSUS_FINALITY');
});

test('Profile exposes exactly twelve bounded state reads for pinned deployment and sender', () => {
  const requests = outcomeStateRequests(deployment(), sender);
  assert.equal(requests.length, 12);
  assert.deepEqual(requests.map(r => r.key), ['sender.code','router.code','factory.code','permit2.code','tokenIn.code','tokenOut.code','pool.code',
    'factory.pool','pool.factory','pool.token0','pool.token1','pool.fee']);
  assert.equal(requests.find(r => r.key === 'factory.pool').params[0].data,
    '0x1698ee82' + tokenIn.slice(2).padStart(64,'0') + tokenOut.slice(2).padStart(64,'0') + uint(3000));
});

test('Blob transactions are unsupported even without an explicit gas policy; missing transaction type is incomplete', async () => {
  for (const p of [policy(), policy({maxGasCostWei: '100000000000000'})]) {
    const r = await result(e => {e.transaction.type = '0x3'; e.receipt.type = '0x3';}, p);
    noFindings(r); assert.equal(r.support, 'UNSUPPORTED');
  }
  const missingType = await result(e => {delete e.transaction.type;}); noFindings(missingType);
  assert.equal(missingType.coverage, 'PARTIAL'); assert.ok(missingType.reasonCodes.includes('TRANSACTION_TYPE_UNAVAILABLE'));
});

test('Receipt transaction type, actual gas limit and observed fee bounds must be coherent', async () => {
  for (const mutate of [e => {e.receipt.type = '0x1';}, e => {e.transaction.gas = '0x1869f';},
    e => {e.transaction.maxFeePerGas = '0x1';}, e => {e.transaction.type = '0x1'; e.transaction.gasPrice = '0x1';},
    e => {e.transaction.maxFeePerGas = '0x3b9aca00'; e.transaction.maxPriorityFeePerGas = '0x3b9aca01';}]) {
    const r = await result(mutate); noFindings(r); assert.equal(r.coverage, 'CONFLICTED');
  }
  const exact = await result(e => {e.receipt.type = '0x2'; e.transaction.gas = '0x186a0'; e.transaction.maxFeePerGas = '0x3b9aca00';});
  assert.equal(exact.coverage, 'COMPLETE'); assert.equal(exact.effects.gasCostWei, '100000000000000');
});

test('A finalized header newer than its evidence capture cannot claim observed finality', async () => {
  const r = await result(e => {e.finalizedBlock = {hash: otherHash, number: '0x82', parentHash: otherHash, timestamp: '0x77359415'};});
  noFindings(r); assert.equal(r.coverage, 'CONFLICTED'); assert.ok(r.reasonCodes.includes('FINALITY_CAPTURE_TIME_CONFLICT'));
});
