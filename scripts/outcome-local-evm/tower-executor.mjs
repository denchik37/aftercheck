// Explicit local-only external executor. Never imported by the application,
// capital runtime, reference strategies, browser build or replay.
import assert from 'node:assert/strict';
import {join, dirname} from 'node:path';
import {access, open} from 'node:fs/promises';
import {Contract, JsonRpcProvider, FetchRequest} from 'ethers';
import {CapitalStore} from '../../src/capital-store.ts';
import {projectOperationJournal} from '../../src/outcome-lineage.ts';
import {evaluatePreflight} from '../../src/outcome-engine.ts';
import {loadTowerSession, readPrivateJson, writePrivateJson, towerActor, towerNow} from '../control-tower/session.mjs';
import {localEndpoint} from './capital-read.mjs';
import {scheduleLocalInclusion} from './local-clock.mjs';

const exists = async path => {try {await access(path); return true;} catch (error) {if (error.code === 'ENOENT') return false; throw error;}};
async function durableExecutorState(path, value) {
  const file=await open(path,'wx',0o600);
  try {await file.writeFile(JSON.stringify(value)+'\n');await file.sync();} finally {await file.close();}
  const directory=await open(dirname(path),'r');
  try {await directory.sync();} finally {await directory.close();}
}

export async function executeTowerOperation(directoryInput, actorInput, {dispatch} = {}) {
  if (dispatch !== undefined && typeof dispatch !== 'function') throw new Error('TOWER_EXECUTOR_DISPATCH_CONFIGURATION');
  const actorId = towerActor(actorInput), {directory, session, operator, storeDirectory} = await loadTowerSession(directoryInput);
  const configuration = session.configuration;
  const store = new CapitalStore(storeDirectory);
  let state;
  try {state = store.read(operator.token);} finally {store.close();}
  const operation = state.operations.find(value => value.actorId === actorId);
  const hold = state.reservations.find(value => value.operationId === operation?.operationId && value.state === 'HANDOFF_STARTED');
  if (!operation || !hold || state.lane.status !== 'ACTIVE') throw new Error('TOWER_EXECUTOR_REQUIRES_ACTIVE_DURABLE_HANDOFF');
  const projection = await projectOperationJournal(operation.journal), record = projection.active.record;
  if (!projection.attempt?.handoffRecorded || projection.attempt.attemptId !== hold.attemptId || projection.attempt.preparedRef !== hold.preparedRef) throw new Error('TOWER_EXECUTOR_HANDOFF_BINDING');
  const current = await evaluatePreflight(record.operation, record.quote, record.prepared, {evaluatedAt: towerNow(), state: record.preflightState});
  if (current.decision !== 'ALLOW_ADVISORY') throw new Error('TOWER_EXECUTOR_CURRENT_ALLOW_REQUIRED');
  const transaction = record.prepared.transaction;
  if (transaction.chainId !== 31337 || transaction.from !== configuration.account || transaction.to !== configuration.qualification.router || transaction.value !== '0') throw new Error('TOWER_EXECUTOR_SCOPE');
  const referencePath = join(directory, 'external', actorId + '-execution.json');
  if (await exists(referencePath)) return {status: 'ALREADY_RECORDED_NO_RESUBMISSION', reference: await readPrivateJson(referencePath)};
  const markerPath = join(directory, 'external', actorId + '-submission-started.json');
  if (await exists(markerPath)) throw new Error('TOWER_EXECUTOR_SUBMISSION_UNCERTAIN_NO_RETRY');
  const request = new FetchRequest(localEndpoint(configuration.endpoint)); request.timeout = 5000;
  const provider = new JsonRpcProvider(request, 31337, {staticNetwork: true, cacheTimeout: -1}); provider.pollingInterval = 30;
  try {
    assert.equal(await provider.send('eth_chainId', []), '0x7a69');
    const genesis = await provider.send('eth_getBlockByNumber', ['0x0', false]);
    assert.equal(genesis.hash, configuration.environment.genesisHash);
    const signer = await provider.getSigner(0);
    assert.equal((await signer.getAddress()).toLowerCase(), configuration.account);
    const abi = ['function balanceOf(address) view returns(uint256)'];
    const inputToken = new Contract(configuration.qualification.tokenIn, abi, provider), outputToken = new Contract(configuration.qualification.tokenOut, abi, provider);
    const before = {inputRaw: (await inputToken.balanceOf(configuration.account)).toString(), outputRaw: (await outputToken.balanceOf(configuration.account)).toString()};
    const clockPlan = await scheduleLocalInclusion((method, params) => provider.send(method, params), Math.max(record.operation.intent.createdAt, record.quote.acquiredAt, record.prepared.preparedAt));
    const identity = {sessionId: session.sessionId, actorId, operationId: operation.operationId, attemptId: hold.attemptId, journalHead: operation.journal.head,
      preparedDigest: record.prepared.digest, environment: configuration.environment, executionAuthority: 'SEPARATE_EXPLICIT_DISPOSABLE_LOCAL_EXECUTOR'};
    await durableExecutorState(markerPath, {...identity, startedAt: towerNow(), reason: 'Potential submission; this marker forbids automatic retries.'});
    await writePrivateJson(join(directory, 'evidence', actorId + '-external-before.json'), {...identity, before, clockPlan}, {exclusive: true});
    // Optional trusted execution-component port, never a financial-tool argument.
    // A native cached executor receives a single checked submission function.
    // The existing handoff and durable uncertainty marker precede every dispatch.
    let submissions = 0, submittedTransaction, submittedReference;
    const sendExact = async input => {
      if (!input || typeof input !== 'object' || Array.isArray(input) || submissions ||
          Object.keys(input).some(k => !['to','data','value','gasLimit','nonce','gasPrice','maxFeePerGas','maxPriorityFeePerGas','type','from','chainId'].includes(k)) ||
          typeof input.to !== 'string' || input.to.toLowerCase() !== transaction.to ||
          typeof input.data !== 'string' || input.data.toLowerCase() !== transaction.data ||
          BigInt(input.value?.toString() ?? '0') !== BigInt(transaction.value) ||
          (input.from !== undefined && String(input.from).toLowerCase() !== transaction.from) ||
          (input.chainId !== undefined && BigInt(input.chainId.toString()) !== 31337n))
        throw new Error('TOWER_EXECUTOR_EXACT_ACTION_REQUIRED');
      const request = {to:transaction.to,data:transaction.data,value:BigInt(transaction.value),gasLimit:700000n};
      for (const key of ['gasLimit','nonce','gasPrice','maxFeePerGas','maxPriorityFeePerGas','type']) if (input[key] !== undefined) {
        const n = BigInt(input[key].toString());
        if (n < 0n || n >= (1n << 256n) || (key === 'gasLimit' && (n === 0n || n > 700000n)) ||
            (key === 'type' && n !== 0n && n !== 2n)) throw new Error('TOWER_EXECUTOR_TRANSACTION_ENVELOPE_UNSUPPORTED');
        request[key] = key === 'nonce' || key === 'type' ? Number(n) : n;
        if ((key === 'nonce' || key === 'type') && !Number.isSafeInteger(request[key])) throw new Error('TOWER_EXECUTOR_TRANSACTION_ENVELOPE_UNSUPPORTED');
      }
      submissions++;
      submittedTransaction = await signer.sendTransaction(request);
      submittedReference = {schemaVersion:'aftercheck.control-tower-external-execution.v1',...identity,
        transactionHash:submittedTransaction.hash,reportedAt:towerNow()};
      // Persist the hash before a native execution component waits for its own
      // confirmation or computes provider summaries. A later failure must not
      // lose an already known submission or permit an automatic second send.
      await durableExecutorState(referencePath, submittedReference);
      return submittedTransaction;
    };
    const sent = dispatch ? await dispatch({sendExact,transaction:Object.freeze({...transaction}),configuration,record})
      : await sendExact({to:transaction.to,data:transaction.data,value:0n,gasLimit:700000n});
    if (submissions !== 1 || sent !== submittedTransaction || typeof sent?.hash !== 'string' || typeof sent?.wait !== 'function') throw new Error('TOWER_EXECUTOR_EXACT_DISPATCH_MISSING');
    const reference = submittedReference;
    const receipt = await sent.wait(1, 20000);
    if (!receipt || receipt.status !== 1) throw new Error('TOWER_LOCAL_EXECUTION_NOT_SUCCESSFUL');
    const after = {inputRaw: (await inputToken.balanceOf(configuration.account)).toString(), outputRaw: (await outputToken.balanceOf(configuration.account)).toString()};
    const actualInputDebitRaw = (BigInt(before.inputRaw) - BigInt(after.inputRaw)).toString(), actualOutputCreditRaw = (BigInt(after.outputRaw) - BigInt(before.outputRaw)).toString();
    assert.equal(actualInputDebitRaw, record.operation.intent.amountInRaw);
    const result = {status: 'LOCAL_EXECUTION_RECORDED_AWAITING_APPLICATION_OBSERVATION', reference, before, after, actualInputDebitRaw, actualOutputCreditRaw,
      receipt: {transactionHash: receipt.hash, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber, status: receipt.status},
      coordinationUnchanged: true, holdReleased: false, publicRpcRequests: 0, publicTradingApiRequests: 0};
    await writePrivateJson(join(directory, 'evidence', actorId + '-external-result.json'), result, {exclusive: true});
    return result;
  } finally {provider.destroy();}
}
