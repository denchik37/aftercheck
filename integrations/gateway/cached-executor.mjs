// Explicit, separately authorized disposable LOCAL executor. Never imported by
// financial tools, their transports, the browser, ordinary capture or replay.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {CapitalStore} from '../../src/capital-store.ts';
import {projectOperationJournal} from '../../src/outcome-lineage.ts';
import {canonicalJson} from '../../src/json-codec.ts';
import {loadTowerSession, towerActor} from '../../scripts/control-tower/session.mjs';
import {executeTowerOperation} from '../../scripts/outcome-local-evm/tower-executor.mjs';
import {localEndpoint} from '../../scripts/outcome-local-evm/capital-read.mjs';
import {withGatewayPreparation} from './capture.mjs';
import {loadNativeCachedExecution} from './execution-runtime.mjs';

const require=createRequire(import.meta.url), {providers,Contract,BigNumber}=require('ethers');
const readMethods=new Set(['eth_chainId','net_version','eth_call','eth_getTransactionCount','eth_gasPrice',
  'eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionReceipt']);
class ExecutionReadProvider extends providers.StaticJsonRpcProvider {
  constructor(endpoint) {super({url:localEndpoint(endpoint),timeout:5000},{chainId:31337,name:'aftercheck-disposable-local'});this.rows=[];}
  async send(method,params) {
    if(!readMethods.has(method)||this.rows.length>=100)throw new Error('GATEWAY_EXECUTOR_READ_SCOPE');
    const row={sequence:this.rows.length+1,method,params:structuredClone(params)};this.rows.push(row);
    try {const result=await super.send(method,params);if(Buffer.byteLength(JSON.stringify(result))>2_000_000)throw new Error('GATEWAY_EXECUTOR_READ_LIMIT');row.result=result;return result;}
    catch(error){row.error={code:typeof error.code==='string'||typeof error.code==='number'?error.code:'RPC_ERROR'};throw error;}
  }
}
const receiptForGateway = receipt => ({...receipt.toJSON(),transactionHash:receipt.hash,
  gasUsed:BigNumber.from(receipt.gasUsed.toString()),effectiveGasPrice:BigNumber.from(receipt.gasPrice.toString()),
  blockNumber:receipt.blockNumber,status:receipt.status});

/** onPrepared belongs to an explicitly authorized operator orchestration. It
 * imports/reserves/records durable handoff through existing authority while the
 * original upstream cache remains alive. It cannot change this native action. */
