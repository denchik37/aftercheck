// Disposable F3 execution harness. Deployment/qualification follows the existing
// public Aftercheck local harness. No verifier/coordinator imports this signer.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash, randomUUID} from 'node:crypto';
import {AbiCoder, Contract, ContractFactory, FetchRequest, Interface, JsonRpcProvider, ZeroAddress, ZeroHash} from 'ethers';
import {createIntent, recordQuote, prepareExecution, registerExecution} from '../../src/outcome-contracts.ts';
import {createOperationJournal, captureOperationRecord, projectOperationJournal} from '../../src/outcome-lineage.ts';
import {encodeOutcomeRouter, OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {qualifiedOutcomeDeployment} from '../../src/outcome-deployments.ts';
import {collectPreflightState} from '../../src/outcome-preflight-state.ts';
import {collectOutcomeEvidence} from '../../src/outcome-collect.ts';
import {evaluatePreflight, verifyOutcome} from '../../src/outcome-engine.ts';
import {canonicalJson} from '../../src/json-codec.ts';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {scheduleLocalInclusion} from './local-clock.mjs';
import {constantLiquidityExactInput, Q96} from './local-amm-oracle.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const now = () => Math.floor(Date.now() / 1000);
const sha256Hex = bytes => '0x' + createHash('sha256').update(bytes).digest('hex');
const load = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const json = value => JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n';
const save = async (directory, name, value) => {const target = resolve(directory, name); await mkdir(dirname(target), {recursive: true, mode: 0o700}); await writeFile(target, json(value), {mode: 0o600});};
export const CAPITAL_DEMO_UNITS = 10n ** 18n;
// Test-harness setup only. A first V3 mint performs additional timestamp-
// dependent oracle work when inclusion crosses a second after estimation.
// A fixed bounded allowance avoids an unpadded stale estimate; no failed
// transaction is retried and no coordinator/verifier gains gas or send authority.
export const CAPITAL_LOCAL_LIQUIDITY_GAS_LIMIT = 1_000_000n;
export const CAPITAL_DEMO_PARAMETERS = Object.freeze({chainId: 31337, decimals: 18,
  treasuryRaw: (1_000_000n * CAPITAL_DEMO_UNITS).toString(), reserveRaw: (400_000n * CAPITAL_DEMO_UNITS).toString(),
  clockRaw: (400_000n * CAPITAL_DEMO_UNITS).toString(), echoRaw: (350_000n * CAPITAL_DEMO_UNITS).toString(),
  tideRaw: (200_000n * CAPITAL_DEMO_UNITS).toString(), liquidityRaw: (10n ** 28n).toString()});

function localEndpoint(endpoint) {
  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error('CAPITAL_HARNESS_LOOPBACK_ONLY');
  return parsed.href;
}
/** Read-only client for reference agents. There is no signer/getSigner here. */
export function capitalReadClient(configuration) {
  const request = new FetchRequest(localEndpoint(configuration.endpoint)); request.timeout = 5000;
  const provider = new JsonRpcProvider(request, 31337, {staticNetwork: true, cacheTimeout: -1});
  const methods = new Set(['eth_chainId', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getCode', 'eth_call', 'eth_getTransactionByHash', 'eth_getTransactionReceipt']);
  let count = 0;
  return {rpc: {call: async (method, params) => {
    if (!methods.has(method) || ++count > 600) throw new Error('CAPITAL_READ_SCOPE_OR_LIMIT');
    const result = await provider.send(method, params);
    if(Buffer.byteLength(JSON.stringify(result))>2_000_000)throw new Error('CAPITAL_READ_RESPONSE_LIMIT');
    return result;
  }}, close: () => provider.destroy(), calls: () => count};
}

/** Owner-local authorization: the operation and fixed output minimum exist
 * before the independent client obtains its quote. No auth/wallet claim. */
export async function freezeCapitalOperation(configuration, {agentId, operationId, amountInRaw, minimumOutputRaw}) {
  const createdAt = now(), d = configuration.qualification;
  const operation = await createIntent({schemaVersion: 'aftercheck.outcome-policy.v1', policyId: operationId + '-policy', revision: 1,
    provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId: 31337, account: configuration.account, recipient: configuration.account,
    tokenIn: d.tokenIn, tokenOut: d.tokenOut, maxInputRaw: amountInRaw, minOutputRaw: minimumOutputRaw,
    profileId: OUTCOME_PROFILE, router: d.router, quoteMaxAgeSeconds: 300, createdAt, expiresAt: createdAt + 3600},
  {schemaVersion: 'aftercheck.agent-intent.v1', operationId, revision: 1, agentId, decisionOrigin: 'deterministic_simulator',
    chainId: 31337, account: configuration.account, recipient: configuration.account, tokenIn: d.tokenIn, tokenOut: d.tokenOut,
    amountInRaw, createdAt, expiresAt: createdAt + 3600, purpose: 'Actual disposable local treasury coordination; plain test tokens have no financial value.'});
  const record = {operation, quote: null, prepared: null, preflightState: null, evaluatedAt: createdAt, registrations: [], executionEvidence: null};
  return createOperationJournal(configuration.environment, record, {coordinationDomain: configuration.coordinationDomain, recordedAt: createdAt, idempotencyKey: operationId + '-intent'});
}

/** A runnable reference agent calls the actual local Quoter and shared F1
 * evaluator. Output is local EVM evidence, never a Trading API response. */
export async function prepareCapitalOperation(configuration, initialJournal) {
  const projection = await projectOperationJournal(initialJournal), base = projection.active.record;
  assert.equal(base.quote, null); assert.equal(base.prepared, null); assert.equal(projection.attempt, null);
  const {rpc, close, calls} = capitalReadClient(configuration);
  try {
    assert.equal(await rpc.call('eth_chainId', []), '0x7a69');
    const genesis = await rpc.call('eth_getBlockByNumber', ['0x0', false]);
    assert.equal(genesis.hash, configuration.environment.genesisHash);
    const d = configuration.qualification, operation = base.operation, amount = BigInt(operation.intent.amountInRaw), floor = BigInt(operation.policy.minOutputRaw);
    const poolAbi = new Interface(['function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8,bool)', 'function liquidity() view returns(uint128)', 'function token0() view returns(address)']);
    const quoteAbi = new Interface(['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns(uint256,uint160,uint32,uint256)']);
    const block = await rpc.call('eth_getBlockByNumber', ['latest', false]), context = {blockHash: block.hash, requireCanonical: true};
    const stateRows = [];
    const poolRead = async (name) => {
      const params = [{to: d.pool, data: poolAbi.encodeFunctionData(name)}, context], result = await rpc.call('eth_call', params);
      stateRows.push({key: 'pool.' + name, method: 'eth_call', params, result}); return poolAbi.decodeFunctionResult(name, result);
    };
    const slot = await poolRead('slot0'), liquidity = (await poolRead('liquidity'))[0], token0 = (await poolRead('token0'))[0].toLowerCase();
    assert.equal(token0, d.tokenIn); assert.equal(liquidity.toString(), configuration.liquidityRaw);
    const quoteData = quoteAbi.encodeFunctionData('quoteExactInputSingle', [{tokenIn: d.tokenIn, tokenOut: d.tokenOut, amountIn: amount, fee: d.fee, sqrtPriceLimitX96: 0}]);
    const quoteResult = await rpc.call('eth_call', [{to: configuration.quoter, data: quoteData}, context]);
    const quoted = quoteAbi.decodeFunctionResult('quoteExactInputSingle', quoteResult);
    const independent = constantLiquidityExactInput({amountIn: amount, sqrtPriceX96: slot[0], liquidity, feePips: d.fee, token0Input: token0 === d.tokenIn, initializedTicksCrossed: quoted[2]});
    assert.equal(quoted[0], independent.amountOutRaw); assert.equal(quoted[1], independent.sqrtPriceAfterX96); assert.equal(quoted[2], 0n);
    const fields = {tokenIn: d.tokenIn, tokenOut: d.tokenOut, recipient: configuration.account, fee: d.fee, amountInRaw: amount.toString(),
      amountOutMinimumRaw: floor.toString(), deadline: String(operation.intent.expiresAt), minHopPriceX36: null};
    const calldata = encodeOutcomeRouter(fields);
    const path = d.tokenIn + d.fee.toString(16).padStart(6, '0') + d.tokenOut.slice(2);
    const input = AbiCoder.defaultAbiCoder().encode(['address','uint256','uint256','bytes','bool','uint256[]'], [configuration.account, amount, floor, path, true, []]);
    const independentlyEncoded = new Interface(['function execute(bytes,bytes[],uint256) payable']).encodeFunctionData('execute', ['0x00', [input], BigInt(fields.deadline)]);
    assert.equal(calldata, independentlyEncoded.toLowerCase());
    const transaction = {chainId: 31337, from: configuration.account, to: d.router, value: '0', data: calldata};
    const response = {schemaVersion: 'aftercheck.local-quote.v1', chainId: 31337, swapper: configuration.account, recipient: configuration.account,
      tokenIn: d.tokenIn, tokenOut: d.tokenOut, amountInRaw: amount.toString(), amountOutRaw: quoted[0].toString(), pool: d.pool, fee: d.fee,
      transaction, blockHash: block.hash, blockNumber: block.number, simulation: {method: 'eth_call', to: configuration.quoter, data: quoteData, result: quoteResult}};
    const quote = await recordQuote(operation, {revision: 1, acquiredAt: now(), source: 'LOCAL_EVM_SIMULATION',
      requestText: JSON.stringify({chainId:31337,swapper:configuration.account,recipient:configuration.account,tokenIn:d.tokenIn,tokenOut:d.tokenOut,amountInRaw:amount.toString()}), responseText: JSON.stringify(response)});
    const prepared = await prepareExecution(operation, quote, transaction, now());
    const preflightState = await collectPreflightState(rpc, operation, d, now), evaluatedAt = now();
    const record = {...base, quote, prepared, preflightState, evaluatedAt};
    const preflight = await evaluatePreflight(operation, quote, prepared, {evaluatedAt, state: preflightState});
    const journal = await captureOperationRecord(initialJournal, record, {expectedHead: initialJournal.head, recordedAt: now(), idempotencyKey: operation.intent.operationId + '-prepared'});
    return {journal, preflight, independent: {amountInRaw: amount.toString(), ownerMinimumRaw: floor.toString(), quotedOutputRaw: quoted[0].toString(),
      expectedOutputRaw: independent.amountOutRaw.toString(), sqrtPriceBefore: slot[0].toString(), sqrtPriceAfter: independent.sqrtPriceAfterX96.toString(),
      liquidityRaw: liquidity.toString(), quoteBlock: block, stateRows, noInitializedTickCrossing: true, oracle: 'Independent exact-integer constant-liquidity oracle, scoped near-one-price fee3000 token0 input.'}, localReadRequests: calls()};
  } finally {close();}
}

export async function startCapitalHarness(outputDirectory, options = {}) {
  const output = resolve(outputDirectory), p = CAPITAL_DEMO_PARAMETERS;
  await mkdir(output, {recursive: true, mode: 0o700});
  const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(done => probe.close(done));
  const endpoint = `http://127.0.0.1:${port}`;
  const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'), '--host','127.0.0.1','--port',String(port),'--chain-id','31337','--hardfork','cancun','--timestamp',String(now()),'--silent'], {cwd:root,stdio:['ignore','pipe','pipe']});
  anvil.stdout.resume(); anvil.stderr.resume();
  const provider = new JsonRpcProvider(endpoint, 31337, {staticNetwork:true,cacheTimeout:-1}); provider.pollingInterval = 30;
  let reads = 0;
  const rpc = {call: async (method, params) => {reads++; return provider.send(method, params);}};
  const close = async () => {provider.destroy(); if(anvil.exitCode === null){const exited=once(anvil,'exit');anvil.kill('SIGTERM');await Promise.race([exited,new Promise(done=>setTimeout(done,5000))]);}};
  try {
    let ready=false;for(let i=0;i<100;i++){assert.equal(anvil.exitCode,null);try{if(await rpc.call('eth_chainId',[])==='0x7a69'){ready=true;break;}}catch{}await new Promise(done=>setTimeout(done,50));} assert(ready,'Fresh local Anvil ready');
    const signer=await provider.getSigner(0),account=(await signer.getAddress()).toLowerCase(),sink=(await(await provider.getSigner(1)).getAddress()).toLowerCase();
    const artifacts={router:await load('output/compiled/router.json'),permit2:await load('output/compiled/permit2.json'),token:await load('output/compiled/token.json'),liquidity:await load('output/compiled/liquidity.json'),
      factory:await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'),pool:await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'),quoter:await load('node_modules/@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json')};
    const transactions=[];
    const deploy=async(label,artifact,args=[])=>{const c=await new ContractFactory(artifact.abi,artifact.bytecode??'0x'+artifact.evm.bytecode.object,signer).deploy(...args);const receipt=await c.deploymentTransaction().wait();assert.equal(receipt.status,1);transactions.push({label,transactionHash:receipt.hash,blockNumber:receipt.blockNumber,address:(await c.getAddress()).toLowerCase()});return c;};
    const setup=async(label,fn)=>{assert.equal(await rpc.call('eth_chainId',[]),'0x7a69');const receipt=await(await fn()).wait();assert.equal(receipt.status,1);transactions.push({label,transactionHash:receipt.hash,blockNumber:receipt.blockNumber});};
    // Same exact deployment order as F1. Supply/liquidity are constructor/state
    // inputs; neither changes the reviewed deployed token/router code.
    const a=await deploy('plain local token A',artifacts.token,[10n**31n]),b=await deploy('plain local token B',artifacts.token,[10n**31n]);
    const factory=await deploy('official V3 factory',artifacts.factory),permit2=await deploy('official Permit2',artifacts.permit2);
    const aa=(await a.getAddress()).toLowerCase(),bb=(await b.getAddress()).toLowerCase(),[inputAsset,outputAsset]=[aa,bb].sort();
    const tokenIn=inputAsset===aa?a:b,tokenOut=outputAsset===bb?b:a;
    const factoryAddress=(await factory.getAddress()).toLowerCase(),permitAddress=(await permit2.getAddress()).toLowerCase();
    const router=await deploy('official Universal Router 2.1.2',artifacts.router,[{permit2:permitAddress,weth9:outputAsset,v2Factory:ZeroAddress,v3Factory:factoryAddress,pairInitCodeHash:ZeroHash,poolInitCodeHash:'0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54',v4PoolManager:ZeroAddress,v3NFTPositionManager:ZeroAddress,v4PositionManager:ZeroAddress,spokePool:ZeroAddress}]);
    const routerAddress=(await router.getAddress()).toLowerCase(),quoter=await deploy('official V3 QuoterV2',artifacts.quoter,[factoryAddress,outputAsset]);
    const helper=await deploy('original liquidity setup helper',artifacts.liquidity);
    await setup('create fee3000 pool',()=>factory.createPool(inputAsset,outputAsset,3000));
    const poolAddress=(await factory.getPool(inputAsset,outputAsset,3000)).toLowerCase(),pool=new Contract(poolAddress,artifacts.pool.abi,signer);
    await setup('initialize pool',()=>pool.initialize(Q96));
    await setup('fund helper A',()=>a.transfer(helper.target,2n*BigInt(p.liquidityRaw)));await setup('fund helper B',()=>b.transfer(helper.target,2n*BigInt(p.liquidityRaw)));
    await setup('seed V3 liquidity',()=>helper.seed(poolAddress,BigInt(p.liquidityRaw),{gasLimit:CAPITAL_LOCAL_LIQUIDITY_GAS_LIMIT}));
    const treasury=BigInt(options.treasuryRaw??p.treasuryRaw);
    const excess=(await tokenIn.balanceOf(account))-treasury;
    await setup('set exact disposable treasury balance',()=>tokenIn.transfer(sink,excess));
    await setup('external test-harness ERC20 approval',()=>tokenIn.approve(permitAddress,treasury));
    await setup('external test-harness Permit2 approval',()=>permit2.approve(inputAsset,routerAddress,treasury,now()+7200));
    assert.equal(await tokenIn.balanceOf(account),treasury);assert.equal(await tokenIn.decimals(),18n);
    const deployment={router:routerAddress,factory:factoryAddress,permit2:permitAddress,tokenIn:inputAsset,tokenOut:outputAsset,pool:poolAddress},code={};
    for(const[label,address]of Object.entries(deployment))code[label]=await rpc.call('eth_getCode',[address,'latest']);
    const qualification={chainId:31337,...deployment,fee:3000,profileId:OUTCOME_PROFILE,environment:'LOCAL_EVM',runtimeHashes:Object.fromEntries(Object.entries(code).map(([label,bytes])=>[label,sha256Hex(Buffer.from(bytes.slice(2),'hex'))]))};
    assert.equal(canonicalJson(qualification),canonicalJson(qualifiedOutcomeDeployment(31337,routerAddress)),'Actual whole runtime identities match F1 release registry');
    const runtimeProof=[verifyCompiledRuntime('Universal Router',artifacts.router,code.router,expectedRouterImmutables(deployment)),verifyCompiledRuntime('Permit2',artifacts.permit2,code.permit2,expectedPermitImmutables(permitAddress)),verifyCompiledRuntime('plain input token',artifacts.token,code.tokenIn),verifyCompiledRuntime('plain output token',artifacts.token,code.tokenOut),verifyPublishedFactoryRuntime(artifacts.factory,code.factory,factoryAddress),verifyPublishedPoolRuntime(artifacts.pool,code.pool,deployment)];
    const genesis=await rpc.call('eth_getBlockByNumber',['0x0',false]);
    const environment={schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,genesisHash:genesis.hash,instanceId:'capital-'+randomUUID(),forkOrigin:null};
    const configuration={schemaVersion:'aftercheck.capital-local-harness.v1',endpoint,account,qualification,environment,coordinationDomain:options.coordinationDomain??'capital-demo',quoter:(await quoter.getAddress()).toLowerCase(),liquidityRaw:p.liquidityRaw};
    await save(output,'harness-setup.json',{environment,qualification,runtimeProof,transactions,decimals:18,treasuryRaw:treasury.toString(),source:'Actual disposable local EVM; local Quoter, no Trading API; plain test tokens with no financial value.',publicRpcRequests:0,publicTradingApiRequests:0});
    await save(output,'compiler-source-manifest.json',await load('output/compiled/source-hashes.json'));
    const execute=async(handedJournal)=>{
      const projection=await projectOperationJournal(handedJournal),record=projection.active.record;assert(projection.attempt?.handoffRecorded,'Coordinator must persist handoff before separate execution');
      assert.equal(record.operation.policy.account,account);assert.equal(record.prepared.transaction.to,routerAddress);
      const preflight=await evaluatePreflight(record.operation,record.quote,record.prepared,{evaluatedAt:now(),state:record.preflightState});assert.equal(preflight.decision,'ALLOW_ADVISORY');
      const before={input:await tokenIn.balanceOf(account),output:await tokenOut.balanceOf(account)};
      const clockPlan=await scheduleLocalInclusion((m,p)=>rpc.call(m,p),Math.max(record.operation.intent.createdAt,record.quote.acquiredAt,record.prepared.preparedAt));
      await save(output,'external-execution-before-send.json',{executionAuthority:'SEPARATE_DISPOSABLE_LOCAL_HARNESS',journalHead:handedJournal.head,attemptId:projection.attempt.attemptId,preparedDigest:record.prepared.digest,clockPlan,before});
      assert.equal(await rpc.call('eth_chainId',[]),'0x7a69');
      const sent=await signer.sendTransaction({to:routerAddress,data:record.prepared.transaction.data,value:0n,gasLimit:700000n}),receipt=await sent.wait();assert.equal(receipt.status,1);
      const after={input:await tokenIn.balanceOf(account),output:await tokenOut.balanceOf(account)};
      const registrations=await registerExecution(record.operation,record.prepared,sent.hash,now(),record.registrations);
      const evidence=await collectOutcomeEvidence(rpc,sent.hash,qualification,{environment:'LOCAL_EVM',acquiredAt:now()});
      const outcome=await verifyOutcome(record.operation,record.quote,record.prepared,registrations.at(-1),evidence);
      assert.equal(outcome.execution,'SUCCEEDED');assert.equal(outcome.binding,'MATCH');assert.equal(outcome.verdict,'PASS');
      assert.equal(before.input-after.input,BigInt(record.operation.intent.amountInRaw));assert.equal(after.output-before.output,BigInt(outcome.effects.amountOutRaw));
      const observed={...record,registrations,executionEvidence:evidence};
      const journal=await captureOperationRecord(handedJournal,observed,{expectedHead:handedJournal.head,recordedAt:now(),idempotencyKey:record.operation.intent.operationId+'-actual-outcome'});
      await save(output,'external-execution-result.json',{transactionHash:sent.hash,before,after,independentInputDebitRaw:(before.input-after.input).toString(),independentOutputCreditRaw:(after.output-before.output).toString(),outcome,journal});
      return {journal,record:observed,outcome,transactionHash:sent.hash,before,after};
    };
    return {configuration,rpc,close,execute,readRequests:()=>reads};
  } catch(error){await close();throw error;}
}
