/** Local, trusted-filesystem coordinator. SQLite serializes independent processes.
 * It is not an OS sandbox, wallet, network service or execution authority. */
import {DatabaseSync} from 'node:sqlite';
import {createHash, randomBytes} from 'node:crypto';
import {chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {canonicalJson, parseJson} from './json-codec.ts';
import {detach, exactFields, timestamp} from './outcome-contracts.ts';
import {rawAmount, requireRecord} from './values.ts';
import {applyCapitalCommand, createCapitalState} from './capital-engine.ts';
import type {CapitalState, CapitalConfig, CapitalCommand, CapitalResult} from './capital-contracts.ts';
import {CAPITAL_EVENT_SCHEMA, MAX_CAPITAL_EVENTS, capitalStateDigest, parseCapitalActors,
  sealCapitalEvent, sealCapitalPackage, type CapitalActor, type CapitalEvent, type CapitalPackage} from './capital-package.ts';

type State = CapitalState;
type Config = CapitalConfig;
type Command = CapitalCommand;
type Result = CapitalResult;
export interface CapitalCredential extends CapitalActor {token: string;}
export interface CapitalStoreOptions {timeoutMs?: number; clock?: () => number;}
export const CAPITAL_SQLITE_SCHEMA = 1;
interface CoordinatorRow {
  config_json: string; actors_json: string; initial_state_digest: string; state_json: string;
  state_digest: string; revision: number; sequence: number; head: string | null; last_time: number;
}

export class CapitalStorageError extends Error {
  readonly code: string;
  constructor(code: string) {super(code); this.name = 'CapitalStorageError'; this.code = code;}
}
function storageError(error: unknown): Error {
  const e = error as {errcode?: number; code?: string; message?: string};
  if ([5, 6].includes(e?.errcode ?? -1) || /database (?:is )?(?:locked|busy)/i.test(e?.message ?? '')) return new CapitalStorageError('CAPITAL_STORAGE_BUSY');
  if (e?.code === 'ERR_SQLITE_ERROR') return new CapitalStorageError('CAPITAL_STORAGE_INTEGRITY');
  return error instanceof Error ? error : new CapitalStorageError('CAPITAL_STORAGE_UNAVAILABLE');
}
function tokenDigest(token: unknown): string {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new CapitalStorageError('CAPITAL_UNAUTHORIZED');
  return createHash('sha256').update('aftercheck.capital-credential.v1\0').update(token).digest('hex');
}
function stateHash(state: unknown): string {
  return '0x' + createHash('sha256').update(canonicalJson({domain: 'aftercheck.capital-state.v1', value: state})).digest('hex');
}
function privatePath(directoryInput: string, initialize = false): {directory: string; dbPath: string} {
  const directory = resolve(directoryInput);
  if (initialize && !existsSync(directory)) mkdirSync(directory, {mode: 0o700});
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || realpathSync(directory) !== directory) throw new CapitalStorageError('CAPITAL_STORE_PATH_UNSAFE');
  if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) throw new CapitalStorageError('CAPITAL_STORE_DIRECTORY_PERMISSIONS');
  const dbPath = join(directory, 'coordinator.sqlite');
  for (const path of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, `${dbPath}-journal`]) {
    let file;
    try {file = lstatSync(path);} catch (error) {if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error;}
    if (!file.isFile() || file.isSymbolicLink() || file.nlink !== 1) throw new CapitalStorageError('CAPITAL_STORE_PATH_UNSAFE');
    if (process.platform !== 'win32' && (file.mode & 0o077) !== 0) throw new CapitalStorageError('CAPITAL_STORE_FILE_PERMISSIONS');
  }
  return {directory, dbPath};
}
function timeout(value = 1500): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 5000) throw new CapitalStorageError('CAPITAL_STORAGE_TIMEOUT_RANGE');
  return value;
}
function configure(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL;');
}
const RAW_CHECK = "length(amount_raw) BETWEEN 1 AND 78 AND amount_raw NOT GLOB '*[^0-9]*' AND (amount_raw = '0' OR substr(amount_raw,1,1) BETWEEN '1' AND '9')";
const SCHEMA = `
CREATE TABLE coordinator (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  config_json TEXT NOT NULL, actors_json TEXT NOT NULL,
  initial_state_digest TEXT NOT NULL, state_json TEXT NOT NULL, state_digest TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=0), sequence INTEGER NOT NULL CHECK(sequence>=0),
  head TEXT, last_time INTEGER NOT NULL CHECK(last_time>=0)
) STRICT;
CREATE TABLE actors (actor_id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('OPERATOR','AGENT')), token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64)) STRICT;
CREATE TABLE lanes (lane_id TEXT PRIMARY KEY, singleton INTEGER NOT NULL UNIQUE CHECK(singleton=1), identity_json TEXT NOT NULL) STRICT;
CREATE TABLE policies (policy_id TEXT PRIMARY KEY, lane_id TEXT NOT NULL REFERENCES lanes(lane_id), payload_json TEXT NOT NULL) STRICT;
CREATE TABLE snapshots (snapshot_id TEXT PRIMARY KEY, lane_id TEXT NOT NULL REFERENCES lanes(lane_id), payload_json TEXT NOT NULL) STRICT;
CREATE TABLE operations (operation_id TEXT PRIMARY KEY, lane_id TEXT NOT NULL REFERENCES lanes(lane_id), actor_id TEXT NOT NULL REFERENCES actors(actor_id), journal_head TEXT NOT NULL, payload_json TEXT NOT NULL) STRICT;
CREATE TABLE reservations (reservation_id TEXT PRIMARY KEY, lane_id TEXT NOT NULL REFERENCES lanes(lane_id), operation_id TEXT NOT NULL REFERENCES operations(operation_id), actor_id TEXT NOT NULL REFERENCES actors(actor_id), amount_raw TEXT NOT NULL CHECK(${RAW_CHECK} AND amount_raw<>'0'), state TEXT NOT NULL CHECK(state IN ('HELD_UNHANDED','HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING','SETTLED_AWAITING_SNAPSHOT','CLOSED_SETTLED','CLOSED_UNUSED','DISPUTED')), payload_json TEXT NOT NULL) STRICT;
CREATE UNIQUE INDEX one_live_hold_per_operation ON reservations(operation_id) WHERE state NOT IN ('CLOSED_SETTLED','CLOSED_UNUSED');
CREATE TABLE attempts (attempt_id TEXT PRIMARY KEY, reservation_id TEXT NOT NULL UNIQUE REFERENCES reservations(reservation_id), prepared_ref TEXT NOT NULL, payload_json TEXT NOT NULL) STRICT;
CREATE TABLE executions (transaction_ref TEXT PRIMARY KEY, attempt_id TEXT NOT NULL REFERENCES attempts(attempt_id)) STRICT;
CREATE TABLE idempotency (scope_key TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES actors(actor_id), payload_json TEXT NOT NULL) STRICT;
CREATE TABLE events (sequence INTEGER PRIMARY KEY CHECK(sequence>0), digest TEXT NOT NULL UNIQUE, previous_digest TEXT, payload_json TEXT NOT NULL) STRICT;
CREATE TRIGGER immutable_policy_update BEFORE UPDATE ON policies BEGIN SELECT RAISE(ABORT,'IMMUTABLE_POLICY'); END;
CREATE TRIGGER immutable_policy_delete BEFORE DELETE ON policies BEGIN SELECT RAISE(ABORT,'IMMUTABLE_POLICY'); END;
CREATE TRIGGER immutable_snapshot_update BEFORE UPDATE ON snapshots BEGIN SELECT RAISE(ABORT,'IMMUTABLE_SNAPSHOT'); END;
CREATE TRIGGER immutable_snapshot_delete BEFORE DELETE ON snapshots BEGIN SELECT RAISE(ABORT,'IMMUTABLE_SNAPSHOT'); END;
CREATE TRIGGER immutable_event_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'APPEND_ONLY_EVENT'); END;
CREATE TRIGGER immutable_event_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'APPEND_ONLY_EVENT'); END;
CREATE TRIGGER permanent_execution_update BEFORE UPDATE ON executions BEGIN SELECT RAISE(ABORT,'PERMANENT_EXECUTION'); END;
CREATE TRIGGER permanent_execution_delete BEFORE DELETE ON executions BEGIN SELECT RAISE(ABORT,'PERMANENT_EXECUTION'); END;
PRAGMA user_version=1;
`;

