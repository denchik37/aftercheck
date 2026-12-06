// Scoped external-action ingestion. Read-only RPC and the existing F1/F2/F3
// contracts; no signer, approvals, execution or new financial evaluator.
import {Interface} from 'ethers';
import {verifyGatewayPreparation, assertGatewayCaptureUnused, GATEWAY_QUOTE_SCHEMA} from '../../src/gateway-preparation.ts';
import {canonicalJson} from '../../src/json-codec.ts';
import {recordQuote, prepareExecution, checkArtifactBinding} from '../../src/outcome-contracts.ts';
import {projectOperationJournal, captureOperationRecord} from '../../src/outcome-lineage.ts';
import {decodeOutcomeRouter} from '../../src/outcome-router.ts';
import {qualifiedOutcomeDeployment} from '../../src/outcome-deployments.ts';
import {evaluatePreflight} from '../../src/outcome-engine.ts';
import {collectPreflightState} from '../../src/outcome-preflight-state.ts';
import {capitalReadClient} from './capital-read.mjs';
import {constantLiquidityExactInput} from './local-amm-oracle.mjs';

const now = () => Math.floor(Date.now() / 1000);
const requireThat = (condition, code) => {if (!condition) throw new Error('AGENT_GATEWAY_' + code);};

export async function importGatewayPreparation(configuration, initialJournal, envelopeInput) {
  const envelope = await verifyGatewayPreparation(envelopeInput);
  const projection = await projectOperationJournal(initialJournal), base = projection.active.record;
  requireThat(projection.attempt === null && base.executionEvidence === null && base.registrations.length === 0, 'OUTSTANDING_ATTEMPT');
  const operation = base.operation, {intent, policy} = operation, q = envelope.quote, tx = envelope.transaction;
  checkArtifactBinding(envelope, operation);
  requireThat(canonicalJson(envelope.environment) === canonicalJson(initialJournal.environment) &&
    canonicalJson(envelope.environment) === canonicalJson(configuration.environment), 'ENVIRONMENT_MISMATCH');
  requireThat(tx.from === configuration.account && tx.from === intent.account && tx.chainId === intent.chainId &&
    tx.to === policy.router && tx.value === '0', 'TRANSACTION_SCOPE');
  const deployment = qualifiedOutcomeDeployment(intent.chainId, policy.router);
  requireThat(deployment && deployment.environment === 'LOCAL_EVM', 'PROFILE_UNAVAILABLE');
  for (const key of ['router','factory','permit2','tokenIn','tokenOut','pool','fee'])
    requireThat(configuration.qualification[key] === deployment[key], 'CONFIGURATION_PROFILE');
  requireThat(q.tokenIn.address === intent.tokenIn && q.tokenOut.address === intent.tokenOut &&
    q.amountInRaw === intent.amountInRaw && q.pool === deployment.pool && q.fee === deployment.fee, 'QUOTE_SCOPE');
  const decoded = decodeOutcomeRouter(tx.data, tx.from);
  requireThat(decoded.supported && decoded.action, 'ACTION_UNSUPPORTED');
  const a = decoded.action;
  requireThat(a.payer === intent.account && a.recipient === intent.recipient &&
    a.tokenIn === intent.tokenIn && a.tokenOut === intent.tokenOut && a.fee === deployment.fee &&
    a.amountInRaw === intent.amountInRaw && BigInt(a.amountInRaw) <= BigInt(policy.maxInputRaw) &&
    a.deadline === q.deadline && BigInt(a.deadline) <= BigInt(Math.min(intent.expiresAt, policy.expiresAt)), 'ACTION_BINDING');
  const evaluatedBeforeRead = now();
  requireThat(envelope.capturedAt >= intent.createdAt && envelope.capturedAt <= evaluatedBeforeRead &&
    evaluatedBeforeRead - envelope.capturedAt <= policy.quoteMaxAgeSeconds &&
    BigInt(q.block.timestamp) <= BigInt(envelope.capturedAt) &&
    BigInt(evaluatedBeforeRead) - BigInt(q.block.timestamp) <= BigInt(policy.quoteMaxAgeSeconds) &&
    BigInt(a.deadline) >= BigInt(evaluatedBeforeRead), 'STALE_PREPARATION');
  // Capture IDs are only bounded collision/reuse guards. They never authenticate
  // the producer, replace a preparation digest, or renew an old assessment.
  assertGatewayCaptureUnused(initialJournal.snapshots.flatMap(snapshot =>
    snapshot.record.quote ? [snapshot.record.quote.responseText] : []), envelope);
  const quoteRevision = 1 + Math.max(0, ...initialJournal.snapshots.map(s => s.record.quote?.revision ?? 0));
  const {rpc, close, calls} = capitalReadClient(configuration);
  try {
    requireThat(await rpc.call('eth_chainId', []) === '0x7a69', 'CHAIN_MISMATCH');
    const genesis = await rpc.call('eth_getBlockByNumber', ['0x0', false]);
    requireThat(genesis.hash === envelope.environment.genesisHash, 'GENESIS_MISMATCH');
    const block = await rpc.call('eth_getBlockByNumber', [q.block.number, false]);
    requireThat(block && block.hash === q.block.hash && block.number === q.block.number && block.timestamp === q.block.timestamp, 'QUOTE_BLOCK_CONFLICT');
    const context = {blockHash: block.hash, requireCanonical: true}, rows = [];
    const read = async (key, to, abi, method, args = []) => {
      const data = abi.encodeFunctionData(method, args), params = [{to, data}, context];
      const result = await rpc.call('eth_call', params);
      rows.push({key, method:'eth_call', params, result});
      return abi.decodeFunctionResult(method, result);
    };
    const tokenAbi = new Interface(['function decimals() view returns(uint8)']);
    for (const [label, token] of [['tokenIn', q.tokenIn], ['tokenOut', q.tokenOut]])
      requireThat((await read(label + '.decimals', token.address, tokenAbi, 'decimals'))[0] === BigInt(token.decimals), 'TOKEN_METADATA_CONFLICT');
    const poolAbi = new Interface(['function slot0() view returns(uint160,int24,uint16,uint16,uint16,uint8,bool)',
      'function liquidity() view returns(uint128)', 'function token0() view returns(address)']);
    const slot = await read('pool.slot0', deployment.pool, poolAbi, 'slot0');
    const liquidity = (await read('pool.liquidity', deployment.pool, poolAbi, 'liquidity'))[0];
    const token0 = (await read('pool.token0', deployment.pool, poolAbi, 'token0'))[0].toLowerCase();
    const quoteAbi = new Interface(['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns(uint256,uint160,uint32,uint256)']);
    const quoted = await read('quote.independent', configuration.quoter, quoteAbi, 'quoteExactInputSingle', [{tokenIn:intent.tokenIn,
      tokenOut:intent.tokenOut,amountIn:BigInt(intent.amountInRaw),fee:deployment.fee,sqrtPriceLimitX96:0}]);
    requireThat(quoted[0].toString() === q.amountOutRaw, 'PROVIDER_QUOTE_CONFLICT');
    const expected = constantLiquidityExactInput({amountIn:BigInt(intent.amountInRaw),sqrtPriceX96:slot[0],liquidity,
      feePips:deployment.fee,token0Input:token0 === intent.tokenIn,initializedTicksCrossed:quoted[2]});
    requireThat(expected.amountOutRaw === quoted[0] && expected.sqrtPriceAfterX96 === quoted[1] && quoted[2] === 0n, 'LOCAL_ORACLE_CONFLICT');
    const quoteRow = rows.at(-1);
    const request = {chainId:31337,swapper:intent.account,recipient:intent.recipient,tokenIn:intent.tokenIn,
      tokenOut:intent.tokenOut,amountInRaw:intent.amountInRaw};
    const response = {schemaVersion:GATEWAY_QUOTE_SCHEMA,...request,amountOutRaw:quoted[0].toString(),
      pool:deployment.pool,fee:deployment.fee,transaction:tx,blockHash:block.hash,blockNumber:block.number,
      simulation:{method:'eth_call',to:configuration.quoter,data:quoteRow.params[0].data,result:quoteRow.result},
      externalPreparation:envelope};
    const quote = await recordQuote(operation, {revision:quoteRevision,acquiredAt:envelope.capturedAt,source:'LOCAL_EVM_SIMULATION',
      requestText:canonicalJson(request),responseText:canonicalJson(response)});
    const prepared = await prepareExecution(operation, quote, tx, now());
    const preflightState = await collectPreflightState(rpc, operation, deployment, now), evaluatedAt = now();
    const record = {...base, quote, prepared, preflightState, evaluatedAt};
    const preflight = await evaluatePreflight(operation, quote, prepared, {evaluatedAt,state:preflightState});
    const journal = await captureOperationRecord(initialJournal, record, {expectedHead:initialJournal.head, recordedAt:now(),
      idempotencyKey:intent.operationId + '-gateway-' + quoteRevision});
    return {journal, preflight, localReadRequests:calls(),
      externalPreparation:{digest:envelope.digest,captureId:envelope.captureId,source:envelope.source,
        provenance:'PRODUCER_CLAIM_INDEPENDENTLY_ASSESSED',broadcastPerformedByImport:false},
      independent:{amountInRaw:intent.amountInRaw,ownerMinimumRaw:policy.minOutputRaw,
        quotedOutputRaw:quoted[0].toString(),expectedOutputRaw:expected.amountOutRaw.toString(),
        quoteBlock:q.block,stateRows:rows,rawActionUnchanged:true,
        oracle:'Existing exact-integer constant-liquidity oracle and independently called local Quoter; no initialized tick crossing.'}};
  } finally {close();}
}
