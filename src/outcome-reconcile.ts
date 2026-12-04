import {address, chainId, hash32, positiveAmount, rawAmount, requireRecord} from './values.ts';
import {quantity} from './evidence-core.ts';
import {canonicalJson} from './json-codec.ts';
import {dataHex, detach, digestBytes, exactFields, immutable, outcomeDigest, timestamp, type Finding} from './outcome-contracts.ts';
import {decodeOutcomeRouter, OUTCOME_PROFILE, OUTCOME_PRICE_PRECISION, SEPOLIA_OUTCOME_ROUTER} from './outcome-router.ts';
import {assessTokenBoundary, parseUsdcProxyProfile, validateTokenBoundary, SEPOLIA_USDC, SEPOLIA_WETH, PUBLIC_OUTCOME_PROFILE_REVISION, PUBLIC_OUTCOME_PROFILE_REVISION_100, isPublicOutcomeProfileRevision,
  type UsdcProxyProfile, type TokenBoundaryEvidence, type TokenBoundaryDeployment} from './outcome-token-boundary.ts';

export interface OutcomeStateObservation {key: string; method: 'eth_call' | 'eth_getCode'; params: unknown[]; result?: string; error?: string;}
export interface OutcomeEvidencePayload {
  schemaVersion: 'aftercheck.execution-evidence.v1' | 'aftercheck.execution-evidence.v2';
  environment: 'LOCAL_EVM' | 'PUBLIC_TESTNET' | 'SYNTHETIC_FIXTURE';
  chainId: number; transactionHash: string; acquiredAt: number; rpcChainId: string | null;
  transaction: Record<string, unknown> | null; receipt: Record<string, unknown> | null;
  block: Record<string, unknown> | null; canonicalBlockHash: string | null;
  finalizedBlock: Record<string, unknown> | null; state: OutcomeStateObservation[];
  collectionErrors: {stage: string; code: string}[];
  tokenBoundary?: TokenBoundaryEvidence | null;
  profileRevision?: string;
}
export interface OutcomeEvidence extends OutcomeEvidencePayload {digest: string;}
export interface QualifiedDeployment {
  chainId: number; router: string; factory: string; permit2: string; tokenIn: string; tokenOut: string;
  pool: string; fee: number; profileId: typeof OUTCOME_PROFILE; environment: 'LOCAL_EVM' | 'PUBLIC_TESTNET';
  runtimeHashes: {router: string; factory: string; permit2: string; tokenIn: string; tokenOut: string; pool: string;};
  tokenInProxy?: UsdcProxyProfile;
  profileRevision?: string;
}
export interface OutcomeReconciliationPolicy {
  chainId: number; account: string; recipient: string; tokenIn: string; tokenOut: string;
  maxInputRaw: string; minOutputRaw: string; expiresAt: number;
  reserveFloorRaw?: string; maxGasCostWei?: string; approvalRequirement?: 'EXISTING_PERMIT2_ALLOWANCE';
}
export interface ReconciliationResult {
  execution: 'SUCCEEDED' | 'REVERTED' | 'PENDING' | 'UNKNOWN';
  support: 'SUPPORTED' | 'UNSUPPORTED'; coverage: 'COMPLETE' | 'PARTIAL' | 'CONFLICTED';
  observationFinality: string; checks: Finding[];
  effects: null | {amountInRaw: string; amountOutRaw: string; recipient: string; tokenIn: string; tokenOut: string;
    encodedMinimumRaw: string; gasCostWei: string | null; pool: string; fee: number;};
  reasonCodes: string[]; limitations: string[];
}
export interface OutcomeStateRequest {key: string; method: 'eth_call' | 'eth_getCode'; params: [string | {to: string; data: string}];}
const RUNTIME_KEYS = ['router','factory','permit2','tokenIn','tokenOut','pool'] as const;
export const OUTCOME_TX_KEYS = ['hash','from','to','input','value','blockHash','blockNumber','transactionIndex','chainId','type','authorizationList','nonce','gas','gasPrice','maxFeePerGas','maxPriorityFeePerGas'];
export const OUTCOME_LOG_KEYS = ['address','topics','data','blockHash','blockNumber','transactionHash','transactionIndex','logIndex','removed'];
export const OUTCOME_RECEIPT_KEYS = ['transactionHash','blockHash','blockNumber','transactionIndex','from','to','status','logs','gasUsed','effectiveGasPrice','type'];
export const OUTCOME_BLOCK_KEYS = ['hash','number','parentHash','timestamp','transactions'];
export const OUTCOME_FINALITY_KEYS = ['hash','number','parentHash','timestamp'];
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const SWAP = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
const APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const MAX_UINT = (1n << 256n) - 1n;
const LIMITATIONS = [
  'RPC values and retained local-EVM values are observations, not independent consensus or cryptographic state proofs. Integrity digests authenticate neither their source nor the original instructions.',
  'Receipt-emitted amounts are evaluated only for the qualified plain-token runtime identities. They are not a general ERC-20 balance proof.',
  'Hash-bound contract code and metadata are block-end observations. Transaction-boundary reserve and allowance state is not reconstructed.',
  'Finality is a separate captured observation; offline replay cannot refresh canonicality, finality or quote freshness.',
  'Pool prices and ticks are range-checked. This evaluator does not independently simulate the full AMM price and liquidity transition.',
  'The supported transaction types are legacy, access-list and EIP-1559 (0, 1, 2). Blob and delegated-code transactions are excluded; their additional cost or execution semantics are not assessed.'
];
class ReconcileError extends Error {
  coverage: 'PARTIAL' | 'CONFLICTED'; unsupported: boolean;
  constructor(code: string, coverage: 'PARTIAL' | 'CONFLICTED' = 'CONFLICTED', unsupported = false) {
    super(code); this.coverage = coverage; this.unsupported = unsupported;
  }
}
const conflict = (code: string): never => {throw new ReconcileError(code);};
const missing = (code: string): never => {throw new ReconcileError(code, 'PARTIAL');};
const unsupported = (code: string): never => {throw new ReconcileError(code, 'PARTIAL', true);};
const aw = (a: string): string => a.slice(2).padStart(64, '0');
const uw = (v: bigint): string => v.toString(16).padStart(64, '0');
function noUnknownFields(value: Record<string, unknown>, allowed: string[], label: string): void {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new TypeError(label);
}
function validateRawRecord(input: unknown, keys: string[], label: string): void {
  if (input !== null) noUnknownFields(requireRecord(input, label), keys, label);
}
function validatePayload(input: unknown): OutcomeEvidencePayload {
  const p = requireRecord(input, 'execution evidence');
  const v2 = p.schemaVersion === 'aftercheck.execution-evidence.v2';
  exactFields(p, ['schemaVersion','environment','chainId','transactionHash','acquiredAt','rpcChainId','transaction','receipt','block','canonicalBlockHash','finalizedBlock','state','collectionErrors', ...(v2 ? ['tokenBoundary','profileRevision'] : [])]);
  if ((!v2 && p.schemaVersion !== 'aftercheck.execution-evidence.v1') || !['LOCAL_EVM','PUBLIC_TESTNET','SYNTHETIC_FIXTURE'].includes(p.environment as string)) throw new TypeError('OUTCOME_UNSUPPORTED_EVIDENCE_SCHEMA');
  if (![31337, 11155111].includes(chainId(p.chainId)) || (p.environment === 'LOCAL_EVM' && p.chainId !== 31337) || (p.environment === 'PUBLIC_TESTNET' && p.chainId !== 11155111)) throw new TypeError('OUTCOME_UNSUPPORTED_EVIDENCE_CHAIN');
  if (v2 && (p.chainId !== 11155111 || p.environment === 'LOCAL_EVM')) throw new TypeError('OUTCOME_UNSUPPORTED_EVIDENCE_CHAIN');
  if (v2 && !isPublicOutcomeProfileRevision(p.profileRevision)) throw new TypeError('OUTCOME_UNSUPPORTED_PUBLIC_PROFILE_REVISION');
  if (v2 && p.tokenBoundary !== null) validateTokenBoundary(p.tokenBoundary);
  hash32(p.transactionHash); timestamp(p.acquiredAt);
  if (p.rpcChainId !== null) quantity(p.rpcChainId);
  if (p.canonicalBlockHash !== null) hash32(p.canonicalBlockHash);
  validateRawRecord(p.transaction, OUTCOME_TX_KEYS, 'OUTCOME_INVALID_TRANSACTION_FIELDS');
  validateRawRecord(p.receipt, OUTCOME_RECEIPT_KEYS, 'OUTCOME_INVALID_RECEIPT_FIELDS');
  validateRawRecord(p.block, OUTCOME_BLOCK_KEYS, 'OUTCOME_INVALID_BLOCK_FIELDS');
  validateRawRecord(p.finalizedBlock, OUTCOME_FINALITY_KEYS, 'OUTCOME_INVALID_FINALITY_FIELDS');
  if (p.receipt !== null) {
    const receipt = requireRecord(p.receipt, 'receipt');
    if (receipt.logs !== undefined) {
      if (!Array.isArray(receipt.logs) || receipt.logs.length > 2048) throw new TypeError('OUTCOME_INVALID_LOGS');
      for (const log of receipt.logs) noUnknownFields(requireRecord(log, 'log'), OUTCOME_LOG_KEYS, 'OUTCOME_INVALID_LOG_FIELDS');
    }
  }
  if (!Array.isArray(p.state) || p.state.length > 24 || !Array.isArray(p.collectionErrors) || p.collectionErrors.length > 40) throw new TypeError('OUTCOME_INVALID_EVIDENCE_OBSERVATIONS');
  for (const raw of p.state) {
    const s = requireRecord(raw, 'state');
    exactFields(s, ['key','method','params'], ['result','error']);
    if (typeof s.key !== 'string' || !/^[a-zA-Z0-9.]{1,64}$/.test(s.key) || !['eth_call','eth_getCode'].includes(s.method as string)
      || !Array.isArray(s.params) || s.params.length !== 2 || Object.hasOwn(s, 'result') === Object.hasOwn(s, 'error')) throw new TypeError('OUTCOME_INVALID_STATE_OBSERVATION');
    if (s.result !== undefined) dataHex(s.result);
    if (s.error !== undefined && (typeof s.error !== 'string' || !/^[A-Z_]{1,64}$/.test(s.error))) throw new TypeError('OUTCOME_INVALID_STATE_ERROR');
  }
  for (const raw of p.collectionErrors) {
    const error = requireRecord(raw, 'error'); exactFields(error, ['stage','code']);
    if (typeof error.stage !== 'string' || !/^[a-zA-Z0-9.]{1,64}$/.test(error.stage) || typeof error.code !== 'string' || !/^[A-Z_]{1,64}$/.test(error.code)) throw new TypeError('OUTCOME_INVALID_COLLECTION_ERROR');
  }
  return p as unknown as OutcomeEvidencePayload;
}

