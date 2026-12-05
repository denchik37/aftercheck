// Actual disposable execution regression for the CI first-mint gas failure.
// Explicit local snapshot branches preserve the failed transaction and both
// controls. No failed transaction is retried by the product/harness workflow.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {readFile,mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {Contract,ContractFactory,JsonRpcProvider,ZeroAddress,ZeroHash} from 'ethers';
import {CAPITAL_LOCAL_LIQUIDITY_GAS_LIMIT} from './run-capital.mjs';
import {LOCAL_LIQUIDITY_SETUP_GAS_LIMIT} from './local-setup-gas.mjs';
import {PROTECTION_GAP_PARAMETERS} from './run-protection-gap.mjs';
import {qualifiedOutcomeDeployment} from '../../src/outcome-deployments.ts';

const root=dirname(fileURLToPath(import.meta.url)),repo=resolve(root,'../..');
const sha256=value=>createHash('sha256').update(value).digest('hex');
const load=async path=>JSON.parse(await readFile(resolve(root,path),'utf8'));
const json=value=>JSON.stringify(value,(_k,v)=>typeof v==='bigint'?v.toString():v,2)+'\n';

const scenarios=[
  {name:'capital',supply:10n**31n,liquidity:10n**28n,failedGas:344256n},
  {name:'protection-gap-and-base',supply:10n**27n,liquidity:10n**24n,failedGas:344232n}
];
for(const scenario of scenarios)test(`actual ${scenario.name} first mint crosses the estimate timestamp: retain pool out-of-gas, then prove bounded-gas control`, {timeout:60000}, async()=>{
  assert.equal(CAPITAL_LOCAL_LIQUIDITY_GAS_LIMIT,LOCAL_LIQUIDITY_SETUP_GAS_LIMIT);
  assert.equal(LOCAL_LIQUIDITY_SETUP_GAS_LIMIT,1_000_000n,'Keep the existing finite setup allowance');
  if(scenario.name==='protection-gap-and-base')assert.equal(BigInt(PROTECTION_GAP_PARAMETERS.liquidityRaw),scenario.liquidity);
  const files=['run-capital.mjs','run-protection-gap.mjs','run.mjs','local-setup-gas.mjs','capital-setup-gas.test.mjs','package.json','package-lock.json','contracts/ControlledAssets.sol'];
  const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async name=>[name,sha256(await readFile(resolve(root,name)))])));
  const source={commit:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),
    workingTreeDirty:execFileSync('git',['status','--porcelain','--untracked-files=all'],{cwd:repo,encoding:'utf8'}).trim().length>0,files:await hashes()};
  await mkdir(resolve(root,'output'),{recursive:true});const output=await mkdtemp(resolve(root,'output/capital-setup-gas-'));
  const save=(name,value)=>writeFile(resolve(output,name),json(value),{flag:'wx'});
  await save('source-before.json',source);
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;await new Promise(done=>probe.close(done));
  const anvil=spawn(process.execPath,[resolve(root,'node_modules/@foundry-rs/anvil/bin.mjs'),'--host','127.0.0.1','--port',String(port),'--chain-id','31337','--hardfork','cancun','--timestamp',String(Math.floor(Date.now()/1000)-10),'--silent'],{cwd:root,stdio:['ignore','pipe','pipe']});
  anvil.stdout.resume();anvil.stderr.resume();
  const provider=new JsonRpcProvider('http://127.0.0.1:'+port,31337,{staticNetwork:true,cacheTimeout:-1});provider.pollingInterval=20;
  const rpc=(method,params)=>provider.send(method,params);
  try{
    let ready=false;for(let i=0;i<100;i++){assert.equal(anvil.exitCode,null);try{if(await rpc('eth_chainId',[])==='0x7a69'){ready=true;break;}}catch{}await new Promise(done=>setTimeout(done,25));}assert(ready);
    // Every setup block has the same observed timestamp. The experiment then
    // changes only the inclusion timestamp, with all pre-mint state restored.
    await rpc('anvil_setBlockTimestampInterval',[0]);
    const signer=await provider.getSigner(0),account=(await signer.getAddress()).toLowerCase();
    const artifacts={token:await load('output/compiled/token.json'),router:await load('output/compiled/router.json'),permit:await load('output/compiled/permit2.json'),helper:await load('output/compiled/liquidity.json'),
      factory:await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'),pool:await load('node_modules/@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'),quoter:await load('node_modules/@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json')};
    const deploy=async(artifact,args=[])=>{const c=await new ContractFactory(artifact.abi,artifact.bytecode??'0x'+artifact.evm.bytecode.object,signer).deploy(...args);assert.equal((await c.deploymentTransaction().wait()).status,1);return c;};
    // Both harness scales share this exact deployment/setup order: helper
    // 0x0165... and initial seed in block 12. Only supply/liquidity differ.
    const a=await deploy(artifacts.token,[scenario.supply]),b=await deploy(artifacts.token,[scenario.supply]);
    const factory=await deploy(artifacts.factory),permit=await deploy(artifacts.permit);
    const aa=(await a.getAddress()).toLowerCase(),bb=(await b.getAddress()).toLowerCase(),[inputAsset,outputAsset]=[aa,bb].sort();
    const factoryAddress=(await factory.getAddress()).toLowerCase(),permitAddress=(await permit.getAddress()).toLowerCase();
    const router=await deploy(artifacts.router,[{permit2:permitAddress,weth9:outputAsset,v2Factory:ZeroAddress,v3Factory:factoryAddress,pairInitCodeHash:ZeroHash,poolInitCodeHash:'0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54',v4PoolManager:ZeroAddress,v3NFTPositionManager:ZeroAddress,v4PositionManager:ZeroAddress,spokePool:ZeroAddress}]);
    await deploy(artifacts.quoter,[factoryAddress,outputAsset]);const helper=await deploy(artifacts.helper);
    assert.equal((await helper.getAddress()).toLowerCase(),'0x0165878a594ca255338adfa4d48449f69242eb8f');
    await(await factory.createPool(inputAsset,outputAsset,3000)).wait();
    const poolAddress=(await factory.getPool(inputAsset,outputAsset,3000)).toLowerCase(),pool=new Contract(poolAddress,artifacts.pool.abi,signer);
    await(await pool.initialize(1n<<96n)).wait();await(await a.transfer(helper.target,2n*scenario.liquidity)).wait();await(await b.transfer(helper.target,2n*scenario.liquidity)).wait();
    const deployment=qualifiedOutcomeDeployment(31337,(await router.getAddress()).toLowerCase());assert(deployment);
    for(const key of ['router','factory','permit2','tokenIn','tokenOut','pool']){
      const code=await rpc('eth_getCode',[deployment[key],'latest']);assert.equal('0x'+sha256(Buffer.from(code.slice(2),'hex')),deployment.runtimeHashes[key]);
    }
    const parent=await rpc('eth_getBlockByNumber',['latest',false]),T=Number(BigInt(parent.timestamp));assert.equal(BigInt(parent.number),11n);
    assert.equal((await pool.observations(0))[0],BigInt(T));assert.equal(await pool.liquidity(),0n);
    // Anvil snapshot restore does not restore its pending fee defaults. Pin
    // both the next block fee and transaction fee fields across every branch.
    const pending=await rpc('eth_getBlockByNumber',['pending',false]),nextBaseFee=pending.baseFeePerGas;
    const transaction={from:account,to:(await helper.getAddress()).toLowerCase(),data:helper.interface.encodeFunctionData('seed',[poolAddress,scenario.liquidity]),
      type:'0x2',maxFeePerGas:'0x'+(BigInt(nextBaseFee)+1_000_000_000n).toString(16),maxPriorityFeePerGas:'0x3b9aca00',value:'0x0'};
    const estimate=BigInt(await rpc('eth_estimateGas',[transaction]));
    await save('before-experiments.json',{environment:'LOCAL_EVM',source,scenario,classification:'CONTROLLED_LOCAL_SNAPSHOT_BRANCHES',parent,nextBaseFee,transaction,estimatedGas:estimate,
      liquidityBefore:'0',oracleObservation:[...(await pool.observations(0))],fixedGasLimit:LOCAL_LIQUIDITY_SETUP_GAS_LIMIT,
      comparison:'Exact same pre-mint state and calldata; timestamp and the stated gas limit are the only interventions.'});
    const results=[];
    for(const[name,time,gas]of [['same-time-estimate',T,estimate],['later-time-estimate',T+1,estimate],['later-time-bounded',T+1,LOCAL_LIQUIDITY_SETUP_GAS_LIMIT]]){
      const snapshot=await rpc('evm_snapshot',[]);await rpc('evm_setNextBlockTimestamp',[time]);await rpc('anvil_setNextBlockBaseFeePerGas',[nextBaseFee]);
      const sent=await signer.sendTransaction({...transaction,gasLimit:gas});let receipt;
      try{receipt=await sent.wait();}catch(error){if(!error.receipt)throw error;receipt=error.receipt;}
      const tx=await rpc('eth_getTransactionByHash',[sent.hash]),rawReceipt=await rpc('eth_getTransactionReceipt',[sent.hash]);
      const block=await rpc('eth_getBlockByHash',[tx.blockHash,false]);
      const trace=await rpc('debug_traceTransaction',[sent.hash,{tracer:'callTracer'}]);
      const liquidityAfter=(await pool.liquidity()).toString(),oracleAfter=[...(await pool.observations(0))];
      const record={name,transaction:tx,receipt:rawReceipt,block,trace,liquidityAfter,oracleAfter};await save(name+'.json',record);
      assert.equal(BigInt(tx.gas),gas);assert.equal(Number(BigInt(block.timestamp)),time);assert.equal(BigInt(block.number),12n);
      assert.equal(tx.input,transaction.data.toLowerCase());
      assert.equal(block.parentHash,parent.hash);assert.equal(block.baseFeePerGas,nextBaseFee);
      for(const field of ['from','to','type','maxFeePerGas','maxPriorityFeePerGas','value'])assert.equal(tx[field],transaction[field]);
      assert.equal(tx.nonce,'0xb');assert.deepEqual(tx.accessList,[]);
      const poolCall=trace.calls.find(call=>call.to===poolAddress);assert(poolCall,'Actual nested pool call captured');
      if(name==='later-time-estimate'){
        assert.equal(receipt.status,0);assert.equal(poolCall.error,'out of gas');assert.equal(poolCall.gasUsed,poolCall.gas);
        assert.equal(liquidityAfter,'0');assert.equal(oracleAfter[0],BigInt(T),'Reverted mint cannot modify oracle storage');
        assert.equal(receipt.gasUsed,scenario.failedGas,'Controlled regression reproduces the corresponding retained CI receipt gas usage');
      }else{
        assert.equal(receipt.status,1);assert.equal(poolCall.error,undefined);assert.equal(liquidityAfter,scenario.liquidity.toString());
        assert.equal(oracleAfter[0],BigInt(time));
      }
      results.push({name,transactionHash:sent.hash,status:receipt.status,gasLimit:gas.toString(),gasUsed:receipt.gasUsed.toString(),
        timestamp:time,poolGas:poolCall.gas,poolGasUsed:poolCall.gasUsed,poolError:poolCall.error??null,liquidityAfter});
      assert.equal(await rpc('evm_revert',[snapshot]),true,'Restore original state for the next explicitly separate local control');
    }
    assert(BigInt(results[2].gasUsed)>BigInt(results[0].gasUsed),'Timestamp transition requires additional actual work');
    assert.equal(BigInt(results[2].gasUsed)-BigInt(results[0].gasUsed),4399n);
    assert.equal(results[0].transactionHash,results[1].transactionHash,'Identical signed transaction; only inclusion timestamp differs');
    assert.deepEqual(await hashes(),source.files);
    await save('result.json',{schemaVersion:'aftercheck.capital-setup-gas-regression.v1',source,scenario,status:'MATCHED_ACTUAL_TIMESTAMP_GAS_REGRESSION',
      estimatedGas:estimate.toString(),timestampAdditionalGas:'4399',results,publicRpcRequests:0,publicTradingApiRequests:0,
      limitations:['Actual controlled local snapshot branches; no public execution or consensus claim.',
        'The original CI failure retained a receipt but no execution trace. This local mechanism reproduces its exact gas usage and setup position; original CI causality is therefore consistent, not independently traced.',
        'Only the disposable liquidity setup gas limit changes. No verifier financial semantics, transaction assertion or failure handling is relaxed.']});
    console.log('Actual timestamp/gas regression evidence: '+output);
  }finally{
    provider.destroy();if(anvil.exitCode===null){const exited=once(anvil,'exit');anvil.kill('SIGTERM');await Promise.race([exited,new Promise(done=>setTimeout(done,5000))]);}
  }
});
