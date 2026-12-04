import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizedOutcomeAction} from '../src/outcome-action-ports.ts';
import {createOperationJournal, captureOperationRecord, recordExternalHandoff, recordSubmissionUncertain, invalidateOperationObservation} from '../src/outcome-lineage.ts';
import {registerExecution} from '../src/outcome-contracts.ts';
import {loadRecord, rewriteRecord} from './helpers/outcome-record-fixture.mjs';

const retained = await loadRecord(), T = retained.evaluatedAt;
// Test-only environment labels, not original-instance provenance or new evidence.
const environment = {schemaVersion: 'aftercheck.environment.v1', kind: 'LOCAL_EVM', chainId: 31337,
  genesisHash: '0x' + '11'.repeat(32), instanceId: 'action-port-unit-instance', forkOrigin: null};
const prepared = () => ({...structuredClone(retained), registrations: [], executionEvidence: null});
const blank = record => ({operation: record.operation, quote: null, prepared: null, preflightState: null, evaluatedAt: T, registrations: [], executionEvidence: null});
const at = (j, key, time = T) => ({expectedHead: j.head, recordedAt: time, idempotencyKey: key});
async function prospectiveJournal(record = prepared(), recordedAt = T) {
  let j = await createOperationJournal(environment, blank(record), {coordinationDomain: 'action-port-tests', recordedAt, idempotencyKey: 'intent'});
  return captureOperationRecord(j, record, at(j, 'quote-and-preparation', recordedAt));
}

test('normalized action exposes exact prepared debit, effective floor and immutable scoped references without reserving capital', async () => {
  const record = await rewriteRecord(prepared(), {policy: {maxInputRaw: '2000000000000000000'}}), journal = await prospectiveJournal(record);
  const p = await normalizedOutcomeAction(record, {journal, evaluatedAt: T});
  assert.equal(p.status, 'ESTABLISHED');
  assert.equal(p.action.amountInRaw, '1000000000000000000');
  assert.equal(p.action.maxExecutableDebitRaw, '1000000000000000000');
  assert.notEqual(p.action.maxExecutableDebitRaw, record.operation.policy.maxInputRaw);
  assert.equal(p.action.effectiveEncodedMinimumRaw, '990000000000000000');
  assert.equal(p.action.policyRef.digest, record.operation.policyDigest);
  assert.equal(p.action.intentRevision, record.operation.intent.revision);
  assert.equal(p.action.preparedRef, p.references.preparedRef);
  assert.equal(p.action.profileRef, p.references.profile.digest);
  assert.equal(p.admission.status, 'READY_FOR_COORDINATOR_CHECKS');
  assert.equal(p.lifecycle.exposure, 'NOT_STARTED');
  assert.equal(p.fundsReserved, false);
  assert.equal(p.balanceSnapshotIncorporation, 'NOT_ESTABLISHED');
  assert.equal(p.releaseInstruction, 'NONE');
  assert.equal(p.executionAuthority, 'NONE');
  assert.ok(Object.isFrozen(p.action));
});

test('standalone comparison needs no invented environment while F3 normalization explicitly remains unavailable', async () => {
  const p = await normalizedOutcomeAction(prepared());
  assert.equal(p.environment, null); assert.equal(p.references, null); assert.equal(p.action, null);
  assert.equal(p.status, 'UNAVAILABLE');
  assert.ok(p.reasonCodes.includes('ENVIRONMENT_REQUIRED'));
  assert.equal(p.feedback.comparison.quotedOutput.amountRaw, '996999005991991025');
  assert.equal(p.admission.status, 'UNAVAILABLE');
  assert.equal(p.lifecycle.exposure, 'NOT_ESTABLISHED');
});

