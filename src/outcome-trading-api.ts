import {MAX_API_JSON_BYTES, parseApiJson} from './outcome-api-json.ts';

export const TRADING_API_ORIGIN = 'https://trade-api.gateway.uniswap.org/v1';
export const TRADING_ROUTER_VERSION = '2.1.2';
export type TradingEndpoint = '/quote' | '/check_approval' | '/swap';
export type AgentAttribution = {decision_origin: 'autonomous' | 'human_mediated'; integration_name?: string; version?: string};
export type TradingAttempt = Readonly<{
  attempt: number; endpoint: TradingEndpoint; startedAt: number; finishedAt: number;
  status: 'SUCCEEDED' | 'FAILED'; httpStatus?: number; error?: string;
}>;
export type TradingResponse = Readonly<{
  endpoint: TradingEndpoint; requestText: string; responseText: string;
  /** Integer Unix seconds. This is a local acquisition timestamp, not an external witness. */
  receivedAt: number; attempts: readonly TradingAttempt[];
}>;
export type TradingClientOptions = {
  apiKey: string; fetchImpl?: typeof fetch; timeoutMs?: number;
  maxResponseBytes?: number; maxRequests?: number; agentInfo?: AgentAttribution;
};
export class TradingApiError extends Error {
  readonly code: string;
  readonly httpStatus?: number;
  constructor(code: string, httpStatus?: number) {
    super(code); this.name = 'TradingApiError'; this.code = code; this.httpStatus = httpStatus;
  }
}
function fail(code: string): never { throw new TradingApiError(code); }
const uint256Max = (1n << 256n) - 1n;
const addressPattern = /^0x[0-9a-fA-F]{40}$/;
const secretKeys = /^(?:signatures?|private.?key|secret|api.?key|authorization|access.?token|x-api-key|mnemonic|seed.?phrase|client.?secret|rpc.?url)$/i;
const now = () => Math.floor(Date.now() / 1000);

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('TRADING_API_INVALID_REQUEST');
  return value as Record<string, unknown>;
}
function address(value: unknown): string {
  if (typeof value !== 'string' || !addressPattern.test(value) || /^0x0{40}$/i.test(value)) fail('TRADING_API_INVALID_REQUEST');
  return value.toLowerCase();
}
function chain(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) fail('TRADING_API_INVALID_REQUEST');
  return value;
}
function amount(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,77}$/.test(value) || BigInt(value) > uint256Max) fail('TRADING_API_INVALID_REQUEST');
  return value;
}
function exactKeys(value: Record<string, unknown>, allowed: readonly string[], required: readonly string[]): void {
  if (Object.keys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) fail('TRADING_API_INVALID_REQUEST');
}

/** Construct the documented numeric slippage field from integer basis points; no token arithmetic uses Number. */
export function buildQuoteRequest(input: {
  chainId: number; account: string; recipient: string; tokenIn: string; tokenOut: string;
  amountIn: string; slippageBps?: number;
  generatePermitAsTransaction?: boolean;
}): Record<string, unknown> {
  const bps = input.slippageBps ?? 50;
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10_000) fail('TRADING_API_INVALID_REQUEST');
  const digits = bps.toString().padStart(3, '0');
  const request = {
    type: 'EXACT_INPUT', amount: amount(input.amountIn), tokenInChainId: chain(input.chainId), tokenOutChainId: input.chainId,
    tokenIn: address(input.tokenIn), tokenOut: address(input.tokenOut), swapper: address(input.account), recipient: address(input.recipient),
    slippageTolerance: Number(`${digits.slice(0, -2)}.${digits.slice(-2)}`),
    protocols: ['V3'], routingPreference: 'BEST_PRICE', permitAmount: 'EXACT',
    generatePermitAsTransaction: input.generatePermitAsTransaction ?? false, swapSource: 'WALLET'
  };
  validateRequest('/quote', request);
  return request;
}

