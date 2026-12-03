/** Additive, deterministic feedback. Legacy v1 reports and package bytes are not
 * amended. ESTABLISHED amounts have the stated scope; they grant no authority. */
import {canonicalJson} from './json-codec.ts';
import {quantity} from './evidence-core.ts';
import {detach, immutable, outcomeDigest, timestamp, type Finding, type PreflightAssessment} from './outcome-contracts.ts';
import {parseOutcomeRecord, evaluateRecord, type OutcomeRecord} from './outcome-package.ts';
import {evaluatePreflight} from './outcome-engine.ts';
import {inspectQuote} from './outcome-quote.ts';
import {qualifiedOutcomeDeployment} from './outcome-deployments.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION} from './outcome-token-boundary.ts';
import {decodeOutcomeRouter, effectiveOutcomeOutputProtection, type OutcomeRouterAction, type OutcomeOutputProtection} from './outcome-router.ts';

export type FeedbackReasonCode =
  | 'CHECK_PASSED' | 'AMOUNT_ESTABLISHED' | 'OWNER_REQUIREMENT' | 'PROTECTION_GAP'
  | 'NO_PROTECTION_GAP' | 'SIGNED_OWNER_DIFFERENCE' | 'ENCODED_FIELD_BELOW_OWNER' | 'QUOTE_BELOW_OWNER'
  | 'QUOTE_BELOW_ENCODED_FLOOR' | 'OBSERVED_OUTPUT_SHORTFALL' | 'NO_OBSERVED_SHORTFALL'
  | 'QUOTE_STALE' | 'STATE_STALE' | 'EXECUTION_QUOTE_STALE' | 'ASSESSMENT_SUPERSEDED'
  | 'OPERATION_EXPIRED' | 'PREPARED_DEADLINE_VIOLATION' | 'UNSUPPORTED_SEMANTICS'
  | 'UNSUPPORTED_PROTECTION' | 'PROFILE_UNQUALIFIED' | 'MISSING_QUOTE' | 'MISSING_PREPARATION'
  | 'MISSING_EXECUTION_EVIDENCE' | 'MISSING_REQUIRED_EVIDENCE' | 'APPROVAL_PREREQUISITE'
  | 'APPROVAL_PROVENANCE_UNAVAILABLE' | 'SIMULATION_REQUIRED' | 'PREPARATION_SOURCE_UNAVAILABLE'
  | 'POLICY_VIOLATION' | 'EVIDENCE_CONFLICT' | 'IDENTITY_NOT_COMPARABLE'
  | 'EXECUTION_BINDING_MISMATCH' | 'EXECUTION_BINDING_UNAVAILABLE' | 'EXECUTION_NOT_SUCCEEDED';
