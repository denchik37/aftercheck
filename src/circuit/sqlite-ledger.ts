/** Private local ledger, retained for exact loopback qualification. */
import {DatabaseSync} from 'node:sqlite';
import {closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, realpathSync} from 'node:fs';
import {dirname, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createLedgerTransfer, type LedgerAttempt, type LedgerSession, type LedgerTransfer} from './ledger-transfer.ts';
import {CircuitTransportError, CIRCUIT_REQUEST_LIMIT, CIRCUIT_START_LIMIT, CIRCUIT_CLEANUP_RESERVE,
  type CircuitBudgetSummary, type CircuitLedger, type RequestKind} from './ledger.ts';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const UNRESOLVED_STARTS = `SELECT a.idempotency_key,a.subject_id FROM circuit_attempts a
  WHERE a.kind='start' AND a.outcome<>'succeeded'
    AND NOT EXISTS (SELECT 1 FROM circuit_attempts b WHERE b.kind='start' AND b.idempotency_key=a.idempotency_key AND b.subject_id=a.subject_id AND b.outcome='succeeded')
    AND NOT EXISTS (SELECT 1 FROM circuit_sessions s WHERE s.start_attempt=a.id)`;
function error(code: string): never {throw new CircuitTransportError(code);}
export function privateLedgerPath(input: string, create=true): string {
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
  if(create){const descriptor = openSync(path, constants.O_CREAT | constants.O_RDWR | (constants.O_NOFOLLOW ?? 0), 0o600);
  closeSync(descriptor);}
  return path;
}

