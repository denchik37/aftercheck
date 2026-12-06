// Structural validation for thin clients. Financial findings remain exclusively
// authoritative in F1/F3; this module never calculates approval or capacity.
import {parseJson, canonicalJson} from '../json-codec.ts';
import {RESPONSE_SCHEMA, MAX_RESPONSE_BYTES, TOOLS} from './contract.mjs';

const fields = new Set(['schemaVersion', 'interfaceVersion', 'tool', 'status', 'actorId', 'operationId',
  'laneId', 'laneRevision', 'journalHead', 'environment', 'evaluatedAt', 'executionAuthorized', 'data', 'reasonCode', 'causeCode']);
const status = new Set(['CURRENT', 'HISTORICAL_ONLY', 'UNAVAILABLE', 'REJECTED']);
const hash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value);
const id = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
function invalid() {throw new Error('AGENT_CLIENT_RESPONSE_CONTRACT');}

export function parseToolResponse(input, expectedTool) {
  const value = parseJson(typeof input === 'string' ? input : canonicalJson(input), MAX_RESPONSE_BYTES);
  if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).some(k => !fields.has(k)) ||
      value.schemaVersion !== RESPONSE_SCHEMA || value.interfaceVersion !== '1' || value.executionAuthorized !== false ||
      !status.has(value.status) || !TOOLS.includes(expectedTool) ||
      (value.tool !== expectedTool && !(value.status === 'REJECTED' && value.tool === null))) invalid();
  for (const key of ['actorId', 'operationId']) if (Object.hasOwn(value, key) && !id(value[key])) invalid();
  for (const key of ['laneId', 'journalHead']) if (Object.hasOwn(value, key) && !hash(value[key])) invalid();
  for (const key of ['laneRevision', 'evaluatedAt']) if (Object.hasOwn(value, key) && !integer(value[key])) invalid();
  if (value.laneRevision === Number.MAX_SAFE_INTEGER) invalid();
  if (Object.hasOwn(value, 'data') && value.data !== null &&
      (typeof value.data !== 'object' || Array.isArray(value.data))) invalid();
  if (Object.hasOwn(value, 'laneId') || Object.hasOwn(value, 'environment'))
    for (const key of ['actorId', 'operationId', 'laneId', 'environment']) if (!Object.hasOwn(value, key)) invalid();
  for (const key of ['reasonCode', 'causeCode']) if (Object.hasOwn(value, key) &&
      (typeof value[key] !== 'string' || !/^[A-Z][A-Z0-9_]{0,127}$/.test(value[key]))) invalid();
  if (value.environment !== undefined) {
    const e = value.environment;
    if (!e || e.kind !== 'LOCAL_EVM' || e.chainId !== 31337 || !hash(e.genesisHash) || typeof e.instanceId !== 'string') invalid();
  }
  if (['CURRENT', 'HISTORICAL_ONLY'].includes(value.status)) {
    for (const key of ['actorId', 'operationId', 'laneId', 'laneRevision', 'journalHead', 'environment', 'evaluatedAt', 'data'])
      if (!Object.hasOwn(value, key)) invalid();
    if (!value.data || typeof value.data !== 'object' || Array.isArray(value.data)) invalid();
  }
  if (value.status === 'HISTORICAL_ONLY') {
    if (value.data.automaticRetryAllowed !== false || !value.data.historicalResponse ||
        value.data.historicalResponse.status === 'HISTORICAL_ONLY') invalid();
    const historic = parseToolResponse(value.data.historicalResponse, expectedTool);
    if (historic.status === 'HISTORICAL_ONLY' || ['actorId', 'operationId', 'laneId'].some(k => historic[k] !== value[k]) ||
        canonicalJson(historic.environment) !== canonicalJson(value.environment)) invalid();
  }
  return value;
}

export function responseIdentity(response) {
  return response.laneId && response.environment ? canonicalJson({actorId: response.actorId, operationId: response.operationId,
    laneId: response.laneId, environment: response.environment}) : null;
}
