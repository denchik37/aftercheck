/** Finite F2 acquisition. The shared F1 adapter owns request and financial semantics. */
import {open, mkdir, unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createConformanceBaseline, conformanceDigest} from './conformance-baseline.ts';
import {observeOutcome} from './conformance-observation.ts';
import {CONFORMANCE_API_ORIGIN, type ConformanceBaseline, type ConformanceObservation, type RemoteDiagnostic} from './conformance-contracts.ts';
import {createTradingClient, buildQuoteRequest, TRADING_ROUTER_VERSION, type TradingAttempt} from './outcome-trading-api.ts';
import {parseOperation, recordQuote, prepareExecution, outcomeDigest, exactFields, identifier, timestamp, detach, immutable, type Operation, type QuoteEvidence} from './outcome-contracts.ts';
import {inspectQuote} from './outcome-quote.ts';
import {parseApiJson, MAX_API_JSON_BYTES} from './outcome-api-json.ts';
import {parseOutcomeRecord, type OutcomeRecord} from './outcome-package.ts';
import {QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';
import {collectPreflightState} from './outcome-preflight-state.ts';
import {RequestBudget, type RequestGrant} from './outcome-request-budget.ts';
import {RpcClient} from './rpc.ts';
import {requireRecord, hash32} from './values.ts';
import {canonicalJson} from './json-codec.ts';
import {readConformanceJson} from './conformance-io.ts';

export const CONFORMANCE_RPC_ENDPOINT = 'https://ethereum-sepolia-rpc.publicnode.com';
export type ProbePreparationMode = 'QUOTE_ONLY' | 'SIMULATED' | 'UNSIGNED_INSPECTION';
export interface ConformanceProbeTemplate {
  operation: unknown;
  preparationMode?: ProbePreparationMode;
  checkApproval?: boolean;
  slippageBps?: number;
}
export interface ConformanceProbeLimits {
  maxApiRequests?: number;
  maxRpcRequests?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
}
export interface ResolvedProbeTemplate {
  preparationMode: ProbePreparationMode; checkApproval: boolean; slippageBps: number;
}
export interface ResolvedProbeLimits {
  maxApiRequests: number; maxRpcRequests: number; timeoutMs: number; maxResponseBytes: number;
}
export interface ConformanceProbeGrant {
  schemaVersion: 'aftercheck.conformance-grant.v1';
  purpose: 'AFTERCHECK_F2_CONFORMANCE'; authorizationId: string;
  authorizedAt: number; expiresAt: number; profileRevision: string; operationDigest: string;
  template: ResolvedProbeTemplate; limits: ResolvedProbeLimits;
  budget: Pick<RequestGrant, 'ceiling' | 'previouslyConsumed' | 'allocated'>;
}
export interface ConformanceProbeContext {
  apiKey: string; grant: unknown; ledgerPath: string;
  /** Injection is for isolated tests. It must be explicitly classified as synthetic. */
  fetchImpl?: typeof fetch;
  now?: () => number;
  observationId?: string;
  maxAgeSeconds?: number;
  provenance?: 'FRESH_TRADING_API' | 'SYNTHETIC_FIXTURE';
}
type BudgetSnapshot = Awaited<ReturnType<RequestBudget['snapshot']>>;
export interface ConformanceAcquisitionLog {
  schemaVersion: 'aftercheck.conformance-acquisition.v1';
  profileRevision: string; grantDigest: string; templateDigest: string;
  startedAt: number; finishedAt: number;
  template: ResolvedProbeTemplate; limits: ResolvedProbeLimits;
  tradingAttempts: TradingAttempt[]; remoteDiagnostics: RemoteDiagnostic[]; errors: string[];
  requestBudget: BudgetSnapshot;
  errorBodyHandling: 'ONLY_ALLOWLISTED_ERROR_CODE_RETAINED';
}
export interface ConformanceProbeResult {
  baseline: ConformanceBaseline; observation: ConformanceObservation; acquisitionLog: ConformanceAcquisitionLog;
}

const safeError = (error: unknown, fallback: string): string => error instanceof Error && /^[A-Z_]{1,80}$/.test(error.message) ? error.message : fallback;
function bounded(value: unknown, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) throw new TypeError('CONFORMANCE_INVALID_PROBE_LIMIT');
  return value as number;
}
export function resolveConformanceProbeTemplate(value: Omit<ConformanceProbeTemplate, 'operation'>): ResolvedProbeTemplate {
  const p = requireRecord(detach(value), 'probe template');
  exactFields(p, [], ['preparationMode', 'checkApproval', 'slippageBps']);
  const preparationMode = p.preparationMode ?? 'SIMULATED';
  if (!['QUOTE_ONLY', 'SIMULATED', 'UNSIGNED_INSPECTION'].includes(preparationMode as string)) throw new TypeError('CONFORMANCE_INVALID_PREPARATION_MODE');
  const checkApproval = p.checkApproval ?? false;
  if (typeof checkApproval !== 'boolean') throw new TypeError('CONFORMANCE_INVALID_APPROVAL_OPTION');
  return immutable({preparationMode: preparationMode as ProbePreparationMode, checkApproval, slippageBps: bounded(p.slippageBps ?? 50, 0, 10_000)});
}
export function resolveConformanceProbeLimits(value: ConformanceProbeLimits, template: ResolvedProbeTemplate): ResolvedProbeLimits {
  const p = requireRecord(detach(value), 'probe limits');
  exactFields(p, [], ['maxApiRequests', 'maxRpcRequests', 'timeoutMs', 'maxResponseBytes']);
  const required = 1 + Number(template.checkApproval) + Number(template.preparationMode !== 'QUOTE_ONLY');
  const maxApiRequests = bounded(p.maxApiRequests ?? required, 1, 3);
  if (maxApiRequests < required) throw new TypeError('CONFORMANCE_PROBE_ALLOCATION_TOO_SMALL');
  const maxRpcRequests = bounded(p.maxRpcRequests ?? 0, 0, 25);
  // The reviewed public F1 state capture requires all 25 requests. Partial
  // captures are retained on real failures, but are never deliberately funded
  // by a smaller allocation and then mislabeled as complete.
  if (maxRpcRequests !== 0 && maxRpcRequests !== 25) throw new TypeError('CONFORMANCE_RPC_ALLOCATION_MUST_BE_COMPLETE');
  return immutable({maxApiRequests, maxRpcRequests, timeoutMs: bounded(p.timeoutMs ?? 10_000, 1, 15_000), maxResponseBytes: bounded(p.maxResponseBytes ?? MAX_API_JSON_BYTES, 1, MAX_API_JSON_BYTES)});
}

