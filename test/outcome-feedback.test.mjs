import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canonicalJson} from '../src/json-codec.ts';
import {registerExecution} from '../src/outcome-contracts.ts';
import {operationFeedback} from '../src/outcome-feedback.ts';
import {evaluateRecord, exportOutcomePackage, replayOutcomePackage} from '../src/outcome-package.ts';
import {encodeOutcomeRouter, decodeOutcomeRouter} from '../src/outcome-router.ts';
import {loadRecord, rewriteRecord, reseal} from './helpers/outcome-record-fixture.mjs';

const accepted = await loadRecord(), T = accepted.evaluatedAt;
const beforeExecution = r => ({...structuredClone(r), registrations: [], executionEvidence: null});
async function encoded(changes) {
  // Explicit synthetic mutation of retained inputs; never written over evidence.
  const r = beforeExecution(accepted), a = decodeOutcomeRouter(r.prepared.transaction.data, r.prepared.transaction.from).action;
  const tx = {...r.prepared.transaction, data: encodeOutcomeRouter({...a, recipient: a.recipientEncoded, ...changes})};
  const response = JSON.parse(r.quote.responseText); response.transaction = tx;
  return rewriteRecord(r, {preparedTransaction: tx, quote: {responseText: JSON.stringify(response)}});
}
const check = (f, phase, id) => f.checks.find(c => c.phase === phase && c.checkId === id);

test('four values and deltas use exact retained quantities; historical reports and package bytes remain unchanged', async () => {
  const original = canonicalJson(await exportOutcomePackage(accepted)), reports = await evaluateRecord(accepted);
  const f = await operationFeedback(accepted);
  assert.deepEqual(f.reports, reports);
  assert.equal(f.comparison.quotedOutput.amountRaw, '996999005991991025');
  assert.equal(f.comparison.ownerMinimum.amountRaw, '990000000000000000');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw, '990000000000000000');
  assert.equal(f.comparison.observedOutput.amountRaw, '996999005991991025');
  assert.equal(f.comparison.ownerMinusEncoded.amountRaw, '0');
  assert.equal(f.comparison.ownerMinusObserved.amountRaw, '-6999005991991025');
  assert.equal(f.comparison.protectionGap.amountRaw, '0');
  assert.equal(f.comparison.observedShortfall.amountRaw, '0');
  assert.equal(f.comparison.favorableQuoteProtectionGap, false);
  assert.equal(f.assessment.timeBasis, 'CAPTURED');
  assert.equal(f.executionAuthority, 'NONE');
  assert.equal(canonicalJson(await exportOutcomePackage(accepted)), original);
  assert.deepEqual(await operationFeedback(accepted), f);
  assert.ok(Object.isFrozen(f.comparison.observedOutput));
});

test('existing quote-below-owner violation is not mislabeled as favorable-quote protection gap', async () => {
  const f = await operationFeedback(await loadRecord('policy-violation'));
  assert.equal(f.reports.preflight.decision, 'DENY');
  assert.equal(f.reports.outcome.verdict, 'VIOLATION');
  assert.equal(f.comparison.quotedOutput.amountRaw, '996997017979937173');
  assert.equal(f.comparison.ownerMinimum.amountRaw, '1000000000000000000');
  assert.equal(f.comparison.protectionGap.amountRaw, '10000000000000000');
  assert.equal(f.comparison.observedShortfall.amountRaw, '3002982020062827');
  assert.equal(f.comparison.favorableQuoteProtectionGap, false);
  assert.equal(check(f, 'PREFLIGHT', 'quoteOutput').reasonCode, 'QUOTE_BELOW_OWNER');
  assert.equal(check(f, 'PREFLIGHT', 'encodedOutputProtection').reasonCode, 'PROTECTION_GAP');
  assert.equal(check(f, 'OUTCOME', 'minOutputRaw').reasonCode, 'OBSERVED_OUTPUT_SHORTFALL');
});

test('favorable quote and weaker exact preparation produce a protection gap without inventing realized loss', async () => {
  const f = await operationFeedback(await encoded({amountOutMinimumRaw: '980000000000000000', minHopPriceX36: null}));
  assert.equal(f.reports.preflight.decision, 'DENY');
  assert.equal(check(f, 'PREFLIGHT', 'quoteOutput').result, 'PASS');
  assert.equal(f.comparison.protectionGap.amountRaw, '10000000000000000');
  assert.equal(f.comparison.favorableQuoteProtectionGap, true);
  assert.equal(f.comparison.observedOutput.amountRaw, null);
  assert.equal(f.comparison.observedShortfall.amountRaw, null);
  assert.equal(f.comparison.ownerMinusObserved.amountRaw, null);
  assert.ok(f.preflightReasonCodes.includes('PROTECTION_GAP'));
});

