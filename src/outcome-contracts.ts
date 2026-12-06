import {address, chainId, hash32, positiveAmount, rawAmount, requireRecord} from './values.ts';
import {canonicalJson, parseJson} from './json-codec.ts';
import {OUTCOME_PROFILE, OUTCOME_ROUTER_VERSION} from './outcome-router.ts';
import {validateGatewayQuote} from './gateway-preparation.ts';

export const OUTCOME_EVALUATOR = 'aftercheck-outcomes/1.0.0';
export const MAX_OUTCOME_BYTES = 8_000_000;
export type Provenance = 'SUPPLIED_RETROSPECTIVE' | 'RECORDED_PROSPECTIVELY_LOCAL';
export type DecisionOrigin = 'autonomous' | 'human_mediated' | 'deterministic_simulator';
export interface OutcomePolicy {
  schemaVersion: 'aftercheck.outcome-policy.v1'; policyId: string; revision: number;
  provenance: Provenance; chainId: number; account: string; recipient: string;
  tokenIn: string; tokenOut: string; maxInputRaw: string; minOutputRaw: string;
  profileId: typeof OUTCOME_PROFILE; router: string; quoteMaxAgeSeconds: number;
  createdAt: number; expiresAt: number; reserveFloorRaw?: string; maxGasCostWei?: string;
  approvalRequirement?: 'EXISTING_PERMIT2_ALLOWANCE';
}
export interface AgentIntent {
  schemaVersion: 'aftercheck.agent-intent.v1'; operationId: string; revision: number;
  agentId: string; decisionOrigin: DecisionOrigin; policyId: string; policyDigest: string;
  chainId: number; account: string; recipient: string; tokenIn: string; tokenOut: string;
  amountInRaw: string; createdAt: number; expiresAt: number; purpose?: string;
}
export interface Operation {
  schemaVersion: 'aftercheck.operation.v1'; policy: OutcomePolicy; policyDigest: string;
  intent: AgentIntent; intentDigest: string;
}
export interface QuoteEvidence {
  schemaVersion: 'aftercheck.quote-evidence.v1'; operationId: string; policyDigest: string;
  intentDigest: string; revision: number; acquiredAt: number;
  source: 'UNISWAP_TRADING_API' | 'LOCAL_EVM_SIMULATION' | 'SYNTHETIC_FIXTURE';
  routerVersion: typeof OUTCOME_ROUTER_VERSION; requestText: string; responseText: string;
  digest: string;
  approval?: {endpoint:'/check_approval';requestText:string;responseText:string;acquiredAt:number};
}
export interface ExecutionTransaction {
  chainId: number; from: string; to: string; value: string; data: string;
}
export interface PreparedExecution {
  schemaVersion: 'aftercheck.prepared-execution.v1'; operationId: string; policyDigest: string;
  intentDigest: string; quoteDigest: string; transaction: ExecutionTransaction; calldataDigest: string;
  profileId: typeof OUTCOME_PROFILE; routerVersion: typeof OUTCOME_ROUTER_VERSION;
  evaluatorVersion: typeof OUTCOME_EVALUATOR; preparedAt: number; digest: string;
  acquisition?: {endpoint:'/swap';requestText:string;responseText:string};
}
export interface ExecutionReference {
  schemaVersion: 'aftercheck.execution-reference.v1'; operationId: string; policyDigest: string;
  intentDigest: string; preparedDigest: string | null; chainId: number; transactionHash: string;
  registeredAt: number; replaces: string | null;
}
export interface Finding {id: string; result: 'PASS' | 'VIOLATION' | 'UNKNOWN'; reason: string; required?: string; observed?: string;}
export type AdvisoryDecision = 'ALLOW_ADVISORY' | 'DENY' | 'UNKNOWN' | 'UNSUPPORTED' | 'AWAITING_REQUIRED_INPUT';
export interface PreflightAssessment {
  schemaVersion: 'aftercheck.preflight.v1'; evaluatorVersion: typeof OUTCOME_EVALUATOR;
  operationId: string; policyDigest: string; intentDigest: string; quoteDigest: string | null;
  preparedDigest: string | null; evaluatedAt: number; decision: AdvisoryDecision;
  checks: Finding[]; executionAuthority: 'NONE'; limitations: string[];
}

