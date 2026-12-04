/** F3-facing normalization only: no capacity arithmetic, reservation, persistence
 * mutation, external execution or instruction to release a commitment. Kept out
 * of the browser comparison dependency graph. */
import {canonicalJson} from './json-codec.ts';
import {detach, immutable, outcomeDigest, timestamp} from './outcome-contracts.ts';
import {parseOutcomeRecord} from './outcome-package.ts';
import {operationFeedback, type OperationFeedback} from './outcome-feedback.ts';
import {
  parseOutcomeEnvironment, parseOperationJournal, projectOperationJournal, operationReferences, settlementFacingFacts,
  type OutcomeEnvironment, type OperationReferences, type AttemptProjection, type SettlementFacingFacts, type OperationEventKind
} from './outcome-lineage.ts';

export interface NormalizedExactInputAction {
  environmentId: string; chainId: number;
  operationId: string; intentRevision: number; intentDigest: string;
  policyRef: OperationReferences['policyRef'];
  account: string; accountKey: string; recipient: string;
  tokenIn: string; inputAssetKey: string; tokenOut: string; outputAssetKey: string;
  amountInRaw: string; effectiveEncodedMinimumRaw: string; maxExecutableDebitRaw: string;
  router: string; profileRef: string; quoteRef: string; preparedRef: string; deadline: string;
}
export interface OutcomeActionPorts {
  schemaVersion: 'aftercheck.outcome-action-ports.v1';
  status: 'ESTABLISHED' | 'UNAVAILABLE' | 'UNSUPPORTED';
  reasonCodes: string[];
  environment: OutcomeEnvironment | null;
  references: OperationReferences | null;
  action: NormalizedExactInputAction | null;
  feedback: OperationFeedback;
  /** Includes explicit environment/profile, exact state-bearing assessment and
   * journal context. Does not replace historical lineage assessment references. */
  assessmentRef: string | null;
  lifecycle: {
    source: 'JOURNAL' | 'RECORD_ONLY';
    journalHead: string | null;
    state: OperationEventKind | 'NOT_ESTABLISHED';
    activeReferences: OperationReferences | null;
    attempt: AttemptProjection | null;
    registeredTransactionHashes: string[];
    handoff: 'RECORDED' | 'NOT_RECORDED_IN_LOCAL_PROTOCOL' | 'NOT_ESTABLISHED';
    submissionUncertain: boolean | null;
    replacementAmbiguity: boolean;
    observationInvalidated: boolean | null;
    exposure: SettlementFacingFacts['exposure'] | 'NOT_ESTABLISHED';
  };
  /** Active journal facts remain distinct from a requested historical revision. */
  settlement: SettlementFacingFacts | null;
  admission: {status: 'READY_FOR_COORDINATOR_CHECKS' | 'BLOCKED' | 'UNAVAILABLE'; reasonCodes: string[]};
  balanceSnapshotIncorporation: 'NOT_ESTABLISHED';
  fundsReserved: false;
  releaseInstruction: 'NONE';
  executionAuthority: 'NONE';
  digest: string;
}
export interface OutcomeActionPortOptions {environment?: unknown; evaluatedAt?: number; journal?: unknown;}

