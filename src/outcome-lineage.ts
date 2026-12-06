/**
 * Additive operation history and extension ports. Legacy records/packages retain
 * their original schemas and replay semantics. This journal records local claims;
 * it is not an authenticated chronology, shared coordinator or execution system.
 */
import {address, chainId, hash32, rawAmount, requireRecord} from './values.ts';
import {canonicalJson, parseJson} from './json-codec.ts';
import {
  detach, exactFields, identifier, immutable, outcomeDigest, timestamp, OUTCOME_EVALUATOR
} from './outcome-contracts.ts';
import {OUTCOME_PROFILE, OUTCOME_ROUTER_VERSION, decodeOutcomeRouter} from './outcome-router.ts';
import {qualifiedOutcomeDeployment} from './outcome-deployments.ts';
import {isPublicOutcomeProfileRevision, type PublicOutcomeProfileRevision} from './outcome-token-boundary.ts';
import {parseOutcomeRecord, evaluateRecord, type OutcomeRecord} from './outcome-package.ts';
import {evaluatePreflight, type AgentOutcomeReport} from './outcome-engine.ts';
import {GATEWAY_QUOTE_SCHEMA, parseGatewayPreparation} from './gateway-preparation.ts';
import {parseApiJson} from './outcome-api-json.ts';

export const MAX_JOURNAL_BYTES = 8_000_000;
export const MAX_JOURNAL_EVENTS = 64;
export const OUTCOME_INTERPRETER = 'aftercheck-ur-2.1.2-single-v3/1';
export const PUBLIC_OUTCOME_INTERPRETER = 'aftercheck-ur-2.1.2-single-v3/2-public-metadata';

export interface OutcomeEnvironment {
  schemaVersion: 'aftercheck.environment.v1';
  kind: 'PUBLIC_TESTNET' | 'LOCAL_EVM' | 'FORK';
  chainId: number;
  genesisHash: string;
  /** Required for every local instance/fork, even when its genesis is identical. */
  instanceId: string | null;
  forkOrigin: {chainId: number; blockNumber: string; blockHash: string} | null;
}
export interface ProfileReference {
  schemaVersion: 'aftercheck.profile-reference.v1';
  profileId: typeof OUTCOME_PROFILE;
  routerVersion: typeof OUTCOME_ROUTER_VERSION;
  interpreterId: typeof OUTCOME_INTERPRETER | typeof PUBLIC_OUTCOME_INTERPRETER;
  evaluatorVersion: typeof OUTCOME_EVALUATOR;
  registryEntryDigest: string | null;
  qualification: 'REGISTERED' | 'UNQUALIFIED';
  profileRevision?: PublicOutcomeProfileRevision;
  digest: string;
}
export interface ExecutableDebit {
  status: 'ESTABLISHED' | 'UNSUPPORTED' | 'UNAVAILABLE';
  maxExecutableDebitRaw: string | null;
  assetKey: string;
  preparedDigest: string | null;
  profileDigest: string;
  reasonCode: string;
  /** Source-qualified semantics, not an observation of current chain code. */
  scope: 'COMPLETE_PREPARED_ACTION_UNDER_REGISTERED_RUNTIME_SEMANTICS';
}
export interface OperationReferences {
  schemaVersion: 'aftercheck.operation-references.v1';
  operationId: string;
  intentRevision: number;
  policyRef: {policyId: string; revision: number; digest: string};
  intentDigest: string;
  environmentId: string;
  accountKey: string;
  inputAssetKey: string;
  outputAssetKey: string;
  quoteDigest: string | null;
  preparedRef: string | null;
  profile: ProfileReference;
  assessmentRef: string;
  outcomeRef: string;
  debit: ExecutableDebit;
}
export interface JournalSnapshot {
  record: OutcomeRecord;
  references: OperationReferences;
  digest: string;
}
export type OperationEventKind =
  | 'INTENT_RECORDED' | 'RECORD_IMPORTED' | 'QUOTE_OBSERVED' | 'QUOTE_UNAVAILABLE'
  | 'ACTION_PREPARED' | 'PREFLIGHT_EVALUATED' | 'HANDOFF_STARTED' | 'SUBMISSION_UNCERTAIN'
  | 'EXECUTION_REGISTERED' | 'PENDING' | 'OUTCOME_RECONCILED' | 'OBSERVATION_INVALIDATED';
export interface OperationEvent {
  schemaVersion: 'aftercheck.operation-event.v1';
  revision: number;
  previousDigest: string | null;
  idempotencyKey: string;
  kind: OperationEventKind;
  recordedAt: number;
  snapshotDigest: string;
  attemptId: string | null;
  reasonCode: string | null;
  digest: string;
}
export interface OperationJournal {
  schemaVersion: 'aftercheck.operation-journal.v1';
  coordinationDomain: string;
  environment: OutcomeEnvironment;
  operationId: string;
  snapshots: JournalSnapshot[];
  events: OperationEvent[];
  head: string;
  digest: string;
}
export interface AppendContext {
  expectedHead: string;
  recordedAt: number;
  idempotencyKey: string;
  reasonCode?: string;
}
export interface AttemptProjection {
  attemptId: string;
  intentDigest: string;
  preparedRef: string | null;
  assessmentRef: string;
  handoffRecorded: boolean;
  submissionUncertain: boolean;
  transactionHashes: string[];
  replacementAmbiguity: boolean;
}
export interface JournalProjection {
  active: JournalSnapshot;
  attempt: AttemptProjection | null;
  observationInvalidated: boolean;
  state: OperationEventKind;
}