/** Snapshot before hashing so callers cannot mutate checked evidence during await. */
export async function sealOutcomeEvidence(input: OutcomeEvidencePayload): Promise<OutcomeEvidence> {
  const payload = validatePayload(detach(input));
  return immutable({...payload, digest: await outcomeDigest(payload)});
}
export async function parseOutcomeEvidence(input: unknown): Promise<OutcomeEvidence> {
  const p = requireRecord(detach(input), 'execution evidence');
  const {digest, ...raw} = p;
  const payload = validatePayload(raw);
  if (hash32(digest) !== await outcomeDigest(payload)) throw new TypeError('OUTCOME_EXECUTION_EVIDENCE_DIGEST_MISMATCH');
  return immutable({...payload, digest: hash32(digest)});
}

/** This object must come from the caller's reviewed registry, never package claims. */
export function parseQualifiedDeployment(input: QualifiedDeployment): QualifiedDeployment {
  const p = requireRecord(detach(input), 'qualified deployment');
  exactFields(p, ['chainId','router','factory','permit2','tokenIn','tokenOut','pool','fee','profileId','environment','runtimeHashes'], ['tokenInProxy','profileRevision']);
  if (p.profileId !== OUTCOME_PROFILE || !['LOCAL_EVM','PUBLIC_TESTNET'].includes(p.environment as string)) throw new TypeError('OUTCOME_UNQUALIFIED_DEPLOYMENT');
  const id = chainId(p.chainId);
  if ((p.environment === 'LOCAL_EVM' && id !== 31337) || (p.environment === 'PUBLIC_TESTNET' && id !== 11155111)) throw new TypeError('OUTCOME_UNQUALIFIED_DEPLOYMENT_CHAIN');
  const hashes = requireRecord(p.runtimeHashes, 'runtime hashes'); exactFields(hashes, [...RUNTIME_KEYS]);
  const out = {...p, chainId: id} as unknown as QualifiedDeployment;
  for (const key of RUNTIME_KEYS) {
    out[key] = address(p[key]);
    if (BigInt(out[key]) <= 2n) throw new TypeError('OUTCOME_UNQUALIFIED_DEPLOYMENT_ADDRESS');
    out.runtimeHashes[key] = hash32(hashes[key]);
  }
  if (new Set(RUNTIME_KEYS.map(key => out[key])).size !== RUNTIME_KEYS.length || ![100,500,3000,10000].includes(p.fee as number)) throw new TypeError('OUTCOME_UNQUALIFIED_DEPLOYMENT_IDENTITIES');
  if (out.environment === 'PUBLIC_TESTNET' && out.router !== SEPOLIA_OUTCOME_ROUTER) throw new TypeError('OUTCOME_UNQUALIFIED_PUBLIC_ROUTER');
  if (out.environment === 'PUBLIC_TESTNET') {
if (!isPublicOutcomeProfileRevision(out.profileRevision)) throw new TypeError('OUTCOME_UNSUPPORTED_PUBLIC_PROFILE_REVISION');
    if (out.tokenIn !== SEPOLIA_USDC || out.tokenOut !== SEPOLIA_WETH ||
      (out.profileRevision===PUBLIC_OUTCOME_PROFILE_REVISION && out.fee!==500) ||
      (out.profileRevision===PUBLIC_OUTCOME_PROFILE_REVISION_100 && (out.fee!==100 || out.pool!=='0xfeed501c2b21d315f04946f85fc6416b640240b5'))) throw new TypeError('OUTCOME_UNQUALIFIED_PUBLIC_TOKEN_PAIR');
    out.tokenInProxy = parseUsdcProxyProfile(p.tokenInProxy);
  } else if (p.tokenInProxy !== undefined || p.profileRevision !== undefined) throw new TypeError('OUTCOME_PROXY_PROFILE_ENVIRONMENT_MISMATCH');
  return immutable(out);
}

