/** Versioned F3 contracts. Financial strings are exact raw units; no spending authority. */
import {address, hash32, rawAmount, positiveAmount, requireRecord} from './values.ts';
import {canonicalJson} from './json-codec.ts';
import {detach, exactFields, identifier, immutable, outcomeDigest, timestamp} from './outcome-contracts.ts';
import {parseOutcomeEnvironment, environmentIdentity, accountReference, assetReference,
  type OutcomeEnvironment, type OperationJournal, type SettlementFacingFacts} from './outcome-lineage.ts';
import type {OutcomeActionPorts} from './outcome-action-ports.ts';

export const CAPITAL_VERSION = 'aftercheck-capital/1.0.0';
export const MAX_CAPITAL_COMMAND_BYTES = 8_000_000;
export const MAX_CAPITAL_EVENTS = 512;
export type CapitalSource = 'LOCAL_EVM' | 'SYNTHETIC';
export type CapitalRole = 'OPERATOR' | 'AGENT';
export interface CapitalContext {actorId: string; role: CapitalRole; now: number;}
export interface CapitalConfig {
  schemaVersion: 'aftercheck.capital-config.v1'; coordinationDomain: string;
  sourceClass: CapitalSource; environment: OutcomeEnvironment; account: string; inputAsset: string; maxOutstanding: number;
}
export interface CapitalLane {
  laneId: string; environmentId: string; accountKey: string; inputAssetKey: string;
  activePolicyId: string | null; snapshotId: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'FROZEN'; freezeReasons: string[];
}
export interface SharedCapitalPolicy {
  schemaVersion: 'aftercheck.shared-capital-policy.v1'; laneId: string; revision: number;
  ownerActorId: string; profileRef: string; reserveFloorRaw: string; maxSnapshotAgeSeconds: number;
  permittedActors: {actorId: string; maxDebitRaw: string; strategy: 'CLOCK' | 'ECHO' | 'TIDE' | 'REFERENCE'}[];
  createdAt: number; finalityRule: 'LOCAL_CANONICAL' | 'SYNTHETIC'; id: string;
}
export interface CapitalSnapshot {
  schemaVersion: 'aftercheck.capital-snapshot.v1'; laneId: string; previousSnapshotId: string | null;
  observation: unknown; id: string;
}
export interface CapitalCapacity {
  balanceRaw: string; reserveFloorRaw: string; outstandingRaw: string; signedCapacityRaw: string;
  advisoryAvailableRaw: string; deficitRaw: string;
  conservativeDoubleCountingPossible: boolean;
}
export type ReservationState = 'HELD_UNHANDED' | 'HANDOFF_STARTED' | 'SUBMISSION_UNCERTAIN' | 'PENDING' |
  'SETTLED_AWAITING_SNAPSHOT' | 'CLOSED_SETTLED' | 'CLOSED_UNUSED' | 'DISPUTED';