async function digest(domain: string, value: unknown): Promise<string> {
  return outcomeDigest({domain, value});
}
function reason(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(value)) throw new TypeError('OUTCOME_JOURNAL_INVALID_REASON');
  return value;
}
export function parseOutcomeEnvironment(input: unknown): OutcomeEnvironment {
  const p = requireRecord(detach(input), 'operation environment');
  exactFields(p, ['schemaVersion', 'kind', 'chainId', 'genesisHash', 'instanceId', 'forkOrigin']);
  if (p.schemaVersion !== 'aftercheck.environment.v1' || !['PUBLIC_TESTNET', 'LOCAL_EVM', 'FORK'].includes(p.kind as string)) throw new TypeError('OUTCOME_ENVIRONMENT_SCHEMA');
  const kind = p.kind as OutcomeEnvironment['kind'];
  const id = chainId(p.chainId);
  if ((kind === 'PUBLIC_TESTNET' && p.instanceId !== null) || (kind !== 'PUBLIC_TESTNET' && p.instanceId === null)) throw new TypeError('OUTCOME_ENVIRONMENT_INSTANCE_REQUIRED');
  let forkOrigin: OutcomeEnvironment['forkOrigin'] = null;
  if (kind === 'FORK') {
    const f = requireRecord(p.forkOrigin, 'fork origin');
    exactFields(f, ['chainId', 'blockNumber', 'blockHash']);
    forkOrigin = {chainId: chainId(f.chainId), blockNumber: rawAmount(f.blockNumber).toString(), blockHash: hash32(f.blockHash)};
  } else if (p.forkOrigin !== null) throw new TypeError('OUTCOME_ENVIRONMENT_FORK_ORIGIN');
  return immutable({schemaVersion: 'aftercheck.environment.v1', kind, chainId: id,
    genesisHash: hash32(p.genesisHash), instanceId: p.instanceId === null ? null : identifier(p.instanceId), forkOrigin});
}
export async function environmentIdentity(input: unknown): Promise<string> {
  return digest('aftercheck.environment-id.v1', parseOutcomeEnvironment(input));
}
export async function accountReference(environment: unknown, account: string): Promise<string> {
  return digest('aftercheck.account-key.v1', {environmentId: await environmentIdentity(environment), account: address(account)});
}
export async function assetReference(environment: unknown, token: string): Promise<string> {
  return digest('aftercheck.asset-key.v1', {environmentId: await environmentIdentity(environment), kind: 'ERC20', token: address(token)});
}

