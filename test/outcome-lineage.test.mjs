import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, mkdir, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn, spawnSync} from 'node:child_process';
import {canonicalJson} from '../src/json-codec.ts';
import {outcomeDigest, recordQuote, prepareExecution, registerExecution} from '../src/outcome-contracts.ts';
import {encodeOutcomeRouter, decodeOutcomeRouter} from '../src/outcome-router.ts';
import {replayOutcomePackage} from '../src/outcome-package.ts';
import {
  parseOutcomeEnvironment, environmentIdentity, accountReference, assetReference, operationReferences,
  maximumExecutableDebit, createOperationJournal, captureOperationRecord, parseOperationJournal,
  projectOperationJournal, recordExternalHandoff, recordSubmissionUncertain, invalidateOperationObservation,
  settlementFacingFacts, assertUniqueTransactionAssociations
} from '../src/outcome-lineage.ts';
import {readOperationJournalFile, writeOperationJournalFile} from '../src/outcome-journal-file.ts';
import {createTestnetOperation} from '../src/outcome-testnet.ts';
import {sealPreflightState} from '../src/outcome-preflight-state.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION} from '../src/outcome-token-boundary.ts';
import {loadRecord, rewriteRecord, reseal} from './helpers/outcome-record-fixture.mjs';

const r = await loadRecord(), T = r.evaluatedAt;
// Test-only environment labels. They make no provenance claim about the original
// retained harness instance and are not added to the historical package files.
const environment = {schemaVersion: 'aftercheck.environment.v1', kind: 'LOCAL_EVM', chainId: 31337,
  genesisHash: '0x' + '11'.repeat(32), instanceId: 'lineage-test-instance-a', forkOrigin: null};
const clean = () => ({operation: r.operation, quote: null, prepared: null, preflightState: null, evaluatedAt: T, registrations: [], executionEvidence: null});
const prepared = () => ({...structuredClone(r), registrations: [], executionEvidence: null});
const opts = (journal, key, time = T, reasonCode) => ({expectedHead: journal.head, recordedAt: time, idempotencyKey: key, ...(reasonCode ? {reasonCode} : {})});
const create = (record = clean()) => createOperationJournal(environment, record, {coordinationDomain: 'lineage-tests', recordedAt: Math.max(T, record.executionEvidence?.acquiredAt ?? 0), idempotencyKey: 'created'});
async function handoff() {
  let j = await create();
  j = await captureOperationRecord(j, prepared(), opts(j, 'quote-and-preparation'));
  return recordExternalHandoff(j, 'attempt-first', opts(j, 'external-handoff'));
}
async function rehashed(input) {
  const {digest, ...payload} = structuredClone(input);
  return {...payload, digest: await outcomeDigest({domain: 'aftercheck.operation-journal.v1', value: payload})};
}

