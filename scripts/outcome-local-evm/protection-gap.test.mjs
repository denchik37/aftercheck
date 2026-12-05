// Meaningful harness acceptance: independent fixed integer expectations, actual
// intervening local execution, exact evidence linkage and separate offline CLI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {resolve, dirname, basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runProtectionGapExperiment, PROTECTION_GAP_PARAMETERS as p} from './run-protection-gap.mjs';
import {constantLiquidityExactInput, Q96} from './local-amm-oracle.mjs';
import {decodeOutcomeRouter} from '../../src/outcome-router.ts';

const root = dirname(fileURLToPath(import.meta.url)), repo = resolve(root, '../..');
const load = async path => JSON.parse(await readFile(path, 'utf8'));
const amount = value => BigInt(value);
const oracle = (input, sqrt) => constantLiquidityExactInput({amountIn: input, sqrtPriceX96: sqrt, liquidity: 10n ** 24n, feePips: 3000, token0Input: true, initializedTicksCrossed: 0n});

test('independent exact vectors place the genuine quote above the frozen owner floor and the changed-state output between both floors', () => {
  const positive = oracle(10n ** 18n, Q96);
  assert.equal(positive.amountOutRaw, 996999005991991025n);
  const adverseQuote = oracle(10n ** 18n, positive.sqrtPriceAfterX96);
  assert.equal(adverseQuote.amountOutRaw, 996997017979937173n);
  const move = oracle(3n * 10n ** 21n, positive.sqrtPriceAfterX96);
  assert.equal(move.amountOutRaw, 2982074659540850830891n);
  assert.equal(move.sqrtPriceAfterX96, 78991819228109292275383878599n);
  const adverse = oracle(10n ** 18n, move.sqrtPriceAfterX96);
  assert.equal(adverse.amountOutRaw, 991059641994297716n);
  assert.equal(adverse.sqrtPriceAfterX96, 78991740708274915022531005175n);
  assert(adverseQuote.amountOutRaw >= amount(p.ownerMinimumRaw));
  assert(amount(p.weakerMinimumRaw) <= adverse.amountOutRaw && adverse.amountOutRaw < amount(p.ownerMinimumRaw));
  assert.equal(amount(p.ownerMinimumRaw) - amount(p.weakerMinimumRaw), 6000000000000000n);
  assert.equal(amount(p.ownerMinimumRaw) - adverse.amountOutRaw, 4940358005702284n);
});

test('constant-liquidity arithmetic refuses crossed ticks, another bitmap range, reverse input and inexact operands', () => {
  const input = {amountIn: 10n ** 18n, sqrtPriceX96: Q96, liquidity: 10n ** 24n, feePips: 3000, token0Input: true, initializedTicksCrossed: 0n};
  assert.throws(() => constantLiquidityExactInput({...input, initializedTicksCrossed: 1n}), /tick crossings/);
  assert.throws(() => constantLiquidityExactInput({...input, token0Input: false}), /token0 input/);
  assert.throws(() => constantLiquidityExactInput({...input, liquidity: 0n}), /positive/);
  assert.throws(() => constantLiquidityExactInput({...input, amountIn: 1e18}), /exact bigint/);
  assert.throws(() => constantLiquidityExactInput({...input, sqrtPriceX96: Q96 * 9n / 10n}), /bitmap-word range/);
  assert.throws(() => constantLiquidityExactInput({...input, amountIn: 10n ** 24n}), /bitmap-word range/);
  assert.throws(() => constantLiquidityExactInput({...input, feePips: 500}), /fee-3000/);
});