test('stronger hop floor is interpreted separately and never upgrades the original ABI-floor denial', async () => {
  const r = await encoded({amountOutMinimumRaw: '980000000000000000', minHopPriceX36: '990000000000000000000000000000000000'});
  const expected = await evaluateRecord(r), f = await operationFeedback(r);
  assert.deepEqual(f.reports, expected);
  assert.equal(f.reports.preflight.decision, 'DENY');
  assert.equal(f.comparison.protection.amountOutMinimumRaw, '980000000000000000');
  assert.equal(f.comparison.protection.hopMinimumRaw, '990000000000000000');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw, '990000000000000000');
  assert.equal(f.comparison.protectionGap.amountRaw, '0');
  assert.equal(check(f, 'PREFLIGHT', 'encodedOutputProtection').reasonCode, 'ENCODED_FIELD_BELOW_OWNER');
  assert.ok(!f.preflightReasonCodes.includes('PROTECTION_GAP'));
  const rounded = await operationFeedback(await encoded({amountOutMinimumRaw: '0', minHopPriceX36: '990000000000000000000000000000000001'}));
  assert.equal(rounded.comparison.effectiveEncodedMinimum.amountRaw, '990000000000000001');
  assert.equal(rounded.comparison.ownerMinusEncoded.amountRaw, '-1');
  assert.equal(rounded.comparison.protectionGap.amountRaw, '0');
});

test('impossible hop arithmetic leaves effective protection and gap unavailable, never zero or an achievable floor', async () => {
  const f = await operationFeedback(await encoded({minHopPriceX36: ((1n << 256n) - 1n).toString()}));
  assert.equal(f.comparison.protection.status, 'UNSUPPORTED');
  assert.equal(f.comparison.effectiveEncodedMinimum.status, 'UNSUPPORTED');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw, null);
  assert.equal(f.comparison.protectionGap.amountRaw, null);
  assert.equal(f.comparison.favorableQuoteProtectionGap, null);
  assert.ok(f.preflightReasonCodes.includes('UNSUPPORTED_PROTECTION'));
});

test('complete unsupported calldata cannot supply a partially decoded protection floor', async () => {
  const r = beforeExecution(accepted), tx = {...r.prepared.transaction, data: r.prepared.transaction.data + '00'};
  const response = JSON.parse(r.quote.responseText); response.transaction = tx;
  const f = await operationFeedback(await rewriteRecord(r, {preparedTransaction: tx, quote: {responseText: JSON.stringify(response)}}));
  assert.equal(f.preparedAction.status, 'UNSUPPORTED');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw, null);
  assert.equal(f.comparison.protectionGap.amountRaw, null);
  assert.equal(check(f, 'PREFLIGHT', 'routerSemantics').reasonCode, 'UNSUPPORTED_SEMANTICS');
});

test('wrong quote pool cannot contribute a favorable same-action comparison', async () => {
  const r = await encoded({amountOutMinimumRaw: '980000000000000000', minHopPriceX36: null});
  const response = JSON.parse(r.quote.responseText); response.pool = '0x' + '66'.repeat(20);
  const f = await operationFeedback(await rewriteRecord(r, {quote: {responseText: JSON.stringify(response)}}));
  assert.equal(check(f, 'PREFLIGHT', 'pool').result, 'VIOLATION');
  assert.equal(f.comparison.quotedOutput.status, 'NOT_COMPARABLE');
  assert.equal(f.comparison.quotedOutput.amountRaw, null);
  assert.equal(f.comparison.favorableQuoteProtectionGap, null);
});

test('mismatched transaction effects stay separate and cannot establish the intended observed shortfall', async () => {
  const f = await operationFeedback(await loadRecord('execution-mismatch'));
  assert.equal(f.reports.outcome.binding, 'MISMATCH');
  assert.equal(f.reports.outcome.verdict, 'UNKNOWN');
  assert.equal(f.comparison.actualTransactionOutput.amountRaw, '996995029973829448');
  assert.equal(f.comparison.observedOutput.amountRaw, null);
  assert.equal(f.comparison.observedOutput.reasonCode, 'EXECUTION_BINDING_MISMATCH');
  assert.equal(f.comparison.observedShortfall.amountRaw, null);
});

test('conflicted execution suppresses both bound and standalone actual amounts', async () => {
  const e = structuredClone(accepted.executionEvidence); e.block.timestamp = '0x1';
  const f = await operationFeedback({...accepted, executionEvidence: await reseal(e)});
  assert.equal(f.reports.outcome.coverage, 'CONFLICTED');
  assert.equal(f.comparison.actualTransactionOutput.amountRaw, null);
  assert.equal(f.comparison.observedOutput.amountRaw, null);
  assert.equal(f.comparison.observedShortfall.amountRaw, null);
});

test('independent missing reserve does not erase coherent observed output, and required findings remain UNKNOWN', async () => {
  const f = await operationFeedback(await loadRecord('reserve-unknown'));
  assert.equal(f.reports.outcome.coverage, 'PARTIAL');
  assert.equal(f.reports.outcome.verdict, 'UNKNOWN');
  assert.equal(f.comparison.observedOutput.amountRaw, '996993041973667825');
  assert.equal(f.comparison.observedShortfall.amountRaw, '0');
  assert.equal(check(f, 'OUTCOME', 'reserveFloorRaw').reasonCode, 'MISSING_REQUIRED_EVIDENCE');
});

