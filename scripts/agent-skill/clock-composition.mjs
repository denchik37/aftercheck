// A narrow scheduled-purchase adaptation of Uniswap's dca-bot guidance.
// This is an independent deterministic consumer, not an official Trading API
// bot or an LLM host. Financial decisions remain in the existing tool adapter.
import {open, mkdir, realpath, stat, rename, unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash, randomUUID} from 'node:crypto';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalJson, parseJson} from '../../src/json-codec.ts';
import {invokeAgentTool, runConsumer} from './consumer.mjs';

export const COMPOSITION_SOURCE = Object.freeze({
  repository: 'Uniswap/uniswap-ai', revision: '989dbafd07009769826f8692fe09b2cb2f686a24',
  skill: 'dca-bot', version: '0.2.0',
  relationship: 'AFTERCHECK_ADAPTED_LOCAL_SCHEDULED_PURCHASE',
  unchangedOfficialTradingApiWorkflow: false, officialRuntimeSkillLoaded: false,
});
const schema = 'aftercheck.clock-composition-state.v1';
const raw = x => typeof x === 'string' && /^(0|[1-9][0-9]*)$/.test(x);
const hash = x => typeof x === 'string' && /^0x[0-9a-f]{64}$/.test(x);
const id = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(x);
const digest = x => createHash('sha256').update(canonicalJson(x)).digest('hex');
const same = (a, b) => canonicalJson(a) === canonicalJson(b);
const phases = ['STARTED', 'COMMITTED', 'WAITING', 'UNCERTAIN', 'SETTLED'];

/** Host cadence only. This value never overrides the financial engine's clock. */
export function dailyUtcPeriod(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error('CLOCK_INVALID_HOST_TIME');
  return date.toISOString().slice(0, 10);
}

function identity(response) {
  return {actorId: response.actorId, operationId: response.operationId,
    laneId: response.laneId, environment: response.environment};
}
function checkCurrent(response, expectedIdentity) {
  if (response?.status !== 'CURRENT' || response.executionAuthorized !== false) throw new Error('CLOCK_CURRENT_STATE_UNAVAILABLE');
  if (!id(response.operationId) || !id(response.laneId) || response.actorId !== 'clock' ||
      response.environment?.kind !== 'LOCAL_EVM' || response.environment.chainId !== 31337)
    throw new Error('CLOCK_ASSIGNMENT_UNSUPPORTED');
  if (expectedIdentity && !same(identity(response), expectedIdentity)) throw new Error('CLOCK_ASSIGNMENT_CHANGED');
}

export function assignedClockScope(capabilities, mandate, status) {
  checkCurrent(capabilities); const expected = identity(capabilities);
  checkCurrent(mandate, expected); checkCurrent(status, expected);
  const c = capabilities.data, m = mandate.data, p = m?.ownerPolicy, i = m?.intent;
  if (c?.scope !== 'OWNER_REGISTERED_FIXED_SIZE_OPERATION' || c.acquisition !== 'LOCAL_EVM_QUOTER' ||
      ['signing', 'approvals', 'broadcast', 'custody'].some(k => c[k] !== false)) throw new Error('CLOCK_CAPABILITY_UNSUPPORTED');
  if (m?.policyMutableByAgent !== false || m.laneStatus !== 'ACTIVE' ||
      m.sharedPolicy?.projection !== 'ASSIGNED_ACTOR_ONLY' || !hash(m.sharedPolicy?.id) ||
      m.sharedPolicy.permittedActors?.length !== 1 || m.sharedPolicy.permittedActors[0].actorId !== 'clock' ||
      !hash(m.policyDigest) || !hash(m.intentDigest) || !raw(p?.minOutputRaw) || !raw(p?.maxInputRaw) ||
      !raw(i?.amountInRaw) || BigInt(i.amountInRaw) <= 0n || BigInt(i.amountInRaw) > BigInt(p.maxInputRaw) ||
      p.profileId !== c.supportedProfile || i.policyDigest !== m.policyDigest || i.operationId !== expected.operationId ||
      i.agentId !== 'clock' || ['chainId', 'account', 'recipient', 'tokenIn', 'tokenOut'].some(k => p[k] !== i[k]) ||
      p.chainId !== 31337) throw new Error('CLOCK_MANDATE_UNAVAILABLE');
  const refs = status.data?.feedback?.references;
  if (refs?.policyDigest !== m.policyDigest || refs.intentDigest !== m.intentDigest || refs.operationId !== expected.operationId)
    throw new Error('CLOCK_OPERATION_IDENTITY_CONFLICT');
  if (!Array.isArray(status.data.reservations)) throw new Error('CLOCK_OPERATION_STATE_UNAVAILABLE');
  return {...expected, policyDigest: m.policyDigest, intentDigest: m.intentDigest,
    sharedPolicyId: m.sharedPolicy.id, ownerPolicy: p, intent: i};
}

