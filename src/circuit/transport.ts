/** Circuit v0.1 transport. This module never selects an execution venue or interprets a financial result.
 * One private SQLite ledger counts every outbound attempt before dispatch, across processes/restarts.
 * The only partner mutations implemented here are explicitly requested Paper session start/stop.
 */
import {DatabaseSync} from 'node:sqlite';
import {closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, realpathSync} from 'node:fs';
import {dirname, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseJson} from '../json-codec.ts';

export const CIRCUIT_ORIGIN = 'https://api.circuit.org';
export const CIRCUIT_CLIENT_ID = 'control-tower';
export const CIRCUIT_API_VERSION = '0.1';
export const CIRCUIT_REQUEST_LIMIT = 60;
export const CIRCUIT_START_LIMIT = 2;
export const CIRCUIT_CLEANUP_RESERVE = 2;
export const CIRCUIT_MAX_RESPONSE_BYTES = 1_000_000;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const REQUEST_ID = /^[a-z0-9._:-]{1,128}$/i;
const UNRESOLVED_STARTS = `SELECT a.idempotency_key,a.subject_id FROM circuit_attempts a
  WHERE a.kind='start' AND a.outcome<>'succeeded'
    AND NOT EXISTS (SELECT 1 FROM circuit_attempts b WHERE b.kind='start' AND b.idempotency_key=a.idempotency_key AND b.subject_id=a.subject_id AND b.outcome='succeeded')
    AND NOT EXISTS (SELECT 1 FROM circuit_sessions s WHERE s.start_attempt=a.id)`;
type RequestKind = 'token' | 'read' | 'start' | 'stop';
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
export interface CircuitBudgetSummary {
  requestLimit: number; requestsUsed: number; requestsRemaining: number;
  startLimit: number; startAttempts: number; cleanupReserve: number;
  startedSessionIds: string[]; stoppedSessionIds: string[]; unresolvedStartAttempts: number;
  retryAfterMs: number | null;
}
export interface CircuitTransportOptions {
  ledgerPath: string;
  /** Trusted dependency injection for controlled tests. Never read from imports or HTTP parameters. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Milliseconds since epoch, like Date.now. */
  now?: () => number;
}
export interface CircuitReadOptions {includeAgents?: boolean; sessionId?: string | null; chatId?: string | null; cursor?: string | null;}

export class CircuitTransportError extends Error {
  readonly code: string;
  readonly httpStatus: number | null;
  readonly requestId: string | null;
  readonly retryAfterMs: number | null;
  constructor(code: string, details: {httpStatus?: number | null; requestId?: string | null; retryAfterMs?: number | null} = {}) {
    super(code); this.name = 'CircuitTransportError'; this.code = code;
    this.httpStatus = details.httpStatus ?? null; this.requestId = details.requestId ?? null;
    this.retryAfterMs = details.retryAfterMs ?? null;
  }
}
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

function privateLedgerPath(input: string): string {
  if (typeof input !== 'string' || input.length === 0) error('CIRCUIT_LEDGER_PATH');
  const path = resolve(input), directory = dirname(path);
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const withinRepository = relative(repositoryRoot,path);
  // Source and static output are never private storage. The existing ignored output/ tree is allowed.
  if (!withinRepository.startsWith('..'+sep) && withinRepository !== '..' &&
      !withinRepository.startsWith('output'+sep)) error('CIRCUIT_LEDGER_PUBLIC_PATH');
  if (!existsSync(directory)) mkdirSync(directory, {recursive:true, mode:0o700});
  const directoryInfo = lstatSync(directory);
  if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink() || realpathSync(directory) !== directory) error('CIRCUIT_LEDGER_PATH');
  if (process.platform !== 'win32' && (directoryInfo.mode & 0o077) !== 0) error('CIRCUIT_LEDGER_PERMISSIONS');
  for (const candidate of [path,`${path}-wal`,`${path}-shm`,`${path}-journal`]) {
    if (!existsSync(candidate)) continue;
    const info = lstatSync(candidate);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) error('CIRCUIT_LEDGER_PATH');
    if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) error('CIRCUIT_LEDGER_PERMISSIONS');
  }
  const descriptor = openSync(path, constants.O_CREAT | constants.O_RDWR | (constants.O_NOFOLLOW ?? 0), 0o600);
  closeSync(descriptor);
  return path;
}