/** Local operator grant, not a signature or wallet permission. Never accepts a bare F1 grant. */
export function parseConformanceProbeGrant(input: unknown): ConformanceProbeGrant {
  const p = requireRecord(detach(input), 'conformance grant');
  exactFields(p, ['schemaVersion', 'purpose', 'authorizationId', 'authorizedAt', 'expiresAt', 'profileRevision', 'operationDigest', 'template', 'limits', 'budget']);
  if (p.schemaVersion !== 'aftercheck.conformance-grant.v1' || p.purpose !== 'AFTERCHECK_F2_CONFORMANCE') throw new TypeError('CONFORMANCE_EXPLICIT_GRANT_REQUIRED');
  identifier(p.authorizationId); identifier(p.profileRevision); hash32(p.operationDigest);
  const authorizedAt = timestamp(p.authorizedAt), expiresAt = timestamp(p.expiresAt);
  if (expiresAt <= authorizedAt || expiresAt - authorizedAt > 86_400) throw new TypeError('CONFORMANCE_INVALID_GRANT_WINDOW');
  const template = resolveConformanceProbeTemplate(requireRecord(p.template, 'grant template'));
  const limits = resolveConformanceProbeLimits(requireRecord(p.limits, 'grant limits'), template);
  if (canonicalJson(template) !== canonicalJson(p.template) || canonicalJson(limits) !== canonicalJson(p.limits)) throw new TypeError('CONFORMANCE_GRANT_DEFAULTS_FORBIDDEN');
  const budget = requireRecord(p.budget, 'grant budget');
  exactFields(budget, ['ceiling', 'previouslyConsumed', 'allocated']);
  for (const group of ['ceiling', 'previouslyConsumed', 'allocated'] as const) {
    const values = requireRecord(budget[group], 'grant resource group');
    exactFields(values, ['TRADING_API', 'PUBLIC_RPC']);
    bounded(values.TRADING_API, 0, 25); bounded(values.PUBLIC_RPC, 0, 250);
  }
  const b = budget as unknown as ConformanceProbeGrant['budget'];
  if (b.allocated.TRADING_API !== limits.maxApiRequests || b.allocated.PUBLIC_RPC !== limits.maxRpcRequests ||
      b.previouslyConsumed.TRADING_API + b.allocated.TRADING_API > b.ceiling.TRADING_API ||
      b.previouslyConsumed.PUBLIC_RPC + b.allocated.PUBLIC_RPC > b.ceiling.PUBLIC_RPC) throw new TypeError('CONFORMANCE_GRANT_BUDGET_CONFLICT');
  return immutable({...p, template, limits} as unknown as ConformanceProbeGrant);
}