export async function initializeCapitalStore(directory: string, config: Config, actorsInput: CapitalActor[]): Promise<{dbPath: string; credentials: CapitalCredential[]}> {
  const configInput = detach(config), actors = parseCapitalActors(detach(actorsInput));
  const state = await createCapitalState(configInput);
  const paths = privatePath(directory, true);
  if (existsSync(paths.dbPath)) throw new CapitalStorageError('CAPITAL_STORE_ALREADY_EXISTS');
  const descriptor = openSync(paths.dbPath, 'wx', 0o600); closeSync(descriptor);
  const credentials = actors.map(actor => ({...actor, token: randomBytes(32).toString('hex')}));
  const db = new DatabaseSync(paths.dbPath, {timeout: 1500, enableForeignKeyConstraints: true, allowExtension: false});
  try {
    configure(db); db.exec('PRAGMA journal_mode=WAL; BEGIN IMMEDIATE;');
    db.exec(SCHEMA);
    for (const actor of credentials) db.prepare('INSERT INTO actors(actor_id,role,token_hash) VALUES(?,?,?)').run(actor.actorId, actor.role, tokenDigest(actor.token));
    const initialDigest = await capitalStateDigest(state);
    db.prepare('INSERT INTO coordinator VALUES(1,?,?,?,?,?,?,0,NULL,0)').run(canonicalJson(state.config), canonicalJson(actors), initialDigest,
      canonicalJson(state), initialDigest, state.revision);
    mirrorState(db, state);
    db.exec('COMMIT');
  } catch (error) {
    try {db.exec('ROLLBACK');} catch {}
    throw storageError(error);
  } finally {db.close();}
  if (process.platform !== 'win32') chmodSync(paths.dbPath, 0o600);
  return {dbPath: paths.dbPath, credentials};
}

