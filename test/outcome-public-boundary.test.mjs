// Artificial observations only. These tests make zero network calls and do not
// claim a public execution, real token runtime, allowance or wallet readiness.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {encodeOutcomeRouter, SEPOLIA_OUTCOME_ROUTER} from '../src/outcome-router.ts';
import {sealOutcomeEvidence, parseOutcomeEvidence, reconcileExecution, outcomeStateRequests} from '../src/outcome-reconcile.ts';
import {collectOutcomeEvidence} from '../src/outcome-collect.ts';
import {collectPreflightState, parsePreflightState, assessPreflightState, sealPreflightState, preflightStateRequests} from '../src/outcome-preflight-state.ts';
import {qualifiedOutcomeDeployment} from '../src/outcome-deployments.ts';
import {outcomeDigest} from '../src/outcome-contracts.ts';
import {tokenBoundaryRequests, assessTokenBoundary, SEPOLIA_USDC, SEPOLIA_WETH, SEPOLIA_USDC_IMPLEMENTATION,
  SEPOLIA_USDC_SIGNATURE_CHECKER, USDC_PROXY_IMPLEMENTATION_SLOT, USDC_PROXY_UPGRADED_TOPIC} from '../src/outcome-token-boundary.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION,PUBLIC_OUTCOME_PROFILE_REVISION_100} from '../src/outcome-token-boundary.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {payload, deployment, policy, sender, recipient, ar, uint, tokenIn, tokenOut, router, factory, permit2, pool, approvalTopic} from './helpers/outcome-evidence-fixture.mjs';

const code = '0x6001600055';
const codeHash = '0x' + createHash('sha256').update(Buffer.from(code.slice(2), 'hex')).digest('hex');
function publicDeployment(fee=500) {
  return deployment({chainId:11155111,environment:'PUBLIC_TESTNET',router:SEPOLIA_OUTCOME_ROUTER,profileRevision:fee===100?PUBLIC_OUTCOME_PROFILE_REVISION_100:PUBLIC_OUTCOME_PROFILE_REVISION,
    tokenIn:SEPOLIA_USDC,tokenOut:SEPOLIA_WETH,fee,factory:'0x0227628f3f023bb0b980b67d528571c95c6dac1c',
    permit2:'0x000000000022d473030f116ddee9f6b43ac78ba3',pool:fee===100?'0xfeed501c2b21d315f04946f85fc6416b640240b5':'0x3289680dd4d6c10bb19b899729cda5eef58aeff1',
    tokenInProxy:{schemaVersion:'aftercheck.usdc-proxy-profile.v1',implementation:SEPOLIA_USDC_IMPLEMENTATION,
      implementationSlot:USDC_PROXY_IMPLEMENTATION_SLOT,implementationRuntimeHash:codeHash,
      signatureChecker:SEPOLIA_USDC_SIGNATURE_CHECKER,signatureCheckerRuntimeHash:codeHash}});
}
function fixture(fee=500) {
  const d=publicDeployment(fee),e=payload();
  const swaps=new Map([[tokenIn,d.tokenIn],[tokenOut,d.tokenOut],[router,d.router],[factory,d.factory],[permit2,d.permit2],[pool,d.pool]]);
  const replace=value=>typeof value==='string'?[...swaps].reduce((s,[from,to])=>s.replaceAll(from.slice(2),to.slice(2)),value):Array.isArray(value)?value.map(replace):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,replace(v)])):value;
  const mapped=replace(e);
  mapped.schemaVersion='aftercheck.execution-evidence.v2';mapped.profileRevision=d.profileRevision;mapped.chainId=11155111;mapped.rpcChainId='0xaa36a7';mapped.transaction.chainId='0xaa36a7';
  mapped.transaction.input=encodeOutcomeRouter({tokenIn:d.tokenIn,tokenOut:d.tokenOut,recipient,fee,amountInRaw:'500',amountOutMinimumRaw:'300',deadline:'2000000100',minHopPriceX36:null});
  const results={'factory.pool':ar(d.pool),'pool.factory':ar(d.factory),'pool.token0':ar(d.tokenIn),'pool.token1':ar(d.tokenOut),'pool.fee':'0x'+uint(fee)};
  mapped.state=outcomeStateRequests(d,sender).map(r=>({...r,params:[...r.params,{blockHash:mapped.block.hash,requireCanonical:true}],result:r.key==='sender.code'?'0x':r.key.endsWith('.code')?code:results[r.key]}));
  const parent={hash:mapped.block.parentHash,number:'0x7f',parentHash:'0x'+'e'.repeat(64),timestamp:'0x773593f4'};
  mapped.tokenBoundary={schemaVersion:'aftercheck.token-boundary.v1',observations:tokenBoundaryRequests(d,mapped.block).map(r=>({...r,result:r.key==='parent.header'?parent:r.key==='included.upgrades'?[]:r.key.endsWith('.code')?code:ar(d.tokenInProxy.implementation)}))};
  return {e:mapped,d,p:policy({chainId:11155111,tokenIn:d.tokenIn,tokenOut:d.tokenOut})};
}
const row=(e,key)=>e.tokenBoundary.observations.find(r=>r.key===key);
async function reconcile(change=()=>{}) {const {e,d,p}=fixture();change(e,d,p);return reconcileExecution(await sealOutcomeEvidence(e),p,d);}
function upgrade(e,override={}) {
  return {address:SEPOLIA_USDC,topics:[USDC_PROXY_UPGRADED_TOPIC],data:ar(SEPOLIA_USDC_IMPLEMENTATION),
    blockHash:e.block.hash,blockNumber:e.block.number,transactionHash:'0x'+'f'.repeat(64),transactionIndex:'0x0',logIndex:'0x0',removed:false,...override};
}