function assertEnvironment(record: OutcomeRecord, environment: OutcomeEnvironment): void {
  if (record.operation.policy.chainId !== environment.chainId || record.operation.intent.chainId !== environment.chainId ||
    (record.prepared && record.prepared.transaction.chainId !== environment.chainId)) throw new TypeError('OUTCOME_ENVIRONMENT_CHAIN_MISMATCH');
  if (record.quote?.source === 'LOCAL_EVM_SIMULATION' && environment.kind !== 'LOCAL_EVM') throw new TypeError('OUTCOME_ENVIRONMENT_QUOTE_MISMATCH');
  if (record.quote?.source === 'UNISWAP_TRADING_API' && environment.kind !== 'PUBLIC_TESTNET') throw new TypeError('OUTCOME_ENVIRONMENT_QUOTE_MISMATCH');
  if (record.quote?.source === 'LOCAL_EVM_SIMULATION') {
    const body = parseApiJson(record.quote.responseText);
    if (body && typeof body === 'object' && !Array.isArray(body) &&
        (body as Record<string, unknown>).schemaVersion === GATEWAY_QUOTE_SCHEMA &&
        canonicalJson(parseGatewayPreparation((body as Record<string, unknown>).externalPreparation).environment) !== canonicalJson(environment))
      throw new TypeError('OUTCOME_ENVIRONMENT_GATEWAY_MISMATCH');
  }
  if (record.executionEvidence && record.executionEvidence.environment !== environment.kind) throw new TypeError('OUTCOME_ENVIRONMENT_EVIDENCE_MISMATCH');
}
function publicRevision(record: OutcomeRecord): PublicOutcomeProfileRevision | undefined {
  const state=record.preflightState, evidence=record.executionEvidence;
  if(state?.schemaVersion==='aftercheck.preflight-state.v2'&&isPublicOutcomeProfileRevision(state.profileRevision))return state.profileRevision;
  if(evidence?.schemaVersion==='aftercheck.execution-evidence.v2'&&isPublicOutcomeProfileRevision(evidence.profileRevision))return evidence.profileRevision;
  return undefined;
}
async function profileReference(record: OutcomeRecord, environment: OutcomeEnvironment): Promise<ProfileReference> {
  const p = record.operation.policy;
  const revision = publicRevision(record);
  const candidate = qualifiedOutcomeDeployment(p.chainId, p.router, revision ? 'PUBLIC_V2' : undefined, revision);
  const deployment = candidate?.environment === environment.kind ? candidate : null;
  const payload: Omit<ProfileReference, 'digest'> = {schemaVersion: 'aftercheck.profile-reference.v1', profileId: OUTCOME_PROFILE,
    routerVersion: OUTCOME_ROUTER_VERSION,
    interpreterId: deployment?.environment === 'PUBLIC_TESTNET' ? PUBLIC_OUTCOME_INTERPRETER : OUTCOME_INTERPRETER,
    evaluatorVersion: OUTCOME_EVALUATOR,
    registryEntryDigest: deployment ? await digest('aftercheck.registry-entry.v1', deployment) : null,
    qualification: deployment ? 'REGISTERED' as const : 'UNQUALIFIED' as const,
    ...(deployment?.environment === 'PUBLIC_TESTNET' ? {profileRevision: revision!} : {})};
  return immutable({...payload, digest: await digest('aftercheck.profile-reference.v1', payload)});
}
/** Derives the bound from the entire admitted calldata, never from policy/proposal amounts. */
export async function maximumExecutableDebit(recordInput: unknown, environmentInput: unknown): Promise<ExecutableDebit> {
  const environment = parseOutcomeEnvironment(environmentInput), record = await parseOutcomeRecord(recordInput);
  return maximumExecutableDebitFromRecord(record, environment);
}
// Private call-local reuse only: callers below have fully parsed and own both
// immutable inputs. The public entry point always parses unknown input first.
async function maximumExecutableDebitFromRecord(record: OutcomeRecord, environment: OutcomeEnvironment): Promise<ExecutableDebit> {
  assertEnvironment(record, environment);
  const profile = await profileReference(record, environment);
  const assetKey = await assetReference(environment, record.operation.policy.tokenIn);
  const result = (status: ExecutableDebit['status'], raw: string | null, reasonCode: string): ExecutableDebit => immutable({status,
    maxExecutableDebitRaw: raw, assetKey, preparedDigest: record.prepared?.digest ?? null,
    profileDigest: profile.digest, reasonCode, scope: 'COMPLETE_PREPARED_ACTION_UNDER_REGISTERED_RUNTIME_SEMANTICS'});
  if (!record.prepared) return result('UNAVAILABLE', null, 'OUTCOME_DEBIT_PREPARATION_UNAVAILABLE');
  const tx = record.prepared.transaction;
  const revision = publicRevision(record);
  const d = qualifiedOutcomeDeployment(environment.chainId, tx.to, revision ? 'PUBLIC_V2' : undefined, revision);
  if (!d || d.environment !== environment.kind || tx.to !== record.operation.policy.router || profile.qualification !== 'REGISTERED') return result('UNSUPPORTED', null, 'OUTCOME_DEBIT_DEPLOYMENT_UNQUALIFIED');
  if (tx.value !== '0') return result('UNSUPPORTED', null, 'OUTCOME_DEBIT_NATIVE_VALUE_UNSUPPORTED');
  const decoded = decodeOutcomeRouter(tx.data, tx.from, d.environment === 'PUBLIC_TESTNET' ? {allowApiMetadata: true} : undefined);
  if (!decoded.supported || !decoded.action) return result('UNSUPPORTED', null, 'OUTCOME_DEBIT_COMMANDS_UNSUPPORTED');
  const a = decoded.action;
  if (a.tokenIn !== d.tokenIn || a.tokenOut !== d.tokenOut || a.fee !== d.fee || a.tokenIn !== record.operation.policy.tokenIn ||
    a.payer !== record.operation.policy.account || tx.from !== record.operation.policy.account) return result('UNSUPPORTED', null, 'OUTCOME_DEBIT_ASSET_OR_PAYER_UNSUPPORTED');
  return result('ESTABLISHED', a.amountInRaw, 'OUTCOME_DEBIT_SINGLE_EXACT_INPUT_NO_AUXILIARY_DEBITS');
}
export async function operationReferences(recordInput: unknown, environmentInput: unknown): Promise<OperationReferences> {
  const environment = parseOutcomeEnvironment(environmentInput), record = await parseOutcomeRecord(recordInput);
  return referencesFromRecord(record, environment);
}
async function referencesFromRecord(record: OutcomeRecord, environment: OutcomeEnvironment): Promise<OperationReferences> {
  assertEnvironment(record, environment);
  const {operation: o} = record;
  const profile = await profileReference(record, environment), environmentId = await environmentIdentity(environment);
  const {preflight, outcome} = await evaluateRecord(record);
  const preparedRef = record.prepared ? await digest('aftercheck.environment-prepared.v1', {
    environmentId, policyDigest: o.policyDigest, intentDigest: o.intentDigest, quoteDigest: record.quote!.digest,
    preparedDigest: record.prepared.digest, profileDigest: profile.digest, transaction: record.prepared.transaction
  }) : null;
  return immutable({schemaVersion: 'aftercheck.operation-references.v1', operationId: o.intent.operationId,
    intentRevision: o.intent.revision, policyRef: {policyId: o.policy.policyId, revision: o.policy.revision, digest: o.policyDigest},
    intentDigest: o.intentDigest, environmentId, accountKey: await accountReference(environment, o.policy.account),
    inputAssetKey: await assetReference(environment, o.policy.tokenIn), outputAssetKey: await assetReference(environment, o.policy.tokenOut),
    quoteDigest: record.quote?.digest ?? null, preparedRef, profile,
    assessmentRef: await digest('aftercheck.assessment-reference.v1', {environmentId, profileDigest: profile.digest, preflight}),
    outcomeRef: await digest('aftercheck.outcome-reference.v1', {environmentId, profileDigest: profile.digest, outcome}),
    debit: await maximumExecutableDebitFromRecord(record, environment)});
}
async function snapshotFor(recordInput: unknown, environmentInput: OutcomeEnvironment): Promise<JournalSnapshot> {
  const environment = parseOutcomeEnvironment(environmentInput), record = await parseOutcomeRecord(recordInput);
  const references = await referencesFromRecord(record, environment);
  return immutable({record, references, digest: await digest('aftercheck.journal-snapshot.v1', {record, references})});
}
async function sealJournal(input: Omit<OperationJournal, 'digest'>): Promise<OperationJournal> {
  const result = {...input, digest: await digest('aftercheck.operation-journal.v1', input)};
  if (new TextEncoder().encode(canonicalJson(result)).length > MAX_JOURNAL_BYTES) throw new RangeError('OUTCOME_JOURNAL_SIZE_LIMIT');
  return immutable(result);
}
function snapshotAt(j: OperationJournal, reference: string): JournalSnapshot {
  const snapshot = j.snapshots.find(s => s.digest === reference);
  if (!snapshot) throw new TypeError('OUTCOME_JOURNAL_SNAPSHOT_MISSING');
  return snapshot;
}
function projectValidated(j: OperationJournal): JournalProjection {
  let attempt: AttemptProjection | null = null, observationInvalidated = false;
  for (const e of j.events) {
    const s = snapshotAt(j, e.snapshotDigest);
    if (e.attemptId !== null && attempt === null) attempt = {attemptId: e.attemptId, intentDigest: s.references.intentDigest,
      preparedRef: s.references.preparedRef, assessmentRef: s.references.assessmentRef, handoffRecorded: false,
      submissionUncertain: false, transactionHashes: [], replacementAmbiguity: false};
    if (attempt) {
      if (e.kind === 'HANDOFF_STARTED') attempt.handoffRecorded = true;
      if (e.kind === 'SUBMISSION_UNCERTAIN') attempt.submissionUncertain = true;
      for (const r of s.record.registrations) if (!attempt.transactionHashes.includes(r.transactionHash)) attempt.transactionHashes.push(r.transactionHash);
      attempt.replacementAmbiguity = attempt.transactionHashes.length > 1;
    }
    if (e.kind === 'OBSERVATION_INVALIDATED') observationInvalidated = true;
    if (e.kind === 'OUTCOME_RECONCILED') observationInvalidated = false;
  }
  return {active: snapshotAt(j, j.events.at(-1)!.snapshotDigest), attempt, observationInvalidated, state: j.events.at(-1)!.kind};
}
function context(input: AppendContext): Required<AppendContext> {
  const p = requireRecord(detach(input), 'append context');
  exactFields(p, ['expectedHead', 'recordedAt', 'idempotencyKey'], ['reasonCode']);
  return {expectedHead: hash32(p.expectedHead), recordedAt: timestamp(p.recordedAt), idempotencyKey: identifier(p.idempotencyKey), reasonCode: p.reasonCode === undefined ? '' : reason(p.reasonCode)};
}
function latestTime(record: OutcomeRecord): number {
  return Math.max(record.operation.policy.createdAt, record.operation.intent.createdAt, record.quote?.acquiredAt ?? 0,
    record.quote?.approval?.acquiredAt ?? 0, record.prepared?.preparedAt ?? 0, record.preflightState?.acquiredAt ?? 0, record.evaluatedAt,
    ...record.registrations.map(r => r.registeredAt), record.executionEvidence?.acquiredAt ?? 0);
}
async function appendValidated(j: OperationJournal, snapshot: JournalSnapshot, kind: OperationEventKind, options: AppendContext, attemptId: string | null): Promise<OperationJournal> {
  const c = context(options);
  const payload = {schemaVersion: 'aftercheck.operation-event.v1' as const, revision: j.events.length + 1,
    previousDigest: j.head, idempotencyKey: c.idempotencyKey, kind, recordedAt: c.recordedAt,
    snapshotDigest: snapshot.digest, attemptId, reasonCode: c.reasonCode || null};
  const prior = j.events.find(e => e.idempotencyKey === c.idempotencyKey);
  if (prior) {
    if (prior.kind !== kind || prior.recordedAt !== payload.recordedAt || prior.snapshotDigest !== snapshot.digest || prior.attemptId !== attemptId || prior.reasonCode !== payload.reasonCode) throw new TypeError('OUTCOME_JOURNAL_IDEMPOTENCY_CONFLICT');
    return j;
  }
  if (c.expectedHead !== j.head) throw new TypeError('OUTCOME_JOURNAL_STALE_REVISION');
  if (j.events.length >= MAX_JOURNAL_EVENTS) throw new RangeError('OUTCOME_JOURNAL_EVENT_LIMIT');
  if (c.recordedAt < j.events.at(-1)!.recordedAt || c.recordedAt < latestTime(snapshot.record)) throw new TypeError('OUTCOME_JOURNAL_TIME_REVERSED');
  const event = {...payload, digest: await digest('aftercheck.operation-event.v1', payload)};
  const {digest: previousJournalDigest, ...journalPayload} = j;
  return sealJournal({...journalPayload, snapshots: j.snapshots.some(s => s.digest === snapshot.digest) ? j.snapshots : [...j.snapshots, snapshot],
    events: [...j.events, event], head: event.digest});
}

