/** Historical coordinator replay. No database, clock, networking or spending authority. */
import {canonicalJson, parseJson} from './json-codec.ts';
import {detach, exactFields, identifier, immutable, outcomeDigest, timestamp} from './outcome-contracts.ts';
import {hash32, requireRecord} from './values.ts';
import {applyCapitalCommand, createCapitalState} from './capital-engine.ts';
import {CAPITAL_VERSION, MAX_CAPITAL_EVENTS} from './capital-contracts.ts';

export const CAPITAL_PACKAGE_SCHEMA = 'aftercheck.capital-package.v1';
export const CAPITAL_EVENT_SCHEMA = 'aftercheck.capital-event.v1';
export const CAPITAL_PACKAGE_EVALUATOR = CAPITAL_VERSION;
export const MAX_CAPITAL_PACKAGE_BYTES = 8_000_000;
export {MAX_CAPITAL_EVENTS};
export interface CapitalActor {actorId: string; role: 'OPERATOR' | 'AGENT';}
type State = Awaited<ReturnType<typeof createCapitalState>>;
type Config = Parameters<typeof createCapitalState>[0];
type Command = Parameters<typeof applyCapitalCommand>[1];
type Context = Parameters<typeof applyCapitalCommand>[2];
type Result = Awaited<ReturnType<typeof applyCapitalCommand>>['result'];
export interface CapitalEvent {
  schemaVersion: typeof CAPITAL_EVENT_SCHEMA;
  sequence: number;
  previousDigest: string | null;
  context: Context;
  /** Clock sample before commit serialization, not externally attested chronology. */
  commitObservedAt: number;
  commitValidThrough: string | null;
  command: Command;
  beforeStateDigest: string;
  afterStateDigest: string;
  result: Result;
  digest: string;
}
export interface CapitalPackage {
  schemaVersion: typeof CAPITAL_PACKAGE_SCHEMA;
  evaluatorVersion: typeof CAPITAL_PACKAGE_EVALUATOR;
  sourceRevision: string;
  config: Config;
  actors: CapitalActor[];
  initialStateDigest: string;
  events: CapitalEvent[];
  finalStateDigest: string;
  head: string | null;
  trust: typeof CAPITAL_REPLAY_TRUST;
  digest: string;
}
export const CAPITAL_REPLAY_TRUST = {
  mode: 'HISTORICAL_RECOMPUTATION',
  authentication: 'RECORDED_LOCAL_ACTOR_CLAIMS_NOT_EXTERNALLY_ATTESTED',
  observations: 'RETAINED_SOURCE_CLAIMS_NOT_INDEPENDENT_CONSENSUS_PROOFS',
  currentCapacityEstablished: false,
  globalExclusivityEstablished: false,
  createsReservation: false,
  executionAuthorized: false
} as const;

export function parseCapitalActors(input: unknown): CapitalActor[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 16) throw new TypeError('CAPITAL_ACTOR_LIMIT');
  const actors = input.map(item => {
    const p = requireRecord(item, 'capital actor');
    exactFields(p, ['actorId', 'role']);
    if (p.role !== 'OPERATOR' && p.role !== 'AGENT') throw new TypeError('CAPITAL_ACTOR_ROLE');
    return {actorId: identifier(p.actorId), role: p.role} as CapitalActor;
  });
  if (new Set(actors.map(a => a.actorId)).size !== actors.length || actors.filter(a => a.role === 'OPERATOR').length !== 1) throw new TypeError('CAPITAL_ACTOR_IDENTITIES');
  return actors;
}
export async function capitalStateDigest(state: unknown): Promise<string> {
  return outcomeDigest({domain: 'aftercheck.capital-state.v1', value: state});
}
export async function sealCapitalEvent(input: Omit<CapitalEvent, 'digest'>): Promise<CapitalEvent> {
  const payload = detach(input);
  return immutable({...payload, digest: await outcomeDigest({domain: CAPITAL_EVENT_SCHEMA, value: payload})});
}
function parseSourceRevision(input: unknown): string {
  if (input === 'UNRECORDED' || typeof input === 'string' && /^[0-9a-f]{40}$/.test(input)) return input;
  throw new TypeError('CAPITAL_SOURCE_REVISION');
}
export async function sealCapitalPackage(input: Omit<CapitalPackage, 'schemaVersion' | 'evaluatorVersion' | 'trust' | 'digest'>): Promise<CapitalPackage> {
  const detached = detach(input);
  const payload: Omit<CapitalPackage, 'digest'> = {...detached, sourceRevision: parseSourceRevision(detached.sourceRevision), schemaVersion: CAPITAL_PACKAGE_SCHEMA,
    evaluatorVersion: CAPITAL_PACKAGE_EVALUATOR, trust: CAPITAL_REPLAY_TRUST};
  return immutable({...payload, digest: await outcomeDigest({domain: CAPITAL_PACKAGE_SCHEMA, value: payload})});
}

