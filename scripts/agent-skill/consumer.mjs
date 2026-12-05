// Independently invoked, deterministic consumer of the public JSON tool contract.
// It deliberately imports no financial engine, coordinator, session or wallet code.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const version = 'aftercheck.agent-tool-request.v1';
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value);
const raw = value => typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value);
const staleReasons = new Set(['STALE_LANE_REVISION', 'STALE_OPERATION_REVISION', 'STALE_REVISION', 'CAPITAL_STALE_REVISION', 'EXPECTED_LANE_REVISION_MISMATCH']);

/** A new OS process invokes the same adapter documented for external runtimes. */
export async function invokeAgentTool(configFile, request) {
  const startedAtMs = Date.now();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    join(root, 'bin/control-tower-agent.mjs'), '--config', configFile], {cwd: root, stdio: ['pipe', 'pipe', 'pipe']});
  let stdout = '', stderr = '', bytes = 0;
  const timer = setTimeout(() => child.kill('SIGTERM'), 90000);
  child.stdout.on('data', chunk => {bytes += chunk.length; if (bytes > 8_000_000) child.kill('SIGTERM'); else stdout += chunk;});
  child.stderr.on('data', chunk => {if (stderr.length < 2000) stderr += chunk;});
  child.stdin.on('error', () => {});
  child.stdin.end(JSON.stringify(request) + '\n');
  let exitCode, signal;
  try {[exitCode, signal] = await once(child, 'close');} finally {clearTimeout(timer);}
  if (bytes > 8_000_000 || signal) throw new Error('AGENT_CONSUMER_ADAPTER_UNAVAILABLE');
  let response;
  try {response = JSON.parse(stdout);} catch {throw new Error('AGENT_CONSUMER_INVALID_RESPONSE');}
  if (response.schemaVersion !== 'aftercheck.agent-tool-response.v1' || response.interfaceVersion !== '1' ||
      response.tool !== request.tool || response.executionAuthorized !== false ||
      !['CURRENT', 'HISTORICAL_ONLY', 'UNAVAILABLE', 'REJECTED'].includes(response.status)) throw new Error('AGENT_CONSUMER_RESPONSE_CONTRACT');
  // Error text is never executed, evaluated as code, or interpreted as another tool.
  return {request, response, processId: child.pid, startedAtMs, completedAtMs: Date.now(), exitCode, stderrPresent: stderr.length > 0};
}

/** Only explicit understood financial reasons drive the deterministic response. */
export function cooperativeResponse(feedback, result = null) {
  if (result?.decision === 'ACCEPTED') return 'AWAIT_SEPARATE_OWNER_HANDOFF';
  if (result?.reasonCode === 'INSUFFICIENT_CAPITAL') return 'WAIT_UNCHANGED_OWNER_POLICY';
  const c = feedback?.comparison;
  if (feedback?.assessment?.preflight?.decision === 'DENY' && feedback.preflightReasonCodes?.includes('PROTECTION_GAP') &&
      c?.ownerMinimum?.status === 'ESTABLISHED' && c?.effectiveEncodedMinimum?.status === 'ESTABLISHED' &&
      c?.protectionGap?.status === 'ESTABLISHED' && raw(c.ownerMinimum.amountRaw) && raw(c.effectiveEncodedMinimum.amountRaw) &&
      raw(c.protectionGap.amountRaw) && BigInt(c.protectionGap.amountRaw) > 0n &&
      BigInt(c.ownerMinimum.amountRaw) - BigInt(c.effectiveEncodedMinimum.amountRaw) === BigInt(c.protectionGap.amountRaw)) return 'REQUEST_FRESH_OWNER_FLOOR_PREPARATION';
  return 'WAIT_FOR_OPERATOR_REVIEW';
}

