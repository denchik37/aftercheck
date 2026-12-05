/** Pure retained F3 balance validation for the reviewed disposable local token.
 * No acquisition, clock, filesystem or Node runtime imports. Replay only checks
 * retained provider observations; it cannot establish source honesty/consensus. */
import {address, hash32, requireRecord} from './values.ts';
import {canonicalJson} from './json-codec.ts';
import {detach, exactFields, immutable, timestamp, digestBytes} from './outcome-contracts.ts';
import {parseOutcomeEnvironment, type OutcomeEnvironment} from './outcome-lineage.ts';
import {QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';

export type CapitalObservationClass = 'LOCAL_EVM' | 'SYNTHETIC';
export interface CapitalBlock {number: string; hash: string; parentHash: string; timestamp: number; transactions: string[];}
export interface CapitalObservationRow {key: string; method: string; params: unknown[]; result: unknown;}
export interface CapitalBalanceObservation {
  schemaVersion: 'aftercheck.capital-balance-observation.v1'; sourceClass: CapitalObservationClass;
  environment: OutcomeEnvironment; account: string; inputAsset: string;
  provider: 'DISPOSABLE_LOOPBACK_ANVIL' | 'SYNTHETIC_TEST_INPUT'; observedAt: number;
  calls: CapitalObservationRow[];
}
export interface CapitalObservationExpectation {
  environment: unknown; account: string; inputAsset: string; sourceClass: CapitalObservationClass;
}
export interface CapitalObservationFacts {
  balanceRaw: string; block: CapitalBlock; headers: CapitalBlock[]; observedAt: number;
  tokenDecimals: number; sourceClass: CapitalObservationClass; provider: string;
}
export interface CapitalReadRpc {call(method: string, params: unknown[]): Promise<unknown>;}
export const MAX_CAPITAL_OBSERVATION_HEADERS = 256;
const MAX_HEADERS = MAX_CAPITAL_OBSERVATION_HEADERS, MAX_BYTES = 2_000_000;
const local = QUALIFIED_OUTCOME_DEPLOYMENTS.find(d => d.environment === 'LOCAL_EVM')!;
const fail = (reason: string): never => {throw new TypeError('CAPITAL_OBSERVATION_' + reason);};
const eq = (actual: unknown, expected: unknown, reason: string): void => {if (canonicalJson(actual) !== canonicalJson(expected)) fail(reason);};
function quantity(input: unknown): bigint {
  if (typeof input !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(input) || input.length > 66) return fail('QUANTITY');
  return BigInt(input);
}
function word(input: unknown): bigint {
  if (typeof input !== 'string' || !/^0x[0-9a-f]{64}$/.test(input)) return fail('ABI_WORD');
  return BigInt(input);
}
export function normalizeCapitalBlock(input: unknown): CapitalBlock {
  const b = requireRecord(input, 'capital block');
  const number = quantity(b.number).toString(), time = quantity(b.timestamp);
  if (time > BigInt(Number.MAX_SAFE_INTEGER) || !Array.isArray(b.transactions) || b.transactions.length > 10000) return fail('BLOCK');
  const transactions = b.transactions.map(value => hash32(value));
  if (new Set(transactions).size !== transactions.length) return fail('DUPLICATE_TRANSACTION');
  return {number, hash: hash32(b.hash), parentHash: hash32(b.parentHash), timestamp: timestamp(Number(time)), transactions};
}
export function validateCapitalObservationScope(expected: CapitalObservationExpectation): {environment: OutcomeEnvironment; account: string; inputAsset: string} {
  const environment = parseOutcomeEnvironment(expected.environment);
  if (environment.kind !== 'LOCAL_EVM' || environment.chainId !== local.chainId) return fail('LOCAL_ENVIRONMENT_REQUIRED');
  if (!['LOCAL_EVM', 'SYNTHETIC'].includes(expected.sourceClass)) return fail('SOURCE_CLASS');
  const synthetic = environment.instanceId?.startsWith('synthetic-') === true;
  if ((expected.sourceClass === 'SYNTHETIC') !== synthetic) return fail('SYNTHETIC_NAMESPACE');
  const account = address(expected.account), inputAsset = address(expected.inputAsset);
  if (inputAsset !== local.tokenIn) return fail('TOKEN_UNQUALIFIED');
  return {environment, account, inputAsset};
}
/** Independently validates the retained hash-bound read and exact local token
 * runtime against the release registry. It does not trust a producer balance. */
export async function validateLocalCapitalObservation(input: unknown, expected: CapitalObservationExpectation): Promise<CapitalObservationFacts> {
  if (new TextEncoder().encode(canonicalJson(input)).length > MAX_BYTES) return fail('SIZE');
  const p = requireRecord(detach(input), 'capital observation');
  exactFields(p, ['schemaVersion', 'sourceClass', 'environment', 'account', 'inputAsset', 'provider', 'observedAt', 'calls']);
  const scope = validateCapitalObservationScope(expected);
  if (p.schemaVersion !== 'aftercheck.capital-balance-observation.v1' || p.sourceClass !== expected.sourceClass) return fail('SCHEMA_OR_SOURCE');
  eq(p.environment, scope.environment, 'ENVIRONMENT');
  if (p.account !== scope.account || p.inputAsset !== scope.inputAsset) return fail('IDENTITY');
  const provider = expected.sourceClass === 'LOCAL_EVM' ? 'DISPOSABLE_LOOPBACK_ANVIL' : 'SYNTHETIC_TEST_INPUT';
  if (p.provider !== provider) return fail('PROVIDER_CLASS');
  const observedAt = timestamp(p.observedAt);
  if (!Array.isArray(p.calls) || p.calls.length < 7 || p.calls.length > 7 + MAX_HEADERS) return fail('CALL_COUNT');
  const rows = new Map<string, CapitalObservationRow>();
  for (const raw of p.calls) {
    const r = requireRecord(raw, 'capital RPC row'); exactFields(r, ['key', 'method', 'params', 'result']);
    if (typeof r.key !== 'string' || rows.has(r.key) || typeof r.method !== 'string' || !Array.isArray(r.params)) return fail('RPC_ROW');
    rows.set(r.key, r as unknown as CapitalObservationRow);
  }
  const take = (key: string, method: string, params: unknown[]): unknown => {
    const r = rows.get(key); if (!r) return fail('ROW_MISSING');
    eq([r.method, r.params], [method, params], 'READ_CONTEXT'); rows.delete(key); return r.result;
  };
  if (quantity(take('chain', 'eth_chainId', [])) !== BigInt(scope.environment.chainId)) return fail('CHAIN');
  const genesis = normalizeCapitalBlock(take('genesis', 'eth_getBlockByNumber', ['0x0', false]));
  if (genesis.number !== '0' || genesis.hash !== scope.environment.genesisHash) return fail('GENESIS');
  const block = normalizeCapitalBlock(take('block', 'eth_getBlockByNumber', ['latest', false]));
  const canonical = normalizeCapitalBlock(take('canonical', 'eth_getBlockByNumber', ['0x' + BigInt(block.number).toString(16), false]));
  eq(canonical, block, 'CANONICAL_CONFLICT');
  if (block.timestamp > observedAt + 30) return fail('BLOCK_TIME');
  const context = {blockHash: block.hash, requireCanonical: true};
  const code = take('token.code', 'eth_getCode', [scope.inputAsset, context]);
  if (typeof code !== 'string' || !/^0x(?:[0-9a-f]{2})+$/.test(code) || code.length > 200000) return fail('CODE');
  if (await digestBytes(Uint8Array.from(code.slice(2).match(/../g)!, byte => parseInt(byte, 16))) !== local.runtimeHashes.tokenIn) return fail('RUNTIME');
  const balanceRaw = word(take('token.balance', 'eth_call', [{to: scope.inputAsset, data: '0x70a08231' + scope.account.slice(2).padStart(64, '0')}, context])).toString();
  const decimals = word(take('token.decimals', 'eth_call', [{to: scope.inputAsset, data: '0x313ce567'}, context]));
  if (decimals !== 18n) return fail('TOKEN_DECIMALS');
  const headers = [block];
  for (let i = 0; rows.size; i++) {
    if (i >= MAX_HEADERS) return fail('ANCESTRY_LIMIT');
    const newer = headers.at(-1)!;
    const previous = normalizeCapitalBlock(take('ancestor.' + i, 'eth_getBlockByHash', [newer.parentHash, false]));
    if (BigInt(previous.number) + 1n !== BigInt(newer.number) || previous.hash !== newer.parentHash || previous.timestamp > newer.timestamp) return fail('ANCESTRY');
    headers.push(previous);
  }
  return immutable({balanceRaw, block, headers, observedAt, tokenDecimals: 18, sourceClass: expected.sourceClass, provider});
}

