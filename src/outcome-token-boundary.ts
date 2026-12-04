import {address, hash32, requireRecord} from './values.ts';
import {quantity} from './evidence-core.ts';
import {canonicalJson} from './json-codec.ts';
import {dataHex, digestBytes, exactFields, immutable, detach} from './outcome-contracts.ts';

/** Fixed reviewed source semantics, selected by the evaluator registry only. */
export interface UsdcProxyProfile {
  schemaVersion: 'aftercheck.usdc-proxy-profile.v1';
  implementation: string; implementationSlot: string; implementationRuntimeHash: string;
  signatureChecker: string; signatureCheckerRuntimeHash: string;
}
export const USDC_PROXY_IMPLEMENTATION_SLOT = '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3';
export const USDC_PROXY_UPGRADED_TOPIC = '0xbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b';
export const SEPOLIA_USDC = '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238';
export const SEPOLIA_WETH = '0xfff9976782d46cc05630d1f6ebab18b2324d6b14';
export const SEPOLIA_USDC_IMPLEMENTATION = '0xda317c1d3e835dd5f1be459006471acaa1289068';
export const SEPOLIA_USDC_SIGNATURE_CHECKER = '0x36939d5a1ca73901058f3fa2ba0b7546e7144d7a';
/** Append a new revision when semantics or any public runtime pin changes. */
export const PUBLIC_OUTCOME_PROFILE_REVISION = 'sepolia-usdc-weth-500-2026-12-03.v1';
export const PUBLIC_OUTCOME_PROFILE_REVISION_100 = 'sepolia-usdc-weth-100-2026-12-04.v1';
export type PublicOutcomeProfileRevision = typeof PUBLIC_OUTCOME_PROFILE_REVISION | typeof PUBLIC_OUTCOME_PROFILE_REVISION_100;
export function isPublicOutcomeProfileRevision(v:unknown):v is PublicOutcomeProfileRevision {
  return v===PUBLIC_OUTCOME_PROFILE_REVISION || v===PUBLIC_OUTCOME_PROFILE_REVISION_100;
}

export interface TokenBoundaryRequest {
  key: string;
  method: 'eth_call' | 'eth_getCode' | 'eth_getStorageAt' | 'eth_getBlockByNumber' | 'eth_getLogs';
  params: unknown[];
}
export interface TokenBoundaryObservation extends TokenBoundaryRequest {
  result?: string | Record<string, unknown> | Record<string, unknown>[];
  error?: string;
}
export interface TokenBoundaryEvidence {
  schemaVersion: 'aftercheck.token-boundary.v1';
  observations: TokenBoundaryObservation[];
}
export interface TokenBoundaryDeployment {
  tokenIn: string; tokenOut: string; permit2: string; pool: string;
  runtimeHashes: {tokenIn: string}; tokenInProxy: UsdcProxyProfile;
}
const HEADER_KEYS = ['hash','number','parentHash','timestamp'];
const LOG_KEYS = ['address','topics','data','blockHash','blockNumber','transactionHash','transactionIndex','logIndex','removed'];
const aw = (a: string) => a.slice(2).padStart(64, '0');

export function parseUsdcProxyProfile(input: unknown): UsdcProxyProfile {
  const p = requireRecord(detach(input), 'USDC proxy profile');
  exactFields(p, ['schemaVersion','implementation','implementationSlot','implementationRuntimeHash','signatureChecker','signatureCheckerRuntimeHash']);
  if (p.schemaVersion !== 'aftercheck.usdc-proxy-profile.v1'
    || address(p.implementation) !== SEPOLIA_USDC_IMPLEMENTATION
    || hash32(p.implementationSlot) !== USDC_PROXY_IMPLEMENTATION_SLOT
    || address(p.signatureChecker) !== SEPOLIA_USDC_SIGNATURE_CHECKER) throw new TypeError('OUTCOME_UNQUALIFIED_PROXY_PROFILE');
  p.implementation = address(p.implementation); p.implementationSlot = hash32(p.implementationSlot);
  p.signatureChecker = address(p.signatureChecker); p.implementationRuntimeHash = hash32(p.implementationRuntimeHash); p.signatureCheckerRuntimeHash = hash32(p.signatureCheckerRuntimeHash);
  return immutable(p as unknown as UsdcProxyProfile);
}

