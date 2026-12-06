// Local, cooperative AGENT-only adapter. No operator runtime, signer, arbitrary
// command, external endpoint or transaction-submission interface is imported.
import {open, rename, readdir} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {CapitalStore} from '../capital-store.ts';
import {getCapitalView} from '../capital-engine.ts';
import {countsAgainstCapacity} from '../capital-contracts.ts';
import {projectOperationJournal} from '../outcome-lineage.ts';
import {operationFeedback} from '../outcome-feedback.ts';
import {exportOutcomePackage} from '../outcome-package.ts';
import {OUTCOME_PROFILE} from '../outcome-router.ts';
import {canonicalJson} from '../json-codec.ts';
import {GATEWAY_PREPARATION_SCHEMA, GATEWAY_PREPARATION_MODE, MAX_GATEWAY_PREPARATION_BYTES} from '../gateway-preparation.ts';
import {privateDirectory, readPrivateJson, towerNow} from '../../scripts/control-tower/session.mjs';
import {RESPONSE_SCHEMA, TOOLS, MAX_RESPONSE_BYTES, exactObject, isMutation, parseToolRequest, safeError} from './contract.mjs';

const MAX_RECEIPTS = 512;
const sha = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
async function durableJson(path, value, exclusive = false) {
  const text = canonicalJson(value) + '\n';
  if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) throw new Error('AGENT_RESPONSE_LIMIT');
  const target = exclusive ? path : path + '.' + randomUUID() + '.tmp';
  let handle;
  try {handle = await open(target, 'wx', 0o600); await handle.writeFile(text); await handle.sync();}
  finally {await handle?.close();}
  if (!exclusive) await rename(target, path);
  const directory = await open(dirname(path), 'r');
  try {await directory.sync();} finally {await directory.close();}
}
async function loadBinding(path) {
  await privateDirectory(dirname(resolve(path)));
  const b = await readPrivateJson(resolve(path), 200_000);
  exactObject(b, ['schemaVersion', 'sessionId', 'actorId', 'operationId', 'storeDirectory', 'credentialFile',
    'configuration', 'receiptsDirectory', 'runsDirectory', 'defaultPreparationMode']);
  if (b.schemaVersion !== 'aftercheck.agent-binding.v1' || !['GAP', 'OWNER_FLOOR'].includes(b.defaultPreparationMode) ||
      b.configuration?.environment?.kind !== 'LOCAL_EVM' || b.configuration?.environment?.chainId !== 31337)
    throw new Error('AGENT_BINDING_UNSUPPORTED');
  for (const key of ['sessionId', 'actorId', 'operationId'])
    if (typeof b[key] !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(b[key])) throw new Error('AGENT_BINDING_IDENTITY');
  for (const key of ['storeDirectory', 'receiptsDirectory', 'runsDirectory']) await privateDirectory(b[key]);
  await privateDirectory(dirname(b.credentialFile));
  const credential = await readPrivateJson(b.credentialFile, 2000);
  if (credential.role !== 'AGENT' || credential.actorId !== b.actorId) throw new Error('AGENT_UNAUTHORIZED');
  return {binding: b, credential};
}
function ownOperation(state, b) {
  if (state.config.coordinationDomain !== b.sessionId || canonicalJson(state.config.environment) !== canonicalJson(b.configuration.environment) ||
      state.config.account !== b.configuration.account || state.config.inputAsset !== b.configuration.qualification?.tokenIn)
    throw new Error('AGENT_BINDING_SCOPE');
  const operation = state.operations.find(o => o.operationId === b.operationId && o.actorId === b.actorId);
  if (!operation) throw new Error('AGENT_OPERATION_NOT_REGISTERED');
  return operation;
}
function capacityProjection(view, actorId) {
  return {status: view.status, snapshot: view.snapshot, capacity: view.capacity,
    // The full event log and other strategies' operation records are owner-only.
    attention: view.attention.filter(a => a.reservationId === null || view.commitments.some(r => r.id === a.reservationId && r.actorId === actorId)),
    admissionRequiresAtomicAssessment: true, executionAuthorized: false};
}