function validateRequest(endpoint: TradingEndpoint, input: unknown): void {
  const body = record(input);
  if (endpoint === '/quote') {
    exactKeys(body, ['type', 'amount', 'tokenInChainId', 'tokenOutChainId', 'tokenIn', 'tokenOut', 'swapper', 'recipient',
      'slippageTolerance', 'autoSlippage', 'protocols', 'routingPreference', 'permitAmount', 'generatePermitAsTransaction', 'swapSource'],
    ['type', 'amount', 'tokenInChainId', 'tokenOutChainId', 'tokenIn', 'tokenOut', 'swapper', 'protocols']);
    if (body.type !== 'EXACT_INPUT' || !Array.isArray(body.protocols) || body.protocols.length !== 1 || body.protocols[0] !== 'V3') fail('TRADING_API_INVALID_REQUEST');
    amount(body.amount); chain(body.tokenInChainId); chain(body.tokenOutChainId);
    if (body.tokenInChainId !== body.tokenOutChainId || address(body.tokenIn) === address(body.tokenOut)) fail('TRADING_API_INVALID_REQUEST');
    address(body.swapper); if (body.recipient !== undefined) address(body.recipient);
    if (body.slippageTolerance !== undefined) {
      if (body.autoSlippage !== undefined || typeof body.slippageTolerance !== 'number' || !/^(?:[0-9]{1,2}|100)(?:\.[0-9]{1,2})?$/.test(String(body.slippageTolerance)) || body.slippageTolerance > 100) fail('TRADING_API_INVALID_REQUEST');
    } else if (body.autoSlippage !== 'DEFAULT') fail('TRADING_API_INVALID_REQUEST');
    if (body.routingPreference !== undefined && !['BEST_PRICE', 'FASTEST'].includes(body.routingPreference as string)) fail('TRADING_API_INVALID_REQUEST');
    if (body.permitAmount !== undefined && body.permitAmount !== 'EXACT') fail('TRADING_API_INVALID_REQUEST');
    if (body.generatePermitAsTransaction !== undefined && typeof body.generatePermitAsTransaction !== 'boolean') fail('TRADING_API_INVALID_REQUEST');
    if (body.swapSource !== undefined && body.swapSource !== 'WALLET') fail('TRADING_API_INVALID_REQUEST');
  } else if (endpoint === '/check_approval') {
    exactKeys(body, ['walletAddress', 'token', 'amount', 'chainId', 'includeGasInfo', 'urgency'], ['walletAddress', 'token', 'amount', 'chainId']);
    address(body.walletAddress); address(body.token); amount(body.amount); chain(body.chainId);
    if (body.includeGasInfo !== undefined && typeof body.includeGasInfo !== 'boolean') fail('TRADING_API_INVALID_REQUEST');
    if (body.urgency !== undefined && !['NORMAL', 'FAST', 'URGENT'].includes(body.urgency as string)) fail('TRADING_API_INVALID_REQUEST');
  } else {
    exactKeys(body, ['quote', 'deadline', 'simulateTransaction', 'refreshGasPrice', 'safetyMode', 'swapSource'], ['quote']);
    const quote = record(body.quote);
    if (quote.tradeType !== 'EXACT_INPUT') fail('TRADING_API_INVALID_REQUEST');
    if (body.deadline !== undefined) chain(body.deadline);
    for (const field of ['simulateTransaction', 'refreshGasPrice']) if (body[field] !== undefined && typeof body[field] !== 'boolean') fail('TRADING_API_INVALID_REQUEST');
    if (body.safetyMode !== undefined && body.safetyMode !== 'SAFE') fail('TRADING_API_INVALID_REQUEST');
    if (body.swapSource !== undefined && body.swapSource !== 'WALLET') fail('TRADING_API_INVALID_REQUEST');
  }
}

/** Encode only plain JSON data. No toJSON/getter callback is allowed to inject credentials. */
function safeRequestText(input: unknown, apiKey: string): string {
  let nodes = 0;
  function visit(value: unknown, depth: number): unknown {
    if (depth > 48 || ++nodes > 100_000) fail('TRADING_API_INVALID_REQUEST');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value.includes(apiKey)) fail('TRADING_API_CREDENTIAL_IN_BODY');
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)) && !Object.is(value, -0)) return value;
    if (Array.isArray(value)) {
      if (value.length > 100_000) fail('TRADING_API_INVALID_REQUEST');
      const descriptors = Object.getOwnPropertyDescriptors(value), result: unknown[] = [];
      for (let index = 0; index < value.length; index++) {
        const descriptor = descriptors[String(index)];
        if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail('TRADING_API_INVALID_REQUEST');
        result.push(visit(descriptor.value, depth + 1));
      }
      return result;
    }
    const object = record(value), result: Record<string, unknown> = Object.create(null);
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(object))) {
      if (!descriptor.enumerable) continue;
      // Parsed JSON keys are decoded too, so escaped credential echoes cannot
      // bypass the same guard that protects string values.
      if (key.includes(apiKey)) fail('TRADING_API_CREDENTIAL_IN_BODY');
      if (secretKeys.test(key)) fail(/^signatures?$/i.test(key) ? 'TRADING_API_SIGNATURE_NOT_ALLOWED' : 'TRADING_API_CREDENTIAL_IN_BODY');
      if (!Object.hasOwn(descriptor, 'value') || ['__proto__', 'prototype', 'constructor'].includes(key)) fail('TRADING_API_INVALID_REQUEST');
      result[key] = visit(descriptor.value, depth + 1);
    }
    return result;
  }
  const text = JSON.stringify(visit(input, 0));
  if (text.length > MAX_API_JSON_BYTES || new TextEncoder().encode(text).byteLength > MAX_API_JSON_BYTES) fail('TRADING_API_REQUEST_TOO_LARGE');
  return text;
}

