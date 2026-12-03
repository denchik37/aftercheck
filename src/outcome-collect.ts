import {hash32, address, requireRecord} from './values.ts';
import {quantity, type RpcReader} from './evidence-core.ts';
import {RpcError} from './rpc.ts';
import {dataHex, timestamp} from './outcome-contracts.ts';
import {
  outcomeStateRequests, parseQualifiedDeployment, sealOutcomeEvidence,
  OUTCOME_TX_KEYS, OUTCOME_RECEIPT_KEYS, OUTCOME_LOG_KEYS, OUTCOME_BLOCK_KEYS, OUTCOME_FINALITY_KEYS,
  type OutcomeEvidence, type OutcomeEvidencePayload, type QualifiedDeployment, type OutcomeStateObservation
} from './outcome-reconcile.ts';
import {tokenBoundaryRequests, cleanTokenBoundaryResult, type TokenBoundaryDeployment, type TokenBoundaryObservation} from './outcome-token-boundary.ts';

export interface OutcomeCollectionAttempt {
  number: number; stage: string; method: string; sent: boolean; success: boolean; code?: string;
}
export interface OutcomeCollectionOptions {
  environment: 'LOCAL_EVM' | 'PUBLIC_TESTNET'; acquiredAt?: number; maxRequests?: number;
  onAttempt?: (attempt: OutcomeCollectionAttempt) => void;
}
function code(error: unknown): string {
  return error instanceof RpcError && /^[A-Z_]{1,64}$/.test(error.code) ? error.code : 'RPC_READ_FAILED';
}
function select(input: unknown, fields: string[]): Record<string, unknown> {
  const value = requireRecord(input, 'rpc record');
  const result: Record<string, unknown> = {};
  for (const key of fields) if (Object.hasOwn(value, key)) result[key] = value[key];
  return result;
}
function cleanTransaction(input: unknown): Record<string, unknown> {
  const tx = select(input, OUTCOME_TX_KEYS);
  hash32(tx.hash); address(tx.from); if (tx.to !== null) address(tx.to);
  dataHex(tx.input); quantity(tx.value);
  if (tx.blockHash !== null) hash32(tx.blockHash);
  for (const key of ['blockNumber','transactionIndex']) if (tx[key] !== null) quantity(tx[key]);
  for (const key of ['chainId','type','nonce','gas','gasPrice','maxFeePerGas','maxPriorityFeePerGas']) if (tx[key] !== undefined) quantity(tx[key]);
  if (tx.authorizationList !== undefined) {
    if (!Array.isArray(tx.authorizationList) || tx.authorizationList.length > 32) throw new TypeError('INVALID_AUTHORIZATION_LIST');
    tx.authorizationList = tx.authorizationList.map(raw => {
      const a = select(raw, ['chainId','address','nonce','yParity','r','s']);
      address(a.address); for (const key of ['chainId','nonce','yParity']) quantity(a[key]);
      for (const key of ['r','s']) if (typeof a[key] !== 'string' || !/^0x[0-9a-fA-F]{1,64}$/.test(a[key] as string)) throw new TypeError('INVALID_AUTHORIZATION_SIGNATURE');
      return a;
    });
  }
  return tx;
}
function cleanReceipt(input: unknown): Record<string, unknown> {
  const receipt = select(input, OUTCOME_RECEIPT_KEYS);
  hash32(receipt.transactionHash); hash32(receipt.blockHash);
  for (const key of ['blockNumber','transactionIndex','status']) quantity(receipt[key]);
  for (const key of ['gasUsed','effectiveGasPrice','type']) if (receipt[key] !== undefined) quantity(receipt[key]);
  address(receipt.from); if (receipt.to !== null) address(receipt.to);
  if (!Array.isArray(receipt.logs) || receipt.logs.length > 2048) throw new TypeError('INVALID_LOGS');
  receipt.logs = receipt.logs.map(raw => {
    const log = select(raw, OUTCOME_LOG_KEYS);
    address(log.address); dataHex(log.data); hash32(log.blockHash); hash32(log.transactionHash);
    for (const key of ['blockNumber','transactionIndex','logIndex']) quantity(log[key]);
    if (typeof log.removed !== 'boolean' || !Array.isArray(log.topics) || log.topics.length > 4) throw new TypeError('INVALID_LOG');
    log.topics.forEach(topic => hash32(topic)); return log;
  });
  return receipt;
}
function cleanBlock(input: unknown, finality = false): Record<string, unknown> {
  const block = select(input, finality ? OUTCOME_FINALITY_KEYS : OUTCOME_BLOCK_KEYS);
  hash32(block.hash); hash32(block.parentHash); quantity(block.number); quantity(block.timestamp);
  if (!finality) {
    if (!Array.isArray(block.transactions) || block.transactions.length > 20_000) throw new TypeError('INVALID_BLOCK');
    block.transactions.forEach(tx => hash32(tx));
  }
  return block;
}