export async function createOperationJournal(environmentInput: unknown, initialRecord: unknown, options: {coordinationDomain: string; recordedAt: number; idempotencyKey: string}): Promise<OperationJournal> {
  const requested = requireRecord(detach(options), 'journal creation context');
  exactFields(requested, ['coordinationDomain', 'recordedAt', 'idempotencyKey']);
  const coordinationDomain = identifier(requested.coordinationDomain), recordedAt = timestamp(requested.recordedAt), idempotencyKey = identifier(requested.idempotencyKey);
  const environment = parseOutcomeEnvironment(environmentInput), snapshot = await snapshotFor(initialRecord, environment);
  if (recordedAt < latestTime(snapshot.record)) throw new TypeError('OUTCOME_JOURNAL_TIME_REVERSED');
  const imported = !!snapshot.record.quote || !!snapshot.record.prepared || snapshot.record.registrations.length > 0 || !!snapshot.record.executionEvidence;
  const payload: Omit<OperationEvent, 'digest'> = {schemaVersion: 'aftercheck.operation-event.v1', revision: 1, previousDigest: null,
    idempotencyKey, kind: imported ? 'RECORD_IMPORTED' : 'INTENT_RECORDED', recordedAt, snapshotDigest: snapshot.digest,
    attemptId: snapshot.record.registrations.length ? 'attempt-1' : null, reasonCode: imported ? 'ATTACHED_TO_EXISTING_RECORD_NO_RECONSTRUCTED_CHRONOLOGY' : null};
  const event = {...payload, digest: await digest('aftercheck.operation-event.v1', payload)};
  return sealJournal({schemaVersion: 'aftercheck.operation-journal.v1', coordinationDomain, environment,
    operationId: snapshot.record.operation.intent.operationId, snapshots: [snapshot], events: [event], head: event.digest});
}