test('actual protection-gap and positive operations preserve chronology, all encoded protections, exact binding and portable replay', {timeout: 90000}, async () => {
  const {output, result} = await runProtectionGapExperiment();
  assert.equal(result.status, 'MATCHED_ACTUAL_PROTECTION_GAP'); assert.equal(result.actualLocalSwapCount, 3);
  assert.equal(result.publicRpcRequests, 0); assert.equal(result.publicTradingApiRequests, 0);
  const positive = result.cases.find(c => c.caseId === 'positive-control'), adverse = result.cases.find(c => c.caseId === 'adverse-protection-gap');
  assert.equal(positive.quotedOutputRaw, '996999005991991025'); assert.equal(positive.observedOutputRaw, '996999005991991025');
  assert.equal(positive.protectionGapRaw, '0'); assert.equal(positive.observedShortfallRaw, '0');
  assert.equal(adverse.quotedOutputRaw, '996997017979937173'); assert.equal(adverse.observedOutputRaw, '991059641994297716');
  assert.equal(adverse.protectionGapRaw, '6000000000000000'); assert.equal(adverse.observedShortfallRaw, '4940358005702284');
  const move = await load(resolve(output, 'market-move/actual-execution.json'));
  assert.equal(move.actualInputDebitRaw, p.marketMoveInputRaw); assert.equal(move.actualOutputCreditRaw, '2982074659540850830891');
  assert.notEqual(move.transaction.from, (await load(resolve(output, adverse.package))).record.operation.intent.account);
  const before = await load(resolve(output, 'adverse-protection-gap/state-at-quote.json'));
  const afterMove = await load(resolve(output, 'adverse-protection-gap/state-after-market-move-before-send.json'));
  const observed = await load(resolve(output, 'adverse-protection-gap/actual-execution.json'));
  assert(BigInt(before.block.number) < BigInt(move.block.number)); assert(BigInt(move.block.number) < BigInt(observed.block.number));
  assert.equal(afterMove.block.hash, move.block.hash);
  assert.equal(before.balanceIn, afterMove.balanceIn); assert.equal(before.balanceOut, afterMove.balanceOut);
  assert.equal(afterMove.sqrtPriceX96, '78991819228109292275383878599');
  assert.equal(observed.after.sqrtPriceX96, '78991740708274915022531005175');
  assert.equal(observed.receipt.status, '0x1');
  const events = await load(resolve(output, 'events.json'));
  for (const c of result.cases) {
    const frozen = events.find(e => e.type === 'OWNER_INSTRUCTIONS_FROZEN' && e.caseId === c.caseId);
    const requested = events.find(e => e.type === 'QUOTER_REQUEST' && e.tag === c.caseId);
    assert(frozen.sequence < requested.sequence, 'The frozen instruction write precedes the real quote request');
    const prospective = await load(resolve(output, c.prospectiveRecord));
    assert.deepEqual(prospective.registrations, []); assert.equal(prospective.executionEvidence, null);
    const final = (await load(resolve(output, c.package))).record;
    assert.deepEqual(prospective, {...final, registrations: [], executionEvidence: null}, 'Actual prospective record retains the same frozen inputs and assessment time');
    const persisted = events.find(e => e.type === 'PROSPECTIVE_RECORD_RECORDED' && e.caseId === c.caseId);
    const submitted = events.find(e => e.type === 'LOCAL_SUBMISSION' && e.name === c.caseId);
    assert(persisted.sequence < submitted.sequence);
    if (c.caseId === 'adverse-protection-gap') assert(persisted.sequence < events.find(e => e.type === 'DENIED_LOCAL_OVERRIDE_RECORDED').sequence);
  }
  const override = await load(resolve(output, 'adverse-protection-gap/denied-action-override-before-move.json'));
  const adversePackage = await load(resolve(output, adverse.package));
  assert.equal(override.advisoryDecision, 'DENY'); assert.equal(override.originalPreparedDigest, adversePackage.record.prepared.digest);
  assert.equal(observed.transaction.input, adversePackage.record.prepared.transaction.data);
  assert.equal(override.transaction.data, observed.transaction.input);
  const action = decodeOutcomeRouter(observed.transaction.input, observed.transaction.from).action;
  assert.equal(action.minHopPriceX36, null); assert.equal(action.amountOutMinimumRaw, p.weakerMinimumRaw);
  assert(amount(observed.actualOutputCreditRaw) >= amount(action.amountOutMinimumRaw));
  assert(BigInt(observed.block.timestamp) <= BigInt(action.deadline));
  assert.equal(adversePackage.preflight.checks.find(c => c.id === 'quoteOutput').result, 'PASS');
  assert.equal(adversePackage.preflight.checks.find(c => c.id === 'encodedOutputProtection').result, 'VIOLATION');
  assert.equal(adversePackage.outcome.checks.find(c => c.id === 'minOutputRaw').result, 'VIOLATION');
  await mkdir(resolve(root, 'output'), {recursive: true});
  const replayRoot = await mkdtemp(resolve(root, 'output/protection-gap-replays-')), replayResults = [];
  for (const c of result.cases) {
    const inputPath = resolve(output, c.package), bytes = await readFile(inputPath, 'utf8'), destination = resolve(replayRoot, c.caseId);
    const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--import', resolve(repo, 'scripts/offline-guard.mjs'), resolve(repo, 'bin/outcome.mjs'), 'replay', inputPath, destination], {cwd: repo, encoding: 'utf8', timeout: 20000, maxBuffer: 2_000_000});
    await writeFile(resolve(replayRoot, c.caseId + '.log'), (run.stdout ?? '') + (run.stderr ?? ''), {flag: 'wx'});
    assert.equal(run.error, undefined); assert.equal(run.status, c.caseId === 'positive-control' ? 0 : 2);
    assert.equal(await readFile(resolve(destination, 'outcome-package.json'), 'utf8'), bytes, 'Separate-process offline CLI reproduces the complete package byte-for-byte');
    assert.deepEqual(await load(resolve(destination, 'outcome.json')), await load(resolve(output, c.caseId, 'outcome-from-actual-run.json')));
    replayResults.push({caseId: c.caseId, exitCode: run.status, completePackageByteParity: true, packageSha256: createHash('sha256').update(bytes).digest('hex')});
  }
  await writeFile(resolve(replayRoot, 'result.json'), JSON.stringify({source: result.source, captureDirectory: basename(output), status: 'MATCHED_ACTUAL_CAPTURE_AND_OFFLINE_REPLAY', publicRpcRequests: 0, publicTradingApiRequests: 0, cases: replayResults}, null, 2) + '\n', {flag: 'wx'});
  console.log('Independent actual protection-gap replays retained at ' + replayRoot);
});