export interface CapitalOperation {
  operationId: string; actorId: string; approvedPolicyDigest: string; approvedIntentDigest: string;
  journal: OperationJournal;
}
export interface CapitalReservation {
  id: string; laneId: string; operationId: string; actorId: string; state: ReservationState;
  sharedPolicyId: string; snapshotId: string; requestedDebitRaw: string; createdAt: number; expiresAt: number;
  intentDigest: string; policyDigest: string; quoteRef: string; preparedRef: string; profileRef: string;
  admissionAssessmentRef: string; handoffAssessmentRef: string | null; journalHead: string;
  attemptId: string | null; transactionHashes: string[]; settlement: SettlementFacingFacts | null;
  closedSnapshotId: string | null; reasonCode: string;
}
export interface CapitalResult {
  schemaVersion: 'aftercheck.capital-result.v1'; decision: 'ACCEPTED' | 'DENIED' | 'UNAVAILABLE'; reasonCode: string;
  revision: number; laneId: string; operationId: string | null; reservationId: string | null;
  reservationState: ReservationState | null; requestedDebitRaw: string | null;
  capacityBefore: CapitalCapacity | null; capacityAfter: CapitalCapacity | null;
  references: {sharedPolicyId: string | null; snapshotId: string | null; journalHead: string | null;
    intentDigest: string | null; preparedRef: string | null; assessmentRef: string | null};
  executionAuthorized: false; idempotentReplay: boolean;
  historicalResult: CapitalResult | null;
  current: {revision: number; reservationState: ReservationState | null};
}
export interface CapitalIdempotency {
  actorId: string; key: string; requestDigest: string; result: CapitalResult;
}
export interface CapitalState {
  schemaVersion: 'aftercheck.capital-state.v1'; config: CapitalConfig; revision: number; updatedAt: number | null; lane: CapitalLane;
  policies: SharedCapitalPolicy[]; snapshots: CapitalSnapshot[]; operations: CapitalOperation[];
  reservations: CapitalReservation[]; idempotency: CapitalIdempotency[];
}
type BaseCommand = {idempotencyKey: string; expectedLaneRevision: number};
export type CapitalCommand = BaseCommand & (
  | {kind: 'ACTIVATE_POLICY'; policy: SharedCapitalPolicy}
  | {kind: 'REGISTER_OPERATION' | 'UPDATE_OPERATION'; journal: OperationJournal}
  | {kind: 'RECONCILE_SNAPSHOT'; snapshot: CapitalSnapshot; settlementReservationIds: string[]}
  | {kind: 'ASSESS_AND_HOLD'; operationId: string; expectedJournalHead: string}
  | {kind: 'HANDOFF'; reservationId: string; expectedJournalHead: string; attemptId: string}
  | {kind: 'MARK_UNCERTAIN'; reservationId: string; reasonCode: string}
  | {kind: 'OBSERVE_OPERATION'; journal: OperationJournal; reservationId: string}
  | {kind: 'CANCEL_UNUSED' | 'EXPIRE_UNUSED'; reservationId: string}
  | {kind: 'PAUSE' | 'RESUME'}
  | {kind: 'INVALIDATE'; reservationId: string | null; reasonCode: string}
);

