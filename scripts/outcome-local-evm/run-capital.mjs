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
import {Contract, ContractFactory, JsonRpcProvider, ZeroAddress, ZeroHash} from 'ethers';
import {registerExecution} from '../../src/outcome-contracts.ts';
import {captureOperationRecord, projectOperationJournal} from '../../src/outcome-lineage.ts';
import {OUTCOME_PROFILE} from '../../src/outcome-router.ts';
import {qualifiedOutcomeDeployment} from '../../src/outcome-deployments.ts';
import {collectOutcomeEvidence} from '../../src/outcome-collect.ts';
import {evaluatePreflight, verifyOutcome} from '../../src/outcome-engine.ts';
import {canonicalJson} from '../../src/json-codec.ts';
import {expectedRouterImmutables, expectedPermitImmutables, verifyCompiledRuntime, verifyPublishedFactoryRuntime, verifyPublishedPoolRuntime} from './runtime-proof.mjs';
import {scheduleLocalInclusion} from './local-clock.mjs';
import {LOCAL_LIQUIDITY_SETUP_GAS_LIMIT} from './local-setup-gas.mjs';
import {Q96} from './local-amm-oracle.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const now = () => Math.floor(Date.now() / 1000);
const sha256Hex = bytes => '0x' + createHash('sha256').update(bytes).digest('hex');
const load = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const json = value => JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n';
const save = async (directory, name, value) => {const target = resolve(directory, name); await mkdir(dirname(target), {recursive: true, mode: 0o700}); await writeFile(target, json(value), {mode: 0o600});};
// Test-harness setup only. A first V3 mint performs additional timestamp-
// dependent oracle work when inclusion crosses a second after estimation.
// A fixed bounded allowance avoids an unpadded stale estimate; no failed
// transaction is retried and no coordinator/verifier gains gas or send authority.
export const CAPITAL_LOCAL_LIQUIDITY_GAS_LIMIT = LOCAL_LIQUIDITY_SETUP_GAS_LIMIT;
import {CAPITAL_DEMO_PARAMETERS} from './capital-read.mjs';
export {CAPITAL_DEMO_UNITS, CAPITAL_DEMO_PARAMETERS} from './capital-read.mjs';

export {capitalReadClient, freezeCapitalOperation, prepareCapitalOperation} from './capital-read.mjs';

export async function startCapitalHarness(outputDirectory, options = {}) {
  const output = resolve(outputDirectory), p = CAPITAL_DEMO_PARAMETERS;
  await mkdir(output, {recursive: true, mode: 0o700});
  const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(done => probe.close(done));
  const endpoint = `http://127.0.0.1:${port}`;
  const intervalMiningSeconds = options.intervalMiningSeconds;
  if (intervalMiningSeconds !== undefined && (!Number.isSafeInteger(intervalMiningSeconds) || intervalMiningSeconds < 1 || intervalMiningSeconds > 60)) throw new Error('CAPITAL_HARNESS_MINING_INTERVAL');
  const miningOptions = intervalMiningSeconds === undefined ? [] : ['--mixed-mining', '--block-time', String(intervalMiningSeconds)];
  const anvil = spawn(process.execPath, [resolve(root, 'node_modules/@foundry-rs/anvil/bin.mjs'), '--host','127.0.0.1','--port',String(port),'--chain-id','31337','--hardfork','cancun','--timestamp',String(now()),'--silent',...miningOptions], {cwd:root,stdio:['ignore','pipe','pipe']});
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