/** Recompute every committed decision; exported favorable results are comparison targets only. */
export async function replayCapitalPackage(input: unknown): Promise<{
  schemaVersion: 'aftercheck.capital-replay.v1';
  status: 'REPRODUCED';
  eventCount: number;
  sourceRevision: string;
  packageDigest: string;
  state: State;
  trust: typeof CAPITAL_REPLAY_TRUST;
}> {
  const parsed = typeof input === 'string' ? parseJson(input, MAX_CAPITAL_PACKAGE_BYTES) : detach(input);
  const p = requireRecord(parsed, 'capital package');
  exactFields(p, ['schemaVersion', 'evaluatorVersion', 'sourceRevision', 'config', 'actors', 'initialStateDigest', 'events', 'finalStateDigest', 'head', 'trust', 'digest']);
  if (p.schemaVersion !== CAPITAL_PACKAGE_SCHEMA || p.evaluatorVersion !== CAPITAL_PACKAGE_EVALUATOR) throw new TypeError('CAPITAL_PACKAGE_VERSION');
  const sourceRevision = parseSourceRevision(p.sourceRevision), actors = parseCapitalActors(p.actors);
  if (canonicalJson(p.trust) !== canonicalJson(CAPITAL_REPLAY_TRUST)) throw new TypeError('CAPITAL_PACKAGE_TRUST_SCOPE');
  if (!Array.isArray(p.events) || p.events.length > MAX_CAPITAL_EVENTS) throw new TypeError('CAPITAL_PACKAGE_EVENT_LIMIT');
  const {digest: suppliedDigest, ...payload} = p;
  if (hash32(suppliedDigest) !== await outcomeDigest({domain: CAPITAL_PACKAGE_SCHEMA, value: payload})) throw new TypeError('CAPITAL_PACKAGE_DIGEST');
  let state = await createCapitalState(p.config as Config);
  let stateDigest = await capitalStateDigest(state);
  if (stateDigest !== hash32(p.initialStateDigest)) throw new TypeError('CAPITAL_PACKAGE_INITIAL_STATE');
  let previousDigest: string | null = null, lastTime = 0;
  for (let index = 0; index < p.events.length; index++) {
    const event = requireRecord(p.events[index], 'capital event');
    exactFields(event, ['schemaVersion', 'sequence', 'previousDigest', 'context', 'commitObservedAt', 'commitValidThrough', 'command', 'beforeStateDigest', 'afterStateDigest', 'result', 'digest']);
    if (event.schemaVersion !== CAPITAL_EVENT_SCHEMA || event.sequence !== index + 1 || event.previousDigest !== previousDigest) throw new TypeError('CAPITAL_EVENT_ORDER');
    const c = requireRecord(event.context, 'capital context');
    exactFields(c, ['actorId', 'role', 'now']);
    const actor = actors.find(a => a.actorId === c.actorId && a.role === c.role);
    if (!actor) throw new TypeError('CAPITAL_EVENT_ACTOR');
    const now = timestamp(c.now);
    if (now < lastTime) throw new TypeError('CAPITAL_EVENT_TIME_ORDER');
    const commitObservedAt = timestamp(event.commitObservedAt);
    if (commitObservedAt < now || commitObservedAt - now > 30) throw new TypeError('CAPITAL_EVENT_COMMIT_WINDOW');
    const {digest, ...eventPayload} = event;
    if (hash32(digest) !== await outcomeDigest({domain: CAPITAL_EVENT_SCHEMA, value: eventPayload})) throw new TypeError('CAPITAL_EVENT_DIGEST');
    if (hash32(event.beforeStateDigest) !== stateDigest) throw new TypeError('CAPITAL_EVENT_BEFORE_STATE');
    const recomputed = await applyCapitalCommand(state, event.command as Command, {actorId: actor.actorId, role: actor.role, now} as Context);
    if (recomputed.commitValidThrough !== event.commitValidThrough ||
      (recomputed.commitValidThrough !== null && BigInt(commitObservedAt) > BigInt(recomputed.commitValidThrough))) throw new TypeError('CAPITAL_EVENT_COMMIT_FRESHNESS');
    if (canonicalJson(recomputed.result) !== canonicalJson(event.result)) throw new TypeError('CAPITAL_EVENT_DECISION_MISMATCH');
    state = recomputed.state;
    stateDigest = await capitalStateDigest(state);
    if (stateDigest !== hash32(event.afterStateDigest)) throw new TypeError('CAPITAL_EVENT_AFTER_STATE');
    previousDigest = hash32(digest); lastTime = commitObservedAt;
  }
  if (previousDigest !== p.head || stateDigest !== hash32(p.finalStateDigest)) throw new TypeError('CAPITAL_PACKAGE_FINAL_STATE');
  return immutable({schemaVersion: 'aftercheck.capital-replay.v1', status: 'REPRODUCED', eventCount: p.events.length,
    sourceRevision, packageDigest: hash32(suppliedDigest), state, trust: CAPITAL_REPLAY_TRUST});
}