export function outcomeStateRequests(d: QualifiedDeployment, sender: string): OutcomeStateRequest[] {
  const [token0, token1] = [d.tokenIn, d.tokenOut].sort();
  const code = (key: string, who: string): OutcomeStateRequest => ({key, method: 'eth_getCode', params: [who]});
  const call = (key: string, to: string, data: string): OutcomeStateRequest => ({key, method: 'eth_call', params: [{to, data}]});
  return [code('sender.code', address(sender)), ...RUNTIME_KEYS.map(key => code(`${key}.code`, d[key])),
    call('factory.pool', d.factory, '0x1698ee82' + aw(token0) + aw(token1) + uw(BigInt(d.fee))),
    call('pool.factory', d.pool, '0xc45a0155'), call('pool.token0', d.pool, '0x0dfe1681'),
    call('pool.token1', d.pool, '0xd21220a7'), call('pool.fee', d.pool, '0xddca3f43')];
}

function parsePolicy(input: OutcomeReconciliationPolicy): OutcomeReconciliationPolicy {
  const p = detach(input);
  chainId(p.chainId); timestamp(p.expiresAt);
  for (const key of ['account','recipient','tokenIn','tokenOut'] as const) p[key] = address(p[key]);
  p.maxInputRaw = positiveAmount(p.maxInputRaw).toString(); p.minOutputRaw = rawAmount(p.minOutputRaw).toString();
  if (p.reserveFloorRaw !== undefined) p.reserveFloorRaw = rawAmount(p.reserveFloorRaw).toString();
  if (p.maxGasCostWei !== undefined) p.maxGasCostWei = rawAmount(p.maxGasCostWei).toString();
  if (p.approvalRequirement !== undefined && p.approvalRequirement !== 'EXISTING_PERMIT2_ALLOWANCE') throw new TypeError('OUTCOME_UNSUPPORTED_APPROVAL_POLICY');
  return p;
}