export interface FeedbackAmount {
  status: 'ESTABLISHED' | 'UNAVAILABLE' | 'UNSUPPORTED' | 'NOT_COMPARABLE';
  /** Exact integer string. Only the explicitly named ownerMinus* fields may be negative. */
  amountRaw: string | null;
  token: string;
  reasonCode: FeedbackReasonCode;
  evidenceRef: string | null;
}
export interface FinancialComparison {
  schemaVersion: 'aftercheck.financial-comparison.v1';
  quotedOutput: FeedbackAmount;
  ownerMinimum: FeedbackAmount;
  effectiveEncodedMinimum: FeedbackAmount;
  observedOutput: FeedbackAmount;
  /** Coherent actual-transaction effects may exist despite a prepared mismatch.
   * They must never be shown as the intended operation's observed output. */
  actualTransactionOutput: FeedbackAmount;
  ownerMinusEncoded: FeedbackAmount;
  ownerMinusObserved: FeedbackAmount;
  protectionGap: FeedbackAmount;
  observedShortfall: FeedbackAmount;
  protection: OutcomeOutputProtection | null;
  favorableQuoteProtectionGap: boolean | null;
  scope: 'REGISTERED_CALL_SEMANTICS_AND_COHERENT_RETAINED_EFFECTS';
}
export interface FeedbackCheck {
  phase: 'PREFLIGHT' | 'OUTCOME' | 'COMPARISON' | 'LIFECYCLE';
  checkId: string;
  result: Finding['result'];
  reasonCode: FeedbackReasonCode;
  message: string;
  required: string | null;
  observed: string | null;
  evidenceRefs: string[];
}
export interface FeedbackAssessment {
  preflight: PreflightAssessment;
  assessmentRef: string;
  evaluatedAt: number;
  recordedEvaluatedAt: number;
  timeBasis: 'CAPTURED' | 'EXPLICIT';
  revisionStatus: 'NOT_CHECKED' | 'ACTIVE' | 'SUPERSEDED';
  freshness: 'CURRENT_AT_EVALUATION' | 'STALE' | 'EXPIRED' | 'CONFLICTED' | 'UNAVAILABLE';
  operationExpiresAt: number;
  quoteFreshUntil: string | null;
  stateFreshUntil: string | null;
  encodedDeadline: string | null;
  /** Inclusive upper time bound only. Missing observations or a denial still block use. */
  validThrough: string | null;
}
export interface OperationFeedback {
  schemaVersion: 'aftercheck.operation-feedback.v1';
  references: {
    operationId: string; intentRevision: number; policyId: string; policyRevision: number;
    policyDigest: string; intentDigest: string; quoteDigest: string | null; quoteRevision: number | null;
    preparedDigest: string | null; preflightStateDigest: string | null; evidenceDigest: string | null;
    capturedAssessmentRef: string; outcomeRef: string;
  };
  /** Historical reports use the retained record time even when assessment is refreshed. */
  reports: Awaited<ReturnType<typeof evaluateRecord>>;
  assessment: FeedbackAssessment;
  preparedAction: {status: 'ESTABLISHED' | 'UNAVAILABLE' | 'UNSUPPORTED'; reasonCode: FeedbackReasonCode; action: OutcomeRouterAction | null};
  comparison: FinancialComparison;
  checks: FeedbackCheck[];
  preflightReasonCodes: FeedbackReasonCode[];
  outcomeReasonCodes: FeedbackReasonCode[];
  executionAuthority: 'NONE';
  digest: string;
}
export interface OperationFeedbackOptions {evaluatedAt?: number; activeRecord?: unknown;}