export function capitalRevision(input: unknown): number {
  if (!Number.isSafeInteger(input) || (input as number) < 0 || (input as number) >= Number.MAX_SAFE_INTEGER)
    throw new TypeError('CAPITAL_INVALID_REVISION');
  return input as number;
}
export function capitalReason(input: unknown): string {
  if (typeof input !== 'string' || !/^[A-Z][A-Z0-9_]{0,95}$/.test(input)) throw new TypeError('CAPITAL_INVALID_REASON');
  return input;
}
export function parseCapitalConfig(input: unknown): CapitalConfig {
  const c = requireRecord(detach(input), 'capital config');
  exactFields(c, ['schemaVersion', 'coordinationDomain', 'sourceClass', 'environment', 'account', 'inputAsset', 'maxOutstanding']);
  if (c.schemaVersion !== 'aftercheck.capital-config.v1' || !['LOCAL_EVM', 'SYNTHETIC'].includes(c.sourceClass as string))
    throw new TypeError('CAPITAL_CONFIG_SCHEMA');
  const environment = parseOutcomeEnvironment(c.environment);
  if (environment.kind !== 'LOCAL_EVM') throw new TypeError('CAPITAL_LOCAL_ENVIRONMENT_ONLY');
  if ((c.sourceClass === 'SYNTHETIC') !== environment.instanceId!.startsWith('synthetic-'))
    throw new TypeError('CAPITAL_SOURCE_NAMESPACE_MISMATCH');
  if (!Number.isInteger(c.maxOutstanding) || (c.maxOutstanding as number) < 1 || (c.maxOutstanding as number) > 64)
    throw new TypeError('CAPITAL_OUTSTANDING_LIMIT');
  return immutable({schemaVersion: 'aftercheck.capital-config.v1', coordinationDomain: identifier(c.coordinationDomain),
    sourceClass: c.sourceClass as CapitalSource, environment, account: address(c.account), inputAsset: address(c.inputAsset),
    maxOutstanding: c.maxOutstanding as number});
}
export async function capitalLaneIdentity(configInput: unknown): Promise<CapitalLane> {
  const c = parseCapitalConfig(configInput), environmentId = await environmentIdentity(c.environment);
  return {laneId: await outcomeDigest({domain: 'aftercheck.capital-lane.v1', value: {
    coordinationDomain: c.coordinationDomain, environmentId, chainId: c.environment.chainId, account: c.account, inputAsset: c.inputAsset}}),
    environmentId, accountKey: await accountReference(c.environment, c.account), inputAssetKey: await assetReference(c.environment, c.inputAsset),
    activePolicyId: null, snapshotId: null, status: 'PAUSED', freezeReasons: []};
}
export async function createSharedPolicy(input: Omit<SharedCapitalPolicy, 'id'>): Promise<SharedCapitalPolicy> {
  const p = requireRecord(detach(input), 'shared capital policy');
  exactFields(p, ['schemaVersion','laneId','revision','ownerActorId','profileRef','reserveFloorRaw','maxSnapshotAgeSeconds','permittedActors','createdAt','finalityRule']);
  if (p.schemaVersion !== 'aftercheck.shared-capital-policy.v1' || !['LOCAL_CANONICAL','SYNTHETIC'].includes(p.finalityRule as string))
    throw new TypeError('CAPITAL_POLICY_SCHEMA');
  const revision = capitalRevision(p.revision);
  if (revision < 1 || !Number.isInteger(p.maxSnapshotAgeSeconds) || (p.maxSnapshotAgeSeconds as number) < 1 || (p.maxSnapshotAgeSeconds as number) > 3600)
    throw new TypeError('CAPITAL_POLICY_LIMITS');
  if (!Array.isArray(p.permittedActors) || p.permittedActors.length < 1 || p.permittedActors.length > 16) throw new TypeError('CAPITAL_POLICY_ACTORS');
  const actors = p.permittedActors.map(value => {
    const a = requireRecord(value, 'permitted actor'); exactFields(a, ['actorId','maxDebitRaw','strategy']);
    if (!['CLOCK','ECHO','TIDE','REFERENCE'].includes(a.strategy as string)) throw new TypeError('CAPITAL_STRATEGY');
    return {actorId: identifier(a.actorId), maxDebitRaw: positiveAmount(a.maxDebitRaw).toString(), strategy: a.strategy as SharedCapitalPolicy['permittedActors'][number]['strategy']};
  });
  if (new Set(actors.map(a => a.actorId)).size !== actors.length) throw new TypeError('CAPITAL_DUPLICATE_ACTOR');
  const value: Omit<SharedCapitalPolicy, 'id'> = {schemaVersion:'aftercheck.shared-capital-policy.v1',laneId:hash32(p.laneId),revision,
    ownerActorId:identifier(p.ownerActorId),profileRef:hash32(p.profileRef),reserveFloorRaw:rawAmount(p.reserveFloorRaw).toString(),
    maxSnapshotAgeSeconds:p.maxSnapshotAgeSeconds as number,permittedActors:actors,createdAt:timestamp(p.createdAt),finalityRule:p.finalityRule as SharedCapitalPolicy['finalityRule']};
  return immutable({...value,id:await outcomeDigest({domain:'aftercheck.shared-capital-policy.v1',value})});
}
export async function parseSharedPolicy(input: unknown): Promise<SharedCapitalPolicy> {
  const p = requireRecord(detach(input), 'shared capital policy'), {id, ...payload} = p;
  const parsed = await createSharedPolicy(payload as unknown as Omit<SharedCapitalPolicy,'id'>);
  if (id !== parsed.id) throw new TypeError('CAPITAL_POLICY_DIGEST'); return parsed;
}
export async function createCapitalSnapshot(input: Omit<CapitalSnapshot,'id'>): Promise<CapitalSnapshot> {
  const p = requireRecord(detach(input), 'capital snapshot');
  exactFields(p,['schemaVersion','laneId','previousSnapshotId','observation']);
  if (p.schemaVersion !== 'aftercheck.capital-snapshot.v1') throw new TypeError('CAPITAL_SNAPSHOT_SCHEMA');
  const value: Omit<CapitalSnapshot,'id'> = {schemaVersion:'aftercheck.capital-snapshot.v1',laneId:hash32(p.laneId),
    previousSnapshotId:p.previousSnapshotId === null ? null : hash32(p.previousSnapshotId),observation:detach(p.observation)};
  return immutable({...value,id:await outcomeDigest({domain:'aftercheck.capital-snapshot.v1',value})});
}
export async function parseCapitalSnapshot(input: unknown): Promise<CapitalSnapshot> {
  const p = requireRecord(detach(input),'capital snapshot'),{id,...payload}=p;
  const parsed=await createCapitalSnapshot(payload as unknown as Omit<CapitalSnapshot,'id'>);
  if(id!==parsed.id)throw new TypeError('CAPITAL_SNAPSHOT_DIGEST');return parsed;
}
export function countsAgainstCapacity(state: ReservationState): boolean {return state !== 'CLOSED_SETTLED' && state !== 'CLOSED_UNUSED';}
export function capitalCapacity(balance: string, floor: string, reservations: readonly Pick<CapitalReservation,'requestedDebitRaw'|'state'>[]): CapitalCapacity {
  const B=rawAmount(balance),F=rawAmount(floor);
  const H=reservations.filter(r=>countsAgainstCapacity(r.state)).reduce((sum,r)=>sum+positiveAmount(r.requestedDebitRaw),0n);
  const C=B-F-H;
  return {balanceRaw:B.toString(),reserveFloorRaw:F.toString(),outstandingRaw:H.toString(),signedCapacityRaw:C.toString(),
    advisoryAvailableRaw:(C>0n?C:0n).toString(),deficitRaw:(C<0n?-C:0n).toString(),
    conservativeDoubleCountingPossible:reservations.some(r=>['HANDOFF_STARTED','SUBMISSION_UNCERTAIN','PENDING','SETTLED_AWAITING_SNAPSHOT','DISPUTED'].includes(r.state))};
}
export function parseCapitalCommand(input: unknown): CapitalCommand {
  if (new TextEncoder().encode(canonicalJson(input)).length > MAX_CAPITAL_COMMAND_BYTES) throw new RangeError('CAPITAL_COMMAND_SIZE');
  const c=requireRecord(detach(input),'capital command');
  const fields:Record<string,string[]>={ACTIVATE_POLICY:['policy'],REGISTER_OPERATION:['journal'],UPDATE_OPERATION:['journal'],
    RECONCILE_SNAPSHOT:['snapshot','settlementReservationIds'],ASSESS_AND_HOLD:['operationId','expectedJournalHead'],
    HANDOFF:['reservationId','expectedJournalHead','attemptId'],MARK_UNCERTAIN:['reservationId','reasonCode'],
    OBSERVE_OPERATION:['journal','reservationId'],CANCEL_UNUSED:['reservationId'],EXPIRE_UNUSED:['reservationId'],PAUSE:[],RESUME:[],INVALIDATE:['reservationId','reasonCode']};
  if(typeof c.kind!=='string'||!Object.hasOwn(fields,c.kind))throw new TypeError('CAPITAL_COMMAND_KIND');
  exactFields(c,['kind','idempotencyKey','expectedLaneRevision',...fields[c.kind]]);
  identifier(c.idempotencyKey);capitalRevision(c.expectedLaneRevision);
  if('operationId'in c)identifier(c.operationId);
  if('reservationId'in c&&c.reservationId!==null)hash32(c.reservationId);
  if(c.kind!=='INVALIDATE'&&'reservationId'in c&&c.reservationId===null)throw new TypeError('CAPITAL_RESERVATION_REQUIRED');
  if('expectedJournalHead'in c)hash32(c.expectedJournalHead);
  if('attemptId'in c)identifier(c.attemptId);
  if('reasonCode'in c)capitalReason(c.reasonCode);
  if('settlementReservationIds'in c){
    if(!Array.isArray(c.settlementReservationIds)||c.settlementReservationIds.length>64)throw new TypeError('CAPITAL_SETTLEMENT_LIMIT');
    c.settlementReservationIds.forEach(hash=>hash32(hash));
    if(new Set(c.settlementReservationIds).size!==c.settlementReservationIds.length)throw new TypeError('CAPITAL_DUPLICATE_SETTLEMENT');
  }
  return immutable(c as unknown as CapitalCommand);
}
export type CapitalAction = OutcomeActionPorts;