interface Identity {execution: ReconciliationResult['execution']; blockHash: string; blockNumber: bigint; index: bigint; blockTime: bigint;}
function identity(e: OutcomeEvidence, result: ReconciliationResult): Identity {
  if (e.rpcChainId === null) missing('CHAIN_ID_UNAVAILABLE');
  if (quantity(e.rpcChainId) !== BigInt(e.chainId)) conflict('CHAIN_ID_CONFLICT');
  if (e.collectionErrors.some(error => error.code === 'CHAIN_ID_CONFLICT')) conflict('CHAIN_ID_CONFLICT');
  if (e.collectionErrors.some(error => error.code === 'CANONICAL_BLOCK_CONFLICT')) conflict('CANONICAL_BLOCK_CONFLICT');
  if (e.transaction === null) missing('TRANSACTION_NOT_FOUND');
  const tx = requireRecord(e.transaction, 'transaction');
  if (hash32(tx.hash) !== hash32(e.transactionHash)) conflict('TRANSACTION_HASH_CONFLICT');
  address(tx.from); if (tx.to !== null) address(tx.to); dataHex(tx.input); quantity(tx.value);
  if (tx.chainId !== undefined && quantity(tx.chainId) !== BigInt(e.chainId)) conflict('TRANSACTION_CHAIN_CONFLICT');
  if (e.receipt === null) {
    if (tx.blockHash === null && tx.blockNumber === null && tx.transactionIndex === null) result.execution = 'PENDING';
    else if (tx.blockHash === null || tx.blockNumber === null || tx.transactionIndex === null) conflict('PENDING_IDENTITY_CONFLICT');
    missing('RECEIPT_MISSING');
  }
  const receipt = requireRecord(e.receipt, 'receipt');
  if (hash32(receipt.transactionHash) !== hash32(e.transactionHash)) conflict('RECEIPT_TRANSACTION_CONFLICT');
  const bh = hash32(tx.blockHash), bn = quantity(tx.blockNumber), ti = quantity(tx.transactionIndex);
  if (hash32(receipt.blockHash) !== bh || quantity(receipt.blockNumber) !== bn || quantity(receipt.transactionIndex) !== ti) conflict('RECEIPT_BLOCK_CONFLICT');
  if (address(receipt.from) !== address(tx.from) || (receipt.to === null ? null : address(receipt.to)) !== (tx.to === null ? null : address(tx.to))) conflict('RECEIPT_PARTICIPANT_CONFLICT');
  if (receipt.status !== '0x0' && receipt.status !== '0x1') conflict('INVALID_RECEIPT_STATUS');
  result.execution = receipt.status === '0x1' ? 'SUCCEEDED' : 'REVERTED';
  if (!Array.isArray(receipt.logs) || receipt.logs.length > 2048) conflict('INVALID_RECEIPT_LOGS');
  let previous = -1n;
  for (const raw of receipt.logs as unknown[]) {
    const log = requireRecord(raw, 'log');
    if (hash32(log.transactionHash) !== hash32(e.transactionHash) || hash32(log.blockHash) !== bh || quantity(log.blockNumber) !== bn
      || quantity(log.transactionIndex) !== ti || log.removed !== false) conflict('LOG_IDENTITY_CONFLICT');
    const index = quantity(log.logIndex); if (index <= previous) conflict('LOG_ORDER_CONFLICT'); previous = index;
    address(log.address); dataHex(log.data);
    if (!Array.isArray(log.topics) || log.topics.length > 4) conflict('INVALID_LOG_TOPICS');
    (log.topics as unknown[]).forEach(topic => hash32(topic));
  }
  if (result.execution === 'REVERTED' && (receipt.logs as unknown[]).length !== 0) conflict('REVERTED_LOGS_CONFLICT');
  if (e.block === null) missing('BLOCK_MISSING');
  const block = requireRecord(e.block, 'block');
  if (hash32(block.hash) !== bh || quantity(block.number) !== bn) conflict('BLOCK_IDENTITY_CONFLICT');
  hash32(block.parentHash); const blockTime = quantity(block.timestamp);
  if (!Array.isArray(block.transactions) || block.transactions.length > 20_000 || ti >= BigInt(block.transactions.length)) conflict('BLOCK_TRANSACTION_INDEX_CONFLICT');
  const hashes = (block.transactions as unknown[]).map(value => hash32(value));
  if (new Set(hashes).size !== hashes.length || hashes[Number(ti)] !== hash32(e.transactionHash)) conflict('BLOCK_TRANSACTION_CONFLICT');
  if (e.canonicalBlockHash === null) missing('CANONICAL_BLOCK_UNAVAILABLE');
  if (hash32(e.canonicalBlockHash) !== bh) conflict('CANONICAL_BLOCK_CONFLICT');
  if (e.collectionErrors.some(error => !error.stage.startsWith('finality'))) missing('COLLECTION_INCOMPLETE');
  return {execution: result.execution, blockHash: bh, blockNumber: bn, index: ti, blockTime};
}