function validateState(value, scopeDigest) {
  const keys = ['schemaVersion', 'cadence', 'scopeDigest', 'operationId', 'period', 'phase', 'createdAt', 'updatedAt',
    'lastBuyPeriod', 'lastObservedTransactionHash', 'lastResultCode'];
  if (!value || typeof value !== 'object' || Object.keys(value).length !== keys.length ||
      keys.some(k => !Object.hasOwn(value, k)) || value.schemaVersion !== schema || value.cadence !== 'DAILY_UTC' ||
      value.scopeDigest !== scopeDigest || !id(value.operationId) || !/^\d{4}-\d{2}-\d{2}$/.test(value.period) ||
      !phases.includes(value.phase) || !Number.isSafeInteger(value.createdAt) || !Number.isSafeInteger(value.updatedAt) ||
      value.createdAt < 0 || value.updatedAt < value.createdAt ||
      !(value.lastBuyPeriod === null || value.lastBuyPeriod === value.period) ||
      !(value.lastObservedTransactionHash === null || hash(value.lastObservedTransactionHash)) ||
      typeof value.lastResultCode !== 'string' || value.lastResultCode.length > 100)
    throw new Error('CLOCK_STATE_INVALID_OR_DIFFERENT_ASSIGNMENT');
  return value;
}

async function privateStateParent(path) {
  const parent = dirname(path); await mkdir(parent, {recursive: true, mode: 0o700});
  if (await realpath(parent) !== parent || ((await stat(parent)).mode & 0o077) !== 0)
    throw new Error('CLOCK_PRIVATE_STATE_DIRECTORY_REQUIRED');
}
async function readState(path, scopeDigest) {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = await handle.stat();
    if (!info.isFile() || info.size > 16_384 || (info.mode & 0o077) !== 0) throw new Error('CLOCK_PRIVATE_STATE_INVALID');
    const text = new TextDecoder('utf-8', {fatal: true}).decode(await handle.readFile());
    return validateState(parseJson(text, 16_384), scopeDigest);
  } catch (e) {if (e.code === 'ENOENT') return null; throw e;}
  finally {await handle?.close();}
}
async function durableState(path, state) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  const handle = await open(temporary, 'wx', 0o600);
  try {await handle.writeFile(canonicalJson(state) + '\n'); await handle.sync();}
  finally {await handle.close();}
  await rename(temporary, path);
  const directory = await open(dirname(path), 'r');
  try {await directory.sync();} finally {await directory.close();}
}

function observedSettlement(status) {
  const rs = status.data.reservations, report = status.data.feedback.reports?.outcome;
  const closed = rs.find(r => r.state === 'CLOSED_SETTLED' && r.actorId === 'clock' && r.operationId === status.operationId);
  if (!closed) return null;
  if (rs.some(r => !['CLOSED_SETTLED', 'CLOSED_UNUSED'].includes(r.state)) ||
      report?.binding !== 'MATCH' || report.execution !== 'SUCCEEDED' || report.support !== 'SUPPORTED' ||
      report.coverage !== 'COMPLETE' || !hash(report.transactionHash) ||
      !closed.transactionHashes?.includes(report.transactionHash)) throw new Error('CLOCK_SETTLEMENT_EVIDENCE_UNAVAILABLE');
  // A financial VIOLATION still spends capital. Never retry because verdict is
  // unfavorable. This record counts observed execution; it does not assert PASS.
  return {reservationId: closed.id, transactionHash: report.transactionHash,
    binding: report.binding, execution: report.execution, support: report.support,
    coverage: report.coverage, policyVerdict: report.verdict};
}

