/** Circuit v0.1 transport. This module never selects an execution venue or interprets a financial result.
 * One authoritative private ledger counts reserved attempts before dispatch, across processes/restarts.
 * The only partner mutations implemented here are explicitly requested Paper session start/stop.
 */
import {SqliteCircuitLedger} from './sqlite-ledger.ts';
import {CircuitTransportError, type CircuitBudgetSummary, type CircuitLedger, type RequestKind} from './ledger.ts';
export {CircuitTransportError, CIRCUIT_REQUEST_LIMIT, CIRCUIT_START_LIMIT, CIRCUIT_CLEANUP_RESERVE} from './ledger.ts';
export type {CircuitBudgetSummary, CircuitLedger} from './ledger.ts';
import {parseJson} from '../json-codec.ts';
import {circuitRegistration,CIRCUIT_DEVELOPMENT_CLIENT_ID} from './registration.ts';

export const CIRCUIT_ORIGIN = 'https://api.circuit.org';
export const CIRCUIT_CLIENT_ID = CIRCUIT_DEVELOPMENT_CLIENT_ID;
export const CIRCUIT_API_VERSION = '0.1';
export const CIRCUIT_MAX_RESPONSE_BYTES = 1_000_000;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const REQUEST_ID = /^[a-z0-9._:-]{1,128}$/i;
type JsonRecord = Record<string, unknown>;

export interface CircuitResult<T = unknown> {
  data: T;
  /** Null if Circuit did not supply a usable request identifier; never invented as a provider ID. */
  requestId: string | null;
  observedAt: number;
  requestNumber: number;
  httpStatus: number;
}
export interface CircuitTokenData {access_token: string; token_type?: string; expires_in?: number;}
export interface CircuitTransportOptions {
  ledgerPath?: string;
  /** One authoritative ledger, supplied by trusted server construction only. */
  ledger?: CircuitLedger;
  /** Trusted dependency injection for controlled tests. Never read from imports or HTTP parameters. */
  fetchImpl?: typeof fetch;
  /** Test-only loopback callback exception; requires an injected controlled transport. Never exposed by CLI/HTTP. */
  allowControlledLoopback?: boolean;
  timeoutMs?: number;
  /** Milliseconds since epoch, like Date.now. */
  now?: () => number;
}
export interface CircuitReadOptions {includeAgents?: boolean; sessionId?: string | null; chatId?: string | null; cursor?: string | null;}

function error(code: string): never {throw new CircuitTransportError(code);}
function record(input: unknown): JsonRecord {
  if (!input || typeof input !== 'object' || Array.isArray(input)) error('CIRCUIT_RESPONSE_SCHEMA');
  return input as JsonRecord;
}
function uuid(input: unknown): string {
  if (typeof input !== 'string' || !UUID.test(input)) error('CIRCUIT_INVALID_ID');
  return input;
}
function sessionStatus(input: unknown): string {
  if (typeof input !== 'string' || input.length<1 || input.length>64 || /[\x00-\x1f\x7f]/.test(input)) error('CIRCUIT_PAPER_SESSION_IDENTITY');
  return input;
}
function confirmedStopped(session: JsonRecord): boolean {
  return session.status === 'stopped' && (session.error === undefined || session.error === null || session.error === '');
}
function secret(input: unknown): string {
  if (typeof input !== 'string' || !/^[\x21-\x7e]{1,32768}$/.test(input)) error('CIRCUIT_INVALID_CREDENTIAL');
  return input;
}
function clockValue(now: () => number): number {
  const value = now();
  if (!Number.isSafeInteger(value) || value < 0) error('CIRCUIT_CLOCK_INVALID');
  return value;
}
function safeRequestId(input: string | null): string | null {return input && REQUEST_ID.test(input) ? input : null;}
function retryAfter(input: string | null, now: number): number | null {
  if (!input || input.length > 128) return null;
  if (/^\d+$/.test(input)) {
    const seconds = Number(input);
    return Number.isSafeInteger(seconds) && seconds <= Number.MAX_SAFE_INTEGER / 1000 ? seconds * 1000 : null;
  }
  const at = Date.parse(input);
  return Number.isFinite(at) && Number.isSafeInteger(at) ? Math.max(0, at - now) : null;
}
function statusCode(status: number): string {
  return ({400:'CIRCUIT_BAD_REQUEST',401:'CIRCUIT_UNAUTHORIZED',403:'CIRCUIT_FORBIDDEN',404:'CIRCUIT_NOT_FOUND',
    409:'CIRCUIT_CONFLICT',429:'CIRCUIT_RATE_LIMITED',503:'CIRCUIT_PROVIDER_UNAVAILABLE'} as Record<number,string>)[status] ?? 'CIRCUIT_PROVIDER_ERROR';
}