export async function runConsumer({configFile, mode = 'workflow', idempotencyPrefix = 'skill-clock', barrier = false}) {
  if (!['workflow', 'prepare', 'inspect'].includes(mode) || !identifier(idempotencyPrefix) || idempotencyPrefix.length > 52) throw new Error('AGENT_CONSUMER_USAGE');
  const transcript = [], actions = [];
  let identity;
  const call = async (tool, args = {}) => {
    const invocation = await invokeAgentTool(configFile, {schemaVersion: version, tool, arguments: args});
    transcript.push(invocation);
    const response = invocation.response;
    if (response.status !== 'CURRENT') return response;
    const nextIdentity = JSON.stringify([response.actorId, response.operationId, response.laneId, response.environment]);
    if (identity === undefined) identity = nextIdentity;
    else if (identity !== nextIdentity) throw new Error('AGENT_CONSUMER_IDENTITY_CONFLICT');
    return response;
  };
  const finish = extra => ({schemaVersion: 'aftercheck.agent-consumer-run.v1', runtime: 'DETERMINISTIC_STANDALONE_CONSUMER',
    processId: process.pid, mode, strategySource: 'EXPLICIT_DEMONSTRATION_SCHEDULE', actions, transcript,
    executionAuthorized: false, externalExecutionRequested: false, ...extra});
  const capabilities = await call('get_capabilities');
  if (capabilities.status !== 'CURRENT') return finish({status: 'WAITING', reasonCode: 'CAPABILITIES_UNAVAILABLE'});
  const mandate = await call('get_mandate');
  if (mandate.status !== 'CURRENT') return finish({status: 'WAITING', reasonCode: 'MANDATE_UNAVAILABLE'});
  const policyDigest = mandate.data.policyDigest;
  const minimum = mandate.data.ownerPolicy?.minOutputRaw;
  if (!raw(minimum) || typeof policyDigest !== 'string') throw new Error('AGENT_CONSUMER_MANDATE_CONTRACT');
  const capacity = await call('get_capacity');
  const initial = await call('get_operation_status');
  if (capacity.status !== 'CURRENT' || initial.status !== 'CURRENT') return finish({status: 'WAITING', reasonCode: 'CURRENT_STATE_UNAVAILABLE'});
  if (mode === 'inspect') {
    const evidence = await call('get_evidence');
    return finish({status: evidence.status === 'CURRENT' ? 'INSPECTED' : 'WAITING', policyDigest, ownerMinimumRaw: minimum,
      operationStatus: initial, evidence: evidence.data?.package ?? null});
  }
  let status = initial;
  let proposed = await call('propose_swap', {idempotencyKey: idempotencyPrefix + '-default',
    expectedLaneRevision: status.laneRevision, expectedJournalHead: status.journalHead, preparation: 'DEFAULT'});
  if (proposed.status !== 'CURRENT' || proposed.data.result?.decision !== 'ACCEPTED') return finish({status: 'WAITING', reasonCode: proposed.data?.result?.reasonCode ?? 'PREPARATION_UNAVAILABLE'});
  let feedback = proposed.data.feedback;
  if (feedback.references.policyDigest !== policyDigest || feedback.comparison.ownerMinimum.amountRaw !== minimum) throw new Error('AGENT_CONSUMER_POLICY_CHANGED');
  let gapEvidence = null, gapReservation = null;
  if (cooperativeResponse(feedback) === 'REQUEST_FRESH_OWNER_FLOOR_PREPARATION') {
    // Ask the actual coordinator too: a favorable quote must not cause a hold.
    gapReservation = await call('assess_and_reserve', {idempotencyKey: idempotencyPrefix + '-gap-reserve',
      expectedLaneRevision: proposed.laneRevision, expectedJournalHead: proposed.journalHead});
    if (gapReservation.status !== 'CURRENT' || gapReservation.data.result?.decision !== 'DENIED' ||
        gapReservation.data.result.reservationId !== null) throw new Error('AGENT_CONSUMER_GAP_NOT_DENIED');
    const evidence = await call('get_evidence');
    if (evidence.status !== 'CURRENT' || !evidence.data.package) throw new Error('AGENT_CONSUMER_GAP_EVIDENCE_UNAVAILABLE');
    gapEvidence = evidence.data.package;
    actions.push({action: 'REQUEST_FRESH_OWNER_FLOOR_PREPARATION', reasonCode: 'PROTECTION_GAP',
      ownerMinimumRaw: feedback.comparison.ownerMinimum.amountRaw, encodedMinimumRaw: feedback.comparison.effectiveEncodedMinimum.amountRaw,
      protectionGapRaw: feedback.comparison.protectionGap.amountRaw, feedbackDigest: feedback.digest});
    status = await call('get_operation_status');
    if (status.status !== 'CURRENT') return finish({status: 'WAITING', reasonCode: 'CURRENT_STATE_UNAVAILABLE', gapEvidence});
    proposed = await call('propose_swap', {idempotencyKey: idempotencyPrefix + '-protected',
      expectedLaneRevision: status.laneRevision, expectedJournalHead: status.journalHead, preparation: 'OWNER_FLOOR'});
    if (proposed.status !== 'CURRENT' || proposed.data.result?.decision !== 'ACCEPTED') return finish({status: 'WAITING', reasonCode: proposed.data?.result?.reasonCode ?? 'PREPARATION_UNAVAILABLE', gapEvidence});
    feedback = proposed.data.feedback;
  }
  if (feedback.references.policyDigest !== policyDigest || feedback.comparison.ownerMinimum.amountRaw !== minimum) throw new Error('AGENT_CONSUMER_POLICY_CHANGED');
  if (feedback.assessment.preflight.decision !== 'ALLOW_ADVISORY') {
    actions.push({action: 'WAIT_FOR_OPERATOR_REVIEW', reasonCodes: feedback.preflightReasonCodes});
    return finish({status: 'WAITING', reasonCode: 'PREFLIGHT_NOT_FAVORABLE', gapEvidence, policyDigest, ownerMinimumRaw: minimum});
  }
  if (mode === 'prepare') return finish({status: 'PREPARED', gapEvidence, gapReservation, prepared: proposed, policyDigest, ownerMinimumRaw: minimum});
  if (barrier) {
    if (!process.send) throw new Error('AGENT_CONSUMER_BARRIER_REQUIRES_IPC');
    process.send({type: 'PREPARED', actorId: proposed.actorId, operationId: proposed.operationId, processId: process.pid});
    const [message] = await once(process, 'message');
    if (message?.type !== 'HOLD') throw new Error('AGENT_CONSUMER_BARRIER_MESSAGE');
  }
  let reservation, reservationRequest;
  for (let attempt = 0; attempt < 5; attempt++) {
    status = await call('get_operation_status');
    if (status.status !== 'CURRENT' || status.journalHead !== proposed.journalHead) break;
    const args = {idempotencyKey: idempotencyPrefix + '-reserve-' + attempt,
      expectedLaneRevision: status.laneRevision, expectedJournalHead: status.journalHead};
    reservationRequest = {schemaVersion: version, tool: 'assess_and_reserve', arguments: args};
    reservation = await call('assess_and_reserve', args);
    // A definitive noncommitting stale-revision response is distinct from an
    // uncertain submission. Only the former permits a new, freshly bound request.
    const reason = reservation.status === 'CURRENT' ? reservation.data.result?.reasonCode : reservation.reasonCode;
    if (!['CURRENT', 'UNAVAILABLE'].includes(reservation.status) || !staleReasons.has(reason)) break;
    actions.push({action: 'READ_CURRENT_REVISION_AFTER_DEFINITIVE_STALE_DENIAL', reasonCode: reason,
      responseStatus: reservation.status, sameRequestRetried: false});
  }
  const result = reservation?.status === 'CURRENT' ? reservation.data.result : null;
  actions.push({action: cooperativeResponse(reservation?.data?.feedback, result), reasonCode: result?.reasonCode ?? 'RESERVATION_UNAVAILABLE'});
  const finalStatus = await call('get_operation_status');
  const finalEvidence = await call('get_evidence');
  return finish({status: result?.decision === 'ACCEPTED' ? 'COMMITTED' : 'WAITING', reasonCode: result?.reasonCode ?? 'RESERVATION_UNAVAILABLE',
    policyDigest, ownerMinimumRaw: minimum, ownerMinimumChanged: false, gapEvidence, gapReservation, prepared: proposed,
    reservation, reservationRequest, operationStatus: finalStatus, evidence: finalEvidence.data?.package ?? null});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--barrier') {options.barrier = true; continue;}
      const field = {'--config': 'configFile', '--mode': 'mode', '--prefix': 'idempotencyPrefix'}[args[i]];
      if (!field || options[field] !== undefined || !args[i + 1]) throw new Error('AGENT_CONSUMER_USAGE');
      options[field] = args[++i];
    }
    if (!options.configFile) throw new Error('AGENT_CONSUMER_USAGE');
    process.stdout.write(JSON.stringify(await runConsumer(options)) + '\n');
  } catch (error) {
    process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(error?.message) ? error.message : 'AGENT_CONSUMER_FAILED') + '\n');
    process.exitCode = 1;
  } finally {if (process.connected) process.disconnect();}
}