/** Durable request counters are not adjustable via runtime/user configuration. A new grant needs a reviewed amendment. */
class QualificationLedger {
  #db!: DatabaseSync;
  #closed = false;
  constructor(path: string) {
    try {
      this.#db = new DatabaseSync(privateLedgerPath(path), {timeout:1500, enableForeignKeyConstraints:true, allowExtension:false});
      this.#db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE;');
      this.#db.exec(`CREATE TABLE IF NOT EXISTS circuit_attempts (
        id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('token','read','start','stop')),
        started_at INTEGER NOT NULL, finished_at INTEGER, outcome TEXT NOT NULL CHECK(outcome IN ('reserved','succeeded','failed')),
        http_status INTEGER, request_id TEXT, failure_code TEXT, idempotency_key TEXT, subject_id TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS circuit_sessions (
        session_id TEXT PRIMARY KEY, start_attempt INTEGER NOT NULL REFERENCES circuit_attempts(id), stopped INTEGER NOT NULL CHECK(stopped IN (0,1))
      ) STRICT;
      CREATE TABLE IF NOT EXISTS circuit_ledger_version (singleton INTEGER PRIMARY KEY CHECK(singleton=1), version INTEGER NOT NULL CHECK(version=1)) STRICT;
      INSERT OR IGNORE INTO circuit_ledger_version VALUES(1,1);
      CREATE TABLE IF NOT EXISTS circuit_cooldown (singleton INTEGER PRIMARY KEY CHECK(singleton=1), until_ms INTEGER NOT NULL CHECK(until_ms>=0)) STRICT;
      INSERT OR IGNORE INTO circuit_cooldown VALUES(1,0);`);
    } catch (caught) {
      try {this.#db.close();} catch {}
      if (caught instanceof CircuitTransportError) throw caught;
      throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');
    }
  }
  summary(at = Date.now()): CircuitBudgetSummary {
    if (this.#closed) error('CIRCUIT_LEDGER_CLOSED');
    const row = this.#db.prepare("SELECT COUNT(*) requests, COALESCE(SUM(kind='start'),0) starts FROM circuit_attempts").get() as {requests:number;starts:number};
    const unresolved = this.#db.prepare(UNRESOLVED_STARTS).all();
    const sessions = this.#db.prepare('SELECT session_id,stopped FROM circuit_sessions ORDER BY start_attempt').all() as {session_id:string;stopped:number}[];
    const cooldown = this.#db.prepare('SELECT until_ms FROM circuit_cooldown WHERE singleton=1').get() as {until_ms:number};
    return {requestLimit:CIRCUIT_REQUEST_LIMIT,requestsUsed:row.requests,requestsRemaining:Math.max(0,CIRCUIT_REQUEST_LIMIT-row.requests),
      startLimit:CIRCUIT_START_LIMIT,startAttempts:row.starts,cleanupReserve:CIRCUIT_CLEANUP_RESERVE,
      startedSessionIds:sessions.map(x=>x.session_id),stoppedSessionIds:sessions.filter(x=>x.stopped===1).map(x=>x.session_id),unresolvedStartAttempts:unresolved.length,
      retryAfterMs:cooldown.until_ms>at?cooldown.until_ms-at:null};
  }
  reserve(kind: RequestKind, at: number, idempotencyKey: string | null, sessionId: string | null): number {
    try {
      this.#db.exec('BEGIN IMMEDIATE');
      const current = this.summary(at);
      if (current.retryAfterMs !== null) throw new CircuitTransportError('CIRCUIT_RATE_LIMITED',{retryAfterMs:current.retryAfterMs});
      const maximum = kind === 'stop' ? CIRCUIT_REQUEST_LIMIT : CIRCUIT_REQUEST_LIMIT-CIRCUIT_CLEANUP_RESERVE;
      if (current.requestsUsed >= maximum) error('CIRCUIT_REQUEST_BUDGET_EXHAUSTED');
      if (kind === 'start' && current.startAttempts >= CIRCUIT_START_LIMIT) error('CIRCUIT_SESSION_BUDGET_EXHAUSTED');
      if (kind === 'start' && current.unresolvedStartAttempts>0) {
        const unresolved = this.#db.prepare(UNRESOLVED_STARTS).all() as {idempotency_key:string;subject_id:string}[];
        if (unresolved.some(attempt=>attempt.idempotency_key!==idempotencyKey || attempt.subject_id!==sessionId)) error('CIRCUIT_START_UNRESOLVED');
      }
      if (kind === 'stop' && !current.startedSessionIds.includes(sessionId!)) error('CIRCUIT_SESSION_NOT_OWNED');
      if (idempotencyKey) {
        const previous = this.#db.prepare('SELECT kind,subject_id FROM circuit_attempts WHERE idempotency_key=? LIMIT 1').get(idempotencyKey) as {kind:string;subject_id:string|null}|undefined;
        // Explicit retries with unchanged identifiers are safe; an implicit new session may never reuse a key.
        if (previous && (previous.kind !== kind || previous.subject_id !== sessionId)) error('CIRCUIT_IDEMPOTENCY_CONFLICT');
      }
      const inserted = this.#db.prepare("INSERT INTO circuit_attempts(kind,started_at,outcome,idempotency_key,subject_id) VALUES(?,?,'reserved',?,?)").run(kind,at,idempotencyKey,sessionId);
      this.#db.exec('COMMIT');
      return Number(inserted.lastInsertRowid);
    } catch (caught) {
      try {this.#db.exec('ROLLBACK');} catch {}
      if (caught instanceof CircuitTransportError) throw caught;
      throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');
    }
  }
  finish(id: number, at: number, outcome: 'succeeded'|'failed', httpStatus: number|null, requestId: string|null, failureCode: string|null): void {
    try {this.#db.prepare('UPDATE circuit_attempts SET finished_at=?,outcome=?,http_status=?,request_id=?,failure_code=? WHERE id=? AND outcome=\'reserved\'').run(at,outcome,httpStatus,requestId,failureCode,id);}
    catch {throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  rememberSession(id: number, sessionId: string, stopped: boolean): void {
    try {this.#db.prepare('INSERT INTO circuit_sessions VALUES(?,?,?) ON CONFLICT(session_id) DO NOTHING').run(sessionId,id,stopped?1:0);}
    catch {throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  markStopped(sessionId: string): void {
    try {this.#db.prepare('UPDATE circuit_sessions SET stopped=1 WHERE session_id=?').run(sessionId);}
    catch {throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  sessionAgentId(sessionId: string): string {
    try {
      const row = this.#db.prepare(`SELECT a.subject_id AS agent_id FROM circuit_sessions s
        JOIN circuit_attempts a ON a.id=s.start_attempt AND a.kind='start' WHERE s.session_id=?`).get(sessionId) as {agent_id:string}|undefined;
      if (!row) error('CIRCUIT_SESSION_NOT_OWNED');
      if (typeof row.agent_id !== 'string' || !UUID.test(row.agent_id)) error('CIRCUIT_LEDGER_UNAVAILABLE');
      return row.agent_id;
    } catch (caught) {
      if (caught instanceof CircuitTransportError) throw caught;
      throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');
    }
  }
  cooldown(until: number): void {
    try {this.#db.prepare('UPDATE circuit_cooldown SET until_ms=MAX(until_ms,?) WHERE singleton=1').run(until);}
    catch {throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  close(): void {if (!this.#closed) {this.#closed=true;this.#db.close();}}
}

export class CircuitTransport {
  #ledger: QualificationLedger;
  #fetch: typeof fetch;
  #timeout: number;
  #now: () => number;
  constructor(options: CircuitTransportOptions) {
    this.#timeout = options.timeoutMs ?? 12_000;
    if (!Number.isSafeInteger(this.#timeout) || this.#timeout < 1 || this.#timeout > 30_000) error('CIRCUIT_INVALID_TIMEOUT');
    this.#now = options.now ?? Date.now;
    clockValue(this.#now);
    this.#fetch = options.fetchImpl ?? fetch;
    this.#ledger = new QualificationLedger(options.ledgerPath);
  }
  summary(): CircuitBudgetSummary {return this.#ledger.summary(clockValue(this.#now));}
  close(): void {this.#ledger.close();}

  async exchangeCode(input: {code: string; codeVerifier: string; redirectUri: string; clientId?: string}): Promise<CircuitResult<CircuitTokenData>> {
    if ((input.clientId ?? CIRCUIT_CLIENT_ID) !== CIRCUIT_CLIENT_ID) error('CIRCUIT_APP_ID');
    if (typeof input.code !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(input.code)) error('CIRCUIT_INVALID_CODE');
    if (typeof input.codeVerifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier)) error('CIRCUIT_INVALID_VERIFIER');
    let redirect: URL;
    try {redirect = new URL(input.redirectUri);} catch {error('CIRCUIT_REDIRECT_URI');}
    if (redirect.username || redirect.password || redirect.search || redirect.hash || redirect.pathname !== '/circuit/linked' ||
      !(redirect.protocol === 'https:' || redirect.protocol === 'http:' && ['localhost','127.0.0.1'].includes(redirect.hostname))) error('CIRCUIT_REDIRECT_URI');
    const body = new URLSearchParams({grant_type:'authorization_code',code:input.code,client_id:CIRCUIT_CLIENT_ID,redirect_uri:input.redirectUri,code_verifier:input.codeVerifier}).toString();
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
    });
  }
  async read(permit: string, input: CircuitReadOptions = {}): Promise<CircuitResult> {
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
    return this.#request('read','/partner/v0.1'+(query.size?'?'+query.toString():''),{method:'GET',headers:{authorization:'Bearer '+permit}},null,null,record);
  }
  async startPaper(permit: string, input: {agentId: string; idempotencyKey: string}): Promise<CircuitResult> {
    secret(permit);uuid(input.agentId);uuid(input.idempotencyKey);
    return this.#request('start','/partner/v0.1',{method:'POST',headers:{authorization:'Bearer '+permit,'content-type':'application/json','idempotency-key':input.idempotencyKey},
      body:JSON.stringify({kind:'start',agentId:input.agentId,walletId:null,amount:null})},input.idempotencyKey,input.agentId,data=>{
      const value = record(data);
      if (value.kind !== 'session' || value.walletId !== null || value.agentId !== input.agentId) error('CIRCUIT_PAPER_SESSION_IDENTITY');
      sessionStatus(value.status);
      uuid(value.id);
      return value;
    });
  }
  async stopPaper(permit: string, input: {sessionId: string; idempotencyKey: string}): Promise<CircuitResult> {
    secret(permit);uuid(input.sessionId);uuid(input.idempotencyKey);
    const expectedAgentId = this.#ledger.sessionAgentId(input.sessionId);
    return this.#request('stop','/partner/v0.1',{method:'POST',headers:{authorization:'Bearer '+permit,'content-type':'application/json','idempotency-key':input.idempotencyKey},
      body:JSON.stringify({kind:'stop',sessionId:input.sessionId})},input.idempotencyKey,input.sessionId,data=>{
      const value = record(data);
      if (value.kind !== 'session' || value.walletId !== null || value.id !== input.sessionId || value.agentId !== expectedAgentId) error('CIRCUIT_PAPER_SESSION_IDENTITY');
      sessionStatus(value.status);
      return value;
    });
  }
  async #request<T>(kind: RequestKind, path: string, init: RequestInit, idempotencyKey: string|null, sessionId: string|null, validate: (data: unknown)=>T): Promise<CircuitResult<T>> {
    const started = clockValue(this.#now), requestNumber = this.#ledger.reserve(kind,started,idempotencyKey,sessionId);
    const controller = new AbortController();
    let response: Response|undefined, requestId: string|null = null, timedOut = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_,reject)=>{timer=setTimeout(()=>{timedOut=true;controller.abort();reject(new CircuitTransportError('CIRCUIT_TIMEOUT'));},this.#timeout);});
    const dispatch = async (): Promise<T> => {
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
      const finished = clockValue(this.#now);
      if (kind === 'start') {
        const session = record(data);
        this.#ledger.rememberSession(requestNumber,session.id as string,confirmedStopped(session));
      } else if (kind === 'stop' && confirmedStopped(record(data))) this.#ledger.markStopped(sessionId!);
      this.#ledger.finish(requestNumber,finished,'succeeded',response!.status,requestId,null);
      return {data,requestId,observedAt:Math.floor(finished/1000),requestNumber,httpStatus:response!.status};
    } catch (caught) {
      const failure = timedOut ? new CircuitTransportError('CIRCUIT_TIMEOUT') : caught instanceof CircuitTransportError ? caught : new CircuitTransportError('CIRCUIT_TRANSPORT_ERROR');
      if ([429,503].includes(failure.httpStatus??0) && failure.retryAfterMs!==null) this.#ledger.cooldown(Math.min(Number.MAX_SAFE_INTEGER,clockValue(this.#now)+failure.retryAfterMs));
      this.#ledger.finish(requestNumber,clockValue(this.#now),'failed',response?.status??null,requestId,failure.code);
      throw failure;
    } finally {
      clearTimeout(timer!);controller.abort();
      if (response?.body && !response.body.locked) void response.body.cancel().catch(()=>{});
    }
  }
}
