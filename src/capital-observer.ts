/** Local acquisition adapter. Existing imports retain their public API. */
export * from './capital-observation.ts';
import {hash32} from './values.ts';
import {immutable, timestamp} from './outcome-contracts.ts';
import {validateCapitalObservationScope, normalizeCapitalBlock, validateLocalCapitalObservation,
  MAX_CAPITAL_OBSERVATION_HEADERS, type CapitalReadRpc, type CapitalBalanceObservation,
  type CapitalObservationRow} from './capital-observation.ts';
const MAX_HEADERS = MAX_CAPITAL_OBSERVATION_HEADERS;
const fail = (reason: string): never => {throw new TypeError('CAPITAL_OBSERVATION_' + reason);};

/** Only the caller's explicitly supplied local read adapter is used. It must not
 * point at an imported URL. The controlled harness enforces a loopback endpoint. */
export async function collectLocalCapitalObservation(rpc: CapitalReadRpc, options: {
  environment: unknown; account: string; inputAsset: string;
  ancestorBlock?: {number: string; hash: string}; terminalBlocks?: {number: string; hash: string}[];
  sourceClass?: 'LOCAL_EVM';
}, clock: () => number = () => Math.floor(Date.now() / 1000)): Promise<CapitalBalanceObservation> {
  const scope = validateCapitalObservationScope({...options, sourceClass: 'LOCAL_EVM'});
  const calls: CapitalObservationRow[] = [];
  const read = async (key: string, method: string, params: unknown[]): Promise<unknown> => {
    const result = await rpc.call(method, params); calls.push({key, method, params, result}); return result;
  };
  await read('chain', 'eth_chainId', []);
  await read('genesis', 'eth_getBlockByNumber', ['0x0', false]);
  const block = normalizeCapitalBlock(await read('block', 'eth_getBlockByNumber', ['latest', false]));
  const anchors = [...(options.ancestorBlock ? [options.ancestorBlock] : []), ...(options.terminalBlocks ?? [])];
  if (anchors.length > 64) return fail('ANCHOR_LIMIT');
  let minimum = BigInt(block.number);
  for (const anchor of anchors) {
    if (!/^(0|[1-9][0-9]*)$/.test(anchor.number)) return fail('ANCHOR_NUMBER');
    const n = BigInt(anchor.number); hash32(anchor.hash);
    if (n > BigInt(block.number)) return fail('ANCHOR_AFTER_SNAPSHOT');
    if (n < minimum) minimum = n;
  }
  if (BigInt(block.number) - minimum > BigInt(MAX_HEADERS)) return fail('ANCESTRY_LIMIT');
  const context = {blockHash: block.hash, requireCanonical: true};
  await read('token.code', 'eth_getCode', [scope.inputAsset, context]);
  await read('token.balance', 'eth_call', [{to: scope.inputAsset, data: '0x70a08231' + scope.account.slice(2).padStart(64, '0')}, context]);
  await read('token.decimals', 'eth_call', [{to: scope.inputAsset, data: '0x313ce567'}, context]);
  let cursor = block;
  for (let i = 0; BigInt(cursor.number) > minimum; i++) cursor = normalizeCapitalBlock(await read('ancestor.' + i, 'eth_getBlockByHash', [cursor.parentHash, false]));
  await read('canonical', 'eth_getBlockByNumber', ['0x' + BigInt(block.number).toString(16), false]);
  const observation: CapitalBalanceObservation = {schemaVersion: 'aftercheck.capital-balance-observation.v1', sourceClass: 'LOCAL_EVM',
    ...scope, provider: 'DISPOSABLE_LOOPBACK_ANVIL', observedAt: timestamp(clock()), calls};
  const facts = await validateLocalCapitalObservation(observation, {...scope, sourceClass: 'LOCAL_EVM'});
  for (const anchor of anchors) if (!facts.headers.some(h => h.number === anchor.number && h.hash === anchor.hash)) return fail('ANCHOR_CONFLICT');
  return immutable(observation);
}