export async function invokeAgentTool(configFile, input) {
  const request = parseToolRequest(input), {binding: b, credential} = await loadBinding(configFile);
  const store = new CapitalStore(b.storeDirectory);
  let receiptPath = null, claimed = false;
  try {
    const principal = store.principal(credential.token);
    if (principal.role !== 'AGENT' || principal.actorId !== b.actorId) throw new Error('AGENT_UNAUTHORIZED');
    const initial = store.read(credential.token), initialOp = ownOperation(initial, b), startedAt = towerNow();
    const envelope = (state, op, status, data, reasonCode = undefined) => ({schemaVersion: RESPONSE_SCHEMA, interfaceVersion: '1',
      tool: request.tool, status, actorId: principal.actorId, operationId: op.operationId, laneId: state.lane.laneId,
      laneRevision: state.revision, journalHead: op.journal.head, environment: state.config.environment,
      evaluatedAt: towerNow(), executionAuthorized: false, ...(reasonCode ? {reasonCode} : {}), data});
    async function projection(state) {
      const op = ownOperation(state, b), projected = await projectOperationJournal(op.journal);
      return {op, projected, feedback: await operationFeedback(projected.active.record, {evaluatedAt: towerNow(), activeRecord: projected.active.record}),
        reservations: state.reservations.filter(r => r.operationId === op.operationId && r.actorId === b.actorId)};
    }
    if (isMutation(request.tool)) {
      receiptPath = join(b.receiptsDirectory, sha({actorId: b.actorId, key: request.arguments.idempotencyKey}) + '.json');
      const digest = sha(request);
      let existing;
      try {existing = await readPrivateJson(receiptPath);} catch (e) {if (e.code !== 'ENOENT') throw e;}
      if (existing) {
        if (existing.requestDigest !== digest) return envelope(initial, initialOp, 'REJECTED', null, 'AGENT_IDEMPOTENCY_CONFLICT');
        if (existing.state !== 'COMPLETED') return envelope(initial, initialOp, 'UNAVAILABLE',
          {nextActions: ['READ_CURRENT_STATUS', 'ASK_OPERATOR_TO_RESOLVE_REQUEST'], automaticRetryAllowed: false}, 'AGENT_COMMIT_UNCERTAIN');
        return envelope(initial, initialOp, 'HISTORICAL_ONLY', {historicalResponse: existing.response, current: await projection(initial),
          automaticRetryAllowed: false}, 'AGENT_IDEMPOTENT_RESULT_HISTORICAL_ONLY');
      }
      if ((await readdir(b.receiptsDirectory)).length >= MAX_RECEIPTS) throw new Error('AGENT_RECEIPT_LIMIT');
      try {await durableJson(receiptPath, {schemaVersion: 'aftercheck.agent-request-receipt.v1', state: 'STARTED', requestDigest: digest,
        actorId: b.actorId, operationId: b.operationId, tool: request.tool, startedAt}, true); claimed = true;}
      catch (e) {
        if (e.code === 'EEXIST') return envelope(initial, initialOp, 'UNAVAILABLE', {automaticRetryAllowed: false}, 'AGENT_REQUEST_IN_PROGRESS');
        throw e;
      }
    }
    let response;
    const a = request.arguments;
    if (isMutation(request.tool) && (initial.revision !== a.expectedLaneRevision || initialOp.journal.head !== a.expectedJournalHead)) {
      response = envelope(initial, initialOp, 'UNAVAILABLE', {automaticRetryAllowed: false, nextActions: ['READ_CURRENT_STATUS']},
        initial.revision !== a.expectedLaneRevision ? 'STALE_LANE_REVISION' : 'STALE_OPERATION_REVISION');
    } else if (request.tool === 'get_capabilities') {
      response = envelope(initial, initialOp, 'CURRENT', {tools: TOOLS, transport: 'LOCAL_JSON_CLI', interfaceVersion: '1',
        financialEngine: 'EXISTING_F1_F3', scope: 'OWNER_REGISTERED_FIXED_SIZE_OPERATION',
        acquisition: 'LOCAL_EVM_QUOTER', supportedEnvironment: b.configuration.environment,
        supportedProfile: OUTCOME_PROFILE,
        maximumRequestBytes: 8192, maximumReceipts: MAX_RECEIPTS, evidenceScope: 'ASSIGNED_OPERATION_ONLY',
        extensions: {nativeGatewayPreparation: {supported: true, argument: 'preparation', value: GATEWAY_PREPARATION_MODE,
          envelopeSchema: GATEWAY_PREPARATION_SCHEMA, maximumEnvelopeBytes: MAX_GATEWAY_PREPARATION_BYTES,
          provenance: 'PRODUCER_CLAIM_INDEPENDENTLY_ASSESSED', scope: 'REGISTERED_LOCAL_SINGLE_V3_EXACT_INPUT',
          broadcastProvidedByThisTool: false}},
        signing: false, approvals: false, broadcast: false, custody: false, executionAuthorized: false});
    } else if (request.tool === 'get_mandate') {
      const p = initial.policies.find(p => p.id === initial.lane.activePolicyId), {projected} = await projection(initial);
      const {operation} = projected.active.record;
      response = envelope(initial, initialOp, p ? 'CURRENT' : 'UNAVAILABLE', {laneStatus: initial.lane.status,
        sharedPolicy: p ? {...p, permittedActors: p.permittedActors.filter(x => x.actorId === b.actorId), projection: 'ASSIGNED_ACTOR_ONLY'} : null,
        ownerPolicy: operation.policy, intent: operation.intent, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest,
        policyMutableByAgent: false}, p ? undefined : 'SHARED_POLICY_UNAVAILABLE');
    } else if (request.tool === 'get_capacity') {
      const view = await getCapitalView(initial, towerNow());
      response = envelope(initial, initialOp, 'CURRENT', capacityProjection(view, b.actorId));
    } else if (request.tool === 'get_operation_status') {
      const {feedback, reservations, projected} = await projection(initial);
      response = envelope(initial, initialOp, 'CURRENT', {feedback, reservations, attempt: projected.attempt,
        nextActions: reservations.some(r => countsAgainstCapacity(r.state)) ? ['WAIT_FOR_OPERATOR_HANDOFF_OR_OBSERVATION', 'GET_EVIDENCE'] :
          feedback.preflightReasonCodes.includes('PROTECTION_GAP') ? ['REQUEST_FRESH_PREPARATION', 'WAIT'] : ['READ_CAPACITY', 'PROPOSE_OR_ASSESS', 'WAIT']});
    } else if (request.tool === 'get_evidence') {
      const {projected} = await projection(initial);
      response = envelope(initial, initialOp, 'CURRENT', {package: await exportOutcomePackage(projected.active.record), historicalOnly: true,
        evidenceScope: 'ASSIGNED_OPERATION_ONLY', currentCapacityEstablished: false});
    } else if (request.tool === 'propose_swap') {
      const p = initial.policies.find(p => p.id === initial.lane.activePolicyId);
      if (initial.lane.status !== 'ACTIVE' || !p?.permittedActors.some(x => x.actorId === b.actorId)) {
        response = envelope(initial, initialOp, 'UNAVAILABLE', {automaticRetryAllowed: false}, 'AGENT_MANDATE_UNAVAILABLE');
      } else if (initial.reservations.some(r => r.operationId === b.operationId && countsAgainstCapacity(r.state))) {
        response = envelope(initial, initialOp, 'REJECTED', {automaticRetryAllowed: false}, 'AGENT_OUTSTANDING_COMMITMENT');
      } else {
        let prepared;
        if (a.preparation === GATEWAY_PREPARATION_MODE) {
          // All import checks and reads finish before the atomic store command.
          // A preparation refusal here is definitive; a later commit/response
          // failure still follows the common durable uncertainty path below.
          try {
            const {importGatewayPreparation} = await import('../../scripts/outcome-local-evm/gateway-import.mjs');
            prepared = await importGatewayPreparation(b.configuration, initialOp.journal, a.externalPreparation);
          } catch (error) {
            const current = store.read(credential.token), op = ownOperation(current, b);
            response = envelope(current, op, 'REJECTED', {preparationCommitted:false,reservationCreated:false,
              automaticRetryAllowed:false,nextActions:['READ_CURRENT_STATUS','REQUEST_FRESH_NATIVE_PREPARATION']}, safeError(error));
          }
        } else {
          const {prepareCapitalOperation} = await import('../../scripts/outcome-local-evm/capital-read.mjs');
          prepared = await prepareCapitalOperation(b.configuration, initialOp.journal,
            {protectionMode: a.preparation === 'DEFAULT' ? b.defaultPreparationMode : 'OWNER_FLOOR'});
        }
        if (prepared) {
          const result = await store.execute(credential.token, {kind: 'UPDATE_OPERATION', journal: prepared.journal,
            expectedLaneRevision: a.expectedLaneRevision, idempotencyKey: 'agent:' + a.idempotencyKey});
          const current = store.read(credential.token), {op, feedback, reservations} = await projection(current);
          response = envelope(current, op, result.idempotentReplay ? 'HISTORICAL_ONLY' : 'CURRENT', {result, feedback, reservations,
            independent: prepared.independent, localReadRequests: prepared.localReadRequests, ownerMinimumChanged: false,
            ...(prepared.externalPreparation ? {externalPreparation:prepared.externalPreparation} : {}),
            preparationCommitted: result.decision === 'ACCEPTED', reservationCreated: false});
        }
      }
    } else if (request.tool === 'assess_and_reserve') {
      const result = await store.execute(credential.token, {kind: 'ASSESS_AND_HOLD', operationId: b.operationId,
        expectedJournalHead: a.expectedJournalHead, expectedLaneRevision: a.expectedLaneRevision, idempotencyKey: 'agent:' + a.idempotencyKey});
      const current = store.read(credential.token), {op, feedback, reservations} = await projection(current);
      response = envelope(current, op, result.idempotentReplay ? 'HISTORICAL_ONLY' : 'CURRENT', {result, feedback, reservations,
        reservationCreated: result.decision === 'ACCEPTED', nextActions: result.decision === 'ACCEPTED' ? ['WAIT_FOR_OPERATOR_HANDOFF'] :
          feedback.preflightReasonCodes.includes('PROTECTION_GAP') ? ['REQUEST_FRESH_PREPARATION', 'WAIT'] : ['READ_CURRENT_STATUS', 'WAIT']});
    }
    if (Buffer.byteLength(canonicalJson(response)) > MAX_RESPONSE_BYTES - 1024) throw new Error('AGENT_RESPONSE_LIMIT');
    if (claimed) await durableJson(receiptPath, {schemaVersion: 'aftercheck.agent-request-receipt.v1', state: 'COMPLETED',
      requestDigest: sha(request), actorId: b.actorId, operationId: b.operationId, tool: request.tool, startedAt, response});
    // Actual adapter invocations, explicitly separate from F3's authoritative log.
    // Bounded optional visibility never supplies a financial decision to the store.
    try {
      const existing = (await readdir(b.runsDirectory)).filter(n => n.startsWith('agent-tool-'));
      if (existing.length < 512) await durableJson(join(b.runsDirectory, 'agent-tool-' + randomUUID() + '.json'), {
        schemaVersion: 'aftercheck.agent-tool-activity.v1', source: 'ACTUAL_LOCAL_ADAPTER_INVOCATION', actorId: b.actorId,
        operationId: b.operationId, tool: request.tool, startedAt, completedAt: towerNow(), completedAtMs: Date.now(), processId: process.pid,
        startRevision: initial.revision, completionRevision: response.laneRevision, status: response.status,
        reasonCode: response.reasonCode ?? response.data?.result?.reasonCode ?? null,
        capitalDecision: response.data?.result?.decision ?? null,
        preflightDecision: response.data?.feedback?.assessment?.preflight?.decision ?? null,
        feedbackDigest: response.data?.feedback?.digest ?? null, executionAuthorized: false}, true);
    } catch { /* Missing UI activity is not a fabricated success or a second commit. */ }
    return response;
  } catch (error) {
    if (claimed) return {schemaVersion: RESPONSE_SCHEMA, interfaceVersion: '1', tool: request.tool, status: 'UNAVAILABLE',
      reasonCode: 'AGENT_COMMIT_UNCERTAIN', causeCode: safeError(error), actorId: b.actorId, operationId: b.operationId,
      executionAuthorized: false, data: {automaticRetryAllowed: false, nextActions: ['READ_CURRENT_STATUS', 'ASK_OPERATOR_TO_RESOLVE_REQUEST']}};
    throw error;
  } finally {store.close();}
}