function finality(e: OutcomeEvidence, id: Identity): string {
  if (e.finalizedBlock === null) return e.environment === 'LOCAL_EVM' ? 'LOCAL_EVM_NO_CONSENSUS_FINALITY' : 'UNAVAILABLE';
  const block = e.finalizedBlock;
  const number = quantity(block.number), hash = hash32(block.hash), parent = hash32(block.parentHash), time = quantity(block.timestamp);
  if (time > BigInt(e.acquiredAt)) conflict('FINALITY_CAPTURE_TIME_CONFLICT');
  if ((number === id.blockNumber && (hash !== id.blockHash || time !== id.blockTime || parent !== hash32(e.block!.parentHash)))
    || (number > id.blockNumber && time <= id.blockTime) || (number < id.blockNumber && time >= id.blockTime)
    || (number === id.blockNumber + 1n && parent !== id.blockHash)
    || (number + 1n === id.blockNumber && hash !== hash32(e.block!.parentHash))) conflict('FINALITY_HEADER_CONFLICT');
  if (e.environment === 'LOCAL_EVM') return 'LOCAL_EVM_NO_CONSENSUS_FINALITY';
  if (e.environment === 'SYNTHETIC_FIXTURE') return 'SYNTHETIC_FINALITY_OBSERVATION';
  if (e.collectionErrors.some(error => error.stage.startsWith('finality'))) return 'UNAVAILABLE';
  return number >= id.blockNumber ? 'RPC_REPORTED_FINALIZED' : 'NOT_FINALIZED';
}

function stateReader(e: OutcomeEvidence, expected: OutcomeStateRequest[], bh: string): (key: string) => string {
  const records = new Map<string, OutcomeStateObservation>();
  const identities = new Map<string, string>();
  const expectedKeys = new Set(expected.map(request => request.key));
  for (const s of e.state) {
    if (records.has(s.key)) conflict('DUPLICATE_STATE_KEY');
    if (!expectedKeys.has(s.key)) unsupported('UNEXPECTED_STATE_OBSERVATION');
    const requestId = canonicalJson({method: s.method, params: s.params}).toLowerCase();
    const response = canonicalJson({result: s.result ?? null, error: s.error ?? null}).toLowerCase();
    if (identities.has(requestId) && identities.get(requestId) !== response) conflict('CONFLICTING_STATE_OBSERVATIONS');
    identities.set(requestId, response); records.set(s.key, s);
  }
  const values = new Map<string, string>();
  for (const request of expected) {
    const s = records.get(request.key); if (!s) missing('STATE_OBSERVATION_MISSING');
    if (s!.method !== request.method || s!.params.length !== 2) conflict('STATE_REQUEST_CONFLICT');
    const context = requireRecord(s!.params[1], 'state context');
    if (Object.keys(context).length !== 2 || hash32(context.blockHash) !== bh || context.requireCanonical !== true) conflict('STATE_BLOCK_CONTEXT_CONFLICT');
    const wanted = request.params[0], actual = s!.params[0];
    if (typeof wanted === 'string') {
      if (address(actual) !== wanted) conflict('STATE_ADDRESS_CONFLICT');
    } else {
      const call = requireRecord(actual, 'state call');
      if (Object.keys(call).length !== 2 || address(call.to) !== wanted.to || dataHex(call.data) !== wanted.data) conflict('STATE_CALL_CONFLICT');
    }
    if (s!.error !== undefined || s!.result === undefined) missing('STATE_UNAVAILABLE');
    values.set(request.key, dataHex(s!.result));
  }
  return key => {const result = values.get(key); if (result === undefined) missing('STATE_OBSERVATION_MISSING'); return result!;};
}
function words(value: unknown, count: number): string[] {
  const hex = dataHex(value, count * 32);
  if (hex.length !== 2 + count * 64) conflict('EVENT_OR_STATE_ABI_CONFLICT');
  return Array.from({length: count}, (_, i) => hex.slice(2 + i * 64, 2 + (i + 1) * 64));
}
function u(word: string, bits = 256): bigint {const n = BigInt('0x' + word); if (n >= 1n << BigInt(bits)) conflict('ABI_UINT_PADDING_CONFLICT'); return n;}
function signed(word: string, bits = 256): bigint {
  const n = BigInt('0x' + word), value = n >= 1n << 255n ? n - (1n << 256n) : n;
  if (value < -(1n << BigInt(bits - 1)) || value >= 1n << BigInt(bits - 1)) conflict('ABI_SIGN_EXTENSION_CONFLICT'); return value;
}
function abiAddress(word: string): string {u(word, 160); return address('0x' + word.slice(24));}
function addressResult(hex: string): string {return abiAddress(words(hex, 1)[0]);}
interface ParsedLog {address: string; topics: string[]; data: string; index: bigint;}
function logs(receipt: Record<string, unknown>): ParsedLog[] {
  return (receipt.logs as unknown[]).map(raw => {const l = requireRecord(raw, 'log'); return {address: address(l.address),
    topics: (l.topics as unknown[]).map(value => hash32(value)), data: dataHex(l.data), index: quantity(l.logIndex)};});
}

