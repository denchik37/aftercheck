// Separate controlled execution experiment. It never writes the four retained
// lifecycle cases, reads a public endpoint, or uses environment credentials.
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {AbiCoder, Contract, ContractFactory, Interface, JsonRpcProvider, ZeroAddress, ZeroHash} from 'ethers';
import {encodeOutcomeRouter, decodeOutcomeRouter} from '../../src/outcome-router.ts';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {LOCAL_LIQUIDITY_SETUP_GAS_LIMIT} from './local-setup-gas.mjs';

const root = dirname(fileURLToPath(import.meta.url)), repo = resolve(root, '../..');
const now = () => Math.floor(Date.now() / 1000);
const digest = value => '0x' + createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n';
const load = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const files = ['src/outcome-router.ts', ...['run-metadata-suffix.mjs', 'local-setup-gas.mjs', 'runtime-proof.mjs', 'package.json', 'package-lock.json'].map(name => 'scripts/outcome-local-evm/' + name)];
const sourceHashes = async () => Object.fromEntries(await Promise.all(files.map(async file => [file, digest(await readFile(resolve(repo, file)))])));
const sourceBefore = await sourceHashes();
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repo, encoding: 'utf8'}).trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {cwd: repo, encoding: 'utf8'}).trim().length > 0;
await mkdir(resolve(root, 'output'), {recursive: true});
const output = await mkdtemp(resolve(root, 'output/metadata-suffix-'));
const save = async (name, value) => writeFile(resolve(output, name), json(value), {flag: 'wx'});
const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
const port = probe.address().port; await new Promise(done => probe.close(done));
const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'),
  '--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337', '--hardfork', 'cancun', '--timestamp', String(now()), '--silent'],
{cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
anvil.stdout.resume(); anvil.stderr.resume();
const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`, 31337, {staticNetwork: true, cacheTimeout: -1});
provider.pollingInterval = 30;
const rpc = (method, params) => provider.send(method, params);
const records = [], startedAt = new Date().toISOString();
try {
  let ready = false;
  for (let tries = 0; tries < 100; tries++) {
    assert.equal(anvil.exitCode, null, 'Fresh isolated Anvil remains running');
    try { if (await rpc('eth_chainId', []) === '0x7a69') { ready = true; break; } } catch {}
    await new Promise(done => setTimeout(done, 100));
  }
  assert(ready, 'Fresh loopback-only chain 31337');
  const signer = await provider.getSigner(0), account = (await signer.getAddress()).toLowerCase();
  const artifacts = {router: await load('output/compiled/router.json'), permit2: await load('output/compiled/permit2.json'),
    token: await load('output/compiled/token.json'), liquidity: await load('output/compiled/liquidity.json'),
    factory: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'),
    pool: await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json')};
  const deploy = async (label, artifact, args = []) => {
    assert.equal(await rpc('eth_chainId', []), '0x7a69');
    const contract = await new ContractFactory(artifact.abi, artifact.bytecode ?? '0x' + artifact.evm.bytecode.object, signer).deploy(...args);
    const receipt = await contract.deploymentTransaction().wait(); assert.equal(receipt.status, 1);
    records.push({kind: 'LOCAL_DEPLOYMENT', label, transactionHash: receipt.hash, address: (await contract.getAddress()).toLowerCase()});
    return contract;
  };
  const send = async (label, action) => {
    assert.equal(await rpc('eth_chainId', []), '0x7a69');
    const receipt = await (await action()).wait(); assert.equal(receipt.status, 1);
    records.push({kind: 'LOCAL_SETUP', label, transactionHash: receipt.hash}); return receipt;
  };
  const input = 10n ** 18n, liquidityAmount = 10n ** 24n, q96 = 1n << 96n, fee = 500;
  const tokenA = await deploy('plain local test token A', artifacts.token, [10n ** 27n]);
  const tokenB = await deploy('plain local test token B', artifacts.token, [10n ** 27n]);
  const tokenAAddress = (await tokenA.getAddress()).toLowerCase(), tokenBAddress = (await tokenB.getAddress()).toLowerCase();
  const [tokenInAddress, tokenOutAddress] = [tokenAAddress, tokenBAddress].sort();
  const tokenIn = tokenInAddress === tokenAAddress ? tokenA : tokenB, tokenOut = tokenOutAddress === tokenAAddress ? tokenA : tokenB;
  const factory = await deploy('official V3 factory', artifacts.factory), factoryAddress = (await factory.getAddress()).toLowerCase();
  const permit2 = await deploy('official local-build Permit2', artifacts.permit2), permitAddress = (await permit2.getAddress()).toLowerCase();
  const router = await deploy('official Universal Router 2.1.2', artifacts.router, [{permit2: permitAddress, weth9: tokenOutAddress,
    v2Factory: ZeroAddress, v3Factory: factoryAddress, pairInitCodeHash: ZeroHash,
    poolInitCodeHash: '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54',
    v4PoolManager: ZeroAddress, v3NFTPositionManager: ZeroAddress, v4PositionManager: ZeroAddress, spokePool: ZeroAddress}]);
  const routerAddress = (await router.getAddress()).toLowerCase();
  const helper = await deploy('original controlled liquidity helper', artifacts.liquidity);
  await send('create V3 fee-500 pool', () => factory.createPool(tokenInAddress, tokenOutAddress, fee));
  const poolAddress = (await factory.getPool(tokenInAddress, tokenOutAddress, fee)).toLowerCase();
  const pool = new Contract(poolAddress, artifacts.pool.abi, signer);
  await send('initialize one-to-one raw-unit price', () => pool.initialize(q96));
  await send('fund helper token A', () => tokenA.transfer(helper.target, 2n * liquidityAmount));
  await send('fund helper token B', () => tokenB.transfer(helper.target, 2n * liquidityAmount));
  await send('mint real V3 liquidity', () => helper.seed(poolAddress, liquidityAmount, {gasLimit: LOCAL_LIQUIDITY_SETUP_GAS_LIMIT}));
  await send('local test token allowance', () => tokenIn.approve(permitAddress, 3n * input));
  await send('local test Permit2 allowance', () => permit2.approve(tokenInAddress, routerAddress, 3n * input, now() + 7200));
  const deployment = {router: routerAddress, permit2: permitAddress, factory: factoryAddress,
    tokenIn: tokenInAddress, tokenOut: tokenOutAddress, pool: poolAddress};
  const code = {};
  for (const [label, address] of Object.entries(deployment)) code[label] = await rpc('eth_getCode', [address, 'latest']);
  const sourceProof = [
    verifyCompiledRuntime('Universal Router 2.1.2', artifacts.router, code.router, expectedRouterImmutables(deployment)),
    verifyCompiledRuntime('Local Permit2', artifacts.permit2, code.permit2, expectedPermitImmutables(permitAddress)),
    verifyCompiledRuntime('Plain input test token', artifacts.token, code.tokenIn), verifyCompiledRuntime('Plain output test token', artifacts.token, code.tokenOut),
    verifyPublishedFactoryRuntime(artifacts.factory, code.factory, factoryAddress),
    verifyPublishedPoolRuntime(artifacts.pool, code.pool, deployment, {fee, tickSpacing: 10})
  ];
  await save('runtime-source-comparison.json', sourceProof);
  await save('runtime-observations.json', {deployment, code});
  const baseBlock = await rpc('eth_getBlockByNumber', ['latest', false]);
  const baseTimestamp = Number(BigInt(baseBlock.timestamp));
  const minimum = 990000000000000000n, deadline = String(baseTimestamp + 1800);
  const fields = {tokenIn: tokenInAddress, tokenOut: tokenOutAddress, recipient: account, fee,
    amountInRaw: input.toString(), amountOutMinimumRaw: minimum.toString(), deadline, minHopPriceX36: null};
  const canonical = encodeOutcomeRouter(fields);
  const abi = AbiCoder.defaultAbiCoder(), iface = new Interface(['function execute(bytes,bytes[],uint256) payable']);
  const path = tokenInAddress + fee.toString(16).padStart(6, '0') + tokenOutAddress.slice(2);
  const command = abi.encode(['address', 'uint256', 'uint256', 'bytes', 'bool', 'uint256[]'], [account, input, minimum, path, true, []]);
  assert.equal(canonical, iface.encodeFunctionData('execute', ['0x00', [command], BigInt(deadline)]).toLowerCase());
  // A deliberately constructed identifier, never presented as a Trading API quote.
  const quoteId = '00000000-0000-4000-8000-000000000001';
  const suffix = '756e69780000' + quoteId.replaceAll('-', '');
  const suffixed = canonical + suffix;
  assert.equal((canonical.length - 2) / 2, 580); assert.equal((suffixed.length - 2) / 2, 602);
  assert.equal(decodeOutcomeRouter(suffixed, account).supported, false);
  const decoded = decodeOutcomeRouter(suffixed, account, {allowApiMetadata: true});
  assert.equal(decoded.supported, true); assert.equal(decoded.apiMetadata.quoteId, quoteId);
  const afterFee = input * (1_000_000n - BigInt(fee)) / 1_000_000n;
  const numerator = (liquidityAmount << 96n) * q96, denominator = (liquidityAmount << 96n) + afterFee * q96;
  const expectedSqrtAfter = (numerator + denominator - 1n) / denominator;
  const expectedOutput = liquidityAmount * (q96 - expectedSqrtAfter) / q96;
  const snapshot = await rpc('evm_snapshot', []);
  const cases = [];
  for (const [name, data] of [['canonical', canonical], ['api-metadata', suffixed]]) {
    if (name === 'api-metadata') assert.equal(await rpc('evm_revert', [snapshot]), true, 'Reset exact prior pool/token/allowance state');
    await rpc('evm_setNextBlockTimestamp', [baseTimestamp + 1]);
    const before = {input: await tokenIn.balanceOf(account), output: await tokenOut.balanceOf(account)};
    const prospective = {evidenceClass: 'LOCAL_EVM_CONTROLLED_EXPERIMENT', name, preparedAt: new Date().toISOString(),
      transaction: {chainId: 31337, from: account, to: routerAddress, value: '0', data},
      calldataSha256: digest(Buffer.from(data.slice(2), 'hex')), independentExpectedInputRaw: input.toString(),
      independentExpectedOutputRaw: expectedOutput.toString(), independentExpectedSqrtPriceAfter: expectedSqrtAfter.toString(),
      controlledSuffixId: name === 'api-metadata' ? quoteId : null};
    await save(name + '-before-send.json', prospective);
    assert.equal(await rpc('eth_chainId', []), '0x7a69');
    const sent = await signer.sendTransaction({to: routerAddress, data, value: 0n, gasLimit: 700000n});
    const receipt = await sent.wait(); assert.equal(receipt.status, 1);
    const transaction = await rpc('eth_getTransactionByHash', [sent.hash]);
    const rawReceipt = await rpc('eth_getTransactionReceipt', [sent.hash]);
    assert.equal(transaction.input, data, 'EVM received complete unchanged calldata including trailer');
    const after = {input: await tokenIn.balanceOf(account), output: await tokenOut.balanceOf(account)};
    const slot0 = await pool.slot0();
    assert.equal(before.input - after.input, input); assert.equal(after.output - before.output, expectedOutput);
    assert.equal(slot0[0], expectedSqrtAfter);
    const normalizedLogs = rawReceipt.logs.map(log => ({address: log.address, topics: log.topics, data: log.data}));
    assert.equal(normalizedLogs.length, 3, 'Exactly output Transfer, input Transfer and pool Swap');
    const observed = {...prospective, transactionHash: sent.hash, transaction, receipt: rawReceipt,
      block: await rpc('eth_getBlockByHash', [transaction.blockHash, false]),
      before, after, actualInputDebitRaw: before.input - after.input, actualOutputCreditRaw: after.output - before.output,
      actualSqrtPriceAfter: slot0[0], normalizedLogs};
    cases.push(observed); await save(name + '-observed.json', observed);
  }
  assert.deepEqual(cases[0].before, cases[1].before, 'Both executions begin from the same exact token state');
  assert.deepEqual(cases[0].after, cases[1].after, 'Complete calldata suffix changes no token effect');
  assert.deepEqual(cases[0].normalizedLogs, cases[1].normalizedLogs, 'Complete calldata suffix changes no receipt effect');
  assert.notEqual(cases[0].transactionHash, cases[1].transactionHash, 'Distinct complete transaction bytes remain bound');
  assert.deepEqual(await sourceHashes(), sourceBefore, 'Source unchanged during execution');
  const result = {schemaVersion: 'aftercheck.local-metadata-suffix-experiment.v1', status: 'MATCHED_CONTROLLED_EXECUTION',
    evidenceClass: 'LOCAL_EVM_CONTROLLED_EXPERIMENT', environment: 'LOCAL_EVM', chainId: 31337,
    startedAt, finishedAt: new Date().toISOString(), publicRpcRequests: 0, publicTradingApiRequests: 0,
    source: {commit, workingTreeDirty: dirty, sourceFilesSha256: sourceBefore}, deployment,
    sourceRevision: '802fe4c18f47300e0f183e2a42e9146ec2ea9fc3', setup: records,
    canonicalCalldataBytes: 580, completeSuffixedCalldataBytes: 602, constructedQuoteId: quoteId,
    canonicalTransactionHash: cases[0].transactionHash, suffixedTransactionHash: cases[1].transactionHash,
    independentlyExpectedOutputRaw: expectedOutput.toString(), equalExactTokenBalanceEffects: true, equalReceiptEvents: true,
    fullSuffixedCalldataSubmittedUnchanged: true, sourceUnchangedDuringExecution: true,
    limitations: ['Disposable local test tokens and controlled pool, not public execution or a Trading API quote.',
      'Snapshot rollback compares two separately executed transactions from identical local state; the first transaction is retained as experiment evidence, not final-chain history.',
      'Gas usage and fees may differ because additional calldata is charged; token-effect equality does not assert native-balance equality.',
      'This test establishes behavior of this source-qualified program and exact admitted trailer format, not acceptance of arbitrary commands or suffix formats.']};
  await save('result.json', result);
  console.log(`MATCHED_CONTROLLED_EXECUTION: full 602-byte calldata sent unchanged; output ${expectedOutput}; zero public requests. Evidence: ${output}`);
} catch (error) {
  await save('failure.json', {status: 'FAILED', publicRpcRequests: 0, publicTradingApiRequests: 0,
    source: {commit, workingTreeDirty: dirty, sourceFilesSha256: sourceBefore}, message: error instanceof Error ? error.message : 'Local experiment failed'});
  throw error;
} finally {
  provider.destroy();
  if (anvil.exitCode === null) {
    const stopped = once(anvil, 'exit'); anvil.kill('SIGTERM');
    await Promise.race([stopped, new Promise(done => setTimeout(done, 5000))]);
  }
}