const ref = (domain: string, value: unknown) => outcomeDigest({domain, value});
const unique = <T>(values: T[]): T[] => [...new Set(values)];
function artifactIdentity(r: OutcomeRecord): unknown {
  return {operation: r.operation, quote: r.quote?.digest ?? null, prepared: r.prepared?.digest ?? null,
    state: r.preflightState?.digest ?? null, registrations: r.registrations, evidence: r.executionEvidence?.digest ?? null, evaluatedAt: r.evaluatedAt};
}
function amount(token: string, evidenceRef: string | null, raw: string | null,
  reasonCode: FeedbackReasonCode, status: FeedbackAmount['status'] = raw === null ? 'UNAVAILABLE' : 'ESTABLISHED'): FeedbackAmount {
  return {status, amountRaw: raw, token, reasonCode, evidenceRef};
}
function delta(owner: FeedbackAmount, value: FeedbackAmount, violation: FeedbackReasonCode, satisfied: FeedbackReasonCode, clamp = true): FeedbackAmount {
  if (value.token !== owner.token) return amount(owner.token, value.evidenceRef, null, 'IDENTITY_NOT_COMPARABLE', 'NOT_COMPARABLE');
  if (value.status !== 'ESTABLISHED') return amount(owner.token, value.evidenceRef, null, value.reasonCode, value.status);
  const difference = BigInt(owner.amountRaw!) - BigInt(value.amountRaw!);
  return amount(owner.token, value.evidenceRef, clamp && difference < 0n ? '0' : difference.toString(), clamp ? difference > 0n ? violation : satisfied : 'SIGNED_OWNER_DIFFERENCE');
}
function preparedAction(record: OutcomeRecord): OperationFeedback['preparedAction'] {
  const unavailable = (status: 'UNAVAILABLE' | 'UNSUPPORTED', reasonCode: FeedbackReasonCode): OperationFeedback['preparedAction'] => ({status, reasonCode, action: null});
  if (!record.prepared) return unavailable('UNAVAILABLE', 'MISSING_PREPARATION');
  const tx = record.prepared.transaction, p = record.operation.policy;
  const revision = record.preflightState?.schemaVersion === 'aftercheck.preflight-state.v2' ? record.preflightState.profileRevision :
    record.executionEvidence?.schemaVersion === 'aftercheck.execution-evidence.v2' ? record.executionEvidence.profileRevision : undefined;
  const publicV2 = revision === PUBLIC_OUTCOME_PROFILE_REVISION;
  const d = qualifiedOutcomeDeployment(tx.chainId, tx.to, publicV2 ? 'PUBLIC_V2' : undefined, revision);
  if (!d || tx.to !== p.router) return unavailable('UNSUPPORTED', 'PROFILE_UNQUALIFIED');
  const decoded = decodeOutcomeRouter(tx.data, tx.from, d.environment === 'PUBLIC_TESTNET' ? {allowApiMetadata: true} : undefined);
  const a = decoded.action;
  if (tx.value !== '0' || !decoded.supported || !a || a.tokenIn !== d.tokenIn || a.tokenOut !== d.tokenOut || a.fee !== d.fee)
    return unavailable('UNSUPPORTED', 'UNSUPPORTED_SEMANTICS');
  return {status: 'ESTABLISHED', reasonCode: 'AMOUNT_ESTABLISHED', action: a};
}
function comparisonFor(record: OutcomeRecord, reports: OperationFeedback['reports'], prepared: OperationFeedback['preparedAction']): FinancialComparison {
  const {policy: p, intent: i} = record.operation, outcome = reports.outcome;
  const view = record.quote ? inspectQuote(record.quote) : null;
  const ownerMinimum = amount(p.tokenOut, record.operation.policyDigest, p.minOutputRaw, 'OWNER_REQUIREMENT');
  const quoteIdentity = view?.supported && view.chainId === p.chainId && view.chainId === i.chainId && view.account === p.account && view.account === i.account &&
    view.recipient === p.recipient && view.recipient === i.recipient && view.tokenIn === p.tokenIn && view.tokenIn === i.tokenIn &&
    view.tokenOut === p.tokenOut && view.tokenOut === i.tokenOut && view.amountInRaw === i.amountInRaw &&
    reports.preflight.checks.some(c => c.id === 'pool' && c.result === 'PASS');
  const sourceQualified = record.quote?.source === 'LOCAL_EVM_SIMULATION' ? i.chainId === 31337 : record.quote?.source === 'UNISWAP_TRADING_API' ? i.chainId === 11155111 : false;
  const quotedOutput = amount(p.tokenOut, record.quote?.digest ?? null, quoteIdentity && sourceQualified ? view!.amountOutRaw : null,
    !view ? 'MISSING_QUOTE' : !view.supported || !sourceQualified ? 'UNSUPPORTED_SEMANTICS' : !quoteIdentity ? 'IDENTITY_NOT_COMPARABLE' : 'AMOUNT_ESTABLISHED',
    !view ? 'UNAVAILABLE' : !view.supported || !sourceQualified ? 'UNSUPPORTED' : !quoteIdentity ? 'NOT_COMPARABLE' : 'ESTABLISHED');
  const a = prepared.action, tx = record.prepared?.transaction;
  const actionIdentity = a && tx && tx.chainId === p.chainId && tx.chainId === i.chainId && tx.from === p.account && tx.from === i.account &&
    a.payer === p.account && a.recipient === p.recipient && a.recipient === i.recipient && a.tokenIn === p.tokenIn && a.tokenIn === i.tokenIn &&
    a.tokenOut === p.tokenOut && a.tokenOut === i.tokenOut && a.amountInRaw === i.amountInRaw;
  const protection = a ? effectiveOutcomeOutputProtection(a) : null;
  const effectiveEncodedMinimum = amount(p.tokenOut, record.prepared?.digest ?? null,
    actionIdentity && protection?.status === 'ESTABLISHED' ? protection.effectiveMinimumRaw : null,
    !a ? prepared.reasonCode : !actionIdentity ? 'IDENTITY_NOT_COMPARABLE' : protection?.status !== 'ESTABLISHED' ? 'UNSUPPORTED_PROTECTION' : 'AMOUNT_ESTABLISHED',
    !a ? prepared.status : !actionIdentity ? 'NOT_COMPARABLE' : protection?.status !== 'ESTABLISHED' ? 'UNSUPPORTED' : 'ESTABLISHED');
  const coherent = outcome.execution === 'SUCCEEDED' && outcome.support === 'SUPPORTED' && outcome.coverage !== 'CONFLICTED' && outcome.effects !== null;
  const effect = coherent ? outcome.effects : null;
  const actualTransactionOutput = amount(effect?.tokenOut ?? p.tokenOut, outcome.evidenceDigest, effect?.amountOutRaw ?? null,
    effect ? 'AMOUNT_ESTABLISHED' : !record.executionEvidence ? 'MISSING_EXECUTION_EVIDENCE' : outcome.coverage === 'CONFLICTED' ? 'EVIDENCE_CONFLICT' :
      outcome.execution !== 'SUCCEEDED' ? 'EXECUTION_NOT_SUCCEEDED' : 'UNSUPPORTED_SEMANTICS',
    effect ? 'ESTABLISHED' : outcome.coverage === 'CONFLICTED' ? 'NOT_COMPARABLE' : outcome.execution === 'SUCCEEDED' ? 'UNSUPPORTED' : 'UNAVAILABLE');
  const bound = effect && outcome.binding === 'MATCH' && effect.tokenOut === p.tokenOut && effect.recipient === p.recipient;
  const observedOutput = bound ? amount(p.tokenOut, outcome.evidenceDigest, effect.amountOutRaw, 'AMOUNT_ESTABLISHED') :
    amount(p.tokenOut, outcome.evidenceDigest, null, outcome.binding === 'MISMATCH' ? 'EXECUTION_BINDING_MISMATCH' :
      effect ? 'EXECUTION_BINDING_UNAVAILABLE' : actualTransactionOutput.reasonCode, effect || outcome.binding === 'MISMATCH' ? 'NOT_COMPARABLE' : actualTransactionOutput.status);
  const protectionGap = delta(ownerMinimum, effectiveEncodedMinimum, 'PROTECTION_GAP', 'NO_PROTECTION_GAP');
  const observedShortfall = delta(ownerMinimum, observedOutput, 'OBSERVED_OUTPUT_SHORTFALL', 'NO_OBSERVED_SHORTFALL');
  const ownerMinusEncoded = delta(ownerMinimum, effectiveEncodedMinimum, 'PROTECTION_GAP', 'NO_PROTECTION_GAP', false);
  const ownerMinusObserved = delta(ownerMinimum, observedOutput, 'OBSERVED_OUTPUT_SHORTFALL', 'NO_OBSERVED_SHORTFALL', false);
  const correspondence = reports.preflight.checks.some(c => c.id === 'quotePreparedCorrespondence' && c.result === 'PASS') &&
    !reports.preflight.checks.some(c => c.id === 'quoteMetadata' && c.result !== 'PASS');
  return {schemaVersion: 'aftercheck.financial-comparison.v1', quotedOutput, ownerMinimum, effectiveEncodedMinimum, observedOutput,
    actualTransactionOutput, ownerMinusEncoded, ownerMinusObserved, protectionGap, observedShortfall, protection,
    favorableQuoteProtectionGap: quotedOutput.amountRaw !== null && protectionGap.amountRaw !== null && correspondence ?
      BigInt(quotedOutput.amountRaw) >= BigInt(p.minOutputRaw) && BigInt(protectionGap.amountRaw) > 0n : null,
    scope: 'REGISTERED_CALL_SEMANTICS_AND_COHERENT_RETAINED_EFFECTS'};
}
function reasonFor(c: Finding, phase: 'PREFLIGHT' | 'OUTCOME', comparison: FinancialComparison): FeedbackReasonCode {
  if (c.result === 'PASS') return 'CHECK_PASSED';
  if (c.id === 'encodedOutputProtection') return comparison.protectionGap.amountRaw !== null && BigInt(comparison.protectionGap.amountRaw) > 0n ? 'PROTECTION_GAP' :
    comparison.effectiveEncodedMinimum.status === 'ESTABLISHED' ? 'ENCODED_FIELD_BELOW_OWNER' : comparison.effectiveEncodedMinimum.reasonCode;
  const codes: Record<string, FeedbackReasonCode> = {quoteOutput: 'QUOTE_BELOW_OWNER', quotedEncodedMinimum: 'QUOTE_BELOW_ENCODED_FLOOR',
    quotedHopPrice: 'QUOTE_BELOW_ENCODED_FLOOR', quotedHopArithmetic: 'UNSUPPORTED_PROTECTION', minOutputRaw: 'OBSERVED_OUTPUT_SHORTFALL',
    quoteFreshness: c.result === 'UNKNOWN' ? 'EVIDENCE_CONFLICT' : 'QUOTE_STALE', stateFreshness: 'STATE_STALE',
    executionQuoteFreshness: c.result === 'VIOLATION' ? 'EXECUTION_QUOTE_STALE' : 'MISSING_REQUIRED_EVIDENCE', operationExpiry: 'OPERATION_EXPIRED', deadline: 'PREPARED_DEADLINE_VIOLATION',
    quoteConformance: 'UNSUPPORTED_SEMANTICS', routerSemantics: 'UNSUPPORTED_SEMANTICS', deployment: 'PROFILE_UNQUALIFIED', sourceQualification: 'UNSUPPORTED_SEMANTICS',
    quote: 'MISSING_QUOTE', preparedAction: 'MISSING_PREPARATION', externalPermit: 'APPROVAL_PREREQUISITE', allowance: 'APPROVAL_PREREQUISITE',
    approvalRequirement: 'APPROVAL_PROVENANCE_UNAVAILABLE', preparationSimulation: 'SIMULATION_REQUIRED', preparationSource: 'PREPARATION_SOURCE_UNAVAILABLE',
    stateIntegrity: 'EVIDENCE_CONFLICT', chronology: 'EVIDENCE_CONFLICT', preparationChronology: 'EVIDENCE_CONFLICT', quoteMetadata: 'EVIDENCE_CONFLICT', environment: 'EVIDENCE_CONFLICT'};
  return codes[c.id] ?? (c.result === 'VIOLATION' ? 'POLICY_VIOLATION' : 'MISSING_REQUIRED_EVIDENCE');
}
function assessmentTime(record: OutcomeRecord, preflight: PreflightAssessment, prepared: OperationFeedback['preparedAction']): Omit<FeedbackAssessment, 'preflight' | 'assessmentRef' | 'timeBasis' | 'revisionStatus'> {
  const evaluatedAt = preflight.evaluatedAt, age = BigInt(record.operation.policy.quoteMaxAgeSeconds);
  const quoteFreshUntil = record.quote ? (BigInt(record.quote.acquiredAt) + age).toString() : null;
  let stateFreshUntil: string | null = null;
  let stateTimeConflict = false;
  if (record.preflightState) try {
    const blockTime = quantity(record.preflightState.block.timestamp), captureTime = BigInt(record.preflightState.acquiredAt);
    stateTimeConflict = blockTime > captureTime || captureTime > BigInt(evaluatedAt) || captureTime < BigInt(record.operation.intent.createdAt);
    stateFreshUntil = ((blockTime < captureTime ? blockTime : captureTime) + age).toString();
  } catch { stateTimeConflict = true; }
  const operationExpiresAt = Math.min(record.operation.policy.expiresAt, record.operation.intent.expiresAt), encodedDeadline = prepared.action?.deadline ?? null;
  const checks = preflight.checks, failed = (id: string) => checks.some(c => c.id === id && c.result !== 'PASS');
  const freshness: FeedbackAssessment['freshness'] = stateTimeConflict || (record.quote?.acquiredAt ?? 0) > evaluatedAt || (record.prepared?.preparedAt ?? 0) > evaluatedAt ||
    ['chronology', 'preparationChronology', 'stateIntegrity', 'environment'].some(failed) ||
    checks.some(c => c.id === 'quoteFreshness' && c.result === 'UNKNOWN') ? 'CONFLICTED' :
    evaluatedAt > operationExpiresAt || failed('operationExpiry') || encodedDeadline !== null && BigInt(encodedDeadline) < BigInt(evaluatedAt) ? 'EXPIRED' :
    failed('quoteFreshness') || failed('stateFreshness') || [quoteFreshUntil, stateFreshUntil].some(t => t !== null && BigInt(evaluatedAt) > BigInt(t)) ? 'STALE' :
    !record.quote || !record.prepared || !record.preflightState || stateFreshUntil === null || failed('state') ? 'UNAVAILABLE' : 'CURRENT_AT_EVALUATION';
  const bounds = [String(operationExpiresAt), quoteFreshUntil, stateFreshUntil, encodedDeadline];
  const validThrough = bounds.every(x => x !== null) ? bounds.reduce<bigint>((a, x) => BigInt(x!) < a ? BigInt(x!) : a, BigInt(operationExpiresAt)).toString() : null;
  return {evaluatedAt, recordedEvaluatedAt: record.evaluatedAt, freshness, operationExpiresAt, quoteFreshUntil, stateFreshUntil, encodedDeadline, validThrough};
}

