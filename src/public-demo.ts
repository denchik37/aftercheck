/** Browser-compatible historical replay and display projection. No transport,
 * live coordinator, filesystem, wallet, signing or acquisition capability. */
import {parseJson, canonicalJson} from './json-codec.ts';
import {immutable} from './outcome-contracts.ts';
import {requireRecord} from './values.ts';
import {replayOutcomePackage} from './outcome-package.ts';
import {operationFeedback} from './outcome-feedback.ts';
import {replayCapitalPackage, type CapitalPackage} from './capital-package.ts';
import {createCapitalState, applyCapitalCommand, getCapitalView} from './capital-engine.ts';
import {capitalCapacity} from './capital-contracts.ts';
import {validateLocalCapitalObservation} from './capital-observation.ts';
import {projectOperationJournal} from './outcome-lineage.ts';
import {replayConformance} from './conformance-package.ts';
import {compatibilityView} from './conformance-presentation.ts';

export const MAX_PUBLIC_REPLAY_BYTES = 8_000_000;
function parsedPackage(input: unknown): Record<string, unknown> {
  return requireRecord(parseJson(typeof input === 'string' ? input : canonicalJson(input), MAX_PUBLIC_REPLAY_BYTES), 'public replay package');
}
function commandKind(input: unknown): string {
  const kind = requireRecord(input, 'retained capital command').kind;
  if (typeof kind !== 'string') throw new TypeError('PUBLIC_REPLAY_COMMAND_KIND');
  return kind;
}
// One byte-identical retained input may be inspected at several checkpoints.
// Cache only a completed validated package and one prefix; changed bytes must
// pass the complete replay again. This is not a live coordinator or state store.
type CapitalReplay = Awaited<ReturnType<typeof replayCapitalPackage>>;
type RetainedCapital = {text:string; package:CapitalPackage; replay:CapitalReplay;
  prefix:{sequence:number; state:CapitalReplay['state']}};
let retainedCapital: RetainedCapital | null = null;
async function validatedCapital(input: unknown): Promise<RetainedCapital> {
  const text = typeof input === 'string' ? input : canonicalJson(input);
  if (retainedCapital?.text === text) return retainedCapital;
  const parsed = parsedPackage(text), replay = await replayCapitalPackage(parsed);
  const result = {text,package:parsed as unknown as CapitalPackage,replay,
    prefix:{sequence:replay.eventCount,state:replay.state}};
  retainedCapital = result;
  return result;
}

/** Same full result as scripts/control-tower/replay.mjs, never a supplied verdict. */
export async function replayPublicPackage(input: unknown) {
  const parsed = parsedPackage(input);
  let kind: 'operation' | 'capital' | 'conformance', result: unknown;
  if (parsed.schemaVersion === 'aftercheck.outcome-package.v1') {
    kind = 'operation';
    const replayed = await replayOutcomePackage(parsed);
    result = {...replayed, feedback: await operationFeedback(replayed.record)};
  } else if (parsed.schemaVersion === 'aftercheck.capital-package.v1') {
    kind = 'capital'; result = await replayCapitalPackage(parsed);
  } else if (parsed.schemaVersion === 'aftercheck.conformance-package.v1') {
    kind = 'conformance';
    const p = await replayConformance(parsed);
    result = {package: p, report: p.report, view: compatibilityView(p.report)};
  } else throw new TypeError('PUBLIC_REPLAY_PACKAGE_KIND');
  return {schemaVersion:'aftercheck.control-tower-replay.v1',kind,status:'REPRODUCED',historicalOnly:true,
    createsReservation:false,currentCapacityEstablished:false,executionAuthorized:false,result};
}

/** Recompute the complete package before selecting a retained checkpoint.
 * A checkpoint is a prefix of actual committed events, never a new command.
 * Display times remain captured times and do not renew historical authority. */