function captureKind(previous: OutcomeRecord, next: OutcomeRecord): OperationEventKind {
  if (previous.operation.intentDigest !== next.operation.intentDigest) return 'INTENT_RECORDED';
  if (previous.quote?.digest !== next.quote?.digest) return next.quote ? 'QUOTE_OBSERVED' : 'QUOTE_UNAVAILABLE';
  if (previous.prepared?.digest !== next.prepared?.digest) return 'ACTION_PREPARED';
  if (canonicalJson(previous.registrations) !== canonicalJson(next.registrations)) return 'EXECUTION_REGISTERED';
  if (previous.executionEvidence?.digest !== next.executionEvidence?.digest) return next.executionEvidence ? 'OUTCOME_RECONCILED' : 'PENDING';
  return 'PREFLIGHT_EVALUATED';
}
function validateCapture(j: OperationJournal, next: JournalSnapshot, failureReason: string | null = null): OperationEventKind {
  const projection = projectValidated(j), previous = projection.active.record, record = next.record;
  if (record.operation.intent.operationId !== j.operationId) throw new TypeError('OUTCOME_JOURNAL_OPERATION_MISMATCH');
  const changedIntent = previous.operation.intentDigest !== record.operation.intentDigest;
  const changedQuote = previous.quote?.digest !== record.quote?.digest;
  const changedPreparation = previous.prepared?.digest !== record.prepared?.digest;
  if (projection.attempt && (changedIntent || changedQuote || changedPreparation)) throw new TypeError('OUTCOME_ATTEMPT_FROZEN_REFRESH_FORBIDDEN');
  if (changedIntent) {
    if (record.operation.intent.revision <= previous.operation.intent.revision || record.operation.policy.revision < previous.operation.policy.revision ||
      (record.operation.policyDigest !== previous.operation.policyDigest && record.operation.policy.revision <= previous.operation.policy.revision)) throw new TypeError('OUTCOME_JOURNAL_REVISION_MUST_INCREASE');
    if (record.registrations.length || record.executionEvidence) throw new TypeError('OUTCOME_NEW_REVISION_WITH_EXECUTION_FORBIDDEN');
  } else {
    if (changedQuote && record.quote && record.quote.revision <= Math.max(0, ...j.snapshots.filter(s => s.record.operation.intentDigest === record.operation.intentDigest).map(s => s.record.quote?.revision ?? 0))) throw new TypeError('OUTCOME_QUOTE_REVISION_MUST_INCREASE');
    if (changedPreparation && previous.prepared && !changedQuote) throw new TypeError('OUTCOME_PREPARATION_CHANGE_REQUIRES_NEW_QUOTE');
    if (record.registrations.length < previous.registrations.length || canonicalJson(record.registrations.slice(0, previous.registrations.length)) !== canonicalJson(previous.registrations)) throw new TypeError('OUTCOME_EXECUTION_HISTORY_CANNOT_BE_ERASED');
    if (previous.executionEvidence && !record.executionEvidence && !projection.observationInvalidated && record.registrations.length === previous.registrations.length) throw new TypeError('OUTCOME_OBSERVATION_REQUIRES_INVALIDATION');
  }
  const priorEvidence=previous.executionEvidence;
  // A genuinely unincluded transaction has no prior block claim to invalidate.
  // Partially specified or conflicting inclusion identity never qualifies, and
  // any already observed receipt/block/canonical hash retains the old rule.
  const priorPendingWithoutInclusion=priorEvidence!==null&&priorEvidence.receipt===null&&priorEvidence.block===null&&priorEvidence.canonicalBlockHash===null&&
    priorEvidence.transaction!==null&&priorEvidence.transaction.blockHash===null&&priorEvidence.transaction.blockNumber===null&&priorEvidence.transaction.transactionIndex===null;
  if (record.executionEvidence && previous.executionEvidence && record.executionEvidence.digest !== previous.executionEvidence.digest &&
    record.executionEvidence.transactionHash === previous.executionEvidence.transactionHash &&
    (record.executionEvidence.block?.hash !== previous.executionEvidence.block?.hash || record.executionEvidence.canonicalBlockHash !== previous.executionEvidence.canonicalBlockHash) &&
    !projection.observationInvalidated&&!priorPendingWithoutInclusion) throw new TypeError('OUTCOME_OBSERVATION_REQUIRES_INVALIDATION');
  const kind = captureKind(previous, record);
  return kind === 'PREFLIGHT_EVALUATED' && record.quote === null && failureReason ? 'QUOTE_UNAVAILABLE' : kind;
}
export async function captureOperationRecord(journalInput: unknown, nextRecord: unknown, options: AppendContext): Promise<OperationJournal> {
  const request = detach(options), recordSnapshot = detach(nextRecord), c = context(request);
  const j = await parseOperationJournal(journalInput), next = await snapshotFor(recordSnapshot, j.environment);
  const prior = j.events.find(e => e.idempotencyKey === c.idempotencyKey);
  if (prior) return appendValidated(j, next, prior.kind, request, prior.attemptId);
  const kind = validateCapture(j, next, c.reasonCode || null), projection = projectValidated(j);
  if (kind === 'QUOTE_UNAVAILABLE' && !c.reasonCode) throw new TypeError('OUTCOME_QUOTE_FAILURE_REASON_REQUIRED');
  const attemptId = projection.attempt?.attemptId ?? (next.record.registrations.length ? 'attempt-1' : null);
  return appendValidated(j, next, kind, request, attemptId);
}
export async function recordExternalHandoff(journalInput: unknown, attemptIdInput: string, options: AppendContext): Promise<OperationJournal> {
  const request = detach(options), c = context(request), attemptId = identifier(attemptIdInput);
  const j = await parseOperationJournal(journalInput), projection = projectValidated(j);
  const duplicate = j.events.find(e => e.idempotencyKey === c.idempotencyKey);
  if (duplicate) return appendValidated(j, snapshotAt(j, duplicate.snapshotDigest), 'HANDOFF_STARTED', request, attemptId);
  if (projection.attempt) throw new TypeError('OUTCOME_ONE_ATTEMPT_ALREADY_STARTED');
  const r = projection.active.record;
  // Re-evaluate freshness at the handoff claim, not at an earlier saved timestamp.
  const current = await evaluatePreflight(r.operation, r.quote, r.prepared, {evaluatedAt: c.recordedAt, state: r.preflightState});
  if (!r.prepared || current.decision !== 'ALLOW_ADVISORY' || projection.active.references.debit.status !== 'ESTABLISHED') throw new TypeError('OUTCOME_HANDOFF_REQUIRES_CURRENT_ALLOW');
  const snapshot = await snapshotFor({...r, evaluatedAt: c.recordedAt}, j.environment);
  return appendValidated(j, snapshot, 'HANDOFF_STARTED', request, attemptId);
}
export async function recordSubmissionUncertain(journalInput: unknown, options: AppendContext): Promise<OperationJournal> {
  const request = detach(options), c = context(request);
  const j = await parseOperationJournal(journalInput), projection = projectValidated(j);
  const prior = j.events.find(e => e.idempotencyKey === c.idempotencyKey);
  if (prior) return appendValidated(j, snapshotAt(j, prior.snapshotDigest), 'SUBMISSION_UNCERTAIN', request, prior.attemptId);
  if (!projection.attempt?.handoffRecorded || !c.reasonCode) throw new TypeError('OUTCOME_UNCERTAINTY_REQUIRES_HANDOFF_AND_REASON');
  return appendValidated(j, projection.active, 'SUBMISSION_UNCERTAIN', request, projection.attempt.attemptId);
}
export async function invalidateOperationObservation(journalInput: unknown, options: AppendContext): Promise<OperationJournal> {
  const request = detach(options), c = context(request);
  const j = await parseOperationJournal(journalInput), projection = projectValidated(j);
  const prior = j.events.find(e => e.idempotencyKey === c.idempotencyKey);
  if (prior) return appendValidated(j, snapshotAt(j, prior.snapshotDigest), 'OBSERVATION_INVALIDATED', request, prior.attemptId);
  if (!projection.attempt || !projection.active.record.executionEvidence || !c.reasonCode) throw new TypeError('OUTCOME_INVALIDATION_REQUIRES_OBSERVATION_AND_REASON');
  return appendValidated(j, projection.active, 'OBSERVATION_INVALIDATED', request, projection.attempt.attemptId);
}

