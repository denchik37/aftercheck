// F5 is a transport projection, not a financial policy or execution engine.
import {parseJson, canonicalJson} from '../json-codec.ts';
import {GATEWAY_PREPARATION_MODE, parseGatewayPreparation} from '../gateway-preparation.ts';

export const REQUEST_SCHEMA = 'aftercheck.agent-tool-request.v1';
export const RESPONSE_SCHEMA = 'aftercheck.agent-tool-response.v1';
export const MAX_REQUEST_BYTES = 8192;
export const MAX_RESPONSE_BYTES = 8_000_000;
export const TOOLS = Object.freeze(['get_capabilities', 'get_mandate', 'get_capacity', 'propose_swap',
  'assess_and_reserve', 'get_operation_status', 'get_evidence']);
export const isMutation = tool => tool === 'propose_swap' || tool === 'assess_and_reserve';
export function exactObject(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key)))
    throw new Error('AGENT_REQUEST_FIELDS');
}
export function parseToolRequest(input) {
  const value = parseJson(typeof input === 'string' ? input : canonicalJson(input), MAX_REQUEST_BYTES);
  exactObject(value, ['schemaVersion', 'tool', 'arguments']);
  if (value.schemaVersion !== REQUEST_SCHEMA || !TOOLS.includes(value.tool)) throw new Error('AGENT_TOOL_UNSUPPORTED');
  const mutation = isMutation(value.tool);
  const native = value.tool === 'propose_swap' && value.arguments?.preparation === GATEWAY_PREPARATION_MODE;
  exactObject(value.arguments, mutation ? ['idempotencyKey', 'expectedLaneRevision', 'expectedJournalHead',
    ...(value.tool === 'propose_swap' ? ['preparation', ...(native ? ['externalPreparation'] : [])] : [])] : []);
  if (mutation) {
    const a = value.arguments;
    if (typeof a.idempotencyKey !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(a.idempotencyKey)) throw new Error('AGENT_REQUEST_KEY');
    if (!Number.isSafeInteger(a.expectedLaneRevision) || a.expectedLaneRevision < 0 || a.expectedLaneRevision >= Number.MAX_SAFE_INTEGER) throw new Error('AGENT_REQUEST_REVISION');
    if (typeof a.expectedJournalHead !== 'string' || !/^0x[0-9a-f]{64}$/.test(a.expectedJournalHead)) throw new Error('AGENT_REQUEST_HEAD');
    if (value.tool === 'propose_swap' && !['DEFAULT', 'OWNER_FLOOR', GATEWAY_PREPARATION_MODE].includes(a.preparation)) throw new Error('AGENT_PREPARATION_UNSUPPORTED');
    if (native) parseGatewayPreparation(a.externalPreparation);
  }
  return value;
}
export function safeError(error) {
  return typeof error?.message === 'string' && /^(AGENT|CAPITAL|TOWER|OUTCOME|INVALID|UNSAFE|DUPLICATE)_[A-Z0-9_]{1,95}$/.test(error.message)
    ? error.message : 'AGENT_REQUEST_UNAVAILABLE';
}
export function rejectedResponse(error) {
  return {schemaVersion: RESPONSE_SCHEMA, interfaceVersion: '1', tool: null, status: 'REJECTED',
    reasonCode: safeError(error), executionAuthorized: false};
}