export async function operationFeedback(recordInput: unknown, options: OperationFeedbackOptions = {}): Promise<OperationFeedback> {
  const request = detach({record: recordInput, evaluatedAt: options.evaluatedAt ?? null, activeRecord: options.activeRecord ?? null});
  const record = await parseOutcomeRecord(request.record), reports = await evaluateRecord(record);
  const evaluatedAt = request.evaluatedAt === null ? record.evaluatedAt : timestamp(request.evaluatedAt);
  const preflight = evaluatedAt === record.evaluatedAt ? reports.preflight :
    await evaluatePreflight(record.operation, record.quote, record.prepared, {evaluatedAt, state: record.preflightState});
  let revisionStatus: FeedbackAssessment['revisionStatus'] = 'NOT_CHECKED';
  if (request.activeRecord !== null) {
    const active = await parseOutcomeRecord(request.activeRecord);
    if (active.operation.intent.operationId !== record.operation.intent.operationId) throw new TypeError('OUTCOME_FEEDBACK_ACTIVE_OPERATION_MISMATCH');
    revisionStatus = canonicalJson(artifactIdentity(active)) === canonicalJson(artifactIdentity(record)) ? 'ACTIVE' : 'SUPERSEDED';
  }
  const prepared = preparedAction(record), comparison = comparisonFor(record, reports, prepared), o = record.operation;
  const assessmentRef = (p: PreflightAssessment) => ref('aftercheck.feedback-assessment.v1', {preflight: p, stateDigest: record.preflightState?.digest ?? null});
  const references = {operationId: o.intent.operationId, intentRevision: o.intent.revision, policyId: o.policy.policyId, policyRevision: o.policy.revision,
    policyDigest: o.policyDigest, intentDigest: o.intentDigest, quoteDigest: record.quote?.digest ?? null, quoteRevision: record.quote?.revision ?? null,
    preparedDigest: record.prepared?.digest ?? null, preflightStateDigest: record.preflightState?.digest ?? null, evidenceDigest: record.executionEvidence?.digest ?? null,
    capturedAssessmentRef: await assessmentRef(reports.preflight), outcomeRef: await ref('aftercheck.feedback-outcome.v1', reports.outcome)};
  const evidenceRefs = (phase: 'PREFLIGHT' | 'OUTCOME') => unique([o.policyDigest, o.intentDigest, record.quote?.digest, record.prepared?.digest,
    phase === 'PREFLIGHT' ? record.preflightState?.digest : record.executionEvidence?.digest].filter((x): x is string => !!x));
  const checks: FeedbackCheck[] = (['PREFLIGHT', 'OUTCOME'] as const).flatMap(phase => (phase === 'PREFLIGHT' ? preflight : reports.outcome).checks.map(c => ({
    phase, checkId: c.id, result: c.result, reasonCode: reasonFor(c, phase, comparison), message: c.reason,
    required: c.required ?? null, observed: c.observed ?? null, evidenceRefs: evidenceRefs(phase)})));
  for (const [checkId, value, message] of [
    ['effectiveOutputProtection', comparison.protectionGap, 'Owner floor minus effective encoded floor, clamped at zero. This protection gap is not a realized loss.'],
    ['boundObservedOutput', comparison.observedShortfall, 'Owner floor minus coherent matched receipt output, clamped at zero. Mismatched or unavailable effects cannot establish this shortfall.']
  ] as const) checks.push({phase: 'COMPARISON', checkId, result: value.amountRaw === null ? 'UNKNOWN' : BigInt(value.amountRaw) > 0n ? 'VIOLATION' : 'PASS',
    reasonCode: value.reasonCode, message, required: o.policy.minOutputRaw,
    observed: checkId === 'effectiveOutputProtection' ? comparison.effectiveEncodedMinimum.amountRaw : comparison.observedOutput.amountRaw,
    evidenceRefs: [o.policyDigest, ...(value.evidenceRef ? [value.evidenceRef] : [])]});
  if (revisionStatus === 'SUPERSEDED') checks.push({phase: 'LIFECYCLE', checkId: 'activeRevision', result: 'UNKNOWN', reasonCode: 'ASSESSMENT_SUPERSEDED',
    message: 'A different validated active record exists for this operation. Historical reports are retained and cannot authorize a new handoff.', required: null, observed: null, evidenceRefs: []});
  const payload: Omit<OperationFeedback, 'digest'> = {schemaVersion: 'aftercheck.operation-feedback.v1', references, reports,
    assessment: {...assessmentTime(record, preflight, prepared), preflight, assessmentRef: await assessmentRef(preflight),
      timeBasis: request.evaluatedAt === null ? 'CAPTURED' : 'EXPLICIT', revisionStatus}, preparedAction: prepared, comparison, checks,
    preflightReasonCodes: unique(checks.filter(c => c.result !== 'PASS' && (c.phase === 'PREFLIGHT' || c.phase === 'LIFECYCLE' || c.checkId === 'effectiveOutputProtection')).map(c => c.reasonCode)),
    outcomeReasonCodes: unique(checks.filter(c => c.result !== 'PASS' && (c.phase === 'OUTCOME' || c.checkId === 'boundObservedOutput')).map(c => c.reasonCode)), executionAuthority: 'NONE'};
  return immutable({...payload, digest: await ref('aftercheck.operation-feedback.v1', payload)});
}