/** Strict bounded replay: re-derive references, reports and transition invariants. */
export async function parseOperationJournal(input: unknown): Promise<OperationJournal> {
  const value = typeof input === 'string' ? parseJson(input, MAX_JOURNAL_BYTES) : detach(input);
  if (new TextEncoder().encode(canonicalJson(value)).length > MAX_JOURNAL_BYTES) throw new RangeError('OUTCOME_JOURNAL_SIZE_LIMIT');
  const p = requireRecord(value, 'operation journal');
  exactFields(p, ['schemaVersion', 'coordinationDomain', 'environment', 'operationId', 'snapshots', 'events', 'head', 'digest']);
  if (p.schemaVersion !== 'aftercheck.operation-journal.v1') throw new TypeError('OUTCOME_JOURNAL_SCHEMA');
  const environment = parseOutcomeEnvironment(p.environment), coordinationDomain = identifier(p.coordinationDomain), operationId = identifier(p.operationId);
  if (!Array.isArray(p.events) || p.events.length < 1 || p.events.length > MAX_JOURNAL_EVENTS || !Array.isArray(p.snapshots) || p.snapshots.length < 1 || p.snapshots.length > MAX_JOURNAL_EVENTS) throw new TypeError('OUTCOME_JOURNAL_ENTRY_LIMIT');
  const snapshots: JournalSnapshot[] = [], seenSnapshots = new Set<string>();
  for (const item of p.snapshots) {
    const s = requireRecord(item, 'journal snapshot'); exactFields(s, ['record', 'references', 'digest']);
    const actual = await snapshotFor(s.record, environment);
    if (canonicalJson(s) !== canonicalJson(actual) || seenSnapshots.has(actual.digest) || actual.record.operation.intent.operationId !== operationId) throw new TypeError('OUTCOME_JOURNAL_SNAPSHOT_MISMATCH');
    snapshots.push(actual); seenSnapshots.add(actual.digest);
  }
  const events: OperationEvent[] = [], keys = new Set<string>(), used = new Set<string>();
  let working: OperationJournal | null = null;
  for (let index = 0; index < p.events.length; index++) {
    const e = requireRecord(p.events[index], 'journal event');
    exactFields(e, ['schemaVersion', 'revision', 'previousDigest', 'idempotencyKey', 'kind', 'recordedAt', 'snapshotDigest', 'attemptId', 'reasonCode', 'digest']);
    const snapshot = snapshots.find(s => s.digest === e.snapshotDigest);
    if (!snapshot || e.revision !== index + 1 || keys.has(identifier(e.idempotencyKey))) throw new TypeError('OUTCOME_JOURNAL_EVENT_SEQUENCE');
    const key = e.idempotencyKey as string, time = timestamp(e.recordedAt);
    if (e.reasonCode !== null) reason(e.reasonCode);
    if (e.attemptId !== null) identifier(e.attemptId);
    let expected: OperationJournal;
    if (index === 0) {
      expected = await createOperationJournal(environment, snapshot.record, {coordinationDomain, recordedAt: time, idempotencyKey: key});
    } else {
      const current = working!, projection = projectValidated(current);
      const opts: AppendContext = {expectedHead: current.head, recordedAt: time, idempotencyKey: key, ...(e.reasonCode === null ? {} : {reasonCode: e.reasonCode as string})};
      let kind: OperationEventKind;
      if (e.kind === 'HANDOFF_STARTED') {
        if (projection.attempt || e.attemptId === null) throw new TypeError('OUTCOME_ONE_ATTEMPT_ALREADY_STARTED');
        const old = projection.active.record;
        if (canonicalJson(snapshot.record) !== canonicalJson({...old, evaluatedAt: time})) throw new TypeError('OUTCOME_HANDOFF_RECORD_MISMATCH');
        const assessment = await evaluatePreflight(old.operation, old.quote, old.prepared, {evaluatedAt: time, state: old.preflightState});
        if (!old.prepared || assessment.decision !== 'ALLOW_ADVISORY' || snapshot.references.debit.status !== 'ESTABLISHED') throw new TypeError('OUTCOME_HANDOFF_REQUIRES_CURRENT_ALLOW');
        kind = 'HANDOFF_STARTED';
      } else if (e.kind === 'SUBMISSION_UNCERTAIN' || e.kind === 'OBSERVATION_INVALIDATED') {
        if (!projection.attempt || !e.reasonCode || snapshot.digest !== projection.active.digest ||
          (e.kind === 'SUBMISSION_UNCERTAIN' && !projection.attempt.handoffRecorded) ||
          (e.kind === 'OBSERVATION_INVALIDATED' && !snapshot.record.executionEvidence)) throw new TypeError('OUTCOME_JOURNAL_INVALID_EVENT_TRANSITION');
        kind = e.kind;
      } else {
        kind = validateCapture(current, snapshot, e.reasonCode as string | null);
        if (kind === 'QUOTE_UNAVAILABLE' && !e.reasonCode) throw new TypeError('OUTCOME_QUOTE_FAILURE_REASON_REQUIRED');
      }
      const expectedAttempt = projection.attempt?.attemptId ?? (kind === 'HANDOFF_STARTED' ? e.attemptId as string : snapshot.record.registrations.length ? 'attempt-1' : null);
      expected = await appendValidated(current, snapshot, kind, opts, expectedAttempt);
    }
    const actual = expected.events.at(-1)!;
    if (canonicalJson(e) !== canonicalJson(actual)) throw new TypeError('OUTCOME_JOURNAL_EVENT_MISMATCH');
    events.push(actual); keys.add(key); used.add(snapshot.digest); working = expected;
  }
  if (used.size !== snapshots.length || canonicalJson(working!.snapshots) !== canonicalJson(snapshots)) throw new TypeError('OUTCOME_JOURNAL_UNREFERENCED_SNAPSHOT');
  const {digest: supplied, ...payload} = p;
  if (hash32(p.head) !== working!.head || hash32(supplied) !== await digest('aftercheck.operation-journal.v1', payload) || canonicalJson(p) !== canonicalJson(working)) throw new TypeError('OUTCOME_JOURNAL_DIGEST_MISMATCH');
  return working!;
}
export async function projectOperationJournal(input: unknown): Promise<JournalProjection> {
  return (await inspectOperationJournal(input)).projection;
}
/** Complete validation remains mandatory. The owned pair lets one caller use
 * both results without validating the same immutable journal a second time. */