test('a missing original quote is distinguished from a stale one in standalone execution feedback', async () => {
  const registrations = await registerExecution(accepted.operation, null, accepted.registrations[0].transactionHash, T);
  const f = await operationFeedback({...accepted, quote: null, prepared: null, preflightState: null, registrations});
  assert.equal(check(f, 'PREFLIGHT', 'quote').reasonCode, 'MISSING_QUOTE');
  assert.equal(check(f, 'OUTCOME', 'executionQuoteFreshness').reasonCode, 'MISSING_REQUIRED_EVIDENCE');
  assert.ok(!f.outcomeReasonCodes.includes('EXECUTION_QUOTE_STALE'));
  assert.equal(f.comparison.observedOutput.amountRaw, null);
  assert.equal(f.comparison.observedShortfall.amountRaw, null);
});

test('explicit-time assessment expires current use without rewriting captured ALLOW or observed PASS', async () => {
  const f = await operationFeedback(accepted, {evaluatedAt: T + 301});
  assert.equal(f.reports.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal(f.reports.outcome.verdict, 'PASS');
  assert.equal(f.assessment.preflight.decision, 'DENY');
  assert.equal(f.assessment.freshness, 'STALE');
  assert.equal(f.assessment.timeBasis, 'EXPLICIT');
  assert.equal(check(f, 'PREFLIGHT', 'quoteFreshness').reasonCode, 'QUOTE_STALE');
  assert.notEqual(f.assessment.assessmentRef, f.references.capturedAssessmentRef);
  assert.equal(accepted.evaluatedAt, T);
});

test('unsupported early return cannot hide directly known stale or future quote/state times', async () => {
  const r = await rewriteRecord(beforeExecution(accepted), {quote: {responseText: '{}'}});
  const f = await operationFeedback(r, {evaluatedAt: T + 301});
  assert.equal(f.assessment.preflight.checks.some(c => c.id === 'quoteFreshness'), false);
  assert.equal(f.assessment.freshness, 'STALE');
  assert.equal((await operationFeedback(r, {evaluatedAt: T - 1})).assessment.freshness, 'CONFLICTED');
});

test('active-record comparison detects supersession without changing historical reports or accepting another operation', async () => {
  const r = beforeExecution(accepted), next = await rewriteRecord(r, {quote: {revision: r.quote.revision + 1}});
  const f = await operationFeedback(r, {activeRecord: next});
  assert.equal(f.assessment.revisionStatus, 'SUPERSEDED');
  assert.ok(f.preflightReasonCodes.includes('ASSESSMENT_SUPERSEDED'));
  assert.equal(f.reports.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal((await operationFeedback(r, {activeRecord: r})).assessment.revisionStatus, 'ACTIVE');
  const other = await rewriteRecord(r, {intent: {operationId: 'another-logical-operation'}});
  await assert.rejects(operationFeedback(r, {activeRecord: other}), /ACTIVE_OPERATION_MISMATCH/);
});

test('assessment identities bind exact observation digests even when resulting financial findings agree', async () => {
  const r = beforeExecution(accepted), state = structuredClone(r.preflightState);
  const row = state.state.find(x => x.key === 'token.balance'); row.result = '0x' + (BigInt(row.result) + 1n).toString(16).padStart(64, '0');
  const f = await operationFeedback(r), g = await operationFeedback({...r, preflightState: await reseal(state)});
  assert.equal(f.assessment.preflight.decision, g.assessment.preflight.decision);
  assert.notEqual(f.assessment.assessmentRef, g.assessment.assessmentRef);
});

test('actual phase04 comparison retains precise public quantities, deadline denial and approval/simulation uncertainty', async () => {
  const pkg = JSON.parse(await readFile(new URL('../docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json', import.meta.url), 'utf8'));
  const replay = await replayOutcomePackage(pkg), f = await operationFeedback(replay.record);
  assert.equal(canonicalJson(f.reports), canonicalJson({preflight: replay.preflight, outcome: replay.outcome}));
  assert.equal(f.comparison.quotedOutput.amountRaw, '21125897313699');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw, '21020267827130');
  assert.equal(f.reports.preflight.decision, 'DENY');
  assert.equal(f.comparison.observedOutput.amountRaw, null);
  assert.ok(f.preflightReasonCodes.includes('PREPARED_DEADLINE_VIOLATION'));
  assert.ok(f.preflightReasonCodes.includes('SIMULATION_REQUIRED'));
  assert.ok(f.preflightReasonCodes.includes('APPROVAL_PREREQUISITE'));
  assert.ok(f.preflightReasonCodes.includes('APPROVAL_PROVENANCE_UNAVAILABLE'));
});

test('feedback snapshots caller inputs before asynchronous work', async () => {
  const input = structuredClone(accepted), options = {evaluatedAt: T};
  const pending = operationFeedback(input, options);
  input.operation.policy.minOutputRaw = '1'; options.evaluatedAt = T + 301;
  const f = await pending;
  assert.equal(f.comparison.ownerMinimum.amountRaw, '990000000000000000');
  assert.equal(f.assessment.evaluatedAt, T);
});