export async function deriveDisplay(input: unknown, throughSequence?: number) {
  const validated = await validatedCapital(input), replayed = validated.replay, p = validated.package;
  const sequence = throughSequence ?? p.events.length;
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > p.events.length) throw new TypeError('PUBLIC_REPLAY_CHECKPOINT');
  let state = replayed.state;
  if (sequence !== p.events.length) {
    const reuse = validated.prefix.sequence <= sequence;
    state = reuse ? validated.prefix.state : await createCapitalState(p.config);
    for (const event of p.events.slice(reuse ? validated.prefix.sequence : 0, sequence)) state = (await applyCapitalCommand(state, event.command, event.context)).state;
  }
  validated.prefix = {sequence,state};
  const events = p.events.slice(0, sequence), evaluatedAt = events.at(-1)!.commitObservedAt;
  const capital = await getCapitalView(state, evaluatedAt);
  const operations = await Promise.all(state.operations.map(async operation => {
    const projected = await projectOperationJournal(operation.journal), record = projected.active.record;
    const feedback = await operationFeedback(record);
    const unique = new Map<string, typeof operation.journal.snapshots[number]>();
    for (const snapshot of operation.journal.snapshots) if (snapshot.record.prepared) unique.set(snapshot.record.prepared.digest, snapshot);
    const history = await Promise.all([...unique.values()].map(async snapshot => ({
      snapshotDigest: snapshot.digest, quoteRevision: snapshot.record.quote?.revision ?? null,
      evaluatedAt: snapshot.record.evaluatedAt, currentPrepared: snapshot.record.prepared?.digest === record.prepared?.digest,
      feedback: await operationFeedback(snapshot.record)
    })));
    return {operationId: operation.operationId, actorId: operation.actorId, journalHead: operation.journal.head,
      feedback, reservation: state.reservations.find(r => r.operationId === operation.operationId) ?? null,
      provenance: state.config.sourceClass === 'SYNTHETIC' ? 'SYNTHETIC_FIXTURE' : 'RETAINED_CONTROLLED_EVM', history,
      intent: record.operation.intent, ownerPolicy: record.operation.policy};
  }));
  const agents = operations.map(operation => {
    const decisions = events.filter(e => e.result.operationId === operation.operationId && commandKind(e.command) === 'ASSESS_AND_HOLD');
    const last = decisions.at(-1);
    return {actorId: operation.actorId, strategy: capital.mandate?.permittedActors.find(a => a.actorId === operation.actorId)?.strategy ?? null,
      amountInRaw: operation.intent.amountInRaw, ownerMinimumRaw: operation.ownerPolicy.minOutputRaw,
      operationId: operation.operationId, enabled: !!capital.mandate?.permittedActors.some(a => a.actorId === operation.actorId),
      result: last?.result ?? null, resultContext: last ? {sequence:last.sequence,occurredAt:last.commitObservedAt,eventDigest:last.digest} : null,
      trigger: null, triggerProvenance: 'NOT_INCLUDED_IN_COORDINATOR_EXPORT'};
  });
  const activity = events.map(e => ({id:e.digest,sequence:e.sequence,source:'CAPITAL',kind:commandKind(e.command),occurredAt:e.commitObservedAt,
    actorId:e.context.actorId,operationId:e.result.operationId,revision:e.result.revision,reasonCode:e.result.reasonCode,decision:e.result.decision,
    detail:{references:e.result.references,capacityBefore:e.result.capacityBefore,capacityAfter:e.result.capacityAfter,
      reservationId:e.result.reservationId,reservationState:e.result.reservationState,idempotentReplay:e.result.idempotentReplay}}));
  const firstObservation = state.snapshots[0] ? await validateLocalCapitalObservation(state.snapshots[0].observation,state.config) : null;
  const proposedDemandRaw = operations.filter(o => o.feedback.references.quoteDigest !== null)
    .reduce((sum,o) => sum + BigInt(o.intent.amountInRaw),0n).toString();
  const firstOperation = operations[0];
  return immutable({schemaVersion:'aftercheck.public-demo-state.v1',mode:'RETAINED_EVIDENCE',historicalOnly:true,
    sourceRevision:replayed.sourceRevision,packageDigest:replayed.packageDigest,sequence,totalEvents:p.events.length,evaluatedAt,
    identity:{environmentId:state.lane.environmentId,environment:state.config.environment,chainId:state.config.environment.chainId,
      account:state.config.account,inputAsset:{address:state.config.inputAsset,symbol:'TEST-IN',decimals:capital.snapshot?.tokenDecimals ?? null},
      outputAsset:{address:firstOperation?.ownerPolicy.tokenOut ?? null,symbol:'TEST-OUT',decimals:firstOperation ? 18 : null},
      source:state.config.sourceClass,sourceLabel:state.config.sourceClass === 'SYNTHETIC'
        ? 'Explicitly synthetic retained test fixture; no financial value' : 'Retained disposable local EVM execution; no financial value',
      decimalsProvenance:'RELEASE_QUALIFIED_LOCAL_TEST_TOKEN'},
    capital,initialSnapshot:firstObservation,agents,operations,activity,
    summary:{proposedDemandRaw,initialCapacityRaw:firstObservation && capital.mandate
      ? capitalCapacity(firstObservation.balanceRaw,capital.mandate.reserveFloorRaw,[]).advisoryAvailableRaw : null},
    authoringRecordIncluded:false,createsReservation:false,currentCapacityEstablished:false,executionAuthorized:false});
}