function validateHeader(raw: unknown): void {
  const h = requireRecord(raw, 'boundary header'); exactFields(h, HEADER_KEYS);
  hash32(h.hash); hash32(h.parentHash); quantity(h.number); quantity(h.timestamp);
}
function validateLog(raw: unknown): void {
  const l = requireRecord(raw, 'boundary log'); exactFields(l, LOG_KEYS);
  address(l.address); dataHex(l.data); hash32(l.blockHash); hash32(l.transactionHash);
  for (const k of ['blockNumber','transactionIndex','logIndex']) quantity(l[k]);
  if (typeof l.removed !== 'boolean' || !Array.isArray(l.topics) || l.topics.length > 4) throw new TypeError('OUTCOME_INVALID_BOUNDARY_LOG');
  l.topics.forEach(t => hash32(t));
}
/** No producer-supplied completeness or source-qualification flags are accepted. */
export function validateTokenBoundary(input: unknown): TokenBoundaryEvidence {
  const p = requireRecord(input, 'token boundary'); exactFields(p, ['schemaVersion','observations']);
  if (p.schemaVersion !== 'aftercheck.token-boundary.v1' || !Array.isArray(p.observations) || p.observations.length > 11) throw new TypeError('OUTCOME_INVALID_TOKEN_BOUNDARY');
  for (const raw of p.observations) {
    const r = requireRecord(raw, 'boundary observation'); exactFields(r, ['key','method','params'], ['result','error']);
    if (typeof r.key !== 'string' || !/^[a-zA-Z0-9.]{1,64}$/.test(r.key)
      || !['eth_call','eth_getCode','eth_getStorageAt','eth_getBlockByNumber','eth_getLogs'].includes(r.method as string)
      || !Array.isArray(r.params) || r.params.length !== (r.method === 'eth_getLogs' ? 1 : r.method === 'eth_getStorageAt' ? 3 : 2)
      || Object.hasOwn(r, 'result') === Object.hasOwn(r, 'error')) throw new TypeError('OUTCOME_INVALID_BOUNDARY_OBSERVATION');
    if (r.error !== undefined && (typeof r.error !== 'string' || !/^[A-Z_]{1,64}$/.test(r.error))) throw new TypeError('OUTCOME_INVALID_BOUNDARY_ERROR');
    if (r.result !== undefined) {
      if (r.method === 'eth_getBlockByNumber') validateHeader(r.result);
      else if (r.method === 'eth_getLogs') {
        if (!Array.isArray(r.result) || r.result.length > 2048) throw new TypeError('OUTCOME_INVALID_BOUNDARY_LOGS');
        r.result.forEach(validateLog);
      } else dataHex(r.result);
    }
  }
  return p as unknown as TokenBoundaryEvidence;
}

/** Eleven reads in addition to the existing twenty-read execution capture. */
export function tokenBoundaryRequests(d: TokenBoundaryDeployment, block: Record<string, unknown>): TokenBoundaryRequest[] {
  const bh = hash32(block.hash), parent = hash32(block.parentHash), number = quantity(block.number);
  if (number === 0n) throw new TypeError('OUTCOME_NO_PARENT_BLOCK');
  const context = (blockHash: string) => ({blockHash, requireCanonical: true});
  const profile = d.tokenInProxy;
  const rows: TokenBoundaryRequest[] = [
    {key:'parent.header', method:'eth_getBlockByNumber', params:['0x' + (number - 1n).toString(16), false]},
    {key:'parent.proxy.code', method:'eth_getCode', params:[d.tokenIn, context(parent)]}
  ];
  for (const [prefix, hash] of [['parent', parent], ['included', bh]] as const) {
    rows.push(
      {key:`${prefix}.implementation.slot`, method:'eth_getStorageAt', params:[d.tokenIn, profile.implementationSlot, context(hash)]},
      {key:`${prefix}.implementation.getter`, method:'eth_call', params:[{to:d.tokenIn, data:'0x5c60da1b'}, context(hash)]},
      {key:`${prefix}.implementation.code`, method:'eth_getCode', params:[profile.implementation, context(hash)]},
      {key:`${prefix}.signatureChecker.code`, method:'eth_getCode', params:[profile.signatureChecker, context(hash)]}
    );
  }
  rows.push({key:'included.upgrades', method:'eth_getLogs', params:[{blockHash:bh, address:d.tokenIn, topics:[USDC_PROXY_UPGRADED_TOPIC]}]});
  return rows;
}