export async function normalizedOutcomeAction(recordInput: unknown, options: OutcomeActionPortOptions = {}): Promise<OutcomeActionPorts> {
  const request = detach({record: recordInput, environment: options.environment ?? null, evaluatedAt: options.evaluatedAt ?? null, journal: options.journal ?? null});
  const record = await parseOutcomeRecord(request.record);
  const journal = request.journal === null ? null : await parseOperationJournal(request.journal);
  if (journal && journal.operationId !== record.operation.intent.operationId) throw new TypeError('OUTCOME_PORT_JOURNAL_OPERATION_MISMATCH');
  const explicitEnvironment = request.environment === null ? null : parseOutcomeEnvironment(request.environment);
  if (journal && explicitEnvironment && canonicalJson(journal.environment) !== canonicalJson(explicitEnvironment)) throw new TypeError('OUTCOME_PORT_ENVIRONMENT_CONFLICT');
  const environment = explicitEnvironment ?? journal?.environment ?? null;
  const projection = journal ? await projectOperationJournal(journal) : null;
  const feedback = await operationFeedback(record, {
    ...(request.evaluatedAt === null ? {} : {evaluatedAt: timestamp(request.evaluatedAt)}),
    ...(projection ? {activeRecord: projection.active.record} : {})
  });
  const references = environment ? await operationReferences({...record, evaluatedAt: feedback.assessment.evaluatedAt}, environment) : null;
  const settlement = journal ? await settlementFacingFacts(journal) : null;
  const a = feedback.preparedAction.action, effectiveMinimum = feedback.comparison.effectiveEncodedMinimum;
  const reasonCodes: string[] = [];
  let status: OutcomeActionPorts['status'] = 'ESTABLISHED';
  if (!references) {status = 'UNAVAILABLE'; reasonCodes.push('ENVIRONMENT_REQUIRED');}
  else if (references.debit.status !== 'ESTABLISHED') {status = references.debit.status; reasonCodes.push(references.debit.reasonCode);}
  if (!a || effectiveMinimum.amountRaw === null) {
    if (status === 'ESTABLISHED') status = !a && feedback.preparedAction.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'UNSUPPORTED';
    reasonCodes.push(!a ? feedback.preparedAction.reasonCode : effectiveMinimum.reasonCode);
  }
  const action: NormalizedExactInputAction | null = status === 'ESTABLISHED' && references && a ? {
    environmentId: references.environmentId, chainId: environment!.chainId,
    operationId: references.operationId, intentRevision: references.intentRevision, intentDigest: references.intentDigest, policyRef: references.policyRef,
    account: a.payer, accountKey: references.accountKey, recipient: a.recipient,
    tokenIn: a.tokenIn, inputAssetKey: references.inputAssetKey, tokenOut: a.tokenOut, outputAssetKey: references.outputAssetKey,
    amountInRaw: a.amountInRaw, effectiveEncodedMinimumRaw: effectiveMinimum.amountRaw!, maxExecutableDebitRaw: references.debit.maxExecutableDebitRaw!,
    router: record.prepared!.transaction.to, profileRef: references.profile.digest, quoteRef: record.quote!.digest, preparedRef: references.preparedRef!, deadline: a.deadline
  } : null;
  const knownLocalStart = journal?.events[0].kind === 'INTENT_RECORDED';
  const registrations = (projection?.active.record ?? record).registrations;
  const lifecycle: OutcomeActionPorts['lifecycle'] = {
    source: journal ? 'JOURNAL' : 'RECORD_ONLY', journalHead: journal?.head ?? null,
    state: projection?.state ?? 'NOT_ESTABLISHED', activeReferences: projection?.active.references ?? null,
    attempt: projection?.attempt ?? null, registeredTransactionHashes: registrations.map(r => r.transactionHash),
    handoff: projection?.attempt?.handoffRecorded ? 'RECORDED' : knownLocalStart ? 'NOT_RECORDED_IN_LOCAL_PROTOCOL' : 'NOT_ESTABLISHED',
    submissionUncertain: projection ? projection.attempt?.submissionUncertain ?? (knownLocalStart ? false : null) : null,
    replacementAmbiguity: projection?.attempt?.replacementAmbiguity ?? registrations.length > 1,
    observationInvalidated: projection?.observationInvalidated ?? null,
    exposure: settlement && (projection?.attempt || knownLocalStart) ? settlement.exposure : registrations.length ? 'UNRESOLVED' : 'NOT_ESTABLISHED'
  };
  const admissionReasons = [...reasonCodes];
  if (request.evaluatedAt === null) admissionReasons.push('CURRENT_EVALUATION_TIME_REQUIRED');
  if (!journal) admissionReasons.push('ATTEMPT_HISTORY_UNAVAILABLE');
  else if (!knownLocalStart && !projection?.attempt) admissionReasons.push('EARLIER_HANDOFF_NOT_ESTABLISHED');
  if (journal && feedback.assessment.evaluatedAt < journal.events.at(-1)!.recordedAt) admissionReasons.push('EVALUATION_PRECEDES_JOURNAL_HEAD');
  if (feedback.assessment.revisionStatus === 'SUPERSEDED') admissionReasons.push('ASSESSMENT_SUPERSEDED');
  if (projection?.observationInvalidated) admissionReasons.push('OBSERVATION_INVALIDATED');
  if (lifecycle.replacementAmbiguity) admissionReasons.push('REPLACEMENT_AMBIGUITY');
  if (projection?.attempt || registrations.length || record.executionEvidence) admissionReasons.push('EXISTING_EXECUTION_ATTEMPT');
  if (lifecycle.submissionUncertain) admissionReasons.push('SUBMISSION_UNCERTAIN');
  if (feedback.assessment.preflight.decision !== 'ALLOW_ADVISORY') admissionReasons.push(...feedback.preflightReasonCodes, 'PREFLIGHT_NOT_ALLOW_ADVISORY');
  if (feedback.assessment.freshness !== 'CURRENT_AT_EVALUATION') admissionReasons.push('ASSESSMENT_NOT_CURRENT');
  const blocked = feedback.assessment.preflight.decision === 'DENY' || feedback.assessment.revisionStatus === 'SUPERSEDED' ||
    !!projection?.observationInvalidated || !!projection?.attempt || registrations.length > 0 || record.executionEvidence !== null;
  const admission: OutcomeActionPorts['admission'] = {
    status: admissionReasons.length === 0 ? 'READY_FOR_COORDINATOR_CHECKS' : blocked ? 'BLOCKED' : 'UNAVAILABLE',
    reasonCodes: [...new Set(admissionReasons)]
  };
  const assessmentRef = references ? await outcomeDigest({domain: 'aftercheck.action-assessment.v1', value: {
    environmentId: references.environmentId, profileDigest: references.profile.digest, assessmentRef: feedback.assessment.assessmentRef,
    feedbackDigest: feedback.digest,
    journalHead: journal?.head ?? null, revisionStatus: feedback.assessment.revisionStatus, observationInvalidated: lifecycle.observationInvalidated
  }}) : null;
  const payload: Omit<OutcomeActionPorts, 'digest'> = {schemaVersion: 'aftercheck.outcome-action-ports.v1', status,
    reasonCodes, environment, references, action, feedback, assessmentRef, lifecycle, settlement, admission,
    balanceSnapshotIncorporation: 'NOT_ESTABLISHED', fundsReserved: false, releaseInstruction: 'NONE', executionAuthority: 'NONE'};
  return immutable({...payload, digest: await outcomeDigest({domain: 'aftercheck.outcome-action-ports.v1', value: payload})});
}