export async function executeNativeGatewayCachedAction(directoryInput, actorInput, {onPrepared,slippageBps=50}={}) {
  if(typeof onPrepared!=='function')throw new Error('GATEWAY_OPERATOR_CALLBACK_REQUIRED');
  const actorId=towerActor(actorInput), {directory,session,operator,storeDirectory}=await loadTowerSession(directoryInput);
  const store=new CapitalStore(storeDirectory);let registered;
  try {registered=store.read(operator.token).operations.find(o=>o.actorId===actorId);}finally{store.close();}
  if(!registered)throw new Error('GATEWAY_EXECUTOR_OPERATION_REQUIRED');
  const initial=(await projectOperationJournal(registered.journal)).active.record.operation;
  return withGatewayPreparation(session.configuration,initial,{slippageBps},async(capture,native)=>{
    await onPrepared(capture);
    const reads=new ExecutionReadProvider(session.configuration.endpoint),logs=[],dispatches=[];
    let nativeResponse,provenance,sentResponse=null;
    try {
      assert.equal(await reads.send('eth_chainId',[]),'0x7a69');
      const genesis=await reads.send('eth_getBlockByNumber',['0x0',false]);
      assert.equal(genesis.hash,session.configuration.environment.genesisHash);
      const execution=await executeTowerOperation(directory,actorId,{dispatch:async({sendExact,transaction,configuration,record})=>{
        assert.equal(canonicalJson(transaction),canonicalJson(capture.envelope.transaction),'GATEWAY_ADMITTED_CALL_CHANGED');
        assert.equal(record.operation.policyDigest,capture.envelope.policyDigest);
        assert.equal(record.operation.intentDigest,capture.envelope.intentDigest);
        const quote=JSON.parse(record.quote.responseText);
        assert.equal(quote.externalPreparation?.digest,capture.envelope.digest,'GATEWAY_ADMITTED_CAPTURE_CHANGED');
        const cached=native.quoteCache.get(native.cacheKey,'uniswap');
        assert.equal(cached.quote,native.quoteResult,'GATEWAY_NATIVE_CACHE_IDENTITY');
        assert.equal(cached.quote.methodParameters.calldata,transaction.data);
        assert.equal(cached.quote.methodParameters.to.toLowerCase(),transaction.to);
        assert.equal(BigInt(cached.quote.methodParameters.value).toString(),transaction.value);
        const account=configuration.account;
        const assertAccount=value=>assert.equal(value.toLowerCase(),account,'GATEWAY_EXECUTOR_ACCOUNT');
        const ethereum={network:native.network,chainId:31337,nativeTokenSymbol:'ETH',provider:reads,
          _transactionExecutionTimeoutMs:5000,
          isHardwareWallet:async who=>{assertAccount(who);return false;},
          getContract:(token,provider)=>{assert.equal(token.toLowerCase(),configuration.qualification.tokenIn);assert.equal(provider,reads);
            return new Contract(token,['function allowance(address owner,address spender) view returns(uint256)'],reads);},
          getTransactionReceipt:hash=>reads.getTransactionReceipt(hash),
          prepareGasOptions:async(price,gasLimit)=>{assert.equal(price,undefined);assert.equal(gasLimit,500000);
            return{gasLimit,gasPrice:await reads.getGasPrice()};},
          getWallet:async who=>{assertAccount(who);return{sendTransaction:async tx=>{
            assert.equal(dispatches.length,0,'GATEWAY_ONE_DISPATCH_ONLY');
            const allowed=new Set(['to','data','value','nonce','gasLimit','gasPrice']);
            assert(Object.keys(tx).every(k=>allowed.has(k)),'GATEWAY_NATIVE_TRANSACTION_FIELDS');
            assert.equal(tx.to.toLowerCase(),transaction.to);assert.equal(tx.data,transaction.data);
            assert.equal(BigInt(tx.value).toString(),transaction.value);
            const exact={...tx,gasPrice:tx.gasPrice.toString(),value:BigInt(tx.value).toString()};
            dispatches.push({to:exact.to.toLowerCase(),data:exact.data,value:exact.value,from:account,chainId:31337,
              nonce:exact.nonce,gasLimit:exact.gasLimit,gasPrice:exact.gasPrice,preparationDigest:record.prepared.digest,
              externalPreparationDigest:capture.envelope.digest,cacheIdentityPreserved:true});
            sentResponse=await sendExact(exact);
            return{hash:sentResponse.hash,wait:async confirmations=>{
              const receipt=await sentResponse.wait(confirmations,20000);
              if(!receipt)throw new Error('GATEWAY_LOCAL_RECEIPT_UNAVAILABLE');
              return receiptForGateway(receipt);}};
          }};}};
        const nativeExecution=await loadNativeCachedExecution({ethereum,quoteCache:native.quoteCache,
          permit2:configuration.qualification.permit2,log:(level,message)=>{
            if(logs.length>=200||message.length>4000)throw new Error('GATEWAY_EXECUTION_LOG_LIMIT');logs.push({level,message});}});
        provenance=nativeExecution.provenance;
        nativeResponse=await nativeExecution.executeQuote(account,native.network,native.cacheKey);
        assert.equal(nativeResponse.status,1,'GATEWAY_NATIVE_CONFIRMATION_REQUIRED');
        assert.equal(nativeResponse.signature,sentResponse?.hash);
        assert.equal(native.quoteCache.get(native.cacheKey,'uniswap'),null,'GATEWAY_NATIVE_SUCCESS_DELETES_CACHE');
        assert.equal(dispatches.length,1);
        return sentResponse;
      }});
      assert(sentResponse,'GATEWAY_NO_NATIVE_DISPATCH');
      return{schemaVersion:'aftercheck.gateway-cached-execution.v1',capture,execution,
        nativeExecution:{scope:'ADAPTED_UPSTREAM_NATIVE_CACHED_EXECUTE_QUOTE',provenance,response:nativeResponse,
          responseAmountsAreProspectiveEstimates:true,dispatches,rpc:reads.rows,logs,
          actualNativeCachedExecution:true,nativeHttpGatewayStarted:false,nativeQuoteRetainedInSameProcess:true,
          reQuoted:false,additionalApprovalsSent:false,callBytesChanged:false,
          financialOutcomeAuthority:'EXISTING_INDEPENDENT_F1_OBSERVER_AND_F3_SETTLEMENT',
          nonceAndFees:'EXECUTION_TIME_FIELDS_OUTSIDE_FROZEN_CALL_IDENTITY'}};
    } finally {reads.removeAllListeners();}
  });
}