/** Payload mirrors add database-level identities/FKs; the pure engine remains the financial authority. */
function mirrorState(db: DatabaseSync, state: State): void {
  // The concrete field mapping is intentionally kept here, outside financial computation.
  const {lane} = state, laneId = lane.laneId;
  const identity = canonicalJson({coordinationDomain: state.config.coordinationDomain, environmentId: lane.environmentId,
    chainId: state.config.environment.chainId, accountKey: lane.accountKey, inputAssetKey: lane.inputAssetKey});
  const existingLane = db.prepare('SELECT lane_id,identity_json FROM lanes').get() as {lane_id: string; identity_json: string} | undefined;
  if (existingLane && (existingLane.lane_id !== laneId || existingLane.identity_json !== identity)) throw new CapitalStorageError('CAPITAL_STORE_LANE_CONFLICT');
  if (!existingLane) db.prepare('INSERT INTO lanes VALUES(?,1,?)').run(laneId, identity);
  for (const policy of state.policies) {
    const id = policy.id, payload = canonicalJson(policy);
    const prior = db.prepare('SELECT payload_json FROM policies WHERE policy_id=?').get(id) as {payload_json: string} | undefined;
    if (prior && prior.payload_json !== payload) throw new CapitalStorageError('CAPITAL_IMMUTABLE_POLICY_CONFLICT');
    if (!prior) db.prepare('INSERT INTO policies VALUES(?,?,?)').run(id, laneId, payload);
  }
  for (const snapshot of state.snapshots) {
    const id = snapshot.id, payload = canonicalJson(snapshot);
    const prior = db.prepare('SELECT payload_json FROM snapshots WHERE snapshot_id=?').get(id) as {payload_json: string} | undefined;
    if (prior && prior.payload_json !== payload) throw new CapitalStorageError('CAPITAL_IMMUTABLE_SNAPSHOT_CONFLICT');
    if (!prior) db.prepare('INSERT INTO snapshots VALUES(?,?,?)').run(id, laneId, payload);
  }
  for (const operation of state.operations) {
    const {journal, operationId: id} = operation;
    const prior = db.prepare('SELECT actor_id FROM operations WHERE operation_id=?').get(id) as {actor_id: string} | undefined;
    if (prior && prior.actor_id !== operation.actorId) throw new CapitalStorageError('CAPITAL_OPERATION_ACTOR_CONFLICT');
    db.prepare('INSERT INTO operations VALUES(?,?,?,?,?) ON CONFLICT(operation_id) DO UPDATE SET journal_head=excluded.journal_head,payload_json=excluded.payload_json').run(id, laneId, operation.actorId, journal.head, canonicalJson(operation));
  }
  for (const reservation of state.reservations) {
    const id = reservation.id, raw = rawAmount(reservation.requestedDebitRaw).toString();
    const prior = db.prepare('SELECT operation_id,actor_id,amount_raw FROM reservations WHERE reservation_id=?').get(id) as {operation_id: string; actor_id: string; amount_raw: string} | undefined;
    if (prior && (prior.operation_id !== reservation.operationId || prior.actor_id !== reservation.actorId || prior.amount_raw !== raw)) throw new CapitalStorageError('CAPITAL_RESERVATION_IDENTITY_CONFLICT');
    db.prepare('INSERT INTO reservations VALUES(?,?,?,?,?,?,?) ON CONFLICT(reservation_id) DO UPDATE SET state=excluded.state,payload_json=excluded.payload_json').run(id, laneId, String(reservation.operationId), String(reservation.actorId), raw, String(reservation.state), canonicalJson(reservation));
    if (reservation.attemptId !== null) {
      const attemptId = reservation.attemptId;
      const priorAttempt = db.prepare('SELECT reservation_id,prepared_ref FROM attempts WHERE attempt_id=?').get(attemptId) as {reservation_id: string; prepared_ref: string} | undefined;
      if (priorAttempt && (priorAttempt.reservation_id !== id || priorAttempt.prepared_ref !== reservation.preparedRef)) throw new CapitalStorageError('CAPITAL_ATTEMPT_IDENTITY_CONFLICT');
      db.prepare('INSERT INTO attempts VALUES(?,?,?,?) ON CONFLICT(attempt_id) DO UPDATE SET payload_json=excluded.payload_json').run(attemptId, id, reservation.preparedRef,
        canonicalJson({attemptId, preparedRef: reservation.preparedRef, transactionHashes: reservation.transactionHashes, settlement: reservation.settlement}));
      for (const hash of reservation.transactionHashes) {
        const transactionRef = `${laneId}:${String(hash)}`;
        const association = db.prepare('SELECT attempt_id FROM executions WHERE transaction_ref=?').get(transactionRef) as {attempt_id: string} | undefined;
        if (association && association.attempt_id !== attemptId) throw new CapitalStorageError('CAPITAL_TRANSACTION_ALREADY_ASSOCIATED');
        if (!association) db.prepare('INSERT INTO executions VALUES(?,?)').run(transactionRef, attemptId);
      }
    }
  }
  for (const item of state.idempotency) {
    const key = canonicalJson([item.actorId, laneId, item.key]), actorId = item.actorId, payload = canonicalJson(item);
    const prior = db.prepare('SELECT payload_json FROM idempotency WHERE scope_key=?').get(key) as {payload_json: string} | undefined;
    if (prior && prior.payload_json !== payload) throw new CapitalStorageError('CAPITAL_IDEMPOTENCY_RECORD_CONFLICT');
    if (!prior) db.prepare('INSERT INTO idempotency VALUES(?,?,?)').run(key, actorId, payload);
  }
}