test('Public v2 requires eleven exact boundary observations and reconciles the unchanged two-transfer one-swap path',async()=>{
  const {e,d}=fixture(),requests=tokenBoundaryRequests(d,e.block);
  assert.deepEqual(requests.map(r=>r.key),['parent.header','parent.proxy.code','parent.implementation.slot','parent.implementation.getter','parent.implementation.code','parent.signatureChecker.code','included.implementation.slot','included.implementation.getter','included.implementation.code','included.signatureChecker.code','included.upgrades']);
  assert.deepEqual(requests.at(-1),{key:'included.upgrades',method:'eth_getLogs',params:[{blockHash:e.block.hash,address:SEPOLIA_USDC,topics:[USDC_PROXY_UPGRADED_TOPIC]}]});
  assert.deepEqual(requests[0].params,['0x7f',false]);
  const r=await reconcile();assert.equal(r.support,'SUPPORTED');assert.equal(r.coverage,'COMPLETE');
  assert.equal(r.effects.amountInRaw,'500');assert.equal(r.effects.amountOutRaw,'350');assert.equal(r.effects.fee,500);
  assert.match(r.limitations.join('\n'),/honest-provider/);assert.match(r.limitations[0],/synthetic/);
});

test('A legacy evidence version cannot silently acquire new public token semantics',async()=>{
  const r=await reconcile(e=>{e.schemaVersion='aftercheck.execution-evidence.v1';delete e.tokenBoundary;delete e.profileRevision;});
  assert.equal(r.effects,null);assert.ok(r.reasonCodes.includes('TOKEN_BOUNDARY_SCHEMA_REQUIRED'));
  const {e}=fixture();e.schemaVersion='aftercheck.execution-evidence.v1';await assert.rejects(sealOutcomeEvidence(e));
  const local=payload();local.schemaVersion='aftercheck.execution-evidence.v2';local.tokenBoundary=null;await assert.rejects(sealOutcomeEvidence(local));
  assert.equal(qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER),null);
});