test('captured ALLOW and missing authoritative attempt history never imply present cooperative eligibility', async () => {
  const record = prepared(), journal = await prospectiveJournal(record);
  const captured = await normalizedOutcomeAction(record, {journal});
  assert.equal(captured.feedback.reports.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal(captured.admission.status, 'UNAVAILABLE');
  assert.ok(captured.admission.reasonCodes.includes('CURRENT_EVALUATION_TIME_REQUIRED'));
  const noJournal = await normalizedOutcomeAction(record, {environment, evaluatedAt: T});
  assert.equal(noJournal.status, 'ESTABLISHED');
  assert.equal(noJournal.admission.status, 'UNAVAILABLE');
  assert.ok(noJournal.admission.reasonCodes.includes('ATTEMPT_HISTORY_UNAVAILABLE'));
  assert.equal(noJournal.lifecycle.handoff, 'NOT_ESTABLISHED');
  const imported = await createOperationJournal(environment, record, {coordinationDomain: 'action-port-tests', recordedAt: T, idempotencyKey: 'import'});
  const attached = await normalizedOutcomeAction(record, {journal: imported, evaluatedAt: T});
  assert.ok(attached.admission.reasonCodes.includes('EARLIER_HANDOFF_NOT_ESTABLISHED'));
  assert.equal(attached.lifecycle.exposure, 'NOT_ESTABLISHED');
});

test('environment-scoped account/asset/action identities separate equal local addresses', async () => {
  const record = prepared();
  const a = await normalizedOutcomeAction(record, {environment, evaluatedAt: T});
  const b = await normalizedOutcomeAction(record, {environment: {...environment, instanceId: 'other-instance'}, evaluatedAt: T});
  assert.notEqual(a.action.accountKey, b.action.accountKey);
  assert.notEqual(a.action.inputAssetKey, b.action.inputAssetKey);
  assert.notEqual(a.action.preparedRef, b.action.preparedRef);
  assert.notEqual(a.assessmentRef, b.assessmentRef);
  assert.equal(a.action.amountInRaw, b.action.amountInRaw);
  const journal = await prospectiveJournal(record);
  await assert.rejects(normalizedOutcomeAction(record, {environment: {...environment, instanceId: 'other-instance'}, journal}), /ENVIRONMENT_CONFLICT/);
});

test('current assessment expires and identifies an older revision without erasing its captured ALLOW', async () => {
  const record = prepared(), original = await prospectiveJournal(record);
  const stale = await normalizedOutcomeAction(record, {journal: original, evaluatedAt: T + 301});
  assert.equal(stale.feedback.reports.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal(stale.feedback.assessment.preflight.decision, 'DENY');
  assert.equal(stale.admission.status, 'BLOCKED');
  const next = await rewriteRecord(record, {quote: {revision: 2}, quoteTime: T + 1, preparedTime: T + 1, evaluatedAt: T + 1});
  const changed = await captureOperationRecord(original, next, at(original, 'new-quote', T + 1));
  const older = await normalizedOutcomeAction(record, {journal: changed, evaluatedAt: T + 1});
  assert.equal(older.feedback.assessment.revisionStatus, 'SUPERSEDED');
  assert.equal(older.admission.status, 'BLOCKED');
  assert.ok(older.admission.reasonCodes.includes('ASSESSMENT_SUPERSEDED'));
  assert.equal(older.lifecycle.activeReferences.quoteDigest, next.quote.digest);
  assert.equal(older.references.quoteDigest, record.quote.digest);
});

test('an explicit evaluation before the durable journal head cannot be used as current eligibility', async () => {
  const record = prepared(), journal = await prospectiveJournal(record, T + 5);
  const p = await normalizedOutcomeAction(record, {journal, evaluatedAt: T});
  assert.equal(p.feedback.assessment.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal(p.admission.status, 'UNAVAILABLE');
  assert.ok(p.admission.reasonCodes.includes('EVALUATION_PRECEDES_JOURNAL_HEAD'));
});

test('handoff uncertainty survives expiry with the exact attempt and no release instruction', async () => {
  const record = prepared(); let journal = await prospectiveJournal(record);
  journal = await recordExternalHandoff(journal, 'attempt-one', at(journal, 'handoff'));
  journal = await recordSubmissionUncertain(journal, {...at(journal, 'timeout', T + 1), reasonCode: 'TEST_EXTERNAL_RESPONSE_LOST'});
  const p = await normalizedOutcomeAction(record, {journal, evaluatedAt: record.operation.intent.expiresAt + 1});
  assert.equal(p.admission.status, 'BLOCKED');
  assert.ok(p.admission.reasonCodes.includes('SUBMISSION_UNCERTAIN'));
  assert.equal(p.lifecycle.attempt.attemptId, 'attempt-one');
  assert.equal(p.lifecycle.exposure, 'UNRESOLVED');
  assert.equal(p.lifecycle.handoff, 'RECORDED');
  assert.equal(p.settlement.releaseInstruction, 'NONE');
  assert.equal(p.releaseInstruction, 'NONE');
});

test('registered replacements remain ambiguous and cannot support another admission or settlement closure', async () => {
  let record = prepared(), journal = await prospectiveJournal(record);
  journal = await recordExternalHandoff(journal, 'attempt-one', at(journal, 'handoff'));
  record = {...record, registrations: await registerExecution(record.operation, record.prepared, '0x' + '55'.repeat(32), T + 1)};
  journal = await captureOperationRecord(journal, record, at(journal, 'first-hash', T + 1));
  record = {...record, registrations: await registerExecution(record.operation, record.prepared, '0x' + '66'.repeat(32), T + 2, record.registrations, record.registrations[0].transactionHash)};
  journal = await captureOperationRecord(journal, record, at(journal, 'replacement-hash', T + 2));
  const p = await normalizedOutcomeAction(record, {journal, evaluatedAt: T + 2});
  assert.equal(p.lifecycle.replacementAmbiguity, true);
  assert.equal(p.lifecycle.registeredTransactionHashes.length, 2);
  assert.ok(p.admission.reasonCodes.includes('REPLACEMENT_AMBIGUITY'));
  assert.equal(p.admission.status, 'BLOCKED');
  assert.equal(p.settlement.observedInputDebitRaw, null);
  assert.equal(p.releaseInstruction, 'NONE');
});

test('observed PASS remains separate from settlement and becomes disputed on journal invalidation', async () => {
  const time = Math.max(T, retained.executionEvidence.acquiredAt);
  let journal = await createOperationJournal(environment, retained, {coordinationDomain: 'action-port-tests', recordedAt: time, idempotencyKey: 'import-executed'});
  const observed = await normalizedOutcomeAction(retained, {journal, evaluatedAt: time});
  assert.equal(observed.settlement.financialVerdict, 'PASS');
  assert.equal(observed.settlement.observedInputDebitRaw, '1000000000000000000');
  assert.equal(observed.settlement.exposure, 'MATCHED_EXECUTION_OBSERVED');
  assert.equal(observed.settlement.balanceSnapshotIncorporation, 'NOT_ESTABLISHED');
  assert.equal(observed.admission.status, 'BLOCKED');
  journal = await invalidateOperationObservation(journal, {...at(journal, 'reorg', time + 1), reasonCode: 'TEST_REORG_OBSERVED'});
  const invalidated = await normalizedOutcomeAction(retained, {journal, evaluatedAt: time + 1});
  assert.equal(invalidated.feedback.reports.outcome.verdict, 'PASS');
  assert.equal(invalidated.settlement.financialVerdict, 'UNKNOWN');
  assert.equal(invalidated.settlement.observedInputDebitRaw, null);
  assert.equal(invalidated.lifecycle.exposure, 'UNRESOLVED');
  assert.ok(invalidated.admission.reasonCodes.includes('OBSERVATION_INVALIDATED'));
  assert.equal(invalidated.releaseInstruction, 'NONE');
});

test('actual public v2 preparation exposes qualified debit while its immutable denial blocks admission', async () => {
  const pkg = JSON.parse(await readFile(new URL('../docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json', import.meta.url), 'utf8'));
  const publicEnvironment = {...environment, kind: 'PUBLIC_TESTNET', chainId: 11155111, instanceId: null};
  const p = await normalizedOutcomeAction(pkg.record, {environment: publicEnvironment, evaluatedAt: pkg.record.evaluatedAt});
  assert.equal(p.status, 'ESTABLISHED');
  assert.equal(p.action.maxExecutableDebitRaw, '1000000');
  assert.equal(p.action.effectiveEncodedMinimumRaw, '21020267827130');
  assert.equal(p.references.profile.profileRevision, 'sepolia-usdc-weth-500-2026-12-03.v1');
  assert.equal(p.feedback.assessment.preflight.decision, 'DENY');
  assert.equal(p.admission.status, 'BLOCKED');
  assert.equal(p.settlement, null);
});