export class CapitalStore {
  readonly dbPath: string;
  #db: DatabaseSync;
  #clock: () => number;
  #executing = false;
  constructor(directory: string, options: CapitalStoreOptions = {}) {
    const paths = privatePath(directory);
    if (!existsSync(paths.dbPath)) throw new CapitalStorageError('CAPITAL_STORE_NOT_INITIALIZED');
    this.dbPath = paths.dbPath;
    this.#clock = options.clock ?? (() => Math.floor(Date.now() / 1000));
    this.#db = new DatabaseSync(paths.dbPath, {timeout: timeout(options.timeoutMs), enableForeignKeyConstraints: true, allowExtension: false});
    try {
      configure(this.#db);
      const schema = this.#db.prepare('PRAGMA user_version').get() as {user_version: number};
      if (schema.user_version !== CAPITAL_SQLITE_SCHEMA) throw new CapitalStorageError('CAPITAL_STORAGE_SCHEMA_UNSUPPORTED');
    } catch (error) {this.#db.close(); throw storageError(error);}
  }
  #authenticate(token: string): CapitalActor {
    const actor = this.#db.prepare('SELECT actor_id,role FROM actors WHERE token_hash=?').get(tokenDigest(token)) as {actor_id: string; role: CapitalActor['role']} | undefined;
    if (!actor) throw new CapitalStorageError('CAPITAL_UNAUTHORIZED');
    return {actorId: actor.actor_id, role: actor.role};
  }
  /** Authenticated identity only; credentials and lane data are never returned. */
  principal(token: string): CapitalActor {return this.#authenticate(token);}
  #row(): CoordinatorRow {
    const row = this.#db.prepare('SELECT * FROM coordinator WHERE singleton=1').get() as unknown as CoordinatorRow | undefined;
    if (!row) throw new CapitalStorageError('CAPITAL_STORAGE_INTEGRITY');
    return row;
  }
  read(token: string): State {
    this.#authenticate(token);
    const row = this.#row(), state = parseJson(row.state_json) as State;
    if (stateHash(state) !== row.state_digest || state.revision !== row.revision) throw new CapitalStorageError('CAPITAL_STORAGE_STATE_DIGEST');
    return state;
  }
  /** Actual committed activity for local consumers. Pagination never evaluates
   * an operation, renews a reservation or changes the coordinator. */
  events(token: string, options: {afterSequence?: number; limit?: number} = {}): CapitalEvent[] {
    this.#authenticate(token);
    if (this.#executing) throw new CapitalStorageError('CAPITAL_STORAGE_BUSY');
    const pagination = requireRecord(options, 'capital event pagination');
    exactFields(pagination, [], ['afterSequence', 'limit']);
    const afterSequence = Object.hasOwn(pagination, 'afterSequence') ? pagination.afterSequence : 0;
    const limit = Object.hasOwn(pagination, 'limit') ? pagination.limit : 50;
    if (!Number.isSafeInteger(afterSequence) || (afterSequence as number) < 0 ||
      !Number.isSafeInteger(limit) || (limit as number) < 1 || (limit as number) > 100)
      throw new CapitalStorageError('CAPITAL_EVENT_PAGINATION');
    return this.#db.prepare('SELECT sequence,digest,payload_json FROM events WHERE sequence>? ORDER BY sequence LIMIT ?')
      .all(afterSequence as number, limit as number).map(row => {
        const event = parseJson(row.payload_json as string) as CapitalEvent;
        if (event.sequence !== row.sequence || event.digest !== row.digest) throw new CapitalStorageError('CAPITAL_STORAGE_EVENT_INTEGRITY');
        return event;
      });
  }
  async execute(token: string, command: Command): Promise<Result> {
    const actor = this.#authenticate(token); // Always before idempotency or financial data lookup.
    if (this.#executing) throw new CapitalStorageError('CAPITAL_STORAGE_BUSY');
    const request = detach(command);
    this.#executing = true;
    let transaction = false;
    try {
      this.#db.exec('BEGIN IMMEDIATE'); transaction = true;
      const row = this.#row(), state = parseJson(row.state_json) as State;
      if (stateHash(state) !== row.state_digest || state.revision !== row.revision) throw new CapitalStorageError('CAPITAL_STORAGE_STATE_DIGEST');
      if (row.sequence >= MAX_CAPITAL_EVENTS) throw new CapitalStorageError('CAPITAL_STORAGE_EVENT_LIMIT');
      const context = {...actor, now: timestamp(this.#clock())}, started = performance.now();
      if (context.now < row.last_time) throw new CapitalStorageError('CAPITAL_CLOCK_REGRESSION');
      const transition = await applyCapitalCommand(state, request, context);
      // F1 exposes the exact verified temporal interval. Crossing a wall-clock
      // second need not repeat cryptographic work; crossing its bound rolls back.
      const checkCommitTime = (): number => {
        const now = timestamp(this.#clock());
        if (now < context.now || now < row.last_time) throw new CapitalStorageError('CAPITAL_CLOCK_REGRESSION');
        if (now - context.now > 30 || performance.now() - started > 30000) throw new CapitalStorageError('CAPITAL_TRANSACTION_TIME_LIMIT');
        if (transition.commitValidThrough !== null && BigInt(now) > BigInt(transition.commitValidThrough))
          throw new CapitalStorageError('CAPITAL_COMMIT_FRESHNESS_EXPIRED');
        return now;
      };
      checkCommitTime();
      const afterDigest = await capitalStateDigest(transition.state);
      const event = await sealCapitalEvent({schemaVersion: CAPITAL_EVENT_SCHEMA, sequence: row.sequence + 1, previousDigest: row.head,
        context, commitObservedAt: checkCommitTime(), commitValidThrough: transition.commitValidThrough,
        command: request, beforeStateDigest: row.state_digest, afterStateDigest: afterDigest, result: transition.result});
      mirrorState(this.#db, transition.state);
      this.#db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(event.sequence, event.digest, event.previousDigest, canonicalJson(event));
      this.#db.prepare('UPDATE coordinator SET state_json=?,state_digest=?,revision=?,sequence=?,head=?,last_time=? WHERE singleton=1').run(canonicalJson(transition.state), afterDigest, transition.state.revision, event.sequence, event.digest, context.now);
      const checkedAt = checkCommitTime();
      this.#db.prepare('UPDATE coordinator SET last_time=? WHERE singleton=1').run(checkedAt);
      this.#db.exec('COMMIT'); transaction = false;
      return detach(transition.result);
    } catch (error) {
      if (transaction) try {this.#db.exec('ROLLBACK');} catch {}
      throw storageError(error);
    } finally {this.#executing = false;}
  }
  async exportEvidence(token: string, options: {sourceRevision?: string} = {}): Promise<CapitalPackage> {
    this.#authenticate(token);
    if (this.#executing) throw new CapitalStorageError('CAPITAL_STORAGE_BUSY');
    this.#db.exec('BEGIN');
    let row, events: CapitalEvent[];
    try {
      row = this.#row();
      events = this.#db.prepare('SELECT payload_json FROM events ORDER BY sequence').all().map(r => parseJson(r.payload_json as string) as CapitalEvent);
      if (events.length !== row.sequence || (events.at(-1)?.digest ?? null) !== row.head) throw new CapitalStorageError('CAPITAL_STORAGE_EVENT_INTEGRITY');
      this.#db.exec('COMMIT');
    } catch (error) {try {this.#db.exec('ROLLBACK');} catch {} throw storageError(error);}
    return sealCapitalPackage({sourceRevision: options.sourceRevision ?? 'UNRECORDED', config: parseJson(row.config_json) as Config,
      actors: parseCapitalActors(parseJson(row.actors_json)), initialStateDigest: row.initial_state_digest,
      events, finalStateDigest: row.state_digest, head: row.head});
  }
  close(): void {
    if (this.#executing) throw new CapitalStorageError('CAPITAL_STORAGE_BUSY');
    this.#db.close();
  }
}