function agentHeader(info: AgentAttribution): string {
  const object = record(info);
  exactKeys(object, ['decision_origin', 'integration_name', 'version'], ['decision_origin']);
  if (!['autonomous', 'human_mediated'].includes(info.decision_origin)) fail('TRADING_API_INVALID_ATTRIBUTION');
  for (const field of ['integration_name', 'version'] as const) {
    const value = info[field];
    if (value !== undefined && (typeof value !== 'string' || value.length > 256 || /[\x00-\x1f\x7f\u2028\u2029\ufffd]/.test(value))) fail('TRADING_API_INVALID_ATTRIBUTION');
  }
  const text = JSON.stringify(info).replace(/[\u007f-\uffff]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  if (text.length > 1024) fail('TRADING_API_INVALID_ATTRIBUTION');
  return text;
}

function httpError(status: number): TradingApiError {
  const names: Record<number, string> = {400: 'INVALID_REMOTE_REQUEST', 401: 'AUTHENTICATION_ERROR', 403: 'COMPLIANCE_ERROR', 404: 'NO_QUOTE', 422: 'SIMULATION_OR_BUILD_ERROR', 429: 'RATE_LIMIT', 504: 'UPSTREAM_TIMEOUT'};
  return new TradingApiError(`TRADING_API_${names[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'HTTP_ERROR')}`, status);
}
function validLimit(value: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) fail('TRADING_API_INVALID_LIMIT');
  return value;
}