export class CircuitTransport {
  #ledger: CircuitLedger;
  #fetch: typeof fetch;
  #timeout: number;
  #now: () => number;
  #closed = false;
  #allowControlledLoopback=false;
  constructor(options: CircuitTransportOptions) {
    if(options.allowControlledLoopback!==undefined&&typeof options.allowControlledLoopback!=='boolean'||
      options.allowControlledLoopback===true&&typeof options.fetchImpl!=='function')error('CIRCUIT_CONTROLLED_TRANSPORT_REQUIRED');
    this.#allowControlledLoopback=options.allowControlledLoopback===true;
    this.#timeout = options.timeoutMs ?? 12_000;
    if (!Number.isSafeInteger(this.#timeout) || this.#timeout < 1 || this.#timeout > 30_000) error('CIRCUIT_INVALID_TIMEOUT');
    this.#now = options.now ?? Date.now;
    clockValue(this.#now);
    this.#fetch = options.fetchImpl ?? fetch;
    if ((options.ledgerPath === undefined) === (options.ledger === undefined)) error('CIRCUIT_LEDGER_CONFIGURATION');
    this.#ledger = options.ledger ?? new SqliteCircuitLedger(options.ledgerPath!);
  }
  async summary(): Promise<CircuitBudgetSummary> {return await this.#ledger.summary(clockValue(this.#now));}
  async close(): Promise<void> {if(!this.#closed){this.#closed=true;await this.#ledger.close();}}

  async exchangeCode(input: {code: string; codeVerifier: string; redirectUri: string; clientId?: string}, beforeDispatch?: ()=>void): Promise<CircuitResult<CircuitTokenData>> {
    let registration;
    try{registration=circuitRegistration(input.redirectUri,input.clientId,{allowControlledLoopback:this.#allowControlledLoopback});}
    catch(caught){error((caught as Error).message==='CIRCUIT_CLIENT_ID'?'CIRCUIT_APP_ID':'CIRCUIT_REDIRECT_URI');}
    if (typeof input.code !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(input.code)) error('CIRCUIT_INVALID_CODE');
    if (typeof input.codeVerifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier)) error('CIRCUIT_INVALID_VERIFIER');
    const body = new URLSearchParams({grant_type:'authorization_code',code:input.code,client_id:registration.appId,redirect_uri:registration.redirectUri,code_verifier:input.codeVerifier}).toString();
    return this.#request('token','/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body},null,null,data=>{
      const raw = record(data), result: CircuitTokenData = {access_token:secret(raw.access_token)};
      if (raw.token_type !== undefined) {
        if (typeof raw.token_type !== 'string' || raw.token_type.toLowerCase() !== 'bearer') error('CIRCUIT_RESPONSE_SCHEMA');
        result.token_type = 'Bearer';
      }
      if (raw.expires_in !== undefined) {
        if (!Number.isSafeInteger(raw.expires_in) || (raw.expires_in as number) < 0) error('CIRCUIT_RESPONSE_SCHEMA');
        result.expires_in = raw.expires_in as number;
      }
      return result;
    },beforeDispatch);
  }
  async read(permit: string, input: CircuitReadOptions = {}, beforeDispatch?: ()=>void): Promise<CircuitResult> {
    secret(permit);
    const query = new URLSearchParams();
    if (input.includeAgents !== undefined && typeof input.includeAgents !== 'boolean') error('CIRCUIT_INVALID_QUERY');
    if (input.includeAgents) query.set('include','agents');
    if (input.sessionId != null) query.set('sessionId',uuid(input.sessionId));
    if (input.chatId != null) query.set('chatId',uuid(input.chatId));
    if (input.cursor != null) {
      if (!input.sessionId || typeof input.cursor !== 'string' || input.cursor.length < 1 || input.cursor.length > 1024 || /[\x00-\x1f\x7f]/.test(input.cursor)) error('CIRCUIT_INVALID_QUERY');
      query.set('cursor',input.cursor);
    }
    return this.#request('read','/partner/v0.1'+(query.size?'?'+query.toString():''),{method:'GET',headers:{authorization:'Bearer '+permit}},null,null,record,beforeDispatch);
  }
  async startPaper(permit: string, input: {agentId: string; idempotencyKey: string}, beforeDispatch?: ()=>void): Promise<CircuitResult> {
    secret(permit);uuid(input.agentId);uuid(input.idempotencyKey);
    return this.#request('start','/partner/v0.1',{method:'POST',headers:{authorization:'Bearer '+permit,'content-type':'application/json','idempotency-key':input.idempotencyKey},
      body:JSON.stringify({kind:'start',agentId:input.agentId,walletId:null,amount:null})},input.idempotencyKey,input.agentId,data=>{
      const value = record(data);
      if (value.kind !== 'session' || value.walletId !== null || value.agentId !== input.agentId) error('CIRCUIT_PAPER_SESSION_IDENTITY');
      sessionStatus(value.status);
      uuid(value.id);
      return value;
    },beforeDispatch);
  }
  async stopPaper(permit: string, input: {sessionId: string; idempotencyKey: string}, beforeDispatch?: ()=>void): Promise<CircuitResult> {
    secret(permit);uuid(input.sessionId);uuid(input.idempotencyKey);
    const expectedAgentId = await this.#ledger.sessionAgentId(input.sessionId);
    return this.#request('stop','/partner/v0.1',{method:'POST',headers:{authorization:'Bearer '+permit,'content-type':'application/json','idempotency-key':input.idempotencyKey},
      body:JSON.stringify({kind:'stop',sessionId:input.sessionId})},input.idempotencyKey,input.sessionId,data=>{
      const value = record(data);
      if (value.kind !== 'session' || value.walletId !== null || value.id !== input.sessionId || value.agentId !== expectedAgentId) error('CIRCUIT_PAPER_SESSION_IDENTITY');
      sessionStatus(value.status);
      return value;
    },beforeDispatch);
  }
  async #request<T>(kind: RequestKind, path: string, init: RequestInit, idempotencyKey: string|null, sessionId: string|null, validate: (data: unknown)=>T, beforeDispatch?: ()=>void): Promise<CircuitResult<T>> {
    if(this.#closed)error('CIRCUIT_LEDGER_CLOSED');
    if(beforeDispatch!==undefined&&typeof beforeDispatch!=='function')error('CIRCUIT_DISPATCH_GUARD');
    const started = clockValue(this.#now), requestNumber = await this.#ledger.reserve(kind,started,idempotencyKey,sessionId);
    const controller = new AbortController();
    let response: Response|undefined, requestId: string|null = null, timedOut = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_,reject)=>{timer=setTimeout(()=>{timedOut=true;controller.abort();reject(new CircuitTransportError('CIRCUIT_TIMEOUT'));},this.#timeout);});
    const dispatch = async (): Promise<T> => {
      if(this.#closed)error('CIRCUIT_LEDGER_CLOSED');
      // A remote reserve yields control. Revalidate the original operator/session
      // immediately before dispatch, without any asynchronous gap afterwards.
      try{beforeDispatch?.();}catch(caught){
        const code=(caught as {message?:unknown})?.message;
        throw new CircuitTransportError(typeof code==='string'&&/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(code)?code:'CIRCUIT_DISPATCH_REJECTED');
      }
      response = await this.#fetch(CIRCUIT_ORIGIN+path,{...init,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{accept:'application/json',...init.headers}});
      if (response.redirected || (response.url && new URL(response.url).origin !== CIRCUIT_ORIGIN)) error('CIRCUIT_REDIRECT_REFUSED');
      // An OAuth response may echo a newly issued permit in its request-ID header.
      // Omit that unneeded token-exchange metadata even for invalid/unreadable bodies.
      requestId = kind === 'token' ? null : safeRequestId(response.headers.get('x-circuit-request-id'));
      const privateValues = kind === 'token' ? [...new URLSearchParams(init.body as string)].filter(([key])=>['code','code_verifier'].includes(key)).map(([,value])=>value)
        : [new Headers(init.headers).get('authorization')?.replace(/^Bearer /,'') ?? ''];
      if (requestId && privateValues.some(value=>value.length>0&&requestId!.includes(value))) requestId = null;
      if (!response.ok) throw new CircuitTransportError(statusCode(response.status),{httpStatus:response.status,requestId,retryAfterMs:retryAfter(response.headers.get('retry-after'),clockValue(this.#now))});
      if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??'')) error('CIRCUIT_RESPONSE_CONTENT_TYPE');
      if (!response.body) error('CIRCUIT_EMPTY_RESPONSE');
      const declaredLength = response.headers.get('content-length');
      if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength)>CIRCUIT_MAX_RESPONSE_BYTES)) error('CIRCUIT_RESPONSE_TOO_LARGE');
      const chunks: Uint8Array[] = [];
      const reader = response.body.getReader();
      let size = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size>CIRCUIT_MAX_RESPONSE_BYTES) error('CIRCUIT_RESPONSE_TOO_LARGE');
          chunks.push(part.value);
        }
      } finally {void reader.cancel().catch(()=>{});}
      let data: unknown;
      try {data = parseJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),CIRCUIT_MAX_RESPONSE_BYTES);}
      catch {error('CIRCUIT_INVALID_JSON');}
      return validate(data);
    };
    try {
      const data = await Promise.race([dispatch(),deadline]);
      clearTimeout(timer!);
      const finished = clockValue(this.#now);
      if (kind === 'start') {
        const session = record(data);
        await this.#ledger.rememberSession(requestNumber,session.id as string,confirmedStopped(session));
      } else if (kind === 'stop' && confirmedStopped(record(data))) await this.#ledger.markStopped(sessionId!);
      await this.#ledger.finish(requestNumber,finished,'succeeded',response!.status,requestId,null);
      return {data,requestId,observedAt:Math.floor(finished/1000),requestNumber,httpStatus:response!.status};
    } catch (caught) {
      const failure = timedOut ? new CircuitTransportError('CIRCUIT_TIMEOUT') : caught instanceof CircuitTransportError ? caught : new CircuitTransportError('CIRCUIT_TRANSPORT_ERROR');
      if ([429,503].includes(failure.httpStatus??0) && failure.retryAfterMs!==null) await this.#ledger.cooldown(Math.min(Number.MAX_SAFE_INTEGER,clockValue(this.#now)+failure.retryAfterMs));
      await this.#ledger.finish(requestNumber,clockValue(this.#now),'failed',response?.status??null,requestId,failure.code);
      throw failure;
    } finally {
      clearTimeout(timer!);controller.abort();
      if (response?.body && !response.body.locked) void response.body.cancel().catch(()=>{});
    }
  }
}