export async function conformanceGrantFromEnvironment(env: NodeJS.ProcessEnv = process.env): Promise<{grant: ConformanceProbeGrant; ledgerPath: string}> {
  const path = env.AFTERCHECK_CONFORMANCE_GRANT_FILE, ledgerPath = env.AFTERCHECK_CONFORMANCE_LEDGER_FILE;
  if (!path) throw new TypeError('AFTERCHECK_CONFORMANCE_GRANT_FILE_REQUIRED');
  if (!ledgerPath) throw new TypeError('AFTERCHECK_CONFORMANCE_LEDGER_FILE_REQUIRED');
  return {grant: parseConformanceProbeGrant(await readConformanceJson(path, 16_384)), ledgerPath};
}

/** Documented errorCode only. Details, request IDs and unknown body fields are discarded. */
const REMOTE_CODES = new Set([
  'NoRouteFoundError', 'UnsupportedChainError', 'UnsupportedTokenError', 'UpstreamTimeoutError',
  'QuoteAmountTooLowError', 'UniswapXNotSupportedOnChainError', 'ResourceNotFound'
]);
async function failureCode(response: Response, signal: AbortSignal | undefined): Promise<string | null> {
  if (!response.body || (response.headers.get('content-type') && !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')!))) return null;
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let bytes = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => reject(new Error('CONFORMANCE_ERROR_PROJECTION_ABORTED'));
    if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, {once: true});
    timer = setTimeout(abort, 1000);
  });
  try {
    const read = async (): Promise<string | null> => {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > 16_384) return null;
        chunks.push(part.value);
      }
      const buffer = new Uint8Array(bytes); let offset = 0;
      for (const part of chunks) { buffer.set(part, offset); offset += part.byteLength; }
      const body = requireRecord(parseApiJson(new TextDecoder('utf-8', {fatal: true}).decode(buffer), 16_384), 'error code');
      return typeof body.errorCode === 'string' && REMOTE_CODES.has(body.errorCode) ? body.errorCode : null;
    };
    return await Promise.race([read(), aborted]);
  } catch { return null; }
  finally {
    if (timer !== undefined) clearTimeout(timer);
    if (abort) signal?.removeEventListener('abort', abort);
    void reader.cancel().catch(() => {});
  }
}

function templateSnapshot(input: ConformanceProbeTemplate): {operationInput: unknown; template: ResolvedProbeTemplate} {
  const p = requireRecord(detach(input), 'probe request');
  exactFields(p, ['operation'], ['preparationMode', 'checkApproval', 'slippageBps']);
  const {operation, ...options} = p;
  return {operationInput: operation, template: resolveConformanceProbeTemplate(options)};
}
async function emptyRecord(operation: Operation, evaluatedAt: number): Promise<OutcomeRecord> {
  return parseOutcomeRecord({operation, quote: null, prepared: null, preflightState: null, evaluatedAt, registrations: [], executionEvidence: null});
}

/**
 * One explicit read-only probe, no retries. A successful old probe or imported
 * package cannot supply this grant, change endpoints or increase resource caps.
 */