/** Node-side, read-only quote construction. No RPC, wallet, signing or broadcasting capability. */
export class TradingClient {
  #apiKey: string;
  #fetch: typeof fetch;
  #timeout: number;
  #maxBytes: number;
  #maxRequests: number;
  #count = 0;
  #ledger: TradingAttempt[] = [];
  #attribution: string;
  constructor(options: TradingClientOptions) {
    if (typeof options.apiKey !== 'string' || options.apiKey.length === 0) fail('TRADING_API_KEY_REQUIRED');
    if (options.apiKey.length > 1024 || /[^\x21-\x7e]/.test(options.apiKey)) fail('TRADING_API_INVALID_KEY');
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#timeout = validLimit(options.timeoutMs ?? 10_000, 15_000);
    this.#maxBytes = validLimit(options.maxResponseBytes ?? MAX_API_JSON_BYTES, MAX_API_JSON_BYTES);
    this.#maxRequests = validLimit(options.maxRequests ?? 25, 25);
    this.#attribution = agentHeader(options.agentInfo ?? {decision_origin: 'human_mediated', integration_name: 'aftercheck', version: 'outcome-v1'});
    if (this.#attribution.includes(this.#apiKey)) fail('TRADING_API_CREDENTIAL_IN_BODY');
  }
  get attempts(): readonly TradingAttempt[] { return Object.freeze([...this.#ledger].sort((a, b) => a.attempt - b.attempt)); }
  get usedRequests(): number { return this.#count; }
  get remainingRequests(): number { return this.#maxRequests - this.#count; }
  quote(request: unknown, options: {signal?: AbortSignal} = {}): Promise<TradingResponse> { return this.#request('/quote', request, options.signal); }
  checkApproval(request: unknown, options: {signal?: AbortSignal} = {}): Promise<TradingResponse> { return this.#request('/check_approval', request, options.signal); }
  swap(request: unknown, options: {signal?: AbortSignal} = {}): Promise<TradingResponse> { return this.#request('/swap', request, options.signal); }

  async #request(endpoint: TradingEndpoint, request: unknown, signal?: AbortSignal): Promise<TradingResponse> {
    const requestText = safeRequestText(request, this.#apiKey);
    validateRequest(endpoint, parseApiJson(requestText));
    if (signal?.aborted) fail('TRADING_API_CANCELLED');
    if (this.#count >= this.#maxRequests) fail('TRADING_API_BUDGET_EXHAUSTED');
    const attempt = ++this.#count, startedAt = now();
    const controller = new AbortController();
    let timedOut = false, response: Response | undefined, reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let status: number | undefined;
    const externalAbort = () => controller.abort();
    signal?.addEventListener('abort', externalAbort, {once: true});
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new TradingApiError(timedOut ? 'TRADING_API_TIMEOUT' : 'TRADING_API_CANCELLED')), {once: true});
    });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.#timeout);
    const work = async (): Promise<string> => {
      response = await this.#fetch(`${TRADING_API_ORIGIN}${endpoint}`, {
        method: 'POST', headers: {'x-api-key': this.#apiKey, 'content-type': 'application/json', accept: 'application/json',
          'x-universal-router-version': TRADING_ROUTER_VERSION, 'x-agent-info': this.#attribution},
        body: requestText, signal: controller.signal, redirect: 'error', credentials: 'omit', cache: 'no-store'
      });
      if (controller.signal.aborted) { void response.body?.cancel().catch(() => {}); throw new TradingApiError(timedOut ? 'TRADING_API_TIMEOUT' : 'TRADING_API_CANCELLED'); }
      status = response.status;
      if (!response.ok) throw httpError(response.status);
      if (!response.body) fail('TRADING_API_EMPTY_RESPONSE');
      const contentType = response.headers.get('content-type');
      if (contentType && !/^application\/json(?:\s*;|$)/i.test(contentType)) fail('TRADING_API_INVALID_CONTENT_TYPE');
      const length = response.headers.get('content-length');
      if (length && (!/^[0-9]+$/.test(length) || BigInt(length) > BigInt(this.#maxBytes))) fail('TRADING_API_RESPONSE_TOO_LARGE');
      reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > this.#maxBytes) fail('TRADING_API_RESPONSE_TOO_LARGE');
        chunks.push(value);
      }
      let text: string, parsed: unknown;
      try {
        const bytes = new Uint8Array(size); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
        parsed = parseApiJson(text, this.#maxBytes);
      } catch { fail('TRADING_API_INVALID_JSON'); }
      // Reject source responses containing credentials/signatures instead of silently changing evidence bytes.
      safeRequestText(parsed, this.#apiKey);
      let envelope: Record<string, unknown>;
      try { envelope = record(parsed); } catch { fail('TRADING_API_INVALID_ENVELOPE'); }
      if (typeof envelope.requestId !== 'string' || envelope.requestId.length === 0 || envelope.requestId.length > 256) fail('TRADING_API_INVALID_ENVELOPE');
      const isObject = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
      if (endpoint === '/quote' && (typeof envelope.routing !== 'string' || !isObject(envelope.quote))) fail('TRADING_API_INVALID_ENVELOPE');
      if (endpoint === '/swap' && !isObject(envelope.swap)) fail('TRADING_API_INVALID_ENVELOPE');
      if (endpoint === '/check_approval' && ['approval', 'cancel'].some(key => !Object.hasOwn(envelope, key) || (envelope[key] !== null && !isObject(envelope[key])))) fail('TRADING_API_INVALID_ENVELOPE');
      return text;
    };
    try {
      const responseText = await Promise.race([work(), interrupted]);
      const receivedAt = now();
      this.#ledger.push(Object.freeze({attempt, endpoint, startedAt, finishedAt: receivedAt, status: 'SUCCEEDED', httpStatus: status}));
      return Object.freeze({endpoint, requestText, responseText, receivedAt, attempts: this.attempts});
    } catch (error) {
      const safe = timedOut ? new TradingApiError('TRADING_API_TIMEOUT') : signal?.aborted ? new TradingApiError('TRADING_API_CANCELLED') :
        error instanceof TradingApiError ? error : new TradingApiError('TRADING_API_TRANSPORT_ERROR');
      this.#ledger.push(Object.freeze({attempt, endpoint, startedAt, finishedAt: now(), status: 'FAILED', ...(status === undefined ? {} : {httpStatus: status}), error: safe.code}));
      throw safe;
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', externalAbort); controller.abort();
      // Cleanup must not itself block on an uncooperative stream.
      if (reader) void reader.cancel().catch(() => {});
      else if (response?.body && !response.body.locked) void response.body.cancel().catch(() => {});
    }
  }
}

export function createTradingClient(options: TradingClientOptions): TradingClient { return new TradingClient(options); }