export async function runClockComposition({configFile, stateFile, now = new Date(),
  invoke = invokeAgentTool, consume = runConsumer} = {}) {
  if (typeof configFile !== 'string' || typeof stateFile !== 'string' || !configFile || !stateFile)
    throw new Error('CLOCK_COMPOSITION_USAGE');
  const statePath = resolve(stateFile), period = dailyUtcPeriod(now), at = Math.floor(now.getTime() / 1000);
  await privateStateParent(statePath);
  const transcript = []; let scope, state = null, lock;
  const finish = extra => ({schemaVersion: 'aftercheck.clock-composition-run.v1',
    runtime: 'DETERMINISTIC_STANDALONE_CONSUMER', processId: process.pid, cadence: 'DAILY_UTC', period,
    composition: COMPOSITION_SOURCE, scope: scope ?? null, state, transcript,
    executionAuthorized: false, externalExecutionRequested: false, financialVerdictFromClientState: false, ...extra});
  try {
    try {lock = await open(statePath + '.lock', constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);}
    catch (e) {if (e.code === 'EEXIST') return finish({status: 'WAITING', reasonCode: 'CLOCK_RUN_ALREADY_CLAIMED', automaticRetryAllowed: false}); throw e;}
    await lock.writeFile(canonicalJson({processId: process.pid, period, startedAt: at}) + '\n'); await lock.sync();
    const call = async tool => {const result = await invoke(configFile,
      {schemaVersion: 'aftercheck.agent-tool-request.v1', tool, arguments: {}}); transcript.push(result); return result.response;};
    const capabilities = await call('get_capabilities'), mandate = await call('get_mandate');
    const capacity = await call('get_capacity'), status = await call('get_operation_status');
    scope = assignedClockScope(capabilities, mandate, status);
    checkCurrent(capacity, identity(capabilities));
    const scopeDigest = digest(scope);
    state = await readState(statePath, scopeDigest);
    if (state && (state.operationId !== scope.operationId || at < state.updatedAt)) throw new Error('CLOCK_STATE_IDENTITY_OR_TIME_CONFLICT');
    const settlement = observedSettlement(status);
    if (settlement && state) {
      state = {...state, phase: 'SETTLED', updatedAt: at, lastBuyPeriod: state.period,
        lastObservedTransactionHash: settlement.transactionHash, lastResultCode: 'QUALIFIED_SETTLEMENT_OBSERVED'};
      await durableState(statePath, state);
      return finish({status: 'SETTLED', reasonCode: 'OWNER_REGISTERED_CYCLE_COMPLETE', settlement,
        samePeriod: period === state.period, newOperationRequiresOwnerRegistration: true});
    }
    // Unknown reservation states and every external attempt conservatively block
    // a new proposal. A closed operation also needs a fresh owner registration.
    if (status.data.reservations.length || status.data.attempt !== null)
      return finish({status: 'WAITING', reasonCode: 'EXISTING_OPERATION_REQUIRES_OWNER_LIFECYCLE',
        nextActions: status.data.nextActions ?? [], automaticRetryAllowed: false});
    if (state) return finish({status: 'WAITING', reasonCode: state.phase === 'UNCERTAIN' || state.phase === 'STARTED' ?
      'CLOCK_PREVIOUS_REQUEST_REQUIRES_OPERATOR_REVIEW' : period === state.period ?
      'CLOCK_PERIOD_ALREADY_ATTEMPTED' : 'CLOCK_ASSIGNMENT_REQUIRES_OWNER_REVIEW', automaticRetryAllowed: false});
    if (capacity.data?.status !== 'ACTIVE' || capacity.data.snapshot?.freshness !== 'CURRENT')
      return finish({status: 'WAITING', reasonCode: 'CLOCK_CAPACITY_UNAVAILABLE'});
    state = {schemaVersion: schema, cadence: 'DAILY_UTC', scopeDigest, operationId: scope.operationId,
      period, phase: 'STARTED', createdAt: at, updatedAt: at, lastBuyPeriod: null,
      lastObservedTransactionHash: null, lastResultCode: 'CLIENT_REQUEST_STARTED'};
    await durableState(statePath, state); // Durable before the first mutating tool.
    let consumer;
    try {
      consumer = await consume({configFile, mode: 'workflow',
        idempotencyPrefix: 'clock-' + digest({scopeDigest, period}).slice(0,36)});
      if (consumer.executionAuthorized !== false || consumer.externalExecutionRequested !== false ||
          (consumer.policyDigest !== undefined && consumer.policyDigest !== scope.policyDigest) ||
          (consumer.ownerMinimumRaw !== undefined && consumer.ownerMinimumRaw !== scope.ownerPolicy.minOutputRaw))
        throw new Error('CLOCK_CONSUMER_SCOPE_CONFLICT');
      const currentMandate = await call('get_mandate'), currentStatus = await call('get_operation_status');
      if (!same(assignedClockScope(capabilities, currentMandate, currentStatus), scope)) throw new Error('CLOCK_ASSIGNMENT_CHANGED');
      const accepted = consumer.status === 'COMMITTED';
      if (accepted && (!currentStatus.data.reservations.some(r => r.state === 'HELD_UNHANDED' &&
          r.operationId === scope.operationId && r.actorId === 'clock') || consumer.ownerMinimumChanged !== false))
        throw new Error('CLOCK_COMMITMENT_NOT_ESTABLISHED');
      state = {...state, phase: accepted ? 'COMMITTED' : 'WAITING', updatedAt: Math.max(at, Math.floor(Date.now()/1000)),
        lastResultCode: accepted ? 'AWAIT_SEPARATE_OWNER_HANDOFF' : consumer.reasonCode ?? 'CONSUMER_WAITING'};
      await durableState(statePath, state);
      return finish({status: accepted ? 'COMMITTED' : 'WAITING', reasonCode: state.lastResultCode,
        consumer, automaticRetryAllowed: false, buyRecorded: false});
    } catch (e) {
      state = {...state, phase: 'UNCERTAIN', updatedAt: Math.max(at, Math.floor(Date.now()/1000)), lastResultCode: 'CONSUMER_REQUEST_UNCERTAIN'};
      await durableState(statePath, state);
      throw e;
    }
  } finally {
    if (lock) {await lock.close(); await unlink(statePath + '.lock');}
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let n=0;n<args.length;n+=2) {
      const key = {'--config': 'configFile', '--state': 'stateFile'}[args[n]];
      if (!key || options[key] !== undefined || !args[n+1]) throw new Error('CLOCK_COMPOSITION_USAGE');
      options[key]=args[n+1];
    }
    process.stdout.write(JSON.stringify(await runClockComposition(options))+'\n');
  } catch(e) {process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(e?.message) ? e.message : 'CLOCK_COMPOSITION_UNAVAILABLE')+'\n'); process.exitCode=1;}
}