export function exactFields(obj: Record<string, unknown>, required: string[], optional: string[] = []): void {
  if (required.some(key => !Object.hasOwn(obj, key)) || Object.keys(obj).some(key => !required.includes(key) && !optional.includes(key))) throw new TypeError('OUTCOME_INVALID_FIELDS');
}
export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(value)) throw new TypeError('OUTCOME_INVALID_IDENTIFIER');
  return value;
}
export function timestamp(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 253402300799) throw new TypeError('OUTCOME_INVALID_TIMESTAMP');
  return value as number;
}
function revision(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > 1_000_000) throw new TypeError('OUTCOME_INVALID_REVISION');
  return value as number;
}
export function dataHex(value: unknown, maxBytes = 65_536): string {
  if (typeof value !== 'string' || value.length > maxBytes * 2 + 2 || !/^0x(?:[a-fA-F0-9]{2})*$/.test(value)) throw new TypeError('OUTCOME_INVALID_HEX');
  return value.toLowerCase();
}
function participant(value: unknown): string {
  const result = address(value);
  if (BigInt(result) <= 2n) throw new TypeError('OUTCOME_INVALID_PARTICIPANT');
  return result;
}
export function detach<T>(value: T): T { return parseJson(canonicalJson(value)) as T; }
export function immutable<T>(value: T): T {
  const copy = detach(value);
  const freeze = (item: unknown): void => { if (item && typeof item === 'object') { for (const child of Object.values(item)) freeze(child); Object.freeze(item); } };
  freeze(copy); return copy;
}
export async function digestBytes(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('SECURE_CONTEXT_CRYPTO_REQUIRED');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return '0x' + Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
}
export async function outcomeDigest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  return digestBytes(bytes);
}
export function parseOutcomePolicy(value: unknown): OutcomePolicy {
  const p = requireRecord(value, 'outcome policy');
  exactFields(p, ['schemaVersion','policyId','revision','provenance','chainId','account','recipient','tokenIn','tokenOut','maxInputRaw','minOutputRaw','profileId','router','quoteMaxAgeSeconds','createdAt','expiresAt'], ['reserveFloorRaw','maxGasCostWei','approvalRequirement']);
  if (p.schemaVersion !== 'aftercheck.outcome-policy.v1' || p.profileId !== OUTCOME_PROFILE) throw new TypeError('OUTCOME_UNSUPPORTED_POLICY_SCHEMA');
  if (!['SUPPLIED_RETROSPECTIVE','RECORDED_PROSPECTIVELY_LOCAL'].includes(p.provenance as string)) throw new TypeError('OUTCOME_INVALID_PROVENANCE');
  const result: OutcomePolicy = {
    schemaVersion: 'aftercheck.outcome-policy.v1', policyId: identifier(p.policyId), revision: revision(p.revision), provenance: p.provenance as Provenance,
    chainId: chainId(p.chainId), account: participant(p.account), recipient: participant(p.recipient), tokenIn: participant(p.tokenIn), tokenOut: participant(p.tokenOut),
    maxInputRaw: positiveAmount(p.maxInputRaw).toString(), minOutputRaw: rawAmount(p.minOutputRaw).toString(), profileId: OUTCOME_PROFILE, router: participant(p.router),
    quoteMaxAgeSeconds: timestamp(p.quoteMaxAgeSeconds), createdAt: timestamp(p.createdAt), expiresAt: timestamp(p.expiresAt)
  };
  if (result.tokenIn === result.tokenOut || result.expiresAt <= result.createdAt || result.quoteMaxAgeSeconds < 1 || result.quoteMaxAgeSeconds > 3600) throw new TypeError('OUTCOME_INVALID_POLICY_CONSTRAINT');
  if (p.reserveFloorRaw !== undefined) result.reserveFloorRaw = rawAmount(p.reserveFloorRaw).toString();
  if (p.maxGasCostWei !== undefined) result.maxGasCostWei = rawAmount(p.maxGasCostWei).toString();
  if (p.approvalRequirement !== undefined) {
    if (p.approvalRequirement !== 'EXISTING_PERMIT2_ALLOWANCE') throw new TypeError('OUTCOME_UNSUPPORTED_APPROVAL_POLICY');
    result.approvalRequirement = p.approvalRequirement;
  }
  return result;
}
export function parseAgentIntent(value: unknown): AgentIntent {
  const p = requireRecord(value, 'agent intent');
  exactFields(p, ['schemaVersion','operationId','revision','agentId','decisionOrigin','policyId','policyDigest','chainId','account','recipient','tokenIn','tokenOut','amountInRaw','createdAt','expiresAt'], ['purpose']);
  if (p.schemaVersion !== 'aftercheck.agent-intent.v1' || !['autonomous','human_mediated','deterministic_simulator'].includes(p.decisionOrigin as string)) throw new TypeError('OUTCOME_UNSUPPORTED_INTENT_SCHEMA');
  const result: AgentIntent = {
    schemaVersion: 'aftercheck.agent-intent.v1', operationId: identifier(p.operationId), revision: revision(p.revision), agentId: identifier(p.agentId), decisionOrigin: p.decisionOrigin as DecisionOrigin,
    policyId: identifier(p.policyId), policyDigest: hash32(p.policyDigest), chainId: chainId(p.chainId), account: participant(p.account), recipient: participant(p.recipient), tokenIn: participant(p.tokenIn), tokenOut: participant(p.tokenOut),
    amountInRaw: positiveAmount(p.amountInRaw).toString(), createdAt: timestamp(p.createdAt), expiresAt: timestamp(p.expiresAt)
  };
  if (result.expiresAt <= result.createdAt || result.tokenIn === result.tokenOut) throw new TypeError('OUTCOME_INVALID_INTENT');
  if (p.purpose !== undefined) {
    if (typeof p.purpose !== 'string' || p.purpose.length > 1000 || /[\u0000-\u0008]/.test(p.purpose)) throw new TypeError('OUTCOME_INVALID_PURPOSE');
    result.purpose = p.purpose;
  }
  return result;
}