test('environment identity separates identical local addresses/genesis from another instance and from a public chain or fork', async () => {
  const second = {...environment, instanceId: 'lineage-test-instance-b'};
  const publicEnvironment = {...environment, kind: 'PUBLIC_TESTNET', instanceId: null};
  const fork = {...environment, kind: 'FORK', forkOrigin: {chainId: 11155111, blockNumber: '100', blockHash: '0x' + '22'.repeat(32)}};
  const ids = await Promise.all([environment, second, publicEnvironment, fork].map(environmentIdentity));
  assert.equal(new Set(ids).size, 4);
  assert.notEqual(await accountReference(environment, r.operation.policy.account), await accountReference(second, r.operation.policy.account));
  assert.notEqual(await assetReference(environment, r.operation.policy.tokenIn), await assetReference(second, r.operation.policy.tokenIn));
  assert.notEqual(await assetReference(environment, r.operation.policy.account), await accountReference(environment, r.operation.policy.account));
  assert.throws(() => parseOutcomeEnvironment({...environment, instanceId: null}), /INSTANCE_REQUIRED/);
  assert.throws(() => parseOutcomeEnvironment({...fork, forkOrigin: null}), /fork origin/);
  assert.throws(() => parseOutcomeEnvironment({...publicEnvironment, forkOrigin: fork.forkOrigin}), /FORK_ORIGIN/);
});
test('same canonical identities remain stable and cannot self-qualify mismatched evidence environments', async () => {
  assert.equal(await accountReference(environment, r.operation.policy.account.toUpperCase().replace('0X', '0x')), await accountReference(environment, r.operation.policy.account));
  await assert.rejects(operationReferences(r, {...environment, kind: 'PUBLIC_TESTNET', instanceId: null}), /ENVIRONMENT_QUOTE_MISMATCH/);
  await assert.rejects(operationReferences(r, {...environment, chainId: 11155111}), /ENVIRONMENT_CHAIN_MISMATCH/);
});
test('prepared, assessment and registry references bind exact environment and semantic source identity', async () => {
  const ref = await operationReferences(prepared(), environment);
  assert.equal(ref.profile.qualification, 'REGISTERED'); assert.match(ref.profile.registryEntryDigest, /^0x[0-9a-f]{64}$/);
  assert.equal(ref.profile.interpreterId, 'aftercheck-ur-2.1.2-single-v3/1');
  assert.equal(ref.policyRef.digest, r.operation.policyDigest); assert.equal(ref.intentRevision, r.operation.intent.revision);
  const changedTime = await operationReferences({...prepared(), evaluatedAt: T + 1}, environment);
  assert.notEqual(ref.assessmentRef, changedTime.assessmentRef); assert.equal(ref.preparedRef, changedTime.preparedRef);
  const otherInstance = await operationReferences(prepared(), {...environment, instanceId: 'another'});
  assert.notEqual(ref.preparedRef, otherInstance.preparedRef); assert.notEqual(ref.assessmentRef, otherInstance.assessmentRef);
  assert.equal(ref.profile.digest, otherInstance.profile.digest);
});
test('executable debit is independently decoded, including quantities above Number safe range', async () => {
  const a = decodeOutcomeRouter(r.prepared.transaction.data, r.prepared.transaction.from).action;
  const raw = '9007199254740993000';
  const tx = {...r.prepared.transaction, data: encodeOutcomeRouter({...a, recipient: a.recipientEncoded, amountInRaw: raw})};
  const changed = await rewriteRecord(r, {preparedTransaction: tx, executionEvidence: null});
  const result = await maximumExecutableDebit(changed, environment);
  assert.equal(result.status, 'ESTABLISHED'); assert.equal(result.maxExecutableDebitRaw, raw);
  assert.notEqual(result.maxExecutableDebitRaw, changed.operation.policy.maxInputRaw);
  assert.notEqual(result.maxExecutableDebitRaw, changed.operation.intent.amountInRaw);
});
test('debit remains unavailable for absent preparation and unsupported for extra commands, value or unqualified target', async () => {
  assert.equal((await maximumExecutableDebit(clean(), environment)).status, 'UNAVAILABLE');
  const changes = [{data: r.prepared.transaction.data + '00'}, {value: '1'}, {to: '0x' + '44'.repeat(20)}];
  for (const change of changes) {
    const changed = await rewriteRecord(r, {preparedTransaction: {...r.prepared.transaction, ...change}, executionEvidence: null});
    const result = await maximumExecutableDebit(changed, environment);
    assert.equal(result.status, 'UNSUPPORTED'); assert.equal(result.maxExecutableDebitRaw, null);
  }
});
test('public API metadata decoding cannot expand the legacy local debit profile', async () => {
  const suffix = '756e69780000a29b67fe57f34d6ab1ba35df9aff8c2c';
  const changed = await rewriteRecord(r, {preparedTransaction: {...r.prepared.transaction,
    data: r.prepared.transaction.data + suffix}, executionEvidence: null});
  assert.equal(decodeOutcomeRouter(changed.prepared.transaction.data, changed.prepared.transaction.from, {allowApiMetadata: true}).supported, true);
  const result = await maximumExecutableDebit(changed, environment);
  assert.equal(result.status, 'UNSUPPORTED'); assert.equal(result.maxExecutableDebitRaw, null);
  const refs = await operationReferences(changed, environment);
  assert.equal(refs.profile.interpreterId, 'aftercheck-ur-2.1.2-single-v3/1');
});
test('public debit and profile references require exact v2 opt-in while legacy/null snapshots stay unqualified', async () => {
  // Artificial no-network record. Empty state cannot establish current public
  // runtime, balance, allowances, simulation or advisory permission.
  const generated = await createTestnetOperation({schemaVersion: 'aftercheck.testnet-parameters.v1',
    operationId: 'lineage-public-synthetic', policyId: 'lineage-public-policy', agentId: 'lineage-tests',
    account: r.operation.policy.account, recipient: r.operation.policy.recipient,
    amountInRaw: '400', maxInputRaw: '600', minOutputRaw: '1', quoteMaxAgeSeconds: 30, validForSeconds: 60}, T);
  const operation = generated.operation;
  const quote = await recordQuote(operation, {source: 'SYNTHETIC_FIXTURE', revision: 1, acquiredAt: T, requestText: '{}', responseText: '{}'});
  const transaction = {chainId: 11155111, from: operation.policy.account, to: operation.policy.router, value: '0',
    data: encodeOutcomeRouter({tokenIn: operation.policy.tokenIn, tokenOut: operation.policy.tokenOut,
      recipient: operation.policy.recipient, fee: 500, amountInRaw: '500', amountOutMinimumRaw: '1',
      deadline: String(T + 30)}) + '756e69780000a29b67fe57f34d6ab1ba35df9aff8c2c'};
  const action = await prepareExecution(operation, quote, transaction, T);
  const statePayload = {schemaVersion: 'aftercheck.preflight-state.v2', profileRevision: PUBLIC_OUTCOME_PROFILE_REVISION,
    chainId: 11155111, acquiredAt: T, block: structuredClone(r.preflightState.block),
    canonicalBlockHash: r.preflightState.canonicalBlockHash, state: [], errors: []};
  const record = {...generated.record, quote, prepared: action, preflightState: await sealPreflightState(statePayload)};
  const publicEnvironment = {...environment, kind: 'PUBLIC_TESTNET', chainId: 11155111, instanceId: null};
  const refs = await operationReferences(record, publicEnvironment);
  assert.equal(refs.profile.qualification, 'REGISTERED'); assert.equal(refs.profile.profileRevision, PUBLIC_OUTCOME_PROFILE_REVISION);
  assert.equal(refs.profile.interpreterId, 'aftercheck-ur-2.1.2-single-v3/2-public-metadata');
  assert.match(refs.profile.registryEntryDigest, /^0x[0-9a-f]{64}$/);
  assert.equal(refs.debit.status, 'ESTABLISHED'); assert.equal(refs.debit.maxExecutableDebitRaw, '500');
  assert.notEqual(refs.debit.maxExecutableDebitRaw, operation.intent.amountInRaw);
  assert.notEqual(refs.debit.maxExecutableDebitRaw, operation.policy.maxInputRaw);
  const {profileRevision, ...v1} = statePayload;
  for (const preflightState of [null, await sealPreflightState({...v1, schemaVersion: 'aftercheck.preflight-state.v1'})]) {
    const legacy = await operationReferences({...record, preflightState}, publicEnvironment);
    assert.equal(legacy.profile.qualification, 'UNQUALIFIED'); assert.equal(legacy.profile.registryEntryDigest, null);
    assert.equal(legacy.profile.profileRevision, undefined); assert.equal(legacy.profile.interpreterId, 'aftercheck-ur-2.1.2-single-v3/1');
    assert.equal(legacy.debit.status, 'UNSUPPORTED'); assert.equal(legacy.debit.maxExecutableDebitRaw, null);
  }
  const wrongRevision = await sealPreflightState({...statePayload, profileRevision: 'sepolia-usdc-weth-500-2026-12-03.v2'});
  await assert.rejects(operationReferences({...record, preflightState: wrongRevision}, publicEnvironment), /PUBLIC_PROFILE_REVISION/);
});
test('journal preserves independently recomputed snapshots and does not fabricate earlier events on import', async () => {
  const imported = await create(r);
  assert.equal(imported.events[0].kind, 'RECORD_IMPORTED');
  assert.equal(imported.events[0].reasonCode, 'ATTACHED_TO_EXISTING_RECORD_NO_RECONSTRUCTED_CHRONOLOGY');
  assert.deepEqual(await parseOperationJournal(canonicalJson(imported)), imported);
  let j = await create(); assert.equal(j.events[0].kind, 'INTENT_RECORDED');
  j = await captureOperationRecord(j, prepared(), opts(j, 'quote'));
  assert.equal(j.events[1].kind, 'QUOTE_OBSERVED'); assert.equal(j.snapshots.length, 2);
  assert.equal(j.snapshots[0].record.quote, null); assert.equal(j.snapshots[1].record.prepared.digest, r.prepared.digest);
  assert.ok(Object.isFrozen(j)); assert.ok(Object.isFrozen(j.snapshots[1].record.operation.policy));
});
test('journal chronology cannot precede its retained preflight-state acquisition', async () => {
  const future = {...prepared(), preflightState: await reseal({...r.preflightState, acquiredAt: T + 60})};
  await assert.rejects(create(future), /TIME_REVERSED/);
  const j = await create(prepared());
  await assert.rejects(captureOperationRecord(j, future, opts(j, 'state-too-early', T + 59)), /TIME_REVERSED/);
  const captured = await captureOperationRecord(j, future, opts(j, 'state-recorded', T + 60));
  assert.equal((await parseOperationJournal(captured)).snapshots.at(-1).record.preflightState.acquiredAt, T + 60);
});
test('revision CAS and idempotency reject concurrent or changed reuse without renewing a prior assessment', async () => {
  const j = await create(), options = opts(j, 'quote');
  const next = await captureOperationRecord(j, prepared(), options);
  assert.equal((await captureOperationRecord(next, prepared(), options)).head, next.head);
  await assert.rejects(captureOperationRecord(next, {...prepared(), evaluatedAt: T + 1}, {...options, recordedAt: T + 1}), /IDEMPOTENCY_CONFLICT/);
  await assert.rejects(captureOperationRecord(next, {...prepared(), evaluatedAt: T + 1}, {...opts(j, 'stale-result'), recordedAt: T + 1}), /STALE_REVISION/);
});
test('record and append context are snapshotted before asynchronous digest work', async () => {
  const j = await create(), record = prepared(), options = opts(j, 'frozen-request');
  const pending = captureOperationRecord(j, record, options);
  record.evaluatedAt = T + 10; options.recordedAt = T + 10; options.idempotencyKey = 'mutated-request';
  const saved = await pending;
  assert.equal(saved.events.at(-1).idempotencyKey, 'frozen-request'); assert.equal(saved.events.at(-1).recordedAt, T);
  assert.equal(saved.snapshots.at(-1).record.evaluatedAt, T);
  const context = opts(saved, 'handoff-frozen');
  const handoffPending = recordExternalHandoff(saved, 'frozen-attempt', context);
  context.recordedAt = T + 3601;
  const handed = await handoffPending;
  assert.equal(handed.events.at(-1).recordedAt, T);
  assert.equal((await parseOperationJournal(handed)).head, handed.head);
});
test('refresh before handoff preserves older assessments and enforces monotonic quote revision after a failure', async () => {
  let j = await create(prepared());
  const oldHead = j.head, oldQuote = j.snapshots[0].record.quote.digest;
  await assert.rejects(captureOperationRecord(j, clean(), opts(j, 'failed')), /FAILURE_REASON_REQUIRED/);
  j = await captureOperationRecord(j, clean(), opts(j, 'failed', T, 'TRADING_QUOTE_UNAVAILABLE'));
  assert.equal(j.events.at(-1).kind, 'QUOTE_UNAVAILABLE'); assert.equal(j.snapshots[0].record.quote.digest, oldQuote); assert.notEqual(j.head, oldHead);
  await assert.rejects(captureOperationRecord(j, prepared(), opts(j, 'old-response')), /QUOTE_REVISION_MUST_INCREASE/);
  const quote = await recordQuote(r.operation, {...r.quote, revision: r.quote.revision + 1});
  const action = await prepareExecution(r.operation, quote, r.prepared.transaction, T);
  j = await captureOperationRecord(j, {...prepared(), quote, prepared: action}, opts(j, 'refreshed'));
  assert.equal(j.snapshots.length, 3); assert.equal(j.events.at(-1).kind, 'QUOTE_OBSERVED');
  assert.deepEqual(await parseOperationJournal(j), j);
});
test('a failed first acquisition is explicitly recorded even when no previous quote exists', async () => {
  const j = await create();
  const failed = await captureOperationRecord(j, clean(), opts(j, 'first-quote-failed', T, 'TRADING_QUOTE_UNAVAILABLE'));
  assert.equal(failed.events.at(-1).kind, 'QUOTE_UNAVAILABLE');
  assert.equal(failed.events.at(-1).reasonCode, 'TRADING_QUOTE_UNAVAILABLE');
  assert.equal(failed.snapshots.length, 1);
  assert.equal((await parseOperationJournal(failed)).head, failed.head);
});
test('one possible handoff permanently freezes its intent, quote and action even without a transaction hash', async () => {
  let j = await handoff();
  const p = await projectOperationJournal(j); assert.equal(p.attempt.attemptId, 'attempt-first'); assert.equal(p.attempt.handoffRecorded, true);
  assert.equal(p.attempt.transactionHashes.length, 0);
  j = await recordSubmissionUncertain(j, opts(j, 'timeout', T + 1, 'EXTERNAL_RESPONSE_TIMEOUT'));
  assert.equal((await projectOperationJournal(j)).attempt.submissionUncertain, true);
  await assert.rejects(captureOperationRecord(j, clean(), opts(j, 'refresh', T + 2, 'EXPIRED')), /FROZEN_REFRESH_FORBIDDEN/);
  await assert.rejects(recordExternalHandoff(j, 'second-attempt', opts(j, 'retry', T + 2)), /ONE_ATTEMPT/);
  const facts = await settlementFacingFacts(j); assert.equal(facts.exposure, 'UNRESOLVED'); assert.equal(facts.releaseInstruction, 'NONE');
});
test('handoff recomputes freshness at actual recorded time and refuses stale or denied actions', async () => {
  const j = await create(prepared());
  await assert.rejects(recordExternalHandoff(j, 'stale-attempt', opts(j, 'stale-handoff', T + 3601)), /REQUIRES_CURRENT_ALLOW/);
  const violation = await loadRecord('policy-violation');
  const denied = await createOperationJournal(environment, {...violation, registrations: [], executionEvidence: null},
    {coordinationDomain: 'tests', recordedAt: violation.evaluatedAt, idempotencyKey: 'deny'});
  await assert.rejects(recordExternalHandoff(denied, 'denied', opts(denied, 'denied-handoff', violation.evaluatedAt)), /REQUIRES_CURRENT_ALLOW/);
});
test('registered execution cannot disappear on refresh or truncated history', async () => {
  const j = await create(r);
  await assert.rejects(captureOperationRecord(j, clean(), opts(j, 'refresh', T + 1, 'EXPIRED')), /FROZEN_REFRESH_FORBIDDEN/);
  await assert.rejects(captureOperationRecord(j, prepared(), opts(j, 'erase', T + 1)), /HISTORY_CANNOT_BE_ERASED/);
});
test('new intent revision preserves older records and policy changes require a policy revision increase', async () => {
  let j = await create();
  const changed = await rewriteRecord(r, {intent: {revision: r.operation.intent.revision + 1}, policy: {revision: r.operation.policy.revision + 1, minOutputRaw: '1'}, executionEvidence: null});
  const next = {...clean(), operation: changed.operation};
  j = await captureOperationRecord(j, next, opts(j, 'new-intent'));
  assert.equal(j.events[1].kind, 'INTENT_RECORDED'); assert.equal(j.snapshots[0].record.operation.policyDigest, r.operation.policyDigest);
  const bad = await rewriteRecord(r, {intent: {revision: changed.operation.intent.revision + 1}, policy: {...changed.operation.policy, minOutputRaw: '2'}, executionEvidence: null});
  await assert.rejects(captureOperationRecord(j, {...clean(), operation: bad.operation}, opts(j, 'bad-policy')), /REVISION_MUST_INCREASE/);
});
test('reported replacement candidates remain unresolved even when the newest observed transaction succeeds', async () => {
  const j = await create(r), secondHash = '0x' + '55'.repeat(32);
  const registrations = await registerExecution(r.operation, r.prepared, secondHash, T + 1, r.registrations, r.registrations[0].transactionHash);
  const next = await captureOperationRecord(j, {...r, registrations, executionEvidence: null}, opts(j, 'replacement', T + 1));
  const p = await projectOperationJournal(next); assert.equal(p.attempt.transactionHashes.length, 2); assert.equal(p.attempt.replacementAmbiguity, true);
  const facts = await settlementFacingFacts(next); assert.equal(facts.exposure, 'UNRESOLVED'); assert.equal(facts.releaseInstruction, 'NONE');
  assert.equal((await parseOperationJournal(next)).snapshots[0].record.executionEvidence.digest, r.executionEvidence.digest);
});
test('reorg invalidation keeps historical PASS while settlement-facing facts become conflicted and unresolved', async () => {
  let j = await create(r);
  const oldEvidence = j.snapshots[0].record.executionEvidence.digest;
  j = await invalidateOperationObservation(j, opts(j, 'reorg', T + 1, 'CANONICAL_BLOCK_CHANGED'));
  const facts = await settlementFacingFacts(j);
  assert.equal(facts.observationInvalidated, true); assert.equal(facts.financialVerdict, 'UNKNOWN'); assert.equal(facts.coverage, 'CONFLICTED');
  assert.equal(facts.observedInputDebitRaw, null); assert.equal(facts.exposure, 'UNRESOLVED');
  assert.equal(j.snapshots[0].record.executionEvidence.digest, oldEvidence);
  const refreshed = await reseal({...r.executionEvidence, acquiredAt: T + 2});
  j = await captureOperationRecord(j, {...r, executionEvidence: refreshed}, opts(j, 'reobserved', T + 2));
  assert.equal((await settlementFacingFacts(j)).observationInvalidated, false);
  assert.equal(j.snapshots[0].record.executionEvidence.digest, oldEvidence);
});
test('conflicting block replacements require an explicit invalidation and cannot erase an observation by setting null', async () => {
  const j = await create(r);
  const conflict = await reseal({...r.executionEvidence, canonicalBlockHash: '0x' + '66'.repeat(32)});
  await assert.rejects(captureOperationRecord(j, {...r, executionEvidence: conflict}, opts(j, 'replace')), /REQUIRES_INVALIDATION/);
  await assert.rejects(captureOperationRecord(j, {...r, executionEvidence: null}, opts(j, 'drop')), /REQUIRES_INVALIDATION/);
});
test('a captured pending transaction may gain its first inclusion while retaining the original pending snapshot and transaction association',async()=>{
  const time=Math.max(T,r.executionEvidence.acquiredAt),payload={...structuredClone(r.executionEvidence),
    transaction:{...r.executionEvidence.transaction,blockHash:null,blockNumber:null,transactionIndex:null},
    receipt:null,block:null,canonicalBlockHash:null,finalizedBlock:null,state:[],collectionErrors:[]};
  const pending={...r,executionEvidence:await reseal(payload)};
  let j=await handoff();j=await captureOperationRecord(j,pending,opts(j,'pending-captured',time));
  const pendingDigest=j.snapshots.at(-1).record.executionEvidence.digest;
  const facts=await settlementFacingFacts(j);assert.equal(facts.execution,'PENDING');assert.equal(facts.binding,'MATCH');
  assert.equal(facts.financialVerdict,'UNKNOWN');assert.equal(facts.observedInputDebitRaw,null);
  const included=await captureOperationRecord(j,r,opts(j,'first-inclusion',time));
  assert.equal(included.events.at(-1).kind,'OUTCOME_RECONCILED');
  assert(included.snapshots.some(s=>s.record.executionEvidence?.digest===pendingDigest));
  assert.deepEqual((await projectOperationJournal(included)).attempt.transactionHashes,[r.registrations[0].transactionHash]);
  assert.equal((await settlementFacingFacts(included)).execution,'SUCCEEDED');
  assert.equal((await parseOperationJournal(included)).digest,included.digest);
  const changed=await reseal({...r.executionEvidence,canonicalBlockHash:'0x'+'66'.repeat(32)});
  await assert.rejects(captureOperationRecord(included,{...r,executionEvidence:changed},opts(included,'changed-after-inclusion',time)),/REQUIRES_INVALIDATION/);
});
test('partially specified or conflicting prior inclusion cannot use the pending-to-included exception',async()=>{
  const time=Math.max(T,r.executionEvidence.acquiredAt);
  for(const kind of ['partial-block-hash','partial-number','partial-index','receipt','block','canonical','transaction-unavailable']){
    const payload={...structuredClone(r.executionEvidence),transaction:{...r.executionEvidence.transaction,blockHash:null,blockNumber:null,transactionIndex:null},
      receipt:null,block:null,canonicalBlockHash:null,finalizedBlock:null,state:[],collectionErrors:[]};
    if(kind==='partial-block-hash')payload.transaction.blockHash=r.executionEvidence.transaction.blockHash;
    if(kind==='partial-number')payload.transaction.blockNumber=r.executionEvidence.transaction.blockNumber;
    if(kind==='partial-index')payload.transaction.transactionIndex=r.executionEvidence.transaction.transactionIndex;
    if(kind==='receipt')payload.receipt=r.executionEvidence.receipt;
    if(kind==='block')payload.block={...r.executionEvidence.block,hash:'0x'+'66'.repeat(32)};
    if(kind==='canonical')payload.canonicalBlockHash='0x'+'66'.repeat(32);
    if(kind==='transaction-unavailable')payload.transaction=null;
    const j=await create({...r,executionEvidence:await reseal(payload)});
    await assert.rejects(captureOperationRecord(j,r,opts(j,'cannot-replace-'+kind,time)),/REQUIRES_INVALIDATION/,kind);
  }
});
test('a matched financial violation still exposes actual consumption without emitting a release instruction', async () => {
  const record = await loadRecord('policy-violation');
  const j = await createOperationJournal(environment, record, {coordinationDomain: 'tests', recordedAt: record.executionEvidence.acquiredAt, idempotencyKey: 'import'});
  const facts = await settlementFacingFacts(j);
  assert.equal(facts.execution, 'SUCCEEDED'); assert.equal(facts.binding, 'MATCH'); assert.equal(facts.financialVerdict, 'VIOLATION');
  assert.equal(facts.observedInputDebitRaw, '1000000000000000000');
  assert.equal(facts.balanceSnapshotIncorporation, 'NOT_ESTABLISHED'); assert.equal(facts.releaseInstruction, 'NONE');
});
test('mismatched and incomplete effects cannot become settled debit facts', async () => {
  const mismatch = await loadRecord('execution-mismatch');
  const j = await createOperationJournal(environment, mismatch, {coordinationDomain: 'tests', recordedAt: mismatch.executionEvidence.acquiredAt, idempotencyKey: 'import'});
  const facts = await settlementFacingFacts(j);
  assert.equal(facts.binding, 'MISMATCH'); assert.equal(facts.observedInputDebitRaw, null); assert.equal(facts.exposure, 'UNRESOLVED');
});
test('duplicate association scan rejects one transaction closing two logical operations in one supplied domain', async () => {
  const j = await create(r);
  const another = await rewriteRecord(r, {intent: {operationId: 'another-operation'}});
  const other = await createOperationJournal(environment, another, {coordinationDomain: j.coordinationDomain, recordedAt: another.executionEvidence.acquiredAt, idempotencyKey: 'import'});
  await assert.rejects(assertUniqueTransactionAssociations([j, other]), /DUPLICATE_TRANSACTION_ASSOCIATION/);
  await assertUniqueTransactionAssociations([j, j]);
  const separateInstance = await createOperationJournal({...environment, instanceId: 'another-instance'}, another,
    {coordinationDomain: j.coordinationDomain, recordedAt: another.executionEvidence.acquiredAt, idempotencyKey: 'import'});
  await assertUniqueTransactionAssociations([j, separateInstance]);
});
test('forged references, event kinds, removed uncertainty and changed hashes are independently rejected', async () => {
  let j = await handoff(); j = await recordSubmissionUncertain(j, opts(j, 'timeout', T + 1, 'TIMEOUT'));
  for (const mutate of [
    p => {p.snapshots[1].references.debit.maxExecutableDebitRaw = '0';},
    p => {p.events.at(-1).kind = 'PREFLIGHT_EVALUATED';},
    p => {p.events[1].previousDigest = '0x' + '77'.repeat(32);},
    p => {p.events.at(-1).attemptId = 'different-attempt';},
    p => {p.environment.instanceId = 'substituted-instance';},
  ]) {
    const forged = structuredClone(j); mutate(forged);
    await assert.rejects(parseOperationJournal(await rehashed(forged)), /MISMATCH/);
  }
});
test('journal limits and strict input decoding reject malformed and duplicate-key envelopes', async () => {
  const j = await create();
  await assert.rejects(parseOperationJournal({...j, events: Array(65).fill(j.events[0])}), /ENTRY_LIMIT/);
  await assert.rejects(parseOperationJournal(canonicalJson(j).replace('"head":', '"head":"x","head":')), /DUPLICATE_JSON_KEY/);
  await assert.rejects(parseOperationJournal({...j, extra: true}), /INVALID_FIELDS/);
});
test('all original outcome packages retain byte-independent v1 replay outputs', async () => {
  for (const name of ['accepted', 'policy-violation', 'execution-mismatch', 'reserve-unknown']) {
    const pkg = JSON.parse(await readFile(`examples/outcomes/${name}/outcome-package.json`, 'utf8'));
    assert.equal(canonicalJson((await replayOutcomePackage(pkg)).outcome), canonicalJson(pkg.outcome));
  }
});
test('local journal save survives process restart, checks CAS and rejects non-append replacement', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-')), file = join(dir, 'operation-journal.json');
  try {
    const j = await create(); await writeOperationJournalFile(file, j, {expectedHead: null});
    const loaded = await readOperationJournalFile(file); assert.deepEqual(loaded, j);
    const next = await captureOperationRecord(j, prepared(), opts(j, 'quote'));
    await writeOperationJournalFile(file, next, {expectedHead: j.head});
    assert.equal((await writeOperationJournalFile(file, next, {expectedHead: j.head})).head, next.head);
    await assert.rejects(writeOperationJournalFile(file, j, {expectedHead: j.head}), /STALE_REVISION/);
    await assert.rejects(writeOperationJournalFile(file, j, {expectedHead: next.head}), /HISTORY_CANNOT_BE_REPLACED/);
    const script = `import {readOperationJournalFile} from './src/outcome-journal-file.ts'; const j=await readOperationJournalFile(process.argv[1]); console.log(j.head);`;
    const child = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script, file], {encoding: 'utf8'});
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout.trim(), next.head);
  } finally { await rm(dir, {recursive: true, force: true}); }
});
test('exclusive file lock fails closed and leaves the previously saved journal unchanged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-lock-')), file = join(dir, 'journal.json');
  try {
    const j = await create(); await writeOperationJournalFile(file, j, {expectedHead: null});
    const next = await captureOperationRecord(j, prepared(), opts(j, 'quote'));
    await mkdir(file + '.lock');
    await assert.rejects(writeOperationJournalFile(file, next, {expectedHead: j.head}), /FILE_LOCKED/);
    assert.equal((await readOperationJournalFile(file)).head, j.head);
  } finally { await rm(dir, {recursive: true, force: true}); }
});
test('independent writer processes cannot both append from the same expected file revision', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-race-')), file = join(dir, 'journal.json');
  try {
    const j = await create(); await writeOperationJournalFile(file, j, {expectedHead: null});
    const a = await captureOperationRecord(j, prepared(), opts(j, 'writer-a'));
    const b = await captureOperationRecord(j, {...prepared(), evaluatedAt: T + 1}, opts(j, 'writer-b', T + 1));
    const aPath = join(dir, 'a.json'), bPath = join(dir, 'b.json');
    await writeFile(aPath, canonicalJson(a)); await writeFile(bPath, canonicalJson(b));
    const script = `import {readFile} from 'node:fs/promises';import {writeOperationJournalFile} from './src/outcome-journal-file.ts';try{await writeOperationJournalFile(process.argv[1],JSON.parse(await readFile(process.argv[2],'utf8')),{expectedHead:process.argv[3]});process.exitCode=0;}catch(e){if(!/OUTCOME_JOURNAL_(FILE_LOCKED|STALE_REVISION)/.test(e.message))throw e;process.exitCode=2;}`;
    const run = path => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script, file, path, j.head], {stdio: ['ignore', 'pipe', 'pipe']});
      let stderr = ''; child.stderr.on('data', data => {stderr += data;}); child.on('error', reject);
      child.on('close', status => resolve({status, stderr}));
    });
    const results = await Promise.all([run(aPath), run(bPath)]);
    assert.deepEqual(results.map(x => x.status).sort(), [0, 2], JSON.stringify(results));
    const saved = await readOperationJournalFile(file);
    assert.ok([a.head, b.head].includes(saved.head)); assert.equal(saved.events.length, 2);
  } finally { await rm(dir, {recursive: true, force: true}); }
});
test('malformed on-disk bytes and truncated history are not overwritten on recovery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-corrupt-')), file = join(dir, 'journal.json');
  try {
    const j = await create(); await writeFile(file, Buffer.from([0xff, 0xfe, 0x7b]));
    await assert.rejects(readOperationJournalFile(file));
    await assert.rejects(writeOperationJournalFile(file, j, {expectedHead: null}));
    assert.deepEqual(await readFile(file), Buffer.from([0xff, 0xfe, 0x7b]));
  } finally { await rm(dir, {recursive: true, force: true}); }
});
