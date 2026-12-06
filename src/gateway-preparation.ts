/** A bounded producer envelope, not a financial evaluator or authentication proof.
 * Gateway's unsigned bytes remain unchanged. The existing F1 interpreter and
 * trusted deployment registry alone establish action semantics and debit bounds. */
import {address, hash32, positiveAmount, rawAmount, requireRecord} from './values.ts';
import {canonicalJson, parseJson} from './json-codec.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {decodeOutcomeRouter} from './outcome-router.ts';

export const GATEWAY_PREPARATION_SCHEMA = 'aftercheck.gateway-preparation.v1';
export const GATEWAY_QUOTE_SCHEMA = 'aftercheck.gateway-local-quote.v1';
export const GATEWAY_PREPARATION_MODE = 'NATIVE_GATEWAY_V1';
export const MAX_GATEWAY_PREPARATION_BYTES = 6500;
export const GATEWAY_SOURCE = Object.freeze({kind: 'HUMMINGBOT_GATEWAY_COMPONENT', version: '2.18.0',
  commit: '72d3938bd5aee723c9ce607813f572b6444d34d9', component: 'UniversalRouterService.getQuote',
  routerSdkVersion: '5.10.0', routerSdkCommandVersion: '2.1.1'});

export interface GatewayPreparation {
  schemaVersion: typeof GATEWAY_PREPARATION_SCHEMA;
  captureId: string;
  source: typeof GATEWAY_SOURCE;
  operationId: string;
  policyDigest: string;
  intentDigest: string;
  environment: {schemaVersion: 'aftercheck.environment.v1'; kind: 'LOCAL_EVM'; chainId: 31337;
    genesisHash: string; instanceId: string; forkOrigin: null};
  capturedAt: number;
  quote: {block: {hash: string; number: string; timestamp: string};
    tokenIn: {address: string; decimals: 18}; tokenOut: {address: string; decimals: 18};
    amountInRaw: string; amountOutRaw: string; pool: string; fee: number; slippageBps: number; deadline: string};
  transaction: {chainId: 31337; from: string; to: string; value: string; data: string};
  digest: string;
}
const fail = (code: string): never => {throw new TypeError('AGENT_GATEWAY_' + code);};
function exact(value: unknown, fields: string[]): Record<string, unknown> {
  const o = requireRecord(value, 'gateway preparation');
  if (Object.keys(o).length !== fields.length || fields.some(k => !Object.hasOwn(o, k))) fail('FIELDS');
  return o;
}
function id(value: unknown): void {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(value)) fail('IDENTITY');
}
function canonicalAddress(value: unknown): void {if (address(value) !== value) fail('ADDRESS');}
function quantity(value: unknown): bigint {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/.test(value)) fail('BLOCK');
  return BigInt(value as string);
}
export function parseGatewayPreparation(input: unknown): GatewayPreparation {
  const value = parseJson(canonicalJson(input), MAX_GATEWAY_PREPARATION_BYTES);
  const p = exact(value, ['schemaVersion','captureId','source','operationId','policyDigest','intentDigest',
    'environment','capturedAt','quote','transaction','digest']);
  if (p.schemaVersion !== GATEWAY_PREPARATION_SCHEMA || canonicalJson(p.source) !== canonicalJson(GATEWAY_SOURCE)) fail('SOURCE_UNSUPPORTED');
  id(p.captureId); id(p.operationId); hash32(p.policyDigest); hash32(p.intentDigest); hash32(p.digest);
  const e = exact(p.environment, ['schemaVersion','kind','chainId','genesisHash','instanceId','forkOrigin']);
  if (e.schemaVersion !== 'aftercheck.environment.v1' || e.kind !== 'LOCAL_EVM' || e.chainId !== 31337 || e.forkOrigin !== null) fail('ENVIRONMENT');
  id(e.instanceId); hash32(e.genesisHash);
  if (!Number.isSafeInteger(p.capturedAt) || (p.capturedAt as number) < 0 || (p.capturedAt as number) > 253402300799) fail('TIME');
  const q = exact(p.quote, ['block','tokenIn','tokenOut','amountInRaw','amountOutRaw','pool','fee','slippageBps','deadline']);
  const block = exact(q.block, ['hash','number','timestamp']);
  hash32(block.hash); quantity(block.number); quantity(block.timestamp);
  for (const token of [q.tokenIn, q.tokenOut]) {
    const t = exact(token, ['address','decimals']); canonicalAddress(t.address);
    if (t.decimals !== 18) fail('DECIMALS');
  }
  positiveAmount(q.amountInRaw); positiveAmount(q.amountOutRaw); positiveAmount(q.deadline); canonicalAddress(q.pool);
  if (![100,500,3000,10000].includes(q.fee as number) || !Number.isSafeInteger(q.slippageBps) ||
      (q.slippageBps as number) < 0 || (q.slippageBps as number) > 10000) fail('QUOTE');
  const tx = exact(p.transaction, ['chainId','from','to','value','data']);
  if (tx.chainId !== 31337) fail('CHAIN');
  canonicalAddress(tx.from); canonicalAddress(tx.to); rawAmount(tx.value);
  if (typeof tx.data !== 'string' || !/^0x(?:[0-9a-f]{2}){1,2048}$/.test(tx.data)) fail('CALLDATA');
  return value as unknown as GatewayPreparation;
}
export async function gatewayPreparationDigest(value: Omit<GatewayPreparation, 'digest'>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(value)));
  return '0x' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