/** Local record only: labels and timestamps are not signatures or external witnesses. */
export async function createIntent(policyInput: unknown, proposalInput: unknown): Promise<Operation> {
  const policy = parseOutcomePolicy(detach(policyInput));
  const proposal = detach(requireRecord(proposalInput, 'proposal'));
  if (Object.hasOwn(proposal, 'policyId') || Object.hasOwn(proposal, 'policyDigest')) throw new TypeError('OUTCOME_POLICY_BINDING_IS_ASSIGNED');
  const policyDigest = await outcomeDigest(policy);
  const intent = parseAgentIntent({...proposal, policyId: policy.policyId, policyDigest});
  if (intent.createdAt < policy.createdAt) throw new TypeError('OUTCOME_INTENT_PRECEDES_POLICY');
  const intentDigest = await outcomeDigest(intent);
  return immutable({schemaVersion: 'aftercheck.operation.v1', policy, policyDigest, intent, intentDigest});
}
export async function parseOperation(value: unknown): Promise<Operation> {
  const p = requireRecord(detach(value), 'operation');
  exactFields(p, ['schemaVersion','policy','policyDigest','intent','intentDigest']);
  if (p.schemaVersion !== 'aftercheck.operation.v1') throw new TypeError('OUTCOME_UNSUPPORTED_OPERATION_SCHEMA');
  const policy = parseOutcomePolicy(p.policy), intent = parseAgentIntent(p.intent);
  const policyDigest = hash32(p.policyDigest), intentDigest = hash32(p.intentDigest);
  if (policyDigest !== await outcomeDigest(policy) || intentDigest !== await outcomeDigest(intent)) throw new TypeError('OUTCOME_OPERATION_DIGEST_MISMATCH');
  if (intent.policyId !== policy.policyId || intent.policyDigest !== policyDigest || intent.createdAt < policy.createdAt) throw new TypeError('OUTCOME_POLICY_BINDING_MISMATCH');
  return immutable({schemaVersion: 'aftercheck.operation.v1', policy, policyDigest, intent, intentDigest});
}
export function checkArtifactBinding(value: {operationId: string; policyDigest: string; intentDigest: string}, operation: Operation): void {
  if (value.operationId !== operation.intent.operationId || value.policyDigest !== operation.policyDigest || value.intentDigest !== operation.intentDigest) throw new TypeError('OUTCOME_ARTIFACT_BINDING_MISMATCH');
}
export async function recordQuote(operationInput: unknown, input: {revision: number; acquiredAt: number; source: QuoteEvidence['source']; requestText: string; responseText: string;approval?:QuoteEvidence['approval']}): Promise<QuoteEvidence> {
  const snapshot = detach(input);
  const operation = await parseOperation(operationInput);
  const quote = {schemaVersion: 'aftercheck.quote-evidence.v1' as const, operationId: operation.intent.operationId, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest,
    revision: snapshot.revision, acquiredAt: snapshot.acquiredAt, source: snapshot.source, routerVersion: OUTCOME_ROUTER_VERSION, requestText: snapshot.requestText, responseText: snapshot.responseText,...(snapshot.approval?{approval:snapshot.approval}:{})};
  return parseQuoteEvidence({...quote, digest: await outcomeDigest(quote)}, operation);
}
export async function parseQuoteEvidence(value: unknown, operation: Operation): Promise<QuoteEvidence> {
  const q = requireRecord(detach(value), 'quote');
  const bindingSnapshot=detach(operation);
  exactFields(q, ['schemaVersion','operationId','policyDigest','intentDigest','revision','acquiredAt','source','routerVersion','requestText','responseText','digest'],['approval']);
  if (q.schemaVersion !== 'aftercheck.quote-evidence.v1' || q.routerVersion !== OUTCOME_ROUTER_VERSION || !['UNISWAP_TRADING_API','LOCAL_EVM_SIMULATION','SYNTHETIC_FIXTURE'].includes(q.source as string)) throw new TypeError('OUTCOME_UNSUPPORTED_QUOTE_SCHEMA');
  identifier(q.operationId); hash32(q.policyDigest); hash32(q.intentDigest); revision(q.revision); timestamp(q.acquiredAt);
  for (const field of ['requestText','responseText']) if (typeof q[field] !== 'string' || new TextEncoder().encode(q[field] as string).length > 1_000_000) throw new TypeError('OUTCOME_QUOTE_SIZE_LIMIT');
  if(q.approval!==undefined){const a=requireRecord(q.approval,'approval evidence');exactFields(a,['endpoint','requestText','responseText','acquiredAt']);if(a.endpoint!=='/check_approval'||typeof a.requestText!=='string'||typeof a.responseText!=='string'||new TextEncoder().encode(a.requestText).length>1_000_000||new TextEncoder().encode(a.responseText).length>1_000_000)throw new TypeError('OUTCOME_INVALID_APPROVAL_EVIDENCE');if(timestamp(a.acquiredAt)<(q.acquiredAt as number))throw new TypeError('OUTCOME_APPROVAL_CHRONOLOGY');}
  if ((q.acquiredAt as number) < bindingSnapshot.intent.createdAt) throw new TypeError('OUTCOME_QUOTE_PRECEDES_INTENT');
  const {digest, ...payload} = q;
  if (hash32(digest) !== await outcomeDigest(payload)) throw new TypeError('OUTCOME_QUOTE_DIGEST_MISMATCH');
  const quote = q as unknown as QuoteEvidence;
  checkArtifactBinding(quote, bindingSnapshot);
  await validateGatewayQuote(quote, bindingSnapshot);
  return immutable(quote);
}
export function parseExecutionTransaction(value: unknown): ExecutionTransaction {
  const tx = requireRecord(value, 'prepared transaction');
  exactFields(tx, ['chainId','from','to','value','data']);
  return {chainId: chainId(tx.chainId), from: participant(tx.from), to: participant(tx.to), value: rawAmount(tx.value).toString(), data: dataHex(tx.data)};
}
/** Transaction fees, nonce and signature are intentionally outside financial-action identity. */
export async function prepareExecution(operationInput: unknown, quoteInput: unknown, transactionInput: unknown, preparedAt: number, acquisitionInput?: PreparedExecution['acquisition']): Promise<PreparedExecution> {
  const tx = parseExecutionTransaction(detach(transactionInput));
  const operationSnapshot = detach(operationInput), quoteSnapshot = detach(quoteInput);
  const acquisition=acquisitionInput===undefined?undefined:detach(acquisitionInput);
  if(acquisition!==undefined){exactFields(requireRecord(acquisition,'prepared acquisition'),['endpoint','requestText','responseText']);if(acquisition.endpoint!=='/swap'||typeof acquisition.requestText!=='string'||typeof acquisition.responseText!=='string'||new TextEncoder().encode(acquisition.requestText).length>1_000_000||new TextEncoder().encode(acquisition.responseText).length>1_000_000)throw new TypeError('OUTCOME_INVALID_PREPARED_ACQUISITION');}
  const operation = await parseOperation(operationSnapshot), quote = await parseQuoteEvidence(quoteSnapshot, operation);
  if (timestamp(preparedAt) < quote.acquiredAt) throw new TypeError('OUTCOME_PREPARATION_PRECEDES_QUOTE');
  const prepared: Omit<PreparedExecution, 'digest'> = {
    schemaVersion: 'aftercheck.prepared-execution.v1' as const, operationId: operation.intent.operationId, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest,
    quoteDigest: quote.digest, transaction: tx, calldataDigest: await digestBytes(Uint8Array.from(tx.data.slice(2).match(/../g) ?? [], h => parseInt(h, 16))),
    profileId: OUTCOME_PROFILE, routerVersion: OUTCOME_ROUTER_VERSION, evaluatorVersion: OUTCOME_EVALUATOR, preparedAt,...(acquisition?{acquisition}:{})
  };
  return immutable({...prepared, digest: await outcomeDigest(prepared)});
}
export async function parsePreparedExecution(value: unknown, operation: Operation, quote: QuoteEvidence): Promise<PreparedExecution> {
  const p = requireRecord(detach(value), 'prepared execution');
  exactFields(p, ['schemaVersion','operationId','policyDigest','intentDigest','quoteDigest','transaction','calldataDigest','profileId','routerVersion','evaluatorVersion','preparedAt','digest'],['acquisition']);
  if (p.schemaVersion !== 'aftercheck.prepared-execution.v1' || p.profileId !== OUTCOME_PROFILE || p.routerVersion !== OUTCOME_ROUTER_VERSION || p.evaluatorVersion !== OUTCOME_EVALUATOR) throw new TypeError('OUTCOME_UNSUPPORTED_PREPARED_SCHEMA');
  const reconstructed = await prepareExecution(operation, quote, p.transaction, timestamp(p.preparedAt),p.acquisition as PreparedExecution['acquisition']);
  if (canonicalJson(p) !== canonicalJson(reconstructed)) throw new TypeError('OUTCOME_PREPARED_DIGEST_MISMATCH');
  return reconstructed;
}