test('Public v2 requires the immutable source profile revision rather than selecting latest semantics',async()=>{
  for(const revision of [undefined,'sepolia-usdc-weth-500-2026-12-03.v2','owner-supplied-profile']){
    const {e}=fixture();if(revision===undefined)delete e.profileRevision;else e.profileRevision=revision;
    await assert.rejects(sealOutcomeEvidence(e));
    const {state}=preflightFixture();if(revision===undefined)delete state.profileRevision;else state.profileRevision=revision;
    await assert.rejects(parsePreflightState(await sealPreflightState(state)));
    assert.equal(qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2',revision),null);
  }
  assert.equal(qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2'),null);
});

test('Actual reviewed public registry revision is immutable and invisible to legacy lookup',async()=>{
  const d=qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2',PUBLIC_OUTCOME_PROFILE_REVISION);
  assert.ok(d);assert.equal(d.profileRevision,PUBLIC_OUTCOME_PROFILE_REVISION);assert.equal(d.fee,500);
  assert.equal(await outcomeDigest(d),'0xc9200d27c2324b3b1bca37d6a66c1ce38b2fd2be96c617130f762b086672664c');
  for(const object of [d,d.runtimeHashes,d.tokenInProxy])assert.equal(Object.isFrozen(object),true);
  assert.throws(()=>{d.tokenInProxy.implementation=sender;});
  assert.equal(qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER),null);
  assert.equal(qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2','future-profile'),null);
});

test('Only explicit public v2 admits a validated API quote-id trailer while retaining full transaction bytes',async()=>{
  const suffix='756e6978000012345678123412341234123456789abc';
  const {e,d,p}=fixture();e.transaction.input+=suffix;const sealed=await sealOutcomeEvidence(e);
  assert.equal(sealed.transaction.input,e.transaction.input);assert.equal((sealed.transaction.input.length-2)/2,602);
  assert.equal((await reconcileExecution(sealed,p,d)).coverage,'COMPLETE');
  const unknown=await reconcile(e=>{e.transaction.input+='756e69780001'+suffix.slice(12);});assert.equal(unknown.support,'UNSUPPORTED');
  const legacy=await reconcile(e=>{e.schemaVersion='aftercheck.execution-evidence.v1';delete e.tokenBoundary;delete e.profileRevision;e.transaction.input+=suffix;});assert.ok(legacy.reasonCodes.includes('UNSUPPORTED_ROUTER_CALL'));
  const local=payload();local.transaction.input+=suffix;assert.equal((await reconcileExecution(await sealOutcomeEvidence(local),policy(),deployment())).support,'UNSUPPORTED');
});

test('Every missing boundary observation, null appendix, and read error remains incomplete',async()=>{
  for(const key of fixture().e.tokenBoundary.observations.map(r=>r.key)){
    const r=await reconcile(e=>{e.tokenBoundary.observations=e.tokenBoundary.observations.filter(r=>r.key!==key);});
    assert.equal(r.effects,null,key);assert.equal(r.coverage,'PARTIAL',key);
    const failed=await reconcile(e=>{const r=row(e,key);delete r.result;r.error='RPC_READ_FAILED';});
    assert.equal(failed.effects,null,key);assert.equal(failed.coverage,'PARTIAL',key);
  }
  assert.equal((await reconcile(e=>{e.tokenBoundary=null;})).effects,null);
});

test('Boundary rows reject duplicates, undeclared observations, decoder flags and unbound block selectors',async()=>{
  for(const mutate of [
    e=>{e.tokenBoundary.observations[10]=structuredClone(e.tokenBoundary.observations[0]);},
    e=>{row(e,'included.upgrades').key='producer.claimedComplete';},
    e=>{row(e,'included.implementation.code').params[1]='latest';},
    e=>{row(e,'parent.implementation.slot').params[2].requireCanonical=false;},
    e=>{row(e,'included.upgrades').params=[{address:SEPOLIA_USDC,fromBlock:e.block.number,toBlock:e.block.number,topics:[USDC_PROXY_UPGRADED_TOPIC]}];},
    e=>{row(e,'included.upgrades').params[0].topics.push(null);},
    e=>{const p=row(e,'included.upgrades').params[0];p.blockhash=p.blockHash;delete p.blockHash;},
    e=>{row(e,'parent.header').params[0]='latest';}
  ]){const r=await reconcile(mutate);assert.equal(r.coverage,'CONFLICTED');assert.equal(r.effects,null);}
  const {e}=fixture();e.tokenBoundary.implementationQualified=true;await assert.rejects(sealOutcomeEvidence(e));
});

test('All parent and containing-block implementation/library code pins are required',async()=>{
  for(const key of ['parent.proxy.code','parent.implementation.code','parent.signatureChecker.code','included.implementation.code','included.signatureChecker.code']){
    const r=await reconcile(e=>{row(e,key).result='0x6000';});assert.equal(r.support,'UNSUPPORTED',key);assert.equal(r.effects,null,key);
  }
  for(const key of ['parent.implementation.slot','parent.implementation.getter','included.implementation.slot','included.implementation.getter']){
    const r=await reconcile(e=>{row(e,key).result=ar(sender);});assert.equal(r.support,'UNSUPPORTED',key);assert.equal(r.effects,null,key);
    const malformed=await reconcile(e=>{row(e,key).result='0x01'+ar(SEPOLIA_USDC_IMPLEMENTATION).slice(4);});assert.equal(malformed.coverage,'CONFLICTED',key);
  }
});

test('Parent header must be the canonical immediate parent of the containing block',async()=>{
  for(const change of [h=>{h.hash='0x'+'1'.repeat(64);},h=>{h.number='0x7e';},h=>{h.timestamp='0x77359400';}]){
    const r=await reconcile(e=>change(row(e,'parent.header').result));assert.equal(r.coverage,'CONFLICTED');assert.ok(r.reasonCodes.includes('TOKEN_BOUNDARY_PARENT_CONFLICT'));
  }
});

test('Any same-block upgrade, including an upgrade away and back, excludes completed financial attribution',async()=>{
  for(const index of ['0x0','0x1','0x2']){
    const r=await reconcile(e=>{row(e,'included.upgrades').result=[upgrade(e,{transactionIndex:index})];});
    assert.equal(r.support,'UNSUPPORTED');assert.ok(r.reasonCodes.includes('TOKEN_UPGRADE_WITHIN_CONTAINING_BLOCK'));assert.equal(r.effects,null);
  }
  const r=await reconcile(e=>{row(e,'included.upgrades').result=[upgrade(e,{data:ar(sender)}),upgrade(e,{logIndex:'0x1'})];});assert.equal(r.effects,null);
});

test('Malformed or conflicting upgrade log identity is never treated as absence of upgrades',async()=>{
  for(const override of [{removed:true},{address:sender},{blockHash:'0x'+'1'.repeat(64)},{blockNumber:'0x7f'},
    {topics:['0x'+'2'.repeat(64)]},{topics:[USDC_PROXY_UPGRADED_TOPIC,ar(SEPOLIA_USDC_IMPLEMENTATION)]},{data:'0x00'}]){
    const r=await reconcile(e=>{row(e,'included.upgrades').result=[upgrade(e,override)];});assert.equal(r.effects,null);assert.equal(r.coverage,'CONFLICTED');
  }
});

test('Public scope does not acquire transaction-boundary reserve or allowance assertions',async()=>{
  const r=await reconcile((e,d,p)=>{p.reserveFloorRaw='1';p.approvalRequirement='EXISTING_PERMIT2_ALLOWANCE';});
  assert.equal(r.support,'SUPPORTED');assert.equal(r.coverage,'PARTIAL');assert.equal(r.checks.find(c=>c.id==='reserveFloorRaw').result,'UNKNOWN');
  assert.equal(r.checks.find(c=>c.id==='approvalRequirement').result,'UNKNOWN');
});

test('USDC transferFrom cannot emit an Approval or any fourth event in the admitted one-command public path',async()=>{
  for(const topic of [approvalTopic,'0x'+'9'.repeat(64)]){
    const r=await reconcile((e,d)=>{
      const input=e.receipt.logs[1];input.logIndex='0x19';e.receipt.logs[2].logIndex='0x1a';
      e.receipt.logs.splice(1,0,{...input,logIndex:'0x18',address:d.tokenIn,topics:[topic,ar(sender),ar(d.permit2)],data:'0x'+uint(999)});
    });
    assert.equal(r.support,'UNSUPPORTED');assert.equal(r.effects,null);assert.ok(r.reasonCodes.includes('UNSUPPORTED_PUBLIC_TOKEN_EVENT'));
  }
});

function reader(e,transform=()=>undefined){
  const captured=[...e.state,...e.tokenBoundary.observations];
  return {calls:[],async call(method,params){
    this.calls.push({method,params:structuredClone(params)});let result;
    if(method==='eth_chainId')result=e.rpcChainId;
    else if(method==='eth_getTransactionByHash')result=e.transaction;
    else if(method==='eth_getTransactionReceipt')result=e.receipt;
    else if(method==='eth_getBlockByHash')result=e.block;
    else if(method==='eth_getBlockByNumber'&&params[0]===e.block.number)result=e.block;
    else if(method==='eth_getBlockByNumber'&&params[0]==='finalized')result=null;
    else result=captured.find(r=>r.method===method&&canonicalJson(r.params)===canonicalJson(params))?.result;
    const replacement=transform(method,params,result,this.calls);return structuredClone(replacement===undefined?result:replacement);
  }};
}
test('Actual public collector emits v2, remains bounded at31 reads, and surrounds boundary capture with chain/canonical checks',async()=>{
  const {e,d,p}=fixture(),rpc=reader(e);const captured=await collectOutcomeEvidence(rpc,e.transactionHash,d,{environment:'PUBLIC_TESTNET',acquiredAt:e.acquiredAt});
  assert.equal(rpc.calls.length,31);assert.equal(captured.schemaVersion,'aftercheck.execution-evidence.v2');
  assert.equal(captured.tokenBoundary.observations.length,11);assert.equal((await parseOutcomeEvidence(captured)).digest,captured.digest);
  assert.equal((await reconcileExecution(captured,p,d)).coverage,'COMPLETE');
  assert.deepEqual(rpc.calls.at(-1),{method:'eth_chainId',params:[]});
  assert.deepEqual(rpc.calls.at(-2),{method:'eth_getBlockByNumber',params:[e.block.number,false]});
  assert.equal(rpc.calls.filter(r=>r.method==='eth_getLogs').length,1);
  assert.equal(rpc.calls.some(r=>/send|sign|approve/i.test(r.method)),false);
});

test('Public collector records unavailable getLogs without retry, and request exhaustion cannot yield a complete outcome',async()=>{
  const {e,d,p}=fixture(),rpc=reader(e,(method)=>{if(method==='eth_getLogs')throw new Error('private-provider-error-body');});
  const captured=await collectOutcomeEvidence(rpc,e.transactionHash,d,{environment:'PUBLIC_TESTNET',acquiredAt:e.acquiredAt});
  assert.equal(rpc.calls.length,31);assert.equal(row(captured,'included.upgrades').error,'RPC_READ_FAILED');
  assert.equal(JSON.stringify(captured).includes('private-provider-error'),false);assert.equal((await reconcileExecution(captured,p,d)).effects,null);
  const limited=reader(e),bounded=await collectOutcomeEvidence(limited,e.transactionHash,d,{environment:'PUBLIC_TESTNET',acquiredAt:e.acquiredAt,maxRequests:30});
  assert.equal(limited.calls.length,30);assert.equal((await reconcileExecution(bounded,p,d)).effects,null);
});

test('Collector projects provider metadata away from retained parent header and upgrade logs',async()=>{
  const {e,d}=fixture(),rpc=reader(e,(method,params,result)=>method==='eth_getBlockByNumber'&&params[0]==='0x7f'?{...result,privateDiagnostic:'secret-like-provider-note'}:undefined);
  const captured=await collectOutcomeEvidence(rpc,e.transactionHash,d,{environment:'PUBLIC_TESTNET',acquiredAt:e.acquiredAt});
  assert.equal(JSON.stringify(captured).includes('privateDiagnostic'),false);
});

function preflightFixture(fee=500){
  const {e,d}=fixture(fee);
  const operation={intent:{chainId:11155111,account:sender,tokenIn:d.tokenIn,amountInRaw:'500',createdAt:1999999990},policy:{quoteMaxAgeSeconds:60}};
  const values={'token.allowance':'0x'+uint(500),'permit2.allowance':'0x'+uint(500)+uint(2000000100)+uint(0),'token.balance':'0x'+uint(500),
    'token.proxy.slot':ar(SEPOLIA_USDC_IMPLEMENTATION),'token.proxy.implementation':ar(SEPOLIA_USDC_IMPLEMENTATION),'token.proxy.admin':ar(recipient),
    'token.paused':'0x'+uint(0),'token.blacklist.account':'0x'+uint(0),'token.blacklist.permit2':'0x'+uint(0),'token.blacklist.pool':'0x'+uint(0),
    'tokenIn.decimals':'0x'+uint(6),'tokenOut.decimals':'0x'+uint(18)};
  const state={schemaVersion:'aftercheck.preflight-state.v2',profileRevision:d.profileRevision,chainId:11155111,acquiredAt:e.acquiredAt,
    block:{hash:e.block.hash,number:e.block.number,parentHash:e.block.parentHash,timestamp:e.block.timestamp},canonicalBlockHash:e.block.hash,errors:[],
    state:preflightStateRequests(operation,d).map(r=>({key:r.key,method:r.method,params:[r.prefix,...(r.extraParams??[]),{blockHash:e.block.hash,requireCanonical:true}],result:r.key==='sender.code'?'0x':r.key.endsWith('.code')?code:values[r.key]}))};
  return{d,operation,state};
}
async function assessPreflight(change=()=>{}){
  const {d,operation,state}=preflightFixture();change(state,d,operation);
  return assessPreflightState(await sealPreflightState(state),operation,d,state.acquiredAt,2000000100n);
}
test('Public preflight v2 inspects immediate caller eligibility, proxy admin and both authenticated runtimes',async()=>{
  const r=await assessPreflight();assert.equal(r.conflict,false);assert.equal(r.checks.every(c=>c.result==='PASS'),true);
  for(const key of ['token.paused','token.blacklist.account','token.blacklist.permit2','token.blacklist.pool']){
    const r=await assessPreflight(s=>{s.state.find(r=>r.key===key).result='0x'+uint(1);});assert.equal(r.checks.find(c=>c.id===key).result,'VIOLATION');
  }
  const admin=await assessPreflight((s,d)=>{s.state.find(r=>r.key==='token.proxy.admin').result=ar(d.permit2);});assert.equal(admin.checks.find(c=>c.id==='tokenProxyCaller').result,'VIOLATION');
});

test('Public preflight missing proxy inputs, malformed booleans, runtime or implementation drift cannot PASS',async()=>{
  for(const key of ['token.proxy.slot','token.proxy.implementation','token.implementation.code','token.signatureChecker.code','token.paused','token.blacklist.permit2','token.proxy.admin']){
    const r=await assessPreflight(s=>{const row=s.state.find(r=>r.key===key);delete row.result;row.error='PREFLIGHT_READ_UNAVAILABLE';});assert.ok(r.checks.some(c=>c.result==='UNKNOWN'),key);
  }
  for(const [key,value]of [['token.paused','0x'+uint(2)],['token.proxy.slot',ar(sender)],['token.implementation.code','0x6000'],['token.signatureChecker.code','0x6000']]){
    const r=await assessPreflight(s=>{s.state.find(r=>r.key===key).result=value;});assert.equal(r.conflict,true,key);assert.equal(r.checks[0].result,'UNKNOWN',key);
  }
});

test('Public preflight collector uses25 requests with exact EIP1898 storage selector and no fallback',async()=>{
  const {d,operation,state}=preflightFixture(),calls=[];
  const rpc={async call(method,params){calls.push({method,params});if(method==='eth_chainId')return'0xaa36a7';if(method==='eth_getBlockByNumber')return state.block;
    const row=state.state.find(r=>r.method===method&&canonicalJson(r.params)===canonicalJson(params));assert.ok(row,`${method} ${JSON.stringify(params)}`);return row.result;}};
  const captured=await collectPreflightState(rpc,operation,d,()=>state.acquiredAt);assert.equal(calls.length,25);assert.equal(captured.state.length,21);
  assert.equal(captured.schemaVersion,'aftercheck.preflight-state.v2');assert.equal((await parsePreflightState(captured)).digest,captured.digest);
  assert.deepEqual(calls.find(r=>r.method==='eth_getStorageAt').params,[SEPOLIA_USDC,USDC_PROXY_IMPLEMENTATION_SLOT,{blockHash:state.block.hash,requireCanonical:true}]);
});

test('Public token precision requires current canonical ABI decimal observations independent of runtime pins',async()=>{
  const normal=await assessPreflight();assert.equal(normal.checks.find(c=>c.id==='tokenDecimals').result,'PASS');
  for(const key of ['tokenIn.decimals','tokenOut.decimals']){
    const missing=await assessPreflight(s=>{const r=s.state.find(r=>r.key===key);delete r.result;r.error='PREFLIGHT_READ_UNAVAILABLE';});assert.equal(missing.checks.find(c=>c.id==='tokenDecimals').result,'UNKNOWN');
    const drift=await assessPreflight(s=>{s.state.find(r=>r.key===key).result='0x'+uint(9);});assert.equal(drift.checks.find(c=>c.id==='tokenDecimals').result,'VIOLATION');
    for(const result of ['0x06','0x'+uint(256)]){
      const malformed=await assessPreflight(s=>{s.state.find(r=>r.key===key).result=result;});assert.equal(malformed.conflict,true);
    }
  }
});

test('A v1 preflight snapshot cannot import v2 storage observations or change its interpretation',async()=>{
  const {state}=preflightFixture();state.schemaVersion='aftercheck.preflight-state.v1';await assert.rejects(parsePreflightState(await sealPreflightState(state)));
  const r=await assessPreflight(s=>{s.state.find(r=>r.key==='token.proxy.slot').params[2]='latest';});assert.equal(r.conflict,true);
  const casing=await assessPreflight(s=>{const p=s.state.find(r=>r.key==='token.proxy.slot').params[2];p.requirecanonical=p.requireCanonical;delete p.requireCanonical;});assert.equal(casing.conflict,true);
});

test('Separate fee-100 revision retains old entry digest and scopes complete synthetic preflight and collection',async()=>{
 const registered=qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2',PUBLIC_OUTCOME_PROFILE_REVISION_100);
 assert.equal(registered.pool,'0xfeed501c2b21d315f04946f85fc6416b640240b5');assert.equal(registered.fee,100);assert.equal(registered.runtimeHashes.pool,'0x2c67ad87d2d58a4544fd8e65ab80b0edc4ac86beb4507c9af7c730297e5fd671');
 const {e,d,p}=fixture(100),rpc=reader(e);
 const evidence=await collectOutcomeEvidence(rpc,e.transactionHash,d,{environment:'PUBLIC_TESTNET',acquiredAt:e.acquiredAt});
 assert.equal(rpc.calls.length,31);assert.equal(evidence.profileRevision,PUBLIC_OUTCOME_PROFILE_REVISION_100);
 const result=await reconcileExecution(evidence,p,d);
 assert.equal(result.coverage,'COMPLETE');assert.equal(result.effects.fee,100);assert.equal(result.effects.amountInRaw,'500');assert.equal(result.effects.amountOutRaw,'350');
 assert.equal((await reconcileExecution(evidence,p,publicDeployment())).effects,null);
 const {operation,state}=preflightFixture(100),calls=[];
 const current=await collectPreflightState({async call(method,params){calls.push({method,params});if(method==='eth_chainId')return'0xaa36a7';if(method==='eth_getBlockByNumber')return state.block;
 const row=state.state.find(r=>r.method===method&&canonicalJson(r.params)===canonicalJson(params));assert.ok(row);return row.result;}},operation,d,()=>state.acquiredAt);
 assert.equal(calls.length,25);assert.equal(current.profileRevision,PUBLIC_OUTCOME_PROFILE_REVISION_100);
 const good=await assessPreflightState(current,operation,d,state.acquiredAt,2000000100n);
 assert.equal(good.conflict,false);assert.ok(good.checks.every(c=>c.result==='PASS'));
 assert.ok(calls.some(r=>r.method==='eth_getCode'&&r.params[0]===registered.pool));
 assert.ok(calls.some(r=>r.method==='eth_call'&&r.params[0].data==='0xfe575a87'+registered.pool.slice(2).padStart(64,'0')));
 assert.equal((await assessPreflightState(current,operation,publicDeployment(),state.acquiredAt,2000000100n)).conflict,true);
});