export async function probeConformance(profileRevision: string, requestTemplate: ConformanceProbeTemplate, requestedLimits: ConformanceProbeLimits, context: ConformanceProbeContext): Promise<ConformanceProbeResult> {
  const {operationInput, template} = templateSnapshot(requestTemplate);
  const operation = await parseOperation(operationInput), baseline = await createConformanceBaseline(profileRevision);
  const limits = resolveConformanceProbeLimits(requestedLimits, template), grant = parseConformanceProbeGrant(context.grant);
  const clock = context.now ?? (() => Math.floor(Date.now() / 1000));
  const startedAt = timestamp(clock());
  const provenance = context.provenance ?? 'FRESH_TRADING_API';
  if (!['FRESH_TRADING_API', 'SYNTHETIC_FIXTURE'].includes(provenance)) throw new TypeError('CONFORMANCE_INVALID_PROVENANCE');
  if (context.fetchImpl && provenance !== 'SYNTHETIC_FIXTURE') throw new TypeError('CONFORMANCE_INJECTED_TRANSPORT_MUST_BE_SYNTHETIC');
  if (baseline.deployment.environment !== 'PUBLIC_TESTNET' || operation.intent.chainId !== baseline.deployment.chainId ||
      operation.policy.router !== baseline.deployment.router || operation.intent.tokenIn !== baseline.deployment.tokenIn ||
      operation.intent.tokenOut !== baseline.deployment.tokenOut) throw new TypeError('CONFORMANCE_PROBE_SCOPE_MISMATCH');
  if (startedAt < operation.intent.createdAt || startedAt < operation.policy.createdAt || startedAt > Math.min(operation.intent.expiresAt, operation.policy.expiresAt)) throw new TypeError('CONFORMANCE_PROBE_OPERATION_NOT_CURRENT');
  if (startedAt < grant.authorizedAt || startedAt > grant.expiresAt) throw new TypeError('CONFORMANCE_GRANT_NOT_CURRENT');
  if (grant.profileRevision !== profileRevision || grant.operationDigest !== await outcomeDigest(operation) ||
      canonicalJson(grant.template) !== canonicalJson(template) || canonicalJson(grant.limits) !== canonicalJson(limits)) throw new TypeError('CONFORMANCE_GRANT_BINDING_MISMATCH');
  const grantDigest = await conformanceDigest('probe-grant', grant);
  const templateDigest = await conformanceDigest('probe-template', {profileRevision, operation, template, limits});
  const budget = new RequestBudget(context.ledgerPath, {assignment: 'aftercheck-f2-conformance-v1', grant: `f2-${grantDigest.slice(2)}`, ...grant.budget});
  await mkdir(dirname(budget.path), {recursive: true});
  let runLock;
  try { runLock = await open(budget.path + '.probe-lock', 'wx', 0o600); }
  catch { throw new TypeError('CONFORMANCE_GRANT_BUSY'); }
  try {
  const before = await budget.snapshot();
  if (before.attempts.length !== 0) throw new TypeError('CONFORMANCE_GRANT_ALREADY_USED');
  const underlying = context.fetchImpl ?? fetch;
  const dispatchErrors = new Set<string>();
  let dispatchStopCode: string | null = null, acquisitionClosed = false;
  const authorizeDispatch = (signal?: AbortSignal): void => {
    let code = dispatchStopCode;
    if (acquisitionClosed || signal?.aborted) code = 'CONFORMANCE_TRANSPORT_ABORTED';
    const at = timestamp(clock());
    if (at < grant.authorizedAt || at > grant.expiresAt) code = 'CONFORMANCE_GRANT_NOT_CURRENT';
    else if (at < operation.intent.createdAt || at < operation.policy.createdAt || at > Math.min(operation.intent.expiresAt, operation.policy.expiresAt)) code = 'CONFORMANCE_PROBE_OPERATION_NOT_CURRENT';
    if (code !== null) {
      dispatchErrors.add(code);
      if (code !== 'CONFORMANCE_TRANSPORT_ABORTED') dispatchStopCode = code;
      throw new TypeError(code);
    }
  };
  // Check before reserving quota and again after the asynchronous reservation,
  // immediately before actual transport. A grant cannot expire in that gap and
  // still cause a new dispatch; already reserved attempts stay accounted for.
  const authorized = (fetcher: typeof fetch): typeof fetch => async (input, init) => {
    authorizeDispatch(init?.signal ?? undefined);
    return fetcher(input, init);
  };
  const remoteDiagnostics: RemoteDiagnostic[] = [];
  let actualAttempt = 0;
  const transport: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const endpoint = new URL(url).pathname.slice(3);
    const attempt = ++actualAttempt;
    const headers = new Headers(init?.headers);
    if (headers.get('x-universal-router-version') !== TRADING_ROUTER_VERSION) throw new TypeError('CONFORMANCE_REQUEST_VERSION_CONFLICT');
    authorizeDispatch(init?.signal ?? undefined);
    const response = await underlying(input, init);
    if (!response.ok) {
      const code = await failureCode(response, init?.signal ?? undefined);
      if (code !== null) remoteDiagnostics.push({attempt, endpoint: endpoint as RemoteDiagnostic['endpoint'], httpStatus: response.status, code: code as RemoteDiagnostic['code']});
    }
    return response;
  };
  // TradingClient may finish on its timeout before an aborted transport has
  // completed its durable accounting. Track that bookkeeping separately; a
  // transport which ignores abort stays consumed as RESERVED.
  const pending = new Set<Promise<unknown>>();
  const track = (fetcher: typeof fetch): typeof fetch => (input, init) => {
    const request = fetcher(input, init);
    pending.add(request);
    void request.then(() => pending.delete(request), () => pending.delete(request));
    return request;
  };
  const client = createTradingClient({apiKey: context.apiKey, maxRequests: limits.maxApiRequests, timeoutMs: limits.timeoutMs, maxResponseBytes: limits.maxResponseBytes,
    fetchImpl: authorized(track(budget.fetch('TRADING_API', transport))), agentInfo: {decision_origin: 'human_mediated', integration_name: 'Aftercheck', version: 'conformance-1.0.0'}});
  let record = await emptyRecord(operation, startedAt);
  const errors: string[] = [];
  try {
    const i = operation.intent;
    const acquired = await client.quote(buildQuoteRequest({chainId: i.chainId, account: i.account, recipient: i.recipient, tokenIn: i.tokenIn, tokenOut: i.tokenOut,
      amountIn: i.amountInRaw, slippageBps: template.slippageBps, generatePermitAsTransaction: template.preparationMode === 'UNSIGNED_INSPECTION'}));
    let approval: QuoteEvidence['approval'];
    if (template.checkApproval) {
      try {
        const observed = await client.checkApproval({walletAddress: i.account, token: i.tokenIn, amount: i.amountInRaw, chainId: i.chainId});
        approval = {endpoint: '/check_approval', requestText: observed.requestText, responseText: observed.responseText, acquiredAt: observed.receivedAt};
      } catch (error) { errors.push(safeError(error, 'TRADING_APPROVAL_UNAVAILABLE')); }
    }
    const quote = await recordQuote(operation, {revision: 1, acquiredAt: acquired.receivedAt, source: 'UNISWAP_TRADING_API', requestText: acquired.requestText, responseText: acquired.responseText, ...(approval ? {approval} : {})});
    record = {...record, quote};
    const view = inspectQuote(quote);
    if (template.preparationMode !== 'QUOTE_ONLY' && view.supported && (!view.approvalPrerequisite || template.preparationMode === 'UNSIGNED_INSPECTION')) {
      try {
        const body = requireRecord(parseApiJson(acquired.responseText), 'quote response');
        const current = timestamp(clock());
        const deadline = Math.min(i.expiresAt, operation.policy.expiresAt, current + 1800) - 5;
        if (deadline <= current) throw new TypeError('OUTCOME_OPERATION_TOO_CLOSE_TO_EXPIRY');
        // Same F1 preparation contract: a requested deadline never substitutes
        // for decoding the actual returned deadline; no calldata is rewritten.
        const swap = await client.swap({quote: body.quote, deadline, simulateTransaction: template.preparationMode === 'SIMULATED', refreshGasPrice: false, swapSource: 'WALLET'});
        const response = requireRecord(parseApiJson(swap.responseText), 'swap response'), tx = requireRecord(response.swap, 'prepared swap');
        const value = typeof tx.value === 'string' && /^0x[0-9a-fA-F]+$/.test(tx.value) ? BigInt(tx.value).toString() : tx.value;
        record = {...record, prepared: await prepareExecution(operation, quote, {chainId: tx.chainId, from: tx.from, to: tx.to, data: tx.data, value}, timestamp(clock()),
          {endpoint: '/swap', requestText: swap.requestText, responseText: swap.responseText})};
      } catch (error) { errors.push(safeError(error, 'TRADING_PREPARATION_UNAVAILABLE')); }
    }
    const deployment = QUALIFIED_OUTCOME_DEPLOYMENTS.find(d => d.environment === 'PUBLIC_TESTNET' && d.chainId === i.chainId && d.router === operation.policy.router && view.supported &&
      d.pool === view.pool && d.fee === view.fee && d.tokenIn === view.tokenIn && d.tokenOut === view.tokenOut);
    if (view.supported && !deployment) errors.push('OUTCOME_ROUTE_PROFILE_UNQUALIFIED');
    if (limits.maxRpcRequests !== 0 && view.supported && deployment) {
      try {
        let rpcStopped = false;
        const rpcDeadline = performance.now() + Math.min(90_000, limits.maxRpcRequests * limits.timeoutMs);
        const rpcTransport: typeof fetch = async (input, init) => {
          if (rpcStopped) throw new TypeError('CONFORMANCE_RPC_STOPPED');
          authorizeDispatch(init?.signal ?? undefined);
          return underlying(input, init);
        };
        const client = new RpcClient(CONFORMANCE_RPC_ENDPOINT, {fetchImpl: authorized(track(budget.fetch('PUBLIC_RPC', rpcTransport))), timeoutMs: limits.timeoutMs, maxResponseBytes: Math.min(limits.maxResponseBytes, 2_000_000)});
        const rpc = {async call(method: string, params: unknown[]): Promise<unknown> {
          if (rpcStopped) throw new TypeError('CONFORMANCE_RPC_STOPPED');
          authorizeDispatch();
          const remaining = Math.min(limits.timeoutMs, rpcDeadline - performance.now());
          if (remaining <= 0) { rpcStopped = true; throw new TypeError('CONFORMANCE_RPC_TIMEOUT'); }
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            // F1's reader can await an uncooperative fetch, body or cancellation.
            // This outer wall-time boundary does not depend on transport abort.
            return await Promise.race([client.call(method, params), new Promise<never>((_, reject) => {
              timer = setTimeout(() => { rpcStopped = true; reject(new TypeError('CONFORMANCE_RPC_TIMEOUT')); }, remaining);
            })]);
          } finally { if (timer !== undefined) clearTimeout(timer); }
        }};
        record = {...record, preflightState: await collectPreflightState(rpc, operation, deployment, clock)};
      } catch (error) { errors.push(safeError(error, 'PREFLIGHT_COLLECTION_UNAVAILABLE')); }
    }
  } catch (error) {
    errors.push(safeError(error, 'CONFORMANCE_ACQUISITION_FAILED'));
    // Nothing from an earlier successful acquisition can be recycled as the
    // result of this new failed probe. This probe starts with an empty record.
  }
  if (pending.size) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([Promise.allSettled([...pending]), new Promise(resolve => { timer = setTimeout(resolve, Math.min(limits.timeoutMs, 1000)); })]); }
    finally { if (timer !== undefined) clearTimeout(timer); }
  }
  acquisitionClosed = true;
  errors.push(...dispatchErrors);
  const finishedAt = timestamp(clock());
  record = await parseOutcomeRecord({...record, evaluatedAt: finishedAt});
  const attempts = [...client.attempts];
  // A timeout may win before TradingClient observed an HTTP status. Keep only
  // projections actually linked to its retained failed response; never invent
  // status provenance from a late completion.
  const observedRemoteDiagnostics = remoteDiagnostics.filter(d => {
    const attempt = attempts[d.attempt - 1];
    return attempt?.status === 'FAILED' && attempt.endpoint === d.endpoint && attempt.httpStatus === d.httpStatus;
  });
  const observation = await observeOutcome(record, {id: context.observationId ?? grant.authorizationId, provenance,
    evaluatedAt: finishedAt, maxAgeSeconds: context.maxAgeSeconds ?? operation.policy.quoteMaxAgeSeconds,
    attempts, errors, remoteDiagnostics: observedRemoteDiagnostics, apiContext: {origin: CONFORMANCE_API_ORIGIN, requestedRouterVersion: TRADING_ROUTER_VERSION, provenance: 'TRANSPORT_CAPTURE'}});
  const acquisitionLog: ConformanceAcquisitionLog = {
    schemaVersion: 'aftercheck.conformance-acquisition.v1', profileRevision, grantDigest, templateDigest, startedAt, finishedAt,
    template, limits, tradingAttempts: attempts, remoteDiagnostics: observedRemoteDiagnostics, errors, requestBudget: await budget.snapshot(), errorBodyHandling: 'ONLY_ALLOWLISTED_ERROR_CODE_RETAINED'
  };
  return immutable({baseline, observation, acquisitionLog});
  } finally { await runLock.close(); await unlink(budget.path + '.probe-lock'); }
}

export const probe = probeConformance;
