// Additive, disposable local experiment. Never reads a public API/RPC, accepts
// wallet credentials, or writes the original four lifecycle examples.
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile, readdir, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {AbiCoder, Contract, ContractFactory, Interface, JsonRpcProvider, ZeroAddress, ZeroHash} from 'ethers';
import {createIntent, recordQuote, prepareExecution, registerExecution} from '../../src/outcome-contracts.ts';
import {encodeOutcomeRouter, decodeOutcomeRouter, OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {qualifiedOutcomeDeployment} from '../../src/outcome-deployments.ts';
import {collectPreflightState} from '../../src/outcome-preflight-state.ts';
import {collectOutcomeEvidence} from '../../src/outcome-collect.ts';
import {evaluatePreflight, verifyOutcome} from '../../src/outcome-engine.ts';
import {parseOutcomeRecord, outcomePackageFiles, evaluateRecord} from '../../src/outcome-package.ts';
import {canonicalJson} from '../../src/json-codec.ts';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {scheduleLocalInclusion} from './local-clock.mjs';
import {LOCAL_LIQUIDITY_SETUP_GAS_LIMIT} from './local-setup-gas.mjs';
import {constantLiquidityExactInput, Q96} from './local-amm-oracle.mjs';

const root = dirname(fileURLToPath(import.meta.url)), repo = resolve(root, '../..');
const now = () => Math.floor(Date.now() / 1000);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n';
const load = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
// Chosen before any quote acquisition. These are plain, zero-value local test
// assets with 18 decimals, not USDC, WETH, dollars or a Trading API response.
export const PROTECTION_GAP_PARAMETERS = Object.freeze({chainId: 31337, feePips: 3000,
  liquidityRaw: '1000000000000000000000000', inputRaw: '1000000000000000000',
  ownerMinimumRaw: '996000000000000000', weakerMinimumRaw: '990000000000000000',
  marketMoveInputRaw: '3000000000000000000000', minHopPriceX36: null});

export async function runProtectionGapExperiment() {
  const p = PROTECTION_GAP_PARAMETERS, input = BigInt(p.inputRaw), liquidityRaw = BigInt(p.liquidityRaw);
  const ownerFloor = BigInt(p.ownerMinimumRaw), weakerFloor = BigInt(p.weakerMinimumRaw), moveInput = BigInt(p.marketMoveInputRaw);
  const sourceFiles = [...(await readdir(resolve(repo, 'src'))).filter(n => n.endsWith('.ts')).map(n => 'src/' + n),
    ...['run-protection-gap.mjs', 'local-amm-oracle.mjs', 'protection-gap.test.mjs', 'local-clock.mjs', 'local-setup-gas.mjs', 'runtime-proof.mjs', 'compile.mjs', 'setup.mjs', 'package.json', 'package-lock.json', 'contracts/ControlledAssets.sol'].map(n => 'scripts/outcome-local-evm/' + n)].sort();
  const sourceHashes = async () => Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, sha256(await readFile(resolve(repo, file)))])));
  const initialHashes = await sourceHashes();
  const source = {commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repo, encoding: 'utf8'}).trim(),
    tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {cwd: repo, encoding: 'utf8'}).trim(),
    workingTreeDirty: execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {cwd: repo, encoding: 'utf8'}).trim().length > 0,
    sourceFilesSha256: initialHashes};
  await mkdir(resolve(root, 'output'), {recursive: true});
  const output = await mkdtemp(resolve(root, 'output/protection-gap-'));
  const emitted = new Map(), events = [], startedAt = new Date().toISOString();
  const saveText = async (name, value) => {const target = resolve(output, name); await mkdir(dirname(target), {recursive: true}); await writeFile(target, value, {flag: 'wx'}); emitted.set(name, {sha256: sha256(value), bytes: Buffer.byteLength(value)});};
  const save = (name, value) => saveText(name, json(value));
  const event = (type, data = {}) => events.push({sequence: events.length + 1, recordedAt: now(), type, ...data});
  await save('source-before.json', source);
  await save('parameters-before-execution.json', {environment: 'LOCAL_EVM', ...p,
    authority: 'Disposable isolated harness only. The verifier has no signing or execution authority.',
    quoteSource: 'LOCAL_EVM_QUOTERV2_ETH_CALL', assetUnits: 'plain local test tokens; 18 decimals'});
  const portProbe = createServer(); portProbe.listen(0, '127.0.0.1'); await once(portProbe, 'listening');
  const port = portProbe.address().port; await new Promise(done => portProbe.close(done));
  const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'), '--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--hardfork', 'cancun', '--timestamp', String(now()), '--silent'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  anvil.stdout.resume(); anvil.stderr.resume();
  const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`, 31337, {staticNetwork: true, cacheTimeout: -1});
  provider.pollingInterval = 30;
  const rpc = (method, params) => provider.send(method, params);
  const setup = [], cases = [];
  try {
    let ready = false;
    for (let tries = 0; tries < 100; tries++) {assert.equal(anvil.exitCode, null, 'Disposable Anvil remains running'); try {if (await rpc('eth_chainId', []) === '0x7a69') {ready = true; break;}} catch {} await new Promise(done => setTimeout(done, 25));}
    assert(ready, 'Fresh isolated local chain is ready');
    const owner = await provider.getSigner(0), mover = await provider.getSigner(1);
    const account = (await owner.getAddress()).toLowerCase(), moverAccount = (await mover.getAddress()).toLowerCase();
    const artifacts = {router: await load('output/compiled/router.json'), permit2: await load('output/compiled/permit2.json'), token: await load('output/compiled/token.json'), liquidity: await load('output/compiled/liquidity.json'),
      factory: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'),
      pool: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'),
      quoter: await load('node_modules/@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json')};
    const deploy = async (label, artifact, args = []) => {
      assert.equal(await rpc('eth_chainId', []), '0x7a69');
      const contract = await new ContractFactory(artifact.abi, artifact.bytecode ?? '0x' + artifact.evm.bytecode.object, owner).deploy(...args);
      const receipt = await contract.deploymentTransaction().wait(); assert.equal(receipt.status, 1, label);
      setup.push({label, transactionHash: receipt.hash, blockNumber: receipt.blockNumber, address: (await contract.getAddress()).toLowerCase()}); return contract;
    };
    const sendSetup = async (label, action) => {assert.equal(await rpc('eth_chainId', []), '0x7a69'); const receipt = await (await action()).wait(); assert.equal(receipt.status, 1, label); setup.push({label, transactionHash: receipt.hash, blockNumber: receipt.blockNumber});};
    // Same seven deployments, in the same order, as the existing reviewed local
    // profile. A second account moves the market only after the adverse quote.
    const tokenA = await deploy('plain local test token A', artifacts.token, [10n ** 27n]);
    const tokenB = await deploy('plain local test token B', artifacts.token, [10n ** 27n]);
    const factory = await deploy('official V3 factory', artifacts.factory);
    const permit2 = await deploy('official local-build Permit2', artifacts.permit2);
    const aAddress = (await tokenA.getAddress()).toLowerCase(), bAddress = (await tokenB.getAddress()).toLowerCase();
    const [tokenInAddress, tokenOutAddress] = [aAddress, bAddress].sort();
    const tokenIn = tokenInAddress === aAddress ? tokenA : tokenB, tokenOut = tokenOutAddress === bAddress ? tokenB : tokenA;
    const factoryAddress = (await factory.getAddress()).toLowerCase(), permitAddress = (await permit2.getAddress()).toLowerCase();
    const router = await deploy('official Universal Router 2.1.2', artifacts.router, [{permit2: permitAddress, weth9: tokenOutAddress, v2Factory: ZeroAddress, v3Factory: factoryAddress, pairInitCodeHash: ZeroHash,
      poolInitCodeHash: '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54', v4PoolManager: ZeroAddress, v3NFTPositionManager: ZeroAddress, v4PositionManager: ZeroAddress, spokePool: ZeroAddress}]);
    const routerAddress = (await router.getAddress()).toLowerCase();
    const quoter = await deploy('official V3 QuoterV2', artifacts.quoter, [factoryAddress, tokenOutAddress]);
    const quoterAddress = (await quoter.getAddress()).toLowerCase();
    const helper = await deploy('original controlled liquidity helper', artifacts.liquidity);
    await sendSetup('create V3 fee-3000 pool', () => factory.createPool(tokenInAddress, tokenOutAddress, p.feePips));
    const poolAddress = (await factory.getPool(tokenInAddress, tokenOutAddress, p.feePips)).toLowerCase();
    const pool = new Contract(poolAddress, artifacts.pool.abi, owner);
    await sendSetup('initialize pool at one-to-one raw price', () => pool.initialize(Q96));
    await sendSetup('fund helper token A', () => tokenA.transfer(helper.target, 2n * liquidityRaw));
    await sendSetup('fund helper token B', () => tokenB.transfer(helper.target, 2n * liquidityRaw));
    await sendSetup('seed constant actual V3 liquidity', () => helper.seed(poolAddress, liquidityRaw, {gasLimit: LOCAL_LIQUIDITY_SETUP_GAS_LIMIT}));
    await sendSetup('fund separate local market-moving account', () => tokenIn.transfer(moverAccount, moveInput));
    await sendSetup('owner local allowance to Permit2', () => tokenIn.approve(permitAddress, 2n * input));
    await sendSetup('owner local allowance to router', () => permit2.approve(tokenInAddress, routerAddress, 2n * input, now() + 7200));
    await sendSetup('mover local allowance to Permit2', () => tokenIn.connect(mover).approve(permitAddress, moveInput));
    await sendSetup('mover local allowance to router', () => permit2.connect(mover).approve(tokenInAddress, routerAddress, moveInput, now() + 7200));
    await save('setup-transactions.json', setup);
    const deployment = {router: routerAddress, permit2: permitAddress, factory: factoryAddress, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, pool: poolAddress};
    const code = {}; for (const [label, address] of Object.entries(deployment)) code[label] = await rpc('eth_getCode', [address, 'latest']);
    const qualification = {chainId: 31337, router: routerAddress, factory: factoryAddress, permit2: permitAddress, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, pool: poolAddress, fee: p.feePips, profileId: OUTCOME_PROFILE, environment: 'LOCAL_EVM', runtimeHashes: Object.fromEntries(Object.entries(code).map(([label, bytes]) => [label, '0x' + sha256(Buffer.from(bytes.slice(2), 'hex'))]))};
    assert.equal(canonicalJson(qualification), canonicalJson(qualifiedOutcomeDeployment(31337, routerAddress)), 'Actual runtime identities match the source registry; imported qualification cannot authorize itself');
    await save('qualification.json', qualification);
    await save('runtime-source-comparison.json', [verifyCompiledRuntime('Universal Router 2.1.2', artifacts.router, code.router, expectedRouterImmutables(deployment)), verifyCompiledRuntime('Permit2', artifacts.permit2, code.permit2, expectedPermitImmutables(permitAddress)),
      verifyCompiledRuntime('Plain input token', artifacts.token, code.tokenIn), verifyCompiledRuntime('Plain output token', artifacts.token, code.tokenOut), verifyPublishedFactoryRuntime(artifacts.factory, code.factory, factoryAddress), verifyPublishedPoolRuntime(artifacts.pool, code.pool, deployment)]);
    await save('runtime-observations.json', {deployment, code, quoter: {address: quoterAddress, code: await rpc('eth_getCode', [quoterAddress, 'latest']), artifactSha256: sha256(await readFile(resolve(root, 'node_modules/@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json')))}});
    await save('compiler-source-manifest.json', await load('output/compiled/source-hashes.json'));
    const coder = AbiCoder.defaultAbiCoder(), routerAbi = new Interface(['function execute(bytes,bytes[],uint256) payable']);
    const action = (who, amount, minimum, deadline) => ({tokenIn: tokenInAddress, tokenOut: tokenOutAddress, recipient: who, fee: p.feePips, amountInRaw: amount.toString(), amountOutMinimumRaw: minimum.toString(), deadline: String(deadline), minHopPriceX36: null});
    const encode = fields => {
      const data = encodeOutcomeRouter(fields), path = tokenInAddress + p.feePips.toString(16).padStart(6, '0') + tokenOutAddress.slice(2);
      const command = coder.encode(['address', 'uint256', 'uint256', 'bytes', 'bool', 'uint256[]'], [fields.recipient, BigInt(fields.amountInRaw), BigInt(fields.amountOutMinimumRaw), path, true, []]);
      assert.equal(data, routerAbi.encodeFunctionData('execute', ['0x00', [command], BigInt(fields.deadline)]).toLowerCase(), 'Independent ethers ABI agrees with every prepared byte');
      const decoded = decodeOutcomeRouter(data, fields.recipient); assert.equal(decoded.supported, true); assert.equal(decoded.action.minHopPriceX36, null, 'Explicit empty hop array: no additional price floor');
      assert.equal(decoded.action.amountOutMinimumRaw, fields.amountOutMinimumRaw); return data;
    };
    const captureState = async who => {
      const block = await rpc('eth_getBlockByNumber', ['latest', false]), context = {blockHash: block.hash, requireCanonical: true}, rows = [];
      const call = async (key, contract, fn, args = []) => {const params = [{to: (await contract.getAddress()).toLowerCase(), data: contract.interface.encodeFunctionData(fn, args)}, context]; const result = await rpc('eth_call', params); rows.push({key, method: 'eth_call', params, result}); return contract.interface.decodeFunctionResult(fn, result);};
      const slot = await call('pool.slot0', pool, 'slot0'), liquidity = (await call('pool.liquidity', pool, 'liquidity'))[0];
      const token0 = (await call('pool.token0', pool, 'token0'))[0].toLowerCase();
      const tickSpacing = (await call('pool.tickSpacing', pool, 'tickSpacing'))[0];
      const balanceIn = (await call('account.tokenIn', tokenIn, 'balanceOf', [who]))[0], balanceOut = (await call('account.tokenOut', tokenOut, 'balanceOf', [who]))[0];
      const canonical = await rpc('eth_getBlockByNumber', [block.number, false]); assert.equal(canonical.hash, block.hash); assert.equal(token0, tokenInAddress); assert.equal(liquidity, liquidityRaw); assert.equal(tickSpacing, 60n);
      assert(slot[1] >= -120n && slot[1] <= 0n, 'Actual pool tick remains in the scoped nearby bitmap range');
      return {block, canonicalBlock: canonical, account: who, sqrtPriceX96: slot[0], tick: slot[1], tickSpacing, liquidity, token0, balanceIn, balanceOut, state: rows};
    };
    const actualQuote = async (amount, state, tag) => {
      const data = quoter.interface.encodeFunctionData('quoteExactInputSingle', [{tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountIn: amount, fee: p.feePips, sqrtPriceLimitX96: 0}]);
      const params = [{to: quoterAddress, data}, {blockHash: state.block.hash, requireCanonical: true}];
      event('QUOTER_REQUEST', {tag, blockHash: state.block.hash, amountInRaw: amount.toString()});
      await save(tag + '/quoter-request-before-read.json', {method: 'eth_call', params, recordedAt: now()});
      const result = await rpc('eth_call', params), decoded = quoter.interface.decodeFunctionResult('quoteExactInputSingle', result);
      const expected = constantLiquidityExactInput({amountIn: amount, sqrtPriceX96: state.sqrtPriceX96, liquidity: state.liquidity, feePips: p.feePips, token0Input: state.token0 === tokenInAddress, initializedTicksCrossed: decoded[2]});
      assert.equal(decoded[0], expected.amountOutRaw, 'Actual Quoter output equals independent arithmetic'); assert.equal(decoded[1], expected.sqrtPriceAfterX96); assert.equal(decoded[2], 0n);
      const observation = {method: 'eth_call', params, result, acquiredAt: now(), amountOutRaw: decoded[0], sqrtPriceAfterX96: decoded[1], initializedTicksCrossed: decoded[2], independentExpected: expected};
      await save(tag + '/quoter-observation.json', observation); event('QUOTER_OBSERVED', {tag, blockHash: state.block.hash}); return observation;
    };
    const executeMeasured = async (name, signer, data, amount, floor, before, quoted, preparationFloor) => {
      const from = (await signer.getAddress()).toLowerCase(); assert.equal(before.account, from);
      const expected = quoted.independentExpected;
      const clock = await scheduleLocalInclusion(rpc, preparationFloor); await save(name + '/clock-before-send.json', clock);
      assert.equal(await rpc('eth_chainId', []), '0x7a69'); event('LOCAL_SUBMISSION', {name, calldataSha256: sha256(Buffer.from(data.slice(2), 'hex'))});
      const sent = await signer.sendTransaction({to: routerAddress, data, value: 0n, gasLimit: 700000n});
      const mined = await sent.wait(); assert.equal(mined.status, 1, 'Actual controlled execution succeeded');
      const transaction = await rpc('eth_getTransactionByHash', [sent.hash]), receipt = await rpc('eth_getTransactionReceipt', [sent.hash]);
      const after = await captureState(from), block = await rpc('eth_getBlockByHash', [transaction.blockHash, false]);
      const canonical = await rpc('eth_getBlockByNumber', [block.number, false]);
      assert.equal(transaction.input, data, 'Exact full prepared bytes were included unchanged'); assert.equal(transaction.from, from); assert.equal(transaction.to, routerAddress); assert.equal(transaction.value, '0x0');
      assert.equal(after.block.hash, block.hash); assert.equal(canonical.hash, block.hash); assert.equal(Number(BigInt(block.timestamp)), clock.scheduledTimestamp); assert(Number(BigInt(block.timestamp)) <= now());
      assert.equal(before.balanceIn - after.balanceIn, amount); assert.equal(after.balanceOut - before.balanceOut, expected.amountOutRaw); assert.equal(after.sqrtPriceX96, expected.sqrtPriceAfterX96); assert.equal(before.liquidity, after.liquidity);
      assert(expected.amountOutRaw >= floor); assert.equal(receipt.logs.length, 3, 'Only the two Transfers and one Swap from the supported action');
      const result = {transactionHash: sent.hash, transaction, receipt, block, canonicalBlock: canonical, acquiredAt: now(), before, after, actualInputDebitRaw: before.balanceIn - after.balanceIn, actualOutputCreditRaw: after.balanceOut - before.balanceOut, independentExpected: expected};
      await save(name + '/actual-execution.json', result); event('LOCAL_INCLUDED', {name, transactionHash: sent.hash, blockHash: block.hash, blockNumber: block.number}); return result;
    };
    let moverExecution = null;
    for (const [caseId, encodedFloor] of [['positive-control', ownerFloor], ['adverse-protection-gap', weakerFloor]]) {
      const createdAt = now();
      const policy = {schemaVersion: 'aftercheck.outcome-policy.v1', policyId: 'local-protection-' + caseId, revision: 1, provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId: 31337, account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, maxInputRaw: p.inputRaw, minOutputRaw: p.ownerMinimumRaw, profileId: OUTCOME_PROFILE, router: routerAddress, quoteMaxAgeSeconds: 300, createdAt, expiresAt: createdAt + 3600};
      const intent = {schemaVersion: 'aftercheck.agent-intent.v1', operationId: 'local-protection-' + caseId, revision: 1, agentId: 'aftercheck-controlled-experiment', decisionOrigin: 'deterministic_simulator', chainId: 31337, account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: p.inputRaw, createdAt, expiresAt: createdAt + 3600, purpose: caseId === 'positive-control' ? 'Separate compliant local positive control.' : 'Measure a favorable quote with insufficient exact-action protection after an actual controlled market move.'};
      const operation = await createIntent(policy, intent); await save(caseId + '/operation-before-quote.json', operation);
      event('OWNER_INSTRUCTIONS_FROZEN', {caseId, policyDigest: operation.policyDigest, intentDigest: operation.intentDigest});
      const beforeQuote = await captureState(account); await save(caseId + '/state-at-quote.json', beforeQuote);
      const quoted = await actualQuote(input, beforeQuote, caseId); assert(quoted.amountOutRaw >= ownerFloor, 'Owner floor was fixed before acquisition and the genuine quote is favorable');
      const fields = action(account, input, encodedFloor, createdAt + 1800), data = encode(fields);
      const transaction = {chainId: 31337, from: account, to: routerAddress, value: '0', data};
      const response = {schemaVersion: 'aftercheck.local-quote.v1', chainId: 31337, swapper: account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: p.inputRaw, amountOutRaw: quoted.amountOutRaw.toString(), pool: poolAddress, fee: p.feePips, transaction, blockHash: beforeQuote.block.hash, blockNumber: beforeQuote.block.number,
        simulation: {method: 'eth_call', to: quoterAddress, data: quoted.params[0].data, result: quoted.result}};
      const quote = await recordQuote(operation, {revision: 1, acquiredAt: quoted.acquiredAt, source: 'LOCAL_EVM_SIMULATION', requestText: JSON.stringify({chainId: 31337, swapper: account, recipient: account, tokenIn: tokenInAddress, tokenOut: tokenOutAddress, amountInRaw: p.inputRaw}), responseText: JSON.stringify(response)});
      const prepared = await prepareExecution(operation, quote, transaction, now());
      await save(caseId + '/quote-before-send.json', quote); await save(caseId + '/prepared-before-send.json', prepared);
      const state = await collectPreflightState({call: rpc}, operation, qualification, now), preflight = await evaluatePreflight(operation, quote, prepared, {evaluatedAt: now(), state});
      await save(caseId + '/preflight-state-before-send.json', state); await save(caseId + '/preflight-before-send.json', preflight);
      const adverse = caseId === 'adverse-protection-gap';
      assert.equal(preflight.decision, adverse ? 'DENY' : 'ALLOW_ADVISORY'); assert.equal(preflight.checks.find(c => c.id === 'quoteOutput').result, 'PASS');
      assert.equal(preflight.checks.find(c => c.id === 'encodedOutputProtection').result, adverse ? 'VIOLATION' : 'PASS');
      assert.deepEqual(preflight.checks.filter(c => c.result !== 'PASS').map(c => c.id), adverse ? ['encodedOutputProtection'] : [], 'Only insufficient encoded protection explains this denial');
      // This complete prospective record is actually persisted before the
      // separate harness override or any operation submission. Feedback clients
      // can consume it without removing execution from a later final record.
      const prospective = await parseOutcomeRecord({operation, quote, prepared, preflightState: state, evaluatedAt: preflight.evaluatedAt, registrations: [], executionEvidence: null});
      const prospectivePath = caseId + '/prospective-record-before-execution.json';
      await saveText(prospectivePath, canonicalJson(prospective) + '\n');
      event('PROSPECTIVE_RECORD_RECORDED', {caseId, record: prospectivePath, policyDigest: operation.policyDigest, quoteDigest: quote.digest, preparedDigest: prepared.digest});
      let beforeExecution = beforeQuote, targetQuote = quoted;
      if (adverse) {
        await save(caseId + '/denied-action-override-before-move.json', {environment: 'LOCAL_EVM', authority: 'ISOLATED_TEST_HARNESS', advisoryDecision: preflight.decision, originalPreparedDigest: prepared.digest, transaction, policyDigest: operation.policyDigest,
          reason: 'Deliberately continue a denied proposal using zero-value disposable local test assets to measure the protection gap. Aftercheck does not authorize or send this transaction.', recordedAt: now()});
        event('DENIED_LOCAL_OVERRIDE_RECORDED', {caseId, preparedDigest: prepared.digest});
        const moverBefore = await captureState(moverAccount); await save('market-move/state-before.json', moverBefore);
        const moverQuote = await actualQuote(moveInput, moverBefore, 'market-move');
        const moverMinimum = moverQuote.amountOutRaw - 1n, moverData = encode(action(moverAccount, moveInput, moverMinimum, createdAt + 1800));
        await save('market-move/prepared-before-send.json', {environment: 'LOCAL_EVM', purpose: 'Actual separately measured intervening market change by a distinct disposable account.', transaction: {chainId: 31337, from: moverAccount, to: routerAddress, value: '0', data: moverData}, expectedOutputRaw: moverQuote.amountOutRaw, minimumRaw: moverMinimum});
        moverExecution = await executeMeasured('market-move', mover, moverData, moveInput, moverMinimum, moverBefore, moverQuote, now());
        beforeExecution = await captureState(account); await save(caseId + '/state-after-market-move-before-send.json', beforeExecution);
        targetQuote = await actualQuote(input, beforeExecution, caseId + '/post-move-measurement');
        assert(targetQuote.amountOutRaw >= encodedFloor && targetQuote.amountOutRaw < ownerFloor, 'Actual intervening state admits the encoded floor but violates the frozen owner minimum');
        assert(BigInt(beforeQuote.block.number) < BigInt(moverExecution.block.number));
        assert.equal(beforeExecution.block.hash, moverExecution.block.hash);
        assert.equal(quote.digest, preflight.quoteDigest); assert.equal(prepared.digest, preflight.preparedDigest);
      }
      const observed = await executeMeasured(caseId, owner, data, input, encodedFloor, beforeExecution, targetQuote, Math.max(operation.policy.createdAt, operation.intent.createdAt, quote.acquiredAt, prepared.preparedAt));
      if (adverse) assert(BigInt(moverExecution.block.number) < BigInt(observed.block.number));
      const registrations = await registerExecution(operation, prepared, observed.transactionHash, now());
      const evidence = await collectOutcomeEvidence({call: rpc}, observed.transactionHash, qualification, {environment: 'LOCAL_EVM', acquiredAt: now()});
      const outcome = await verifyOutcome(operation, quote, prepared, registrations.at(-1), evidence);
      assert.equal(outcome.binding, 'MATCH'); assert.equal(outcome.execution, 'SUCCEEDED'); assert.equal(outcome.support, 'SUPPORTED'); assert.equal(outcome.coverage, 'COMPLETE'); assert.equal(outcome.verdict, adverse ? 'VIOLATION' : 'PASS');
      assert.equal(outcome.effects.amountInRaw, p.inputRaw); assert.equal(outcome.effects.amountOutRaw, observed.actualOutputCreditRaw.toString());
      await save(caseId + '/execution-evidence.json', evidence); await save(caseId + '/outcome-from-actual-run.json', outcome);
      const record = await parseOutcomeRecord({operation, quote, prepared, preflightState: state, evaluatedAt: preflight.evaluatedAt, registrations, executionEvidence: evidence});
      const recomputed = await evaluateRecord(record);
      assert.equal(canonicalJson(recomputed), canonicalJson({preflight, outcome}), 'Entire reports recompute identically; object prototypes are not financial evidence');
      await saveText(caseId + '/outcome-record.json', canonicalJson(record) + '\n');
      for (const [name, contents] of Object.entries(await outcomePackageFiles(record))) await saveText(caseId + '/package/' + name, contents);
      const measurement = {caseId, quoteSource: 'LOCAL_EVM_QUOTERV2_ETH_CALL', quotedOutputRaw: quoted.amountOutRaw.toString(), ownerMinimumRaw: p.ownerMinimumRaw, amountOutMinimumRaw: encodedFloor.toString(), minHopPriceX36: null,
        effectiveEncodedMinimumRaw: encodedFloor.toString(), effectiveFloorBasis: 'Source-qualified single exact-input command with explicitly empty per-hop price array.', observedOutputRaw: observed.actualOutputCreditRaw.toString(),
        protectionGapRaw: (ownerFloor > encodedFloor ? ownerFloor - encodedFloor : 0n).toString(), observedShortfallRaw: (ownerFloor > observed.actualOutputCreditRaw ? ownerFloor - observed.actualOutputCreditRaw : 0n).toString(),
        preflight: preflight.decision, binding: outcome.binding, execution: outcome.execution, support: outcome.support, coverage: outcome.coverage, verdict: outcome.verdict,
        transactionHash: observed.transactionHash, quoteBlock: beforeQuote.block.hash, executionBlock: observed.block.hash, marketMoveTransactionHash: adverse ? moverExecution.transactionHash : null,
        prospectiveRecord: prospectivePath, package: caseId + '/package/outcome-package.json'};
      await save(caseId + '/independent-measurements.json', measurement); cases.push(measurement);
    }
    assert.deepEqual(await sourceHashes(), initialHashes, 'Evaluator and harness source unchanged throughout actual execution');
    await save('events.json', events);
    const result = {schemaVersion: 'aftercheck.local-protection-gap-experiment.v1', status: 'MATCHED_ACTUAL_PROTECTION_GAP', environment: 'LOCAL_EVM', chainId: 31337, startedAt, finishedAt: new Date().toISOString(), source: {...source, sourceUnchangedDuringExecution: true},
      parameters: p, publicRpcRequests: 0, publicTradingApiRequests: 0, actualLocalSwapCount: 3, cases,
      limitations: ['Actual disposable local test tokens, local QuoterV2 and local execution; not a public swap, Trading API acquisition or monetary loss.',
        'Positive and adverse controls are distinct frozen operations on the same local chain; no snapshot rollback or fabricated history.',
        'The owner floor is a prospective local instruction. Local records and hashes do not independently authenticate consent or chronology.',
        'Protection gap is the difference in requirements; observed shortfall is separately measured and is not a real-world loss claim.',
        'The independent oracle is limited to this fee-3000 near-one-price bitmap range, token0 input, unchanged liquidity and zero initialized tick crossings. It is not a general swap simulator. Public consensus and finality are not established.']};
    await save('result.json', result);
    await save('manifest.json', {schemaVersion: 'aftercheck.local-experiment-manifest.v1', experiment: 'PROTECTION_GAP', source, files: Object.fromEntries([...emitted].sort(([a], [b]) => a.localeCompare(b))), cases: cases.map(c => ({caseId: c.caseId, prospectiveRecord: c.prospectiveRecord, package: c.package, transactionHash: c.transactionHash}))});
    console.log(`MATCHED_ACTUAL_PROTECTION_GAP: quote ${cases[1].quotedOutputRaw} >= owner ${p.ownerMinimumRaw}; encoded ${p.weakerMinimumRaw} <= actual ${cases[1].observedOutputRaw} < owner; positive PASS, adverse VIOLATION; public requests 0.`);
    console.log(JSON.stringify({status: result.status, outputDirectory: output, manifest: 'manifest.json'}));
    return {output, result};
  } catch (error) {
    await save('events-before-failure.json', events);
    await save('failure.json', {status: 'FAILED', source, environment: 'LOCAL_EVM', publicRpcRequests: 0, publicTradingApiRequests: 0, message: error instanceof Error ? error.message : 'Local experiment failed'});
    console.error(`Failed local experiment retained at ${output}`); throw error;
  } finally {
    provider.destroy();
    if (anvil.exitCode === null) {const stopped = once(anvil, 'exit'); anvil.kill('SIGTERM'); await Promise.race([stopped, new Promise(done => setTimeout(done, 5000))]);}
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error('Usage: node --experimental-strip-types run-protection-gap.mjs');
  await runProtectionGapExperiment();
}