export async function inspectOperationJournal(input: unknown): Promise<{journal: OperationJournal; projection: JournalProjection}> {
  const journal = await parseOperationJournal(input);
  return Object.freeze({journal, projection: immutable(projectValidated(journal))});
}

/** Caller-supplied domain scan only. It is not a global or atomic registration lock. */
export async function assertUniqueTransactionAssociations(inputs: readonly unknown[]): Promise<void> {
  if (inputs.length > 256) throw new RangeError('OUTCOME_ASSOCIATION_SCAN_LIMIT');
  const snapshots = inputs.map(input => detach(input));
  const claims = new Map<string, string>();
  for (const input of snapshots) {
    const j = await parseOperationJournal(input), environmentId = await environmentIdentity(j.environment);
    for (const s of j.snapshots) for (const tx of s.record.registrations) {
      const key = `${j.coordinationDomain}:${environmentId}:${tx.transactionHash}`;
      const claim = `${j.operationId}:${s.record.operation.intentDigest}`;
      if (claims.has(key) && claims.get(key) !== claim) throw new TypeError('OUTCOME_DUPLICATE_TRANSACTION_ASSOCIATION');
      claims.set(key, claim);
    }
  }
}
export interface SettlementFacingFacts {
  schemaVersion: 'aftercheck.settlement-facts.v1';
  journalHead: string;
  references: OperationReferences;
  attempt: AttemptProjection | null;
  transactionHash: string | null;
  binding: AgentOutcomeReport['binding'];
  execution: AgentOutcomeReport['execution'];
  support: AgentOutcomeReport['support'];
  coverage: AgentOutcomeReport['coverage'];
  financialVerdict: AgentOutcomeReport['verdict'];
  observationFinality: string;
  observationInvalidated: boolean;
  observedInputDebitRaw: string | null;
  observedGasCostWei: string | null;
  blockHash: string | null;
  blockNumber: string | null;
  exposure: 'NOT_STARTED' | 'UNRESOLVED' | 'MATCHED_EXECUTION_OBSERVED';
  balanceSnapshotIncorporation: 'NOT_ESTABLISHED';
  releaseInstruction: 'NONE';
}
export async function settlementFacingFacts(input: unknown): Promise<SettlementFacingFacts> {
  const j = await parseOperationJournal(input), p = projectValidated(j), record = p.active.record;
  const {outcome} = await evaluateRecord(record);
  const coherent = !p.observationInvalidated && !p.attempt?.replacementAmbiguity && outcome.binding === 'MATCH' &&
    outcome.support === 'SUPPORTED' && outcome.coverage !== 'CONFLICTED' && outcome.execution === 'SUCCEEDED' && outcome.effects !== null;
  const block = record.executionEvidence?.block;
  return immutable({schemaVersion: 'aftercheck.settlement-facts.v1', journalHead: j.head, references: p.active.references,
    attempt: p.attempt, transactionHash: outcome.transactionHash, binding: outcome.binding, execution: outcome.execution,
    support: outcome.support, coverage: p.observationInvalidated ? 'CONFLICTED' : outcome.coverage,
    financialVerdict: p.observationInvalidated ? 'UNKNOWN' : outcome.verdict, observationFinality: outcome.observationFinality,
    observationInvalidated: p.observationInvalidated, observedInputDebitRaw: coherent ? outcome.effects!.amountInRaw : null,
    observedGasCostWei: coherent ? outcome.effects!.gasCostWei : null,
    blockHash: typeof block?.hash === 'string' ? hash32(block.hash) : null,
    blockNumber: typeof block?.number === 'string' ? block.number : null,
    exposure: !p.attempt ? 'NOT_STARTED' : coherent ? 'MATCHED_EXECUTION_OBSERVED' : 'UNRESOLVED',
    balanceSnapshotIncorporation: 'NOT_ESTABLISHED', releaseInstruction: 'NONE'});
}