/** Explicit projections avoid retaining arbitrary provider fields. */
export function cleanTokenBoundaryResult(method: TokenBoundaryRequest['method'], raw: unknown): TokenBoundaryObservation['result'] {
  const select = (value: unknown, keys: string[]) => {
    const p = requireRecord(value, 'boundary result');
    return Object.fromEntries(keys.filter(k => Object.hasOwn(p, k)).map(k => [k, p[k]]));
  };
  if (method === 'eth_getBlockByNumber') {const h = select(raw, HEADER_KEYS); validateHeader(h); return h;}
  if (method === 'eth_getLogs') {
    if (!Array.isArray(raw) || raw.length > 2048) throw new TypeError('OUTCOME_INVALID_BOUNDARY_LOGS');
    return raw.map(l => {const result = select(l, LOG_KEYS); validateLog(result); return result;});
  }
  return dataHex(raw);
}

type BoundaryStatus = {status:'QUALIFIED' | 'MISSING' | 'CONFLICTED' | 'UNSUPPORTED'; reason:string};
class BoundaryError extends Error {
  status: Exclude<BoundaryStatus['status'], 'QUALIFIED'>;
  constructor(status: BoundaryError['status'], code: string) {super(code); this.status = status;}
}
const fail = (status: BoundaryError['status'], code: string): never => {throw new BoundaryError(status, code);};
export function proxyAddressResult(value: string): string {
  const v = dataHex(value);
  if (v.length !== 66 || !/^0x0{24}[0-9a-f]{40}$/.test(v)) throw new TypeError('OUTCOME_PROXY_ADDRESS_ABI_CONFLICT');
  return address('0x' + v.slice(-40));
}
export async function runtimeMatches(code: string, hash: string): Promise<boolean> {
  return code !== '0x' && await digestBytes(Uint8Array.from(dataHex(code).slice(2).match(/../g) ?? [], h => parseInt(h, 16))) === hash;
}

