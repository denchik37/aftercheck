// Isolated execution harness only. This file is never imported by the verifier.
// Every transaction below is sent to a fresh child Anvil process on loopback.
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {AbiCoder, Contract, ContractFactory, Interface, JsonRpcProvider, ZeroAddress, ZeroHash, keccak256, toBeHex} from 'ethers';
import {createIntent, recordQuote, prepareExecution, registerExecution} from '../../src/outcome-contracts.ts';
import {encodeOutcomeRouter, OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {collectPreflightState} from '../../src/outcome-preflight-state.ts';
import {collectOutcomeEvidence} from '../../src/outcome-collect.ts';
import {evaluatePreflight, verifyOutcome} from '../../src/outcome-engine.ts';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {scheduleLocalInclusion} from './local-clock.mjs';
import {LOCAL_LIQUIDITY_SETUP_GAS_LIMIT} from './local-setup-gas.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(root, '../..');
const output = resolve(root, 'output/cases');
const load = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const save = async (path, value) => writeFile(path, JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n');
const sha256Hex = hex => '0x' + createHash('sha256').update(Buffer.from(hex.slice(2), 'hex')).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const sourceFiles = [
  ...(await readdir(resolve(repositoryRoot, 'src'))).filter(name => name.endsWith('.ts')).map(name => `src/${name}`),
  ...['run.mjs','local-clock.mjs','local-setup-gas.mjs','runtime-proof.mjs','compile.mjs','setup.mjs','package.json','package-lock.json','contracts/ControlledAssets.sol'].map(name => `scripts/outcome-local-evm/${name}`)
].sort();
const sourceHashes = async () => Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, '0x' + createHash('sha256').update(await readFile(resolve(repositoryRoot, file))).digest('hex')])));
const startingSourceHashes = await sourceHashes();
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repositoryRoot, encoding: 'utf8'}).trim();
const sourceTreeDirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {cwd: repositoryRoot, encoding: 'utf8'}).trim().length > 0;
const Q96 = 1n << 96n;
const INPUT = 10n ** 18n;
const LIQUIDITY = 10n ** 24n;
const FEE = 3000;
const FLOOR = 990000000000000000n;
const POOL_INIT_HASH = '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54';
const coder = AbiCoder.defaultAbiCoder();
const routerInterface = new Interface(['function execute(bytes commands,bytes[] inputs,uint256 deadline) payable']);
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise(resolveClose => portProbe.close(resolveClose));
const endpoint = `http://127.0.0.1:${port}`;
await mkdir(output, {recursive: true});
const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'), '--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--hardfork', 'cancun', '--timestamp', String(now()), '--silent'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
let stderr = '';
anvil.stderr.on('data', chunk => { if (stderr.length < 4000) stderr += chunk.toString(); });
anvil.stdout.resume();
const provider = new JsonRpcProvider(endpoint, 31337, {staticNetwork: true, cacheTimeout: -1});
provider.pollingInterval = 30;
const startedAt = new Date().toISOString();
const executionRecords = [];
const collectionAttempts = [];
let rpcCalls = 0;
const rpc = async (method, params) => { rpcCalls++; return provider.send(method, params); };
try {
  let ready = false;
  for (let tries = 0; tries < 100; tries++) {
    if (anvil.exitCode !== null) throw new Error(`Anvil exited before startup: ${stderr}`);
    try { if (await rpc('eth_chainId', []) === '0x7a69') { ready = true; break; } } catch {}
    await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
  }
  assert(ready, 'Fresh isolated Anvil must report chain 31337');
  const signer = await provider.getSigner(0);
  const account = (await signer.getAddress()).toLowerCase();
  const alternateRecipient = (await (await provider.getSigner(1)).getAddress()).toLowerCase();
  const artifacts = {router: await load('output/compiled/router.json'), permit2: await load('output/compiled/permit2.json'), token: await load('output/compiled/token.json'), liquidity: await load('output/compiled/liquidity.json'),
    factory: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'),
    pool: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'),
    quoter: await load('node_modules/@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json')};
  const deploy = async (label, artifact, args = []) => {
    const bytecode = artifact.bytecode ?? '0x' + artifact.evm.bytecode.object;
    const contract = await new ContractFactory(artifact.abi, bytecode, signer).deploy(...args);
    const receipt = await contract.deploymentTransaction().wait();
    assert.equal(receipt.status, 1, `${label} deployment`);
    executionRecords.push({kind: 'LOCAL_DEPLOYMENT', label, transactionHash: receipt.hash, blockNumber: receipt.blockNumber, address: (await contract.getAddress()).toLowerCase()});
    return contract;
  };
  const send = async (label, transaction) => {
    assert.equal(await rpc('eth_chainId', []), '0x7a69');
    const receipt = await (await transaction()).wait();
    assert.equal(receipt.status, 1, label);
    executionRecords.push({kind: 'LOCAL_SETUP', label, transactionHash: receipt.hash, blockNumber: receipt.blockNumber});
    return receipt;
  };
  // Fixed deployment order binds immutable runtime identities reproducibly.
  const tokenA = await deploy('plain local test token A', artifacts.token, [10n ** 27n]);
  const tokenB = await deploy('plain local test token B', artifacts.token, [10n ** 27n]);
  const factory = await deploy('official Uniswap V3 factory', artifacts.factory);
  const permit2 = await deploy('official Permit2', artifacts.permit2);
  const addresses = {tokenA: (await tokenA.getAddress()).toLowerCase(), tokenB: (await tokenB.getAddress()).toLowerCase(), factory: (await factory.getAddress()).toLowerCase(), permit2: (await permit2.getAddress()).toLowerCase()};
  const [tokenInAddress, tokenOutAddress] = [addresses.tokenA, addresses.tokenB].sort();
  const tokenIn = tokenInAddress === addresses.tokenA ? tokenA : tokenB;
  const tokenOut = tokenOutAddress === addresses.tokenB ? tokenB : tokenA;
  const router = await deploy('official Universal Router 2.1.2', artifacts.router, [{permit2: addresses.permit2, weth9: tokenOutAddress, v2Factory: ZeroAddress, v3Factory: addresses.factory, pairInitCodeHash: ZeroHash, poolInitCodeHash: POOL_INIT_HASH, v4PoolManager: ZeroAddress, v3NFTPositionManager: ZeroAddress, v4PositionManager: ZeroAddress, spokePool: ZeroAddress}]);
  const routerAddress = (await router.getAddress()).toLowerCase();
  const quoter = await deploy('official Uniswap V3 QuoterV2', artifacts.quoter, [addresses.factory, tokenOutAddress]);
  const quoterAddress = (await quoter.getAddress()).toLowerCase();
  const liquidity = await deploy('original liquidity setup helper', artifacts.liquidity);
  await send('create V3 pool', () => factory.createPool(tokenInAddress, tokenOutAddress, FEE));
  const poolAddress = (await factory.getPool(tokenInAddress, tokenOutAddress, FEE)).toLowerCase();
  const pool = new Contract(poolAddress, artifacts.pool.abi, signer);
  await send('initialize V3 pool at 1:1 raw-unit price', () => pool.initialize(Q96));
  await send('fund liquidity helper token A', () => tokenA.transfer(liquidity.target, 2n * LIQUIDITY));
  await send('fund liquidity helper token B', () => tokenB.transfer(liquidity.target, 2n * LIQUIDITY));
  await send('mint actual V3 liquidity', () => liquidity.seed(poolAddress, LIQUIDITY, {gasLimit: LOCAL_LIQUIDITY_SETUP_GAS_LIMIT}));
  await send('test-only ERC20 allowance to Permit2', () => tokenIn.approve(addresses.permit2, 10n * INPUT));
  await send('test-only Permit2 allowance to router', () => permit2.approve(tokenInAddress, routerAddress, 10n * INPUT, now() + 7200));
  const codeAddresses = {router: routerAddress, factory: addresses.factory, permit2: addresses.permit2, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, pool: poolAddress};
  const runtimes = {};
  for (const [label, address] of Object.entries(codeAddresses)) {
    const code = await rpc('eth_getCode', [address, 'latest']);
    assert.notEqual(code, '0x');
    runtimes[label] = {address, code, sha256: sha256Hex(code), keccak256: keccak256(code)};
  }
  const qualification = {chainId: 31337, router: routerAddress, factory: addresses.factory, permit2: addresses.permit2, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, pool: poolAddress, fee: FEE, profileId: OUTCOME_PROFILE, environment: 'LOCAL_EVM', runtimeHashes: Object.fromEntries(Object.entries(runtimes).map(([label, runtime]) => [label, runtime.sha256]))};
  const runtimeComparisons = [
    verifyCompiledRuntime('Universal Router 2.1.2', artifacts.router, runtimes.router.code, expectedRouterImmutables(qualification)),
    verifyCompiledRuntime('Permit2', artifacts.permit2, runtimes.permit2.code, expectedPermitImmutables(qualification.permit2)),
    verifyCompiledRuntime('plain test token input', artifacts.token, runtimes.tokenIn.code),
    verifyCompiledRuntime('plain test token output', artifacts.token, runtimes.tokenOut.code),
    verifyPublishedFactoryRuntime(artifacts.factory, runtimes.factory.code, qualification.factory),
    verifyPublishedPoolRuntime(artifacts.pool, runtimes.pool.code, qualification)
  ];
  await save(resolve(root, 'output/qualification.json'), qualification);
  await save(resolve(root, 'output/runtime-observations.json'), runtimes);
  await save(resolve(root, 'output/runtime-source-comparison.json'), runtimeComparisons);
  console.log('Official contracts deployed to disposable chain 31337; no public network used.');
  for (const [caseId, ownerMinimum, mismatch] of [['accepted', FLOOR, false], ['policy-violation', INPUT, false], ['execution-mismatch', FLOOR, true], ['reserve-unknown', FLOOR, false]]) {
    const caseDir = resolve(output, caseId);
    await mkdir(caseDir, {recursive: true});
    const createdAt = now();
    const policy = {schemaVersion: 'aftercheck.outcome-policy.v1', policyId: `local-${caseId}`, revision: 1, provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId: 31337, account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, maxInputRaw: INPUT.toString(), minOutputRaw: ownerMinimum.toString(), profileId: OUTCOME_PROFILE, router: routerAddress, quoteMaxAgeSeconds: 300, createdAt, expiresAt: createdAt + 3600, ...(caseId === 'reserve-unknown' ? {reserveFloorRaw: '1'} : {})};
    const proposal = {schemaVersion: 'aftercheck.agent-intent.v1', operationId: `local-${caseId}`, revision: 1, agentId: 'aftercheck-deterministic-local-simulator', decisionOrigin: 'deterministic_simulator', chainId: 31337, account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: INPUT.toString(), createdAt, expiresAt: createdAt + 3600, purpose: caseId === 'policy-violation' ? 'Deliberately execute a denied proposal in disposable test assets to establish successful execution with a wider-policy violation.' : mismatch ? 'Deliberately change the actual recipient after freezing preparation to demonstrate binding failure.' : caseId === 'reserve-unknown' ? 'Deliberately continue after advisory UNKNOWN in isolated test assets; receipt evidence cannot establish the required transaction-boundary reserve.' : 'Controlled positive swap through the official Universal Router.'};
    // Frozen and written BEFORE the quote and BEFORE transaction submission.
    const operation = await createIntent(policy, proposal);
    await save(resolve(caseDir, 'operation-before-quote.json'), operation);
    const quoteBlock = await rpc('eth_getBlockByNumber', ['latest', false]);
    const context = {blockHash: quoteBlock.hash, requireCanonical: true};
    const slot0 = await rpc('eth_call', [{to: poolAddress, data: pool.interface.encodeFunctionData('slot0')}, context]);
    const sqrtPriceBefore = BigInt('0x' + slot0.slice(2, 66));
    const observedLiquidity = BigInt(await rpc('eth_call', [{to: poolAddress, data: pool.interface.encodeFunctionData('liquidity')}, context]));
    assert.equal(observedLiquidity, LIQUIDITY);
    const quoteData = quoter.interface.encodeFunctionData('quoteExactInputSingle', [{tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountIn: INPUT, fee: FEE, sqrtPriceLimitX96: 0}]);
    const quoteResult = await rpc('eth_call', [{to: quoterAddress, data: quoteData}, context]);
    const quoted = quoter.interface.decodeFunctionResult('quoteExactInputSingle', quoteResult);
    const amountOut = quoted[0];
    // Independent integer oracle from this initialized pool's liquidity/price.
    // tokenIn is token0; no tick crossing occurs at these amounts/range.
    const afterFee = INPUT * (1000000n - BigInt(FEE)) / 1000000n;
    const numerator = (LIQUIDITY << 96n) * sqrtPriceBefore;
    const denominator = (LIQUIDITY << 96n) + afterFee * sqrtPriceBefore;
    const expectedSqrtAfter = (numerator + denominator - 1n) / denominator;
    const independentlyExpectedOutput = LIQUIDITY * (sqrtPriceBefore - expectedSqrtAfter) / Q96;
    assert.equal(amountOut, independentlyExpectedOutput, 'Quoter result versus independent raw integer AMM oracle');
    assert.equal(quoted[1], expectedSqrtAfter);
    assert.equal(quoted[2], 0n, 'No tick crossing in supported controlled example');
    const action = {tokenIn: tokenInAddress, tokenOut: tokenOutAddress, recipient: account, fee: FEE, amountInRaw: INPUT.toString(), amountOutMinimumRaw: FLOOR.toString(), deadline: String(createdAt + 1800), minHopPriceX36: '990000000000000000000000000000000000'};
    const calldata = encodeOutcomeRouter(action);
    const path = tokenInAddress + FEE.toString(16).padStart(6, '0') + tokenOutAddress.slice(2);
    const commandInput = coder.encode(['address','uint256','uint256','bytes','bool','uint256[]'], [account, INPUT, FLOOR, path, true, [BigInt(action.minHopPriceX36)]]);
    const independentlyEncoded = routerInterface.encodeFunctionData('execute', ['0x00', [commandInput], BigInt(action.deadline)]);
    assert.equal(calldata, independentlyEncoded.toLowerCase(), 'Independent ethers ABI agrees byte-for-byte with Aftercheck encoder');
    const transaction = {chainId: 31337, from: account, to: routerAddress, value: '0', data: calldata};
    const quoteResponse = {schemaVersion: 'aftercheck.local-quote.v1', chainId: 31337, swapper: account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: INPUT.toString(), amountOutRaw: amountOut.toString(), pool: poolAddress, fee: FEE, transaction, blockHash: quoteBlock.hash, blockNumber: quoteBlock.number, simulation: {method: 'eth_call', to: quoterAddress, data: quoteData, result: quoteResult}};
    const quote = await recordQuote(operation, {revision: 1, acquiredAt: now(), source: 'LOCAL_EVM_SIMULATION', requestText: JSON.stringify({chainId: 31337, swapper: account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: INPUT.toString()}), responseText: JSON.stringify(quoteResponse)});
    const prepared = await prepareExecution(operation, quote, transaction, now());
    await save(resolve(caseDir, 'quote-before-send.json'), quote);
    await save(resolve(caseDir, 'prepared-before-send.json'), prepared);
    const preflightState = [];
    for (const [key, address] of Object.entries({sender: account, ...codeAddresses})) {
      const params = [address, context];
      preflightState.push({key: `${key}.code`, method: 'eth_getCode', params, result: await rpc('eth_getCode', params)});
    }
    for (const [key, contract, fn, args] of [['tokenIn.allowance', tokenIn, 'allowance', [account, addresses.permit2]], ['permit2.allowance', permit2, 'allowance', [account, tokenInAddress, routerAddress]], ['tokenIn.balance', tokenIn, 'balanceOf', [account]]]) {
      const params = [{to: (await contract.getAddress()).toLowerCase(), data: contract.interface.encodeFunctionData(fn, args)}, context];
      preflightState.push({key, method: 'eth_call', params, result: await rpc('eth_call', params)});
    }
    assert.equal(quoteData.slice(0, 10), '0xc6a5026a', 'Official QuoterV2 exact-input ABI selector');
    assert.equal(quoteData.length, 2 + 8 + 5 * 64);
    assert.equal(quoteResult.length, 2 + 4 * 64);
    assert.equal(permit2.interface.getFunction('allowance').selector, '0x927da105');
    await save(resolve(caseDir, 'preflight-state-raw.json'), {chainId: 31337, acquiredAt: now(), block: quoteBlock, canonicalBlock: quoteBlock, state: preflightState});
    const state = await collectPreflightState({call: rpc}, operation, qualification, now);
    const preflight = await evaluatePreflight(operation, quote, prepared, {evaluatedAt: now(), state});
    await save(resolve(caseDir, 'preflight-state-before-send.json'), state);
    await save(resolve(caseDir, 'preflight-before-send.json'), preflight);
    assert.equal(preflight.decision, caseId === 'policy-violation' ? 'DENY' : caseId === 'reserve-unknown' ? 'UNKNOWN' : 'ALLOW_ADVISORY', JSON.stringify(preflight.checks));
    const before = {input: await tokenIn.balanceOf(account), ownerOutput: await tokenOut.balanceOf(account), actualRecipientOutput: await tokenOut.balanceOf(mismatch ? alternateRecipient : account)};
    const experiment = {caseId, environment: 'LOCAL_EVM', submittedBy: 'ISOLATED_TEST_HARNESS', noVerifierExecutionAuthority: true, policyFrozenBeforeQuote: true, quoteSource: 'LOCAL_EVM_QUOTERV2_ETH_CALL', observedPreflight: preflight.decision, expectedPreflight: ownerMinimum > FLOOR || ownerMinimum > amountOut ? 'DENY' : caseId === 'reserve-unknown' ? 'UNKNOWN' : 'ALLOW_ADVISORY', deliberatelyProceedsAfterDenial: preflight.decision === 'DENY', deliberatelyProceedsAfterUnknown: preflight.decision === 'UNKNOWN', deliberatelyChangesPreparedRecipient: mismatch, actualRecipient: mismatch ? alternateRecipient : account};
    await save(resolve(caseDir, 'experiment-before-send.json'), experiment);
    const actualCalldata = mismatch ? encodeOutcomeRouter({...action, recipient: alternateRecipient}) : calldata;
    const clockPlan = await scheduleLocalInclusion(rpc, Math.max(operation.policy.createdAt,
      operation.intent.createdAt, quote.acquiredAt, prepared.preparedAt));
    await save(resolve(caseDir, 'clock-before-send.json'), clockPlan);
    const sent = await signer.sendTransaction({to: routerAddress, data: actualCalldata, value: 0n, gasLimit: 700000n});
    const mined = await sent.wait();
    assert.equal(mined.status, 1, 'Real local EVM execution succeeded');
    const after = {input: await tokenIn.balanceOf(account), ownerOutput: await tokenOut.balanceOf(account), actualRecipientOutput: await tokenOut.balanceOf(mismatch ? alternateRecipient : account)};
    assert.equal(before.input - after.input, INPUT, 'Independent input balance reduction');
    assert.equal(after.actualRecipientOutput - before.actualRecipientOutput, independentlyExpectedOutput, 'Independent recipient output balance increase');
    assert.equal(after.ownerOutput - before.ownerOutput, mismatch ? 0n : independentlyExpectedOutput);
    if (caseId === 'policy-violation') assert(independentlyExpectedOutput < ownerMinimum && independentlyExpectedOutput >= FLOOR);
    const executionHistory = await registerExecution(operation, prepared, sent.hash, now());
    const executionEvidence = await collectOutcomeEvidence({call: rpc}, sent.hash, qualification, {environment: 'LOCAL_EVM', acquiredAt: now(), onAttempt: attempt => collectionAttempts.push({caseId, ...attempt})});
    const outcome = await verifyOutcome(operation, quote, prepared, executionHistory.at(-1), executionEvidence);
    await save(resolve(caseDir, 'execution-evidence.json'), executionEvidence);
    await save(resolve(caseDir, 'outcome.json'), outcome);
    assert.equal(Number(BigInt(executionEvidence.block.timestamp)), clockPlan.scheduledTimestamp, 'Actual inclusion uses the scheduled local block timestamp');
    assert.equal(outcome.execution, 'SUCCEEDED');
    assert.equal(outcome.support, 'SUPPORTED');
    assert.equal(outcome.coverage, caseId === 'reserve-unknown' ? 'PARTIAL' : 'COMPLETE');
    assert.equal(outcome.binding, mismatch ? 'MISMATCH' : 'MATCH');
    assert.equal(outcome.verdict, mismatch || caseId === 'reserve-unknown' ? 'UNKNOWN' : caseId === 'policy-violation' ? 'VIOLATION' : 'PASS');
    assert.equal(outcome.actualPolicyVerdict, caseId === 'accepted' ? 'PASS' : caseId === 'reserve-unknown' ? 'UNKNOWN' : 'VIOLATION');
    if (caseId === 'reserve-unknown') assert(outcome.checks.some(check => check.id === 'reserveFloorRaw' && check.result === 'UNKNOWN'));
    assert.equal(outcome.effects.amountOutRaw, independentlyExpectedOutput.toString());
    const tx = await rpc('eth_getTransactionByHash', [sent.hash]);
    const receipt = await rpc('eth_getTransactionReceipt', [sent.hash]);
    const block = await rpc('eth_getBlockByHash', [tx.blockHash, false]);
    const canonicalBlock = await rpc('eth_getBlockByNumber', [tx.blockNumber, false]);
    const stateContext = {blockHash: tx.blockHash, requireCanonical: true};
    const rawState = [];
    for (const [key, address] of Object.entries({sender: account, ...codeAddresses})) {
      const params = [address, stateContext];
      rawState.push({key: `${key}.code`, method: 'eth_getCode', params, result: await rpc('eth_getCode', params)});
    }
    for (const [key, contract, fn, args] of [['factory.pool', factory, 'getPool', [tokenInAddress, tokenOutAddress, FEE]], ['pool.factory', pool, 'factory', []], ['pool.token0', pool, 'token0', []], ['pool.token1', pool, 'token1', []], ['pool.fee', pool, 'fee', []]]) {
      const params = [{to: (await contract.getAddress()).toLowerCase(), data: contract.interface.encodeFunctionData(fn, args)}, stateContext];
      rawState.push({key, method: 'eth_call', params, result: await rpc('eth_call', params)});
    }
    const raw = {environment: 'LOCAL_EVM', chainId: 31337, acquiredAt: now(), transactionHash: sent.hash, transaction: tx, receipt, block, canonicalBlock, finalizedBlock: null, state: rawState, collectionErrors: [], finalityExplanation: 'A disposable local chain does not establish public consensus finality.'};
    const independent = {inputAmountRaw: INPUT, quotedOutputRaw: amountOut, expectedOutputRaw: independentlyExpectedOutput, actualInputBalanceReductionRaw: before.input - after.input, actualRecipientBalanceIncreaseRaw: after.actualRecipientOutput - before.actualRecipientOutput, actualOwnerOutputIncreaseRaw: after.ownerOutput - before.ownerOutput, before, after, arithmetic: {sqrtPriceBefore: sqrtPriceBefore.toString(), sqrtPriceAfter: expectedSqrtAfter.toString(), liquidity: LIQUIDITY.toString(), feePips: FEE, afterFeeRaw: afterFee.toString()}, encodedMinimumRaw: FLOOR.toString(), ownerMinimumRaw: ownerMinimum.toString(), source: 'Actual local balances plus an independent exact-in integer calculation; evaluator output is not the oracle.'};
    await save(resolve(caseDir, 'execution-reference.json'), executionHistory.at(-1));
    await save(resolve(caseDir, 'raw-evidence.json'), raw);
    await save(resolve(caseDir, 'independent-expectations.json'), independent);
    executionRecords.push({kind: 'LOCAL_SWAP', caseId, transactionHash: sent.hash, blockNumber: mined.blockNumber, observedOutputRaw: independentlyExpectedOutput.toString(), ...experiment});
    console.log(`${caseId}: ${preflight.decision} -> ${outcome.binding}/${outcome.execution}/${outcome.verdict}; tx ${sent.hash}; exact input ${INPUT}; actual output ${independentlyExpectedOutput}; encoded minimum ${FLOOR}; owner minimum ${ownerMinimum}.`);
  }
  const endingSourceHashes = await sourceHashes();
  assert.deepEqual(endingSourceHashes, startingSourceHashes, 'Evaluator/harness source must not change during the recorded execution');
  await save(resolve(root, 'output/execution-record.json'), {environment: 'LOCAL_EVM', chainId: 31337, startedAt, finishedAt: new Date().toISOString(), source: {commit: sourceCommit, workingTreeDirty: sourceTreeDirty, sourceFilesSha256: startingSourceHashes, sourceUnchangedDuringRun: true}, publicTradingApiRequests: 0, publicRpcRequests: 0, countedHarnessReadRequests: rpcCalls, runtimes: Object.fromEntries(Object.entries(runtimes).map(([name, v]) => [name, {address: v.address, sha256: v.sha256, keccak256: v.keccak256}])), compilerSourceManifest: await load('output/compiled/source-hashes.json'), executionRecords, collectionAttempts, limitations: ['This is a disposable local EVM, not a public testnet or Trading API demonstration.', 'Test tokens have no financial value.', 'Local records/hashes do not independently authenticate original consent or chronology.', 'Actual code was compiled from pinned official sources; no claim of matching a public deployment runtime is made.']});
  console.log('Four actual controlled swap executions retained. Shutdown removes the disposable chain.');
} finally {
  provider.destroy();
  if (anvil.exitCode === null) {
    const exit = once(anvil, 'exit');
    anvil.kill('SIGTERM');
    await Promise.race([exit, new Promise(resolveDelay => setTimeout(resolveDelay, 5000))]);
  }
}