/**
 * Bounded, read-only capture of an already externally executed transaction.
 * No retry, signing or broadcasting. State calls use EIP-1898 block identity;
 * unsupported historical reads remain errors and never fall back to latest.
 * The supplied deployment must be selected by the application's reviewed registry.
 */
export async function collectOutcomeEvidence(client: RpcReader, transactionHash: string, deploymentInput: QualifiedDeployment, options: OutcomeCollectionOptions): Promise<OutcomeEvidence> {
  const deployment = parseQualifiedDeployment(deploymentInput);
  const target = hash32(transactionHash);
  if (!['LOCAL_EVM','PUBLIC_TESTNET'].includes(options.environment) || options.environment !== deployment.environment) throw new TypeError('OUTCOME_COLLECTION_ENVIRONMENT_MISMATCH');
  const maxRequests = options.maxRequests ?? 32;
  if (!Number.isSafeInteger(maxRequests) || maxRequests < 1 || maxRequests > 32) throw new TypeError('OUTCOME_INVALID_RPC_BUDGET');
  const capturedAt = timestamp(options.acquiredAt ?? Math.floor(Date.now() / 1000));
  const e: OutcomeEvidencePayload = {schemaVersion: deployment.tokenInProxy ? 'aftercheck.execution-evidence.v2' : 'aftercheck.execution-evidence.v1', environment: options.environment,
    chainId: deployment.chainId, transactionHash: target, acquiredAt: capturedAt, rpcChainId: null,
    transaction: null, receipt: null, block: null, canonicalBlockHash: null, finalizedBlock: null, state: [], collectionErrors: [],
    ...(deployment.tokenInProxy ? {tokenBoundary:null,profileRevision:deployment.profileRevision} : {})};
  let requests = 0, attempts = 0;
  async function request(stage: string, method: string, params: unknown[]): Promise<{result?: unknown; error?: string}> {
    const attempt: OutcomeCollectionAttempt = {number: ++attempts, stage, method, sent: false, success: false};
    try {
      if (requests >= maxRequests) throw new RpcError('RPC_BUDGET_EXHAUSTED');
      requests++; attempt.sent = true;
      const result = await client.call(method, params);
      attempt.success = true;
      return {result};
    } catch (error) {
      const safe = code(error); attempt.code = safe; return {error: safe};
    } finally {options.onAttempt?.({...attempt});}
  }
  async function read(stage: string, method: string, params: unknown[]): Promise<unknown> {
    const response = await request(stage, method, params);
    if (response.error !== undefined) {e.collectionErrors.push({stage, code: response.error}); return null;}
    return response.result;
  }
  const chain = await read('chain', 'eth_chainId', []);
  if (chain !== null) {
    try {quantity(chain); e.rpcChainId = chain as string;}
    catch {e.collectionErrors.push({stage: 'chain', code: 'MALFORMED_CHAIN_ID'});}
  }
  if (e.rpcChainId === null) return sealOutcomeEvidence(e);
  if (quantity(e.rpcChainId) !== BigInt(deployment.chainId)) {
    e.collectionErrors.push({stage: 'chain', code: 'CHAIN_ID_CONFLICT'}); return sealOutcomeEvidence(e);
  }
  const tx = await read('transaction', 'eth_getTransactionByHash', [target]);
  const receipt = await read('receipt', 'eth_getTransactionReceipt', [target]);
  try {if (tx !== null) e.transaction = cleanTransaction(tx);} catch {e.collectionErrors.push({stage: 'transaction', code: 'MALFORMED_TRANSACTION'});}
  try {if (receipt !== null) e.receipt = cleanReceipt(receipt);} catch {e.collectionErrors.push({stage: 'receipt', code: 'MALFORMED_RECEIPT'});}
  if (e.transaction === null || e.transaction.blockHash === null) return sealOutcomeEvidence(e);
  const bh = hash32(e.transaction.blockHash), bn = e.transaction.blockNumber;
  const block = await read('block', 'eth_getBlockByHash', [bh, false]);
  try {if (block !== null) e.block = cleanBlock(block);} catch {e.collectionErrors.push({stage: 'block', code: 'MALFORMED_BLOCK'});}
  async function canonical(stage: string): Promise<void> {
    const raw = await read(stage, 'eth_getBlockByNumber', [bn, false]);
    try {
      if (raw !== null) {
        const observed = cleanBlock(raw);
        if (quantity(observed.number) !== quantity(bn) || hash32(observed.hash) !== bh) e.collectionErrors.push({stage, code: 'CANONICAL_BLOCK_CONFLICT'});
        e.canonicalBlockHash = hash32(observed.hash);
      }
    } catch {e.collectionErrors.push({stage, code: 'MALFORMED_BLOCK'});}
  }
  await canonical('canonicalBlockBeforeState');
  // Retain unsupported included calls too; only correctly identified included
  // transactions enter the bounded state capture for this reviewed deployment.
  if (hash32(e.transaction.hash) === target && e.transaction.to !== null && address(e.transaction.to) === deployment.router && e.receipt !== null
    && hash32(e.receipt.transactionHash) === target && e.receipt.status === '0x1') {
    const context = {blockHash: bh, requireCanonical: true};
    for (const stateRequest of outcomeStateRequests(deployment, address(e.transaction.from))) {
      const observation: OutcomeStateObservation = {key: stateRequest.key, method: stateRequest.method, params: [...stateRequest.params, context]};
      const response = await request(stateRequest.key, stateRequest.method, observation.params);
      if (response.error !== undefined) observation.error = response.error;
      else {
        try {observation.result = dataHex(response.result);}
        catch {observation.error = 'MALFORMED_STATE_RESULT';}
      }
      e.state.push(observation);
    }
    if (deployment.tokenInProxy && e.block !== null) {
      e.tokenBoundary = {schemaVersion:'aftercheck.token-boundary.v1', observations:[]};
      try {
        for (const boundaryRequest of tokenBoundaryRequests(deployment as TokenBoundaryDeployment, e.block)) {
          const observation: TokenBoundaryObservation = {...boundaryRequest};
          const response = await request(`tokenBoundary.${boundaryRequest.key}`, boundaryRequest.method, boundaryRequest.params);
          if (response.error !== undefined) observation.error = response.error;
          else {
            try {observation.result = cleanTokenBoundaryResult(boundaryRequest.method, response.result);}
            catch {observation.error = 'MALFORMED_BOUNDARY_RESULT';}
          }
          e.tokenBoundary.observations.push(observation);
        }
      } catch {e.collectionErrors.push({stage:'tokenBoundary',code:'TOKEN_BOUNDARY_UNAVAILABLE'});}
    }
  }
  // Finality is an independent provider observation. It is never inferred from
  // transaction success or from a locally controlled chain's mining progress.
  const finalized = await read('finality', 'eth_getBlockByNumber', ['finalized', false]);
  try {
    if (finalized !== null) e.finalizedBlock = cleanBlock(finalized, true);
    else if (!e.collectionErrors.some(error => error.stage === 'finality')) e.collectionErrors.push({stage: 'finality', code: 'FINALITY_UNAVAILABLE'});
  } catch {e.collectionErrors.push({stage: 'finality', code: 'MALFORMED_FINALITY_BLOCK'});}
  e.canonicalBlockHash = null;
  await canonical('canonicalBlockAfterState');
  const endChain = await read('chainAfterState', 'eth_chainId', []);
  if (endChain !== null) {
    try {if (quantity(endChain) !== BigInt(deployment.chainId)) e.collectionErrors.push({stage: 'chainAfterState', code: 'CHAIN_ID_CONFLICT'});}
    catch {e.collectionErrors.push({stage: 'chainAfterState', code: 'MALFORMED_CHAIN_ID'});}
  }
  return sealOutcomeEvidence(e);
}