/** Source-reviewed absence of silent upgrades plus honest, complete eth_getLogs. */
export async function assessTokenBoundary(input: unknown, d: TokenBoundaryDeployment, block: Record<string, unknown>): Promise<BoundaryStatus> {
  if (input === null || input === undefined) return {status:'MISSING', reason:'TOKEN_BOUNDARY_EVIDENCE_MISSING'};
  try {
    // The exported helper also snapshots standalone calls before hashing awaits.
    input = detach(input); d = detach(d); block = detach(block);
    const e = validateTokenBoundary(input), expected = tokenBoundaryRequests(d, block), rows = new Map<string, TokenBoundaryObservation>();
    for (const r of e.observations) {
      if (rows.has(r.key) || !expected.some(w => w.key === r.key)) fail('CONFLICTED', 'TOKEN_BOUNDARY_IDENTITY_CONFLICT');
      rows.set(r.key, r);
    }
    const get = (key: string) => {
      const want = expected.find(r => r.key === key)!, row = rows.get(key);
      if (!row) fail('MISSING', 'TOKEN_BOUNDARY_OBSERVATION_MISSING');
      if (row!.method !== want.method || canonicalJson(row!.params) !== canonicalJson(want.params)) fail('CONFLICTED', 'TOKEN_BOUNDARY_REQUEST_CONFLICT');
      if (row!.error !== undefined || row!.result === undefined) fail('MISSING', 'TOKEN_BOUNDARY_READ_UNAVAILABLE');
      return row!.result!;
    };
    // Validate every exact request before using any of the observations.
    for (const r of expected) get(r.key);
    const parent = requireRecord(get('parent.header'), 'parent header');
    if (hash32(parent.hash) !== hash32(block.parentHash) || hash32(parent.hash) === hash32(block.hash) || hash32(parent.hash) === hash32(parent.parentHash) || quantity(parent.number) + 1n !== quantity(block.number)
      || quantity(parent.timestamp) >= quantity(block.timestamp)) fail('CONFLICTED', 'TOKEN_BOUNDARY_PARENT_CONFLICT');
    const profile = d.tokenInProxy;
    if (!await runtimeMatches(dataHex(get('parent.proxy.code')), d.runtimeHashes.tokenIn)) fail('UNSUPPORTED', 'TOKEN_PROXY_PARENT_RUNTIME_DRIFT');
    for (const prefix of ['parent','included']) {
      if (proxyAddressResult(dataHex(get(`${prefix}.implementation.slot`))) !== profile.implementation
        || proxyAddressResult(dataHex(get(`${prefix}.implementation.getter`))) !== profile.implementation) fail('UNSUPPORTED', 'TOKEN_IMPLEMENTATION_IDENTITY_DRIFT');
      if (!await runtimeMatches(dataHex(get(`${prefix}.implementation.code`)), profile.implementationRuntimeHash)
        || !await runtimeMatches(dataHex(get(`${prefix}.signatureChecker.code`)), profile.signatureCheckerRuntimeHash)) fail('UNSUPPORTED', 'TOKEN_IMPLEMENTATION_RUNTIME_DRIFT');
    }
    const upgrades = get('included.upgrades') as Record<string, unknown>[];
    for (const l of upgrades) {
      if (address(l.address) !== d.tokenIn || hash32(l.blockHash) !== hash32(block.hash) || quantity(l.blockNumber) !== quantity(block.number)
        || l.removed !== false || !Array.isArray(l.topics) || l.topics.length !== 1 || hash32(l.topics[0]) !== USDC_PROXY_UPGRADED_TOPIC) fail('CONFLICTED', 'TOKEN_UPGRADE_LOG_IDENTITY_CONFLICT');
      proxyAddressResult(dataHex(l.data));
    }
    if (upgrades.length !== 0) fail('UNSUPPORTED', 'TOKEN_UPGRADE_WITHIN_CONTAINING_BLOCK');
    return {status:'QUALIFIED', reason:'TOKEN_IMPLEMENTATION_CONTINUITY_OBSERVED'};
  } catch (error) {
    if (error instanceof BoundaryError) return {status:error.status, reason:error.message};
    return {status:'CONFLICTED', reason:'TOKEN_BOUNDARY_MALFORMED_OR_CONTRADICTORY'};
  }
}

export interface ProxyPreflightRequest {key:string; method:'eth_call' | 'eth_getCode' | 'eth_getStorageAt'; params:unknown[];}
/** Current eligibility, never a forecast of the eventual execution boundary. */
export function proxyPreflightRequests(d: TokenBoundaryDeployment, account: string): ProxyPreflightRequest[] {
  const p = d.tokenInProxy;
  return [
    {key:'token.proxy.slot', method:'eth_getStorageAt', params:[d.tokenIn,p.implementationSlot]},
    {key:'token.proxy.implementation', method:'eth_call', params:[{to:d.tokenIn,data:'0x5c60da1b'}]},
    {key:'token.proxy.admin', method:'eth_call', params:[{to:d.tokenIn,data:'0xf851a440'}]},
    {key:'token.implementation.code', method:'eth_getCode', params:[p.implementation]},
    {key:'token.signatureChecker.code', method:'eth_getCode', params:[p.signatureChecker]},
    {key:'token.paused', method:'eth_call', params:[{to:d.tokenIn,data:'0x5c975abb'}]},
    ...([['account',account],['permit2',d.permit2],['pool',d.pool]] as const).map(([name,who]) => ({key:`token.blacklist.${name}`,method:'eth_call' as const,params:[{to:d.tokenIn,data:'0xfe575a87'+aw(who)}]})),
    {key:'tokenIn.decimals', method:'eth_call', params:[{to:d.tokenIn,data:'0x313ce567'}]},
    {key:'tokenOut.decimals', method:'eth_call', params:[{to:d.tokenOut,data:'0x313ce567'}]}
  ];
}