/** Pure, network-free reconciliation from sealed retained observations. */
export async function reconcileExecution(evidenceInput: unknown, policyInput: OutcomeReconciliationPolicy, deploymentInput: QualifiedDeployment | null): Promise<ReconciliationResult> {
  // Detach every input before the first await to prevent mutable policy/config races.
  const policy = parsePolicy(policyInput), deployment = deploymentInput === null ? null : parseQualifiedDeployment(deploymentInput);
  const e = await parseOutcomeEvidence(evidenceInput);
  const result: ReconciliationResult = {execution: 'UNKNOWN', support: 'UNSUPPORTED', coverage: 'PARTIAL', observationFinality: 'UNAVAILABLE',
    checks: [], effects: null, reasonCodes: [], limitations: [...LIMITATIONS]};
  if (e.environment === 'SYNTHETIC_FIXTURE') result.limitations.unshift('This is a synthetic regression fixture, not an observed public or local blockchain execution.');
  if (e.environment === 'LOCAL_EVM') result.limitations.unshift('This operation ran only in an isolated local EVM with disposable test assets; it is not a public-testnet observation.');
  try {
    const id = identity(e, result);
    result.observationFinality = finality(e, id);
    if (result.observationFinality === 'UNAVAILABLE') result.reasonCodes.push('FINALITY_UNAVAILABLE');
    if (result.execution !== 'SUCCEEDED') missing('NO_COMPLETED_SWAP_OUTCOME');
    if (deployment === null) unsupported('DEPLOYMENT_NOT_QUALIFIED');
    const d = deployment!;
    if (d.chainId !== e.chainId || (e.environment !== 'SYNTHETIC_FIXTURE' && e.environment !== d.environment)) unsupported('DEPLOYMENT_ENVIRONMENT_MISMATCH');
    const tx = e.transaction!, receipt = e.receipt!;
    const owner = address(tx.from), target = address(tx.to);
    if (target !== d.router || quantity(tx.value) !== 0n) unsupported('UNSUPPORTED_TRANSACTION_TARGET_OR_VALUE');
    if (tx.type === undefined) missing('TRANSACTION_TYPE_UNAVAILABLE');
    const transactionType = quantity(tx.type);
    if (transactionType >= 3n || (tx.authorizationList !== undefined && (!Array.isArray(tx.authorizationList) || tx.authorizationList.length !== 0))) unsupported('UNSUPPORTED_ACCOUNT_EXECUTION');
    if (receipt.type !== undefined && quantity(receipt.type) !== transactionType) conflict('RECEIPT_TRANSACTION_TYPE_CONFLICT');
    const publicV2 = d.environment === 'PUBLIC_TESTNET' && e.schemaVersion === 'aftercheck.execution-evidence.v2' && e.profileRevision === d.profileRevision;
    const decoded = decodeOutcomeRouter(dataHex(tx.input), owner, publicV2 ? {allowApiMetadata:true} : undefined);
    if (!decoded.supported || decoded.action === null) unsupported('UNSUPPORTED_ROUTER_CALL');
    const action = decoded.action!;
    if (action.tokenIn !== d.tokenIn || action.tokenOut !== d.tokenOut || action.fee !== d.fee) unsupported('UNQUALIFIED_TOKEN_PAIR_OR_FEE');
    if (RUNTIME_KEYS.some(key => d[key] === owner || d[key] === action.recipient)) unsupported('PARTICIPANT_CONTRACT_ALIAS');
    if (id.blockTime > BigInt(action.deadline)) conflict('SUCCESS_AFTER_ROUTER_DEADLINE');
    const getState = stateReader(e, outcomeStateRequests(d, owner), id.blockHash);
    if (getState('sender.code') !== '0x') unsupported('SENDER_CODE_OR_DELEGATION_UNSUPPORTED');
    const runtimeResults = await Promise.all(RUNTIME_KEYS.map(async key => {
      const code = getState(`${key}.code`);
      if (code === '0x') return false;
      const hash = await digestBytes(Uint8Array.from(code.slice(2).match(/../g) ?? [], byte => parseInt(byte, 16)));
      return hash === d.runtimeHashes[key];
    }));
    if (runtimeResults.some(ok => !ok)) unsupported('RUNTIME_IDENTITY_NOT_QUALIFIED');
    const [token0, token1] = [d.tokenIn, d.tokenOut].sort();
    if (addressResult(getState('factory.pool')) !== d.pool || addressResult(getState('pool.factory')) !== d.factory
      || addressResult(getState('pool.token0')) !== token0 || addressResult(getState('pool.token1')) !== token1
      || u(words(getState('pool.fee'), 1)[0], 24) !== BigInt(d.fee)) conflict('POOL_FACTORY_IDENTITY_CONFLICT');
    if (d.tokenInProxy !== undefined) {
      if (e.schemaVersion !== 'aftercheck.execution-evidence.v2') missing('TOKEN_BOUNDARY_SCHEMA_REQUIRED');
      if (e.profileRevision !== d.profileRevision) unsupported('PUBLIC_PROFILE_REVISION_MISMATCH');
      const boundary = await assessTokenBoundary(e.tokenBoundary, d as TokenBoundaryDeployment, e.block!);
      if (boundary.status === 'MISSING') missing(boundary.reason);
      if (boundary.status === 'CONFLICTED') conflict(boundary.reason);
      if (boundary.status === 'UNSUPPORTED') unsupported(boundary.reason);
      result.limitations.push('USDC implementation continuity is conditional on complete honest-provider blockHash-scoped upgrade logs and parent/containing-block code and implementation observations. Reviewed proxy, implementation and linked signature-checker semantics exclude silent implementation changes; these observations are not a cryptographic state proof.');
      result.limitations.push('Successful ordinary USDC transferFrom under the fixed reviewed implementation establishes pause and blacklist eligibility at that invocation. Later administrative state and transaction-boundary account reserves are not inferred.');
    }
    result.support = 'SUPPORTED';
    const allLogs = logs(receipt), swaps = allLogs.filter(log => log.topics[0] === SWAP), transfers = allLogs.filter(log => log.topics[0] === TRANSFER);
    if (swaps.length === 0 || transfers.length < 2) missing('REQUIRED_EVENTS_MISSING');
    if (swaps.length !== 1 || transfers.length !== 2) unsupported('EXTRA_SWAP_OR_TRANSFER');
    const swap = swaps[0];
    if (swap.address !== d.pool || swap.topics.length !== 3 || abiAddress(swap.topics[1].slice(2)) !== d.router
      || abiAddress(swap.topics[2].slice(2)) !== action.recipient) conflict('SWAP_IDENTITY_CONFLICT');
    const event = words(swap.data, 5), amount0 = signed(event[0]), amount1 = signed(event[1]);
    const sqrtPrice = u(event[2], 160), tick = signed(event[4], 24); u(event[3], 128);
    if (sqrtPrice < 4295128739n || sqrtPrice >= 1461446703485210103287273052203988822378723970342n || tick < -887272n || tick > 887272n) conflict('SWAP_RANGE_CONFLICT');
    const amountIn = action.tokenIn === token0 ? amount0 : amount1, outDelta = action.tokenIn === token0 ? amount1 : amount0;
    if (amountIn <= 0n || outDelta >= 0n) conflict('SWAP_DIRECTION_CONFLICT');
    const amountOut = -outDelta;
    if (amountIn !== BigInt(action.amountInRaw)) unsupported('PARTIAL_EXACT_INPUT_FILL');
    if (amountOut < BigInt(action.amountOutMinimumRaw)) conflict('SUCCESS_BELOW_ENCODED_MINIMUM');
    if (action.minHopPriceX36 !== null && (amountOut > MAX_UINT / OUTCOME_PRICE_PRECISION
      || amountOut * OUTCOME_PRICE_PRECISION / amountIn < BigInt(action.minHopPriceX36))) conflict('SUCCESS_BELOW_HOP_PRICE_OR_ARITHMETIC_OVERFLOW');
    const edges = transfers.map(log => {
      if (log.topics.length !== 3) conflict('TRANSFER_ABI_CONFLICT');
      return {token: log.address, from: abiAddress(log.topics[1].slice(2)), to: abiAddress(log.topics[2].slice(2)), amount: u(words(log.data, 1)[0]), index: log.index};
    });
    const input = edges.filter(edge => edge.token === d.tokenIn && edge.from === owner && edge.to === d.pool && edge.amount === amountIn);
    const output = edges.filter(edge => edge.token === d.tokenOut && edge.from === d.pool && edge.to === action.recipient && edge.amount === amountOut);
    if (input.length !== 1 || output.length !== 1) conflict('TRANSFER_SWAP_RECONCILIATION_CONFLICT');
    if (!(output[0].index < input[0].index && input[0].index < swap.index)) conflict('TRANSFER_SWAP_ORDER_CONFLICT');
    let approvals = 0;
    for (const log of allLogs) {
      if (log.topics[0] === SWAP || log.topics[0] === TRANSFER) continue;
      // Reviewed FiatTokenV2_2 transferFrom updates allowance without emitting
      // Approval. The one-command public path cannot produce any extra event.
      // Keep the existing local plain-token Approval behavior in its v1 profile.
      if (d.tokenInProxy !== undefined) unsupported('UNSUPPORTED_PUBLIC_TOKEN_EVENT');
      if (log.topics[0] !== APPROVAL || ++approvals > 1 || log.address !== d.tokenIn || log.topics.length !== 3
        || abiAddress(log.topics[1].slice(2)) !== owner || abiAddress(log.topics[2].slice(2)) !== d.permit2
        || !(output[0].index < log.index && log.index < swap.index)) unsupported('UNSUPPORTED_EXTRA_EVENT');
      u(words(log.data, 1)[0]);
    }
    let gas: bigint | null = null;
    if (receipt.gasUsed !== undefined && tx.gas !== undefined && quantity(receipt.gasUsed) > quantity(tx.gas)) conflict('GAS_LIMIT_CONFLICT');
    if (receipt.effectiveGasPrice !== undefined && transactionType < 2n && tx.gasPrice !== undefined && quantity(receipt.effectiveGasPrice) !== quantity(tx.gasPrice)) conflict('LEGACY_GAS_PRICE_CONFLICT');
    if (transactionType === 2n && tx.maxFeePerGas !== undefined && receipt.effectiveGasPrice !== undefined && quantity(receipt.effectiveGasPrice) > quantity(tx.maxFeePerGas)) conflict('MAX_FEE_CONFLICT');
    if (transactionType === 2n && tx.maxFeePerGas !== undefined && tx.maxPriorityFeePerGas !== undefined && quantity(tx.maxPriorityFeePerGas) > quantity(tx.maxFeePerGas)) conflict('PRIORITY_FEE_CONFLICT');
    if (receipt.gasUsed !== undefined && receipt.effectiveGasPrice !== undefined) {
      const used = quantity(receipt.gasUsed), price = quantity(receipt.effectiveGasPrice);
      if (used === 0n || used * price > MAX_UINT) conflict('GAS_OBSERVATION_CONFLICT');
      gas = used * price;
    }
    const check = (id: string, okay: boolean, reason: string, required: string, observed: string): void => {
      result.checks.push({id, result: okay ? 'PASS' : 'VIOLATION', reason, required, observed});
    };
    check('chainId', e.chainId === policy.chainId, 'Included transaction chain compared with the owner policy.', String(policy.chainId), String(e.chainId));
    check('account', owner === policy.account, 'Included direct EOA payer compared with the owner policy.', policy.account, owner);
    check('recipient', action.recipient === policy.recipient, 'Decoded recipient reconciled with pool and token events.', policy.recipient, action.recipient);
    check('tokenPair', d.tokenIn === policy.tokenIn && d.tokenOut === policy.tokenOut, 'Qualified token identities compared with the owner policy.', `${policy.tokenIn}/${policy.tokenOut}`, `${d.tokenIn}/${d.tokenOut}`);
    check('maxInputRaw', amountIn <= BigInt(policy.maxInputRaw), 'Exact receipt-emitted input amount compared with the maximum spend.', policy.maxInputRaw, amountIn.toString());
    check('minOutputRaw', amountOut >= BigInt(policy.minOutputRaw), 'Exact receipt-emitted output amount compared with the original required minimum.', policy.minOutputRaw, amountOut.toString());
    check('operationExpiration', id.blockTime <= BigInt(policy.expiresAt), 'Captured inclusion block timestamp compared with the operation expiration.', String(policy.expiresAt), id.blockTime.toString());
    if (policy.reserveFloorRaw !== undefined) result.checks.push({id: 'reserveFloorRaw', result: 'UNKNOWN', required: policy.reserveFloorRaw,
      reason: 'Transaction-boundary input-token reserve is unavailable. Block-end balances are not substituted.'});
    if (policy.maxGasCostWei !== undefined) {
      if (gas === null) result.checks.push({id: 'maxGasCostWei', result: 'UNKNOWN', required: policy.maxGasCostWei, reason: 'Actual receipt gasUsed and effectiveGasPrice are required; fee estimates are insufficient.'});
      else check('maxGasCostWei', gas <= BigInt(policy.maxGasCostWei), 'Actual gasUsed multiplied by effectiveGasPrice in exact wei.', policy.maxGasCostWei, gas.toString());
    }
    if (policy.approvalRequirement !== undefined) result.checks.push({id: 'approvalRequirement', result: 'UNKNOWN', required: policy.approvalRequirement,
      reason: 'The transaction contains no permit or approval command, but transaction-boundary allowance amount, duration and creation time were not captured.'});
    result.effects = {amountInRaw: amountIn.toString(), amountOutRaw: amountOut.toString(), recipient: action.recipient,
      tokenIn: d.tokenIn, tokenOut: d.tokenOut, encodedMinimumRaw: action.amountOutMinimumRaw, gasCostWei: gas?.toString() ?? null, pool: d.pool, fee: d.fee};
    result.coverage = result.checks.some(check => check.result === 'UNKNOWN') ? 'PARTIAL' : 'COMPLETE';
    return result;
  } catch (error) {
    if (error instanceof ReconcileError) {
      result.coverage = error.coverage;
      if (error.unsupported) result.support = 'UNSUPPORTED';
      result.reasonCodes.push(error.message);
    } else {result.coverage = 'CONFLICTED'; result.reasonCodes.push('MALFORMED_OR_CONTRADICTORY_EVIDENCE');}
    result.checks = []; result.effects = null;
    return result;
  }
}