/** An append-only caller-owned history. This does not establish a shared reservation service. */
export async function registerExecution(operationInput: unknown, preparedInput: PreparedExecution | null, transactionHash: string, registeredAt: number, historyInput: ExecutionReference[] = [], replaces: string | null = null): Promise<ExecutionReference[]> {
  const history = detach(historyInput), prepared = preparedInput === null ? null : detach(preparedInput);
  const operation = await parseOperation(operationInput);
  if (history.length > 15) throw new TypeError('OUTCOME_REGISTRATION_LIMIT');
  if (prepared) {
    checkArtifactBinding(prepared, operation);
    const p=requireRecord(prepared,'prepared');
    exactFields(p,['schemaVersion','operationId','policyDigest','intentDigest','quoteDigest','transaction','calldataDigest','profileId','routerVersion','evaluatorVersion','preparedAt','digest'],['acquisition']);
    if(p.schemaVersion!=='aftercheck.prepared-execution.v1'||p.profileId!==OUTCOME_PROFILE||p.routerVersion!==OUTCOME_ROUTER_VERSION||p.evaluatorVersion!==OUTCOME_EVALUATOR)throw new TypeError('OUTCOME_UNSUPPORTED_PREPARED_SCHEMA');
    hash32(p.quoteDigest);timestamp(p.preparedAt);
    const tx=parseExecutionTransaction(p.transaction),{digest,...payload}=p;
    if(canonicalJson(tx)!==canonicalJson(p.transaction)||hash32(digest)!==await outcomeDigest(payload)||hash32(p.calldataDigest)!==await digestBytes(Uint8Array.from(tx.data.slice(2).match(/../g)??[],h=>parseInt(h,16))))throw new TypeError('OUTCOME_PREPARED_DIGEST_MISMATCH');
  }
  const target = hash32(transactionHash);
  const references = history.map(item => parseExecutionReference(item));
  const duplicate = references.find(item => item.chainId === operation.intent.chainId && item.transactionHash === target);
  if (duplicate) {
    if (duplicate.operationId !== operation.intent.operationId || duplicate.intentDigest !== operation.intentDigest || duplicate.preparedDigest !== (prepared?.digest ?? null)) throw new TypeError('OUTCOME_DUPLICATE_ASSOCIATION');
    return immutable(references);
  }
  const predecessor = replaces === null ? null : hash32(replaces);
  if (predecessor && !references.some(item => item.transactionHash === predecessor && item.intentDigest === operation.intentDigest)) throw new TypeError('OUTCOME_UNKNOWN_REPLACEMENT');
  const own = references.filter(item => item.intentDigest === operation.intentDigest);
  if (own.length > 0 && predecessor === null) throw new TypeError('OUTCOME_REPLACEMENT_REFERENCE_REQUIRED');
  if (own.length && own.at(-1)!.transactionHash !== predecessor) throw new TypeError('OUTCOME_REPLACEMENT_NOT_CURRENT');
  if (own.length && registeredAt < own.at(-1)!.registeredAt) throw new TypeError('OUTCOME_REGISTRATION_TIME_REVERSED');
  if (timestamp(registeredAt) < operation.intent.createdAt || (prepared && registeredAt < prepared.preparedAt)) throw new TypeError('OUTCOME_INVALID_REGISTRATION_TIME');
  references.push({schemaVersion: 'aftercheck.execution-reference.v1', operationId: operation.intent.operationId, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest,
    preparedDigest: prepared?.digest ?? null, chainId: operation.intent.chainId, transactionHash: target, registeredAt, replaces: predecessor});
  return immutable(references);
}
export function parseExecutionReference(value: unknown): ExecutionReference {
  const p = requireRecord(value, 'execution reference');
  exactFields(p, ['schemaVersion','operationId','policyDigest','intentDigest','preparedDigest','chainId','transactionHash','registeredAt','replaces']);
  if (p.schemaVersion !== 'aftercheck.execution-reference.v1') throw new TypeError('OUTCOME_UNSUPPORTED_REFERENCE_SCHEMA');
  return {schemaVersion: 'aftercheck.execution-reference.v1', operationId: identifier(p.operationId), policyDigest: hash32(p.policyDigest), intentDigest: hash32(p.intentDigest),
    preparedDigest: p.preparedDigest === null ? null : hash32(p.preparedDigest), chainId: chainId(p.chainId), transactionHash: hash32(p.transactionHash), registeredAt: timestamp(p.registeredAt), replaces: p.replaces === null ? null : hash32(p.replaces)};
}
