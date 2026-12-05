/** Operator records only. F3 remains the sole authority for active policies and capital. */
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {canonicalJson, parseJson} from '../json-codec.ts';
import {decimalToRaw, rawToDecimal} from '../amounts.ts';
import {address, hash32, rawAmount, positiveAmount, requireRecord} from '../values.ts';
import {detach, exactFields, identifier, timestamp} from '../outcome-contracts.ts';
import {capitalRevision, createSharedPolicy, type CapitalState, type SharedCapitalPolicy} from '../capital-contracts.ts';

export const TOWER_AUTHORING_VERSION = 'aftercheck.tower-authoring.v1';
export const TOWER_ACTORS = ['clock', 'echo', 'tide'] as const;
export interface TowerAsset {environmentId: string; chainId: number; address: string; decimals: number;}
export interface ObligationInput {id: string; label: string; amountDecimal: string; dueAt: number; sourceLabel: string;}
export interface TowerDraftInput {
  title: string; asset: TowerAsset; obligations: ObligationInput[];
  bufferDecimal: string; maxTradeDecimal: string; enabledAgents: string[];
}
export interface TowerDraft {
  id: string; revision: number; createdAt: number; input: TowerDraftInput;
  obligations: (ObligationInput & {amountRaw: string})[]; bufferRaw: string; maxTradeRaw: string;
  summary: {obligationsRaw: string; bufferRaw: string; reserveFloorRaw: string};
}
export interface TowerReview {
  id: string; draftId: string; reviewedAt: number; expectedLaneRevision: number;
  draft: TowerDraft; policy: SharedCapitalPolicy;
}
export interface TowerActivation {id: string; review: TowerReview; policyId: string; requestedAt: number; reasonCode: string | null;}
export interface TowerActivity {sequence: number; id: string; kind: string; occurredAt: number; relatedId: string | null; detail: unknown;}
interface AuthoringState {
  schemaVersion: typeof TOWER_AUTHORING_VERSION; identity: TowerAsset; revision: number;
  draft: TowerDraft; reviews: TowerReview[]; activations: TowerActivation[]; activity: TowerActivity[];
}
interface RequestRow {request_digest: string; status: string; result_json: string | null;}
const digest = (domain: string, value: unknown): string => '0x' + createHash('sha256').update(canonicalJson({domain, value})).digest('hex');
function label(value: unknown, maximum: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > maximum || /[\u0000-\u001f\u007f]/.test(value)) throw new TypeError('TOWER_INVALID_LABEL');
  return value;
}
export function parseTowerAsset(input: unknown): TowerAsset {
  const a = requireRecord(input, 'asset'); exactFields(a, ['environmentId', 'chainId', 'address', 'decimals']);
  if (!Number.isSafeInteger(a.chainId) || (a.chainId as number) < 1 || !Number.isInteger(a.decimals) || (a.decimals as number) < 0 || (a.decimals as number) > 255) throw new TypeError('TOWER_ASSET_IDENTITY');
  return {environmentId: hash32(a.environmentId), chainId: a.chainId as number, address: address(a.address), decimals: a.decimals as number};
}
/** The only new financial projection is an exact sum of operator obligations and buffer. */
export function projectTowerDraft(input: unknown, identityInput: TowerAsset, revision: number, createdAt: number): TowerDraft {
  const d = requireRecord(detach(input), 'draft');
  exactFields(d, ['title', 'asset', 'obligations', 'bufferDecimal', 'maxTradeDecimal', 'enabledAgents']);
  const asset = parseTowerAsset(d.asset), identity = parseTowerAsset(identityInput);
  if (canonicalJson(asset) !== canonicalJson(identity)) throw new TypeError('TOWER_UNSUPPORTED_DENOMINATION');
  if (!Array.isArray(d.obligations) || d.obligations.length < 1 || d.obligations.length > 32) throw new TypeError('TOWER_OBLIGATION_LIMIT');
  const obligations = d.obligations.map(item => {
    const o = requireRecord(item, 'obligation'); exactFields(o, ['id', 'label', 'amountDecimal', 'dueAt', 'sourceLabel']);
    const amountRaw = decimalToRaw(o.amountDecimal, asset.decimals);
    positiveAmount(amountRaw);
    return {id: identifier(o.id), label: label(o.label, 100), amountDecimal: rawToDecimal(amountRaw, asset.decimals),
      dueAt: timestamp(o.dueAt), sourceLabel: label(o.sourceLabel, 160), amountRaw};
  });
  if (new Set(obligations.map(o => o.id)).size !== obligations.length) throw new TypeError('TOWER_DUPLICATE_OBLIGATION');
  const bufferRaw = decimalToRaw(d.bufferDecimal, asset.decimals), maxTradeRaw = decimalToRaw(d.maxTradeDecimal, asset.decimals);
  positiveAmount(maxTradeRaw);
  const obligationsRaw = rawAmount(obligations.reduce((sum, o) => sum + BigInt(o.amountRaw), 0n).toString()).toString();
  const reserveFloorRaw = rawAmount((BigInt(obligationsRaw) + BigInt(bufferRaw)).toString()).toString();
  if (!Array.isArray(d.enabledAgents) || d.enabledAgents.length < 1 || d.enabledAgents.length > 3 ||
      d.enabledAgents.some(a => !TOWER_ACTORS.includes(a)) || new Set(d.enabledAgents).size !== d.enabledAgents.length) throw new TypeError('TOWER_PERMITTED_AGENTS');
  const enabledAgents = d.enabledAgents as string[];
  const normalized: TowerDraftInput = {title: label(d.title, 100), asset, obligations: obligations.map(({amountRaw: _, ...o}) => o),
    bufferDecimal: rawToDecimal(bufferRaw, asset.decimals), maxTradeDecimal: rawToDecimal(maxTradeRaw, asset.decimals),
    enabledAgents: TOWER_ACTORS.filter(a => enabledAgents.includes(a))};
  const value = {revision: capitalRevision(revision), createdAt: timestamp(createdAt), input: normalized, obligations,
    bufferRaw, maxTradeRaw, summary: {obligationsRaw, bufferRaw, reserveFloorRaw}};
  return {...value, id: digest('aftercheck.tower-draft.v1', value)};
}
export function defaultTowerDraft(identity: TowerAsset, now: number): TowerDraftInput {
  return {title: 'Tomorrow Is Payday', asset: {...identity}, obligations: [
    {id: 'payroll', label: 'Payroll', amountDecimal: '250000', dueAt: now + 86400, sourceLabel: 'Fictional local demonstration'},
    {id: 'suppliers', label: 'Supplier payments', amountDecimal: '100000', dueAt: now + 86400, sourceLabel: 'Fictional local demonstration'}
  ], bufferDecimal: '50000', maxTradeDecimal: '400000', enabledAgents: [...TOWER_ACTORS]};
}
function databasePath(directoryInput: string): string {
  const directory = resolve(directoryInput);
  if (!existsSync(directory)) mkdirSync(directory, {mode: 0o700});
  const stat = lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(directory) !== directory ||
      (process.platform !== 'win32' && (stat.mode & 0o077))) throw new Error('TOWER_AUTHORING_PATH_UNSAFE');
  const path = join(directory, 'authoring.sqlite');
  for (const candidate of [path, path + '-wal', path + '-shm', path + '-journal']) {
    if (!existsSync(candidate)) continue;
    const file = lstatSync(candidate);
    if (!file.isFile() || file.isSymbolicLink() || file.nlink !== 1 ||
        (process.platform !== 'win32' && (file.mode & 0o077))) throw new Error('TOWER_AUTHORING_PATH_UNSAFE');
  }
  return path;
}
/** A write-ahead review/activation association survives a crash between the two stores.
 * Its status is derived from the actual F3 policy list on every read. No second active flag. */