export async function verifyGatewayPreparation(input: unknown): Promise<GatewayPreparation> {
  const p = parseGatewayPreparation(input), {digest, ...payload} = p;
  if (digest !== await gatewayPreparationDigest(payload)) fail('DIGEST_MISMATCH');
  return p;
}

/** The caller validates the complete journal first. Legacy quote diagnostics
 * may contain any valid API JSON; only an exact native envelope claims a capture. */
export function assertGatewayCaptureUnused(previousResponses: readonly string[], envelope: GatewayPreparation): void {
  for (const responseText of previousResponses) {
    const parsed = parseApiJson(responseText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const body = parsed as Record<string, unknown>;
    if (body.schemaVersion !== GATEWAY_QUOTE_SCHEMA) continue;
    const previous = parseGatewayPreparation(body.externalPreparation);
    if (previous.captureId === envelope.captureId)
      fail(previous.digest === envelope.digest ? 'CAPTURE_REUSED' : 'CAPTURE_CONFLICT');
  }
}

/** Offline validation of the native provenance attachment and its correspondence
 * to the retained independent local Quoter observation. No authenticity claim is
 * derived from an upstream commit string, capture ID, timestamp or hash. */
export async function validateGatewayQuote(input: {source: string; acquiredAt: number; responseText: string},
  operation: {policyDigest: string; intentDigest: string; policy: {quoteMaxAgeSeconds: number}; intent: {operationId: string; chainId: number; account: string;
    recipient: string; tokenIn: string; tokenOut: string; amountInRaw: string; createdAt: number; expiresAt: number}}): Promise<void> {
  if (input.source !== 'LOCAL_EVM_SIMULATION') return;
  let parsed: unknown;
  try {parsed = parseApiJson(input.responseText);} catch {return; /* Existing quote validation handles legacy malformed input. */}
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const body = parsed as Record<string, unknown>;
  if (body.schemaVersion !== GATEWAY_QUOTE_SCHEMA) {
    if (Object.hasOwn(body, 'externalPreparation')) fail('QUOTE_SCHEMA');
    return;
  }
  const p = await verifyGatewayPreparation(body.externalPreparation), q = p.quote, i = operation.intent;
  const action = decodeOutcomeRouter(p.transaction.data, p.transaction.from).action;
  if (!action || action.deadline !== q.deadline || action.amountInRaw !== q.amountInRaw ||
      action.tokenIn !== q.tokenIn.address || action.tokenOut !== q.tokenOut.address || action.fee !== q.fee ||
      action.payer !== i.account || action.recipient !== i.recipient) fail('ACTION_BINDING');
  if (input.source !== 'LOCAL_EVM_SIMULATION' || input.acquiredAt !== p.capturedAt ||
      p.operationId !== i.operationId || p.policyDigest !== operation.policyDigest || p.intentDigest !== operation.intentDigest ||
      p.capturedAt < i.createdAt || p.capturedAt > i.expiresAt || BigInt(q.block.timestamp) > BigInt(p.capturedAt) ||
      BigInt(p.capturedAt) - BigInt(q.block.timestamp) > BigInt(operation.policy.quoteMaxAgeSeconds) ||
      p.transaction.chainId !== i.chainId || p.transaction.from !== i.account ||
      body.chainId !== i.chainId || body.swapper !== i.account || body.recipient !== i.recipient ||
      body.tokenIn !== q.tokenIn.address || body.tokenOut !== q.tokenOut.address ||
      q.tokenIn.address !== i.tokenIn || q.tokenOut.address !== i.tokenOut || q.amountInRaw !== i.amountInRaw ||
      body.amountInRaw !== q.amountInRaw || body.amountOutRaw !== q.amountOutRaw || body.pool !== q.pool || body.fee !== q.fee ||
      body.blockHash !== q.block.hash || body.blockNumber !== q.block.number ||
      canonicalJson(body.transaction) !== canonicalJson(p.transaction)) fail('QUOTE_BINDING');
}