/** Durable request counters are not adjustable via runtime/user configuration. A new grant needs a reviewed amendment. */
export class SqliteCircuitLedger implements CircuitLedger {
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
      INSERT OR IGNORE INTO circuit_cooldown VALUES(1,0);
      CREATE TABLE IF NOT EXISTS circuit_grant_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), sealed_at INTEGER, sealed_sha256 TEXT) STRICT;
      INSERT OR IGNORE INTO circuit_grant_state VALUES(1,NULL,NULL);`);
    } catch (caught) {
      try {this.#db.close();} catch {}
      if (caught instanceof CircuitTransportError) throw caught;
      throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');
    }
  }
  #active(): void {
    if (this.#closed) error('CIRCUIT_LEDGER_CLOSED');
    const grant=this.#db.prepare('SELECT sealed_at FROM circuit_grant_state WHERE singleton=1').get() as {sealed_at:number|null}|undefined;
    if(!grant) error('CIRCUIT_LEDGER_UNAVAILABLE');
    if(grant.sealed_at!==null) error('CIRCUIT_LEDGER_SEALED');
  }
  summary(at = Date.now()): CircuitBudgetSummary {
    this.#active();
    const row = this.#db.prepare("SELECT COUNT(*) requests, COALESCE(SUM(kind='start'),0) starts FROM circuit_attempts").get() as {requests:number;starts:number};
    const unresolved = this.#db.prepare(UNRESOLVED_STARTS).all();
    const sessions = this.#db.prepare('SELECT session_id,stopped FROM circuit_sessions ORDER BY start_attempt').all() as {session_id:string;stopped:number}[];
    const cooldown = this.#db.prepare('SELECT until_ms FROM circuit_cooldown WHERE singleton=1').get() as {until_ms:number};
    return {requestLimit:CIRCUIT_REQUEST_LIMIT,requestsUsed:row.requests,requestsRemaining:Math.max(0,CIRCUIT_REQUEST_LIMIT-row.requests),
      startLimit:CIRCUIT_START_LIMIT,startAttempts:row.starts,cleanupReserve:CIRCUIT_CLEANUP_RESERVE,
      startedSessionIds:sessions.map(x=>x.session_id),stoppedSessionIds:sessions.filter(x=>x.stopped===1).map(x=>x.session_id),unresolvedStartAttempts:unresolved.length,
      outstandingPaperSessions:sessions.filter(x=>x.stopped!==1).length,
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
      // The write transaction covers both this check and admission. A new
      // browser, relink or restart cannot lose the previous cleanup obligation.
      if (kind === 'start' && current.outstandingPaperSessions>0) error('CIRCUIT_PAPER_SESSION_OUTSTANDING');
      const inserted = this.#db.prepare("INSERT INTO circuit_attempts(kind,started_at,outcome,idempotency_key,subject_id) VALUES(?,?,'reserved',?,?)").run(kind,at,idempotencyKey,sessionId);
      this.#db.exec('COMMIT');
      return Number(inserted.lastInsertRowid);
    } catch (caught) {
      try {this.#db.exec('ROLLBACK');} catch {}
      if (caught instanceof CircuitTransportError) throw caught;
      throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');
    }
  }
  #mutate(action: ()=>void): void {
    if(this.#closed)error('CIRCUIT_LEDGER_CLOSED');
    try {
      this.#db.exec('BEGIN IMMEDIATE');this.#active();action();this.#db.exec('COMMIT');
    } catch(caught){try{this.#db.exec('ROLLBACK');}catch{};if(caught instanceof CircuitTransportError)throw caught;throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  finish(id: number, at: number, outcome: 'succeeded'|'failed', httpStatus: number|null, requestId: string|null, failureCode: string|null): void {
    this.#mutate(()=>{this.#db.prepare("UPDATE circuit_attempts SET finished_at=?,outcome=?,http_status=?,request_id=?,failure_code=? WHERE id=? AND outcome='reserved'").run(at,outcome,httpStatus,requestId,failureCode,id);});
  }
  rememberSession(id: number, sessionId: string, stopped: boolean): void {
    this.#mutate(()=>{this.#db.prepare('INSERT INTO circuit_sessions VALUES(?,?,?) ON CONFLICT(session_id) DO NOTHING').run(sessionId,id,stopped?1:0);});
  }
  markStopped(sessionId: string): void {
    this.#mutate(()=>{this.#db.prepare('UPDATE circuit_sessions SET stopped=1 WHERE session_id=?').run(sessionId);});
  }
  sessionAgentId(sessionId: string): string {
    this.#active();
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
    this.#mutate(()=>{this.#db.prepare('UPDATE circuit_cooldown SET until_ms=MAX(until_ms,?) WHERE singleton=1').run(until);});
  }
  /** Freeze before export. Existing active callers can no longer admit or finalize an action. */
  seal(at=Date.now()): LedgerTransfer {
    if(this.#closed)error('CIRCUIT_LEDGER_CLOSED');
    try {
      this.#db.exec('BEGIN IMMEDIATE');
      const prior=this.#db.prepare('SELECT sealed_at,sealed_sha256 FROM circuit_grant_state WHERE singleton=1').get() as {sealed_at:number|null;sealed_sha256:string|null};
      const attempts=this.#db.prepare('SELECT * FROM circuit_attempts ORDER BY id').all() as unknown as LedgerAttempt[];
      const sessions=this.#db.prepare('SELECT * FROM circuit_sessions ORDER BY start_attempt,session_id').all() as unknown as LedgerSession[];
      const cooldown=this.#db.prepare('SELECT until_ms FROM circuit_cooldown WHERE singleton=1').get() as {until_ms:number};
      const snapshot=createLedgerTransfer({sealedAt:prior.sealed_at??at,requestsUsed:attempts.length,startAttempts:attempts.filter(a=>a.kind==='start').length,
        cooldownUntil:cooldown.until_ms,attempts,sessions});
      if(prior.sealed_sha256!==null&&prior.sealed_sha256!==snapshot.sha256)error('CIRCUIT_LEDGER_INTEGRITY');
      this.#db.prepare('UPDATE circuit_grant_state SET sealed_at=?,sealed_sha256=? WHERE singleton=1').run(snapshot.sealedAt,snapshot.sha256);
      this.#db.exec('COMMIT');return snapshot;
    } catch(caught){try{this.#db.exec('ROLLBACK');}catch{};if(caught instanceof CircuitTransportError)throw caught;throw new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');}
  }
  close(): void {if (!this.#closed) {this.#closed=true;this.#db.close();}}
}