export class TowerAuthoringStore {
  #db: DatabaseSync;
  constructor(directory: string, identityInput: TowerAsset, now = Math.floor(Date.now() / 1000)) {
    const identity = parseTowerAsset(identityInput), path = databasePath(directory), creating = !existsSync(path);
    if (creating) closeSync(openSync(path, 'wx', 0o600));
    this.#db = new DatabaseSync(path, {timeout: 1500, enableForeignKeyConstraints: true, allowExtension: false});
    this.#db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA journal_mode=WAL;');
    if (creating) {
      const state: AuthoringState = {schemaVersion: TOWER_AUTHORING_VERSION, identity, revision: 1,
        draft: projectTowerDraft(defaultTowerDraft(identity, now), identity, 1, now), reviews: [], activations: [], activity: []};
      this.#db.exec('BEGIN IMMEDIATE');
      try {
        this.#db.exec(`CREATE TABLE authoring (singleton INTEGER PRIMARY KEY CHECK(singleton=1), payload TEXT NOT NULL, digest TEXT NOT NULL) STRICT;
          CREATE TABLE requests (request_key TEXT PRIMARY KEY, request_digest TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT) STRICT;
          PRAGMA user_version=1;`);
        this.#db.prepare('INSERT INTO authoring VALUES (1,?,?)').run(canonicalJson(state), digest(TOWER_AUTHORING_VERSION, state));
        this.#db.exec('COMMIT');
      } catch (error) {this.#db.exec('ROLLBACK'); this.#db.close(); throw error;}
    }
    for (const p of [path, path + '-wal', path + '-shm']) if (existsSync(p)) chmodSync(p, 0o600);
    if (this.#db.prepare('PRAGMA user_version').get()?.user_version !== 1 || canonicalJson(this.read().identity) !== canonicalJson(identity)) {
      this.#db.close(); throw new Error('TOWER_AUTHORING_IDENTITY');
    }
  }
  read(): AuthoringState {
    const row = this.#db.prepare('SELECT payload,digest FROM authoring WHERE singleton=1').get();
    if (!row) throw new Error('TOWER_AUTHORING_UNAVAILABLE');
    const state = parseJson(row.payload as string) as AuthoringState;
    if (row.digest !== digest(TOWER_AUTHORING_VERSION, state)) throw new Error('TOWER_AUTHORING_INTEGRITY');
    return state;
  }
  #write<T>(expectedRevision: number | null, change: (state: AuthoringState) => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const state = this.read();
      if (expectedRevision !== null && state.revision !== capitalRevision(expectedRevision)) throw new Error('TOWER_STALE_AUTHORING_REVISION');
      const result = change(state), detached = result === undefined ? result : detach(result); state.revision++;
      this.#db.prepare('UPDATE authoring SET payload=?,digest=? WHERE singleton=1').run(canonicalJson(state), digest(TOWER_AUTHORING_VERSION, state));
      this.#db.exec('COMMIT'); return detached;
    } catch (error) {this.#db.exec('ROLLBACK'); throw error;}
  }
  #event(state: AuthoringState, kind: string, relatedId: string | null, detail: unknown, now: number): TowerActivity {
    if (state.activity.length >= 512) throw new Error('TOWER_ACTIVITY_LIMIT');
    const value = {sequence: state.activity.length + 1, kind, occurredAt: timestamp(now), relatedId, detail: detach(detail)};
    const event = {...value, id: digest('aftercheck.tower-activity.v1', value)}; state.activity.push(event); return event;
  }
  saveDraft(input: unknown, expectedRevision: number, now: number): TowerDraft {
    const current = this.read(), draft = projectTowerDraft(input, current.identity, current.draft.revision + 1, now);
    return this.#write(expectedRevision, state => {state.draft = draft; this.#event(state, 'DRAFT_SAVED', draft.id, draft.summary, now); return draft;});
  }
  async review(capital: CapitalState, profileRef: string, expectedRevision: number, now: number): Promise<TowerReview> {
    const state = this.read(), draft = state.draft;
    if (state.revision !== expectedRevision) throw new Error('TOWER_STALE_AUTHORING_REVISION');
    const policy = await createSharedPolicy({schemaVersion: 'aftercheck.shared-capital-policy.v1', laneId: capital.lane.laneId,
      revision: capital.policies.length + 1, ownerActorId: 'operator', profileRef, reserveFloorRaw: draft.summary.reserveFloorRaw,
      maxSnapshotAgeSeconds: 600, permittedActors: draft.input.enabledAgents.map(actorId => ({actorId, maxDebitRaw: draft.maxTradeRaw,
        strategy: actorId.toUpperCase() as 'CLOCK' | 'ECHO' | 'TIDE'})), createdAt: now,
      finalityRule: capital.config.sourceClass === 'SYNTHETIC' ? 'SYNTHETIC' : 'LOCAL_CANONICAL'});
    const value = {draftId: draft.id, reviewedAt: now, expectedLaneRevision: capital.revision, draft, policy};
    const review = {...value, id: digest('aftercheck.tower-review.v1', value)};
    return this.#write(expectedRevision, latest => {
      if (latest.reviews.length >= 64) throw new Error('TOWER_REVIEW_LIMIT');
      latest.reviews.push(review); this.#event(latest, 'MANDATE_REVIEWED', review.id, {policyId: policy.id, draftId: draft.id}, now); return review;
    });
  }
  prepareActivation(reviewId: string, capital: CapitalState, now: number): TowerActivation {
    return this.#write(null, state => {
      const review = state.reviews.find(r => r.id === reviewId);
      if (!review || review.draftId !== state.draft.id || state.reviews.at(-1)?.id !== review.id) throw new Error('TOWER_REVIEW_REQUIRED');
      if (review.expectedLaneRevision !== capital.revision) throw new Error('TOWER_REVIEW_LANE_CHANGED');
      if (state.activations.some(a => a.review.id === reviewId)) throw new Error('TOWER_REVIEW_ALREADY_SUBMITTED');
      const value = {review, policyId: review.policy.id, requestedAt: timestamp(now), reasonCode: null};
      const activation = {...value, id: digest('aftercheck.tower-activation.v1', {reviewId: review.id, policyId: value.policyId, requestedAt: value.requestedAt})};
      state.activations.push(activation); this.#event(state, 'ACTIVATION_REQUESTED', activation.id, {policyId: activation.policyId}, now); return activation;
    });
  }
  finishActivation(id: string, reasonCode: string, now: number): void {
    this.#write(null, state => {
      const activation = state.activations.find(a => a.id === id); if (!activation) throw new Error('TOWER_ACTIVATION_UNKNOWN');
      activation.reasonCode = identifier(reasonCode);
      this.#event(state, 'ACTIVATION_RESULT_RECORDED', id, {reasonCode}, now);
    });
  }
  view(capital: CapitalState) {
    const state = this.read(), history = state.activations.map(a => ({...a,
      status: capital.lane.activePolicyId === a.policyId ? 'ACTIVE' : capital.policies.some(p => p.id === a.policyId) ? 'SUPERSEDED' :
        a.reasonCode ? 'REJECTED' : 'PENDING'}));
    return {revision: state.revision, draft: state.draft, review: state.reviews.at(-1) ?? null, history,
      summary: state.draft.summary, activity: state.activity, authority: 'ACTIVATION_ESTABLISHED_ONLY_BY_CAPITAL_STORE'};
  }
  recordActivity(kind: string, relatedId: string | null, detail: unknown, now: number): TowerActivity {
    return this.#write(null, state => this.#event(state, identifier(kind), relatedId, detail, now));
  }
  /** Reserve a command before any side effect. A crash leaves uncertainty, never automatic re-execution. */
  beginRequest(key: string, request: unknown): {fresh: boolean; status: string; historicalResult: unknown} {
    identifier(key); const requestDigest = digest('aftercheck.tower-command.v1', request);
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const old = this.#db.prepare('SELECT request_digest,status,result_json FROM requests WHERE request_key=?').get(key) as unknown as RequestRow | undefined;
      if (old) {
        if (old.request_digest !== requestDigest) throw new Error('TOWER_IDEMPOTENCY_CONFLICT');
        this.#db.exec('COMMIT');
        return {fresh: false, status: old.status, historicalResult: old.result_json === null ? null : parseJson(old.result_json)};
      }
      const count = this.#db.prepare('SELECT count(*) AS n FROM requests').get()!.n as number;
      if (count >= 512) throw new Error('TOWER_REQUEST_LIMIT');
      this.#db.prepare('INSERT INTO requests VALUES (?, ?, ?, NULL)').run(key, requestDigest, 'STARTED');
      this.#db.exec('COMMIT'); return {fresh: true, status: 'STARTED', historicalResult: null};
    } catch (error) {try {this.#db.exec('ROLLBACK');} catch {} throw error;}
  }
  finishRequest(key: string, result: unknown): void {
    const changed = this.#db.prepare('UPDATE requests SET status=?,result_json=? WHERE request_key=? AND status=?')
      .run('COMPLETED', canonicalJson(result), identifier(key), 'STARTED');
    if (changed.changes !== 1) throw new Error('TOWER_REQUEST_STATE');
  }
  close(): void {this.#db.close();}
}
