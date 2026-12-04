// Independent integration regressions with explicitly synthetic API transports.
// Every fetch below is injected or replaced by a no-network child-process stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm, symlink, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createTestnetOperation, TESTNET_OPERATION_CANDIDATE} from '../src/outcome-testnet.ts';
import {getQuote, createTradingClient} from '../src/outcome-agent.ts';
import {encodeOutcomeRouter} from '../src/outcome-router.ts';
import {evaluateRecord} from '../src/outcome-package.ts';
import {sealPreflightState} from '../src/outcome-preflight-state.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION,PUBLIC_OUTCOME_PROFILE_REVISION_100} from '../src/outcome-token-boundary.ts';
import {prepareExecution} from '../src/outcome-contracts.ts';
import {RequestBudget, requestBudgetFromEnvironment} from '../src/outcome-request-budget.ts';

const candidate=TESTNET_OPERATION_CANDIDATE;
const account='0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const quoteId='12345678-1234-1234-1234-123456789abc';
const mismatchedQuoteId='abcdefab-1234-1234-1234-123456789abc';
const suffix=id=>'756e69780000'+id.replaceAll('-','');
const jsonResponse=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
async function operation(validity=300){
  const createdAt=Math.floor(Date.now()/1000)-1;
  const prepared=await createTestnetOperation({schemaVersion:'aftercheck.testnet-parameters.v1',operationId:'synthetic-live-integration',policyId:'synthetic-owner-instruction',agentId:'synthetic-test-agent',account,recipient:account,amountInRaw:'500',maxInputRaw:'500',minOutputRaw:'300',quoteMaxAgeSeconds:60,validForSeconds:validity},createdAt);
  return {...prepared,now:createdAt+2};
}
function quoteBody(op){
  return {requestId:'synthetic-integration-quote',routing:'CLASSIC',permitData:null,quote:{quoteId,tradeType:'EXACT_INPUT',chainId:11155111,swapper:account,
    input:{token:candidate.tokenIn,amount:'500'},output:{token:candidate.tokenOut,amount:'350',recipient:account},
    route:[[{type:'v3-pool',address:candidate.pool,tokenIn:{address:candidate.tokenIn,chainId:11155111,decimals:'6'},tokenOut:{address:candidate.tokenOut,chainId:11155111,decimals:'18'},fee:'500',amountIn:'500',amountOut:'350'}]],
    aggregatedOutputs:[{token:candidate.tokenOut,amount:'350',recipient:account,bps:10000}],txFailureReasons:[]}};
}
async function acquire(options={}){
  const o=await operation(options.validity??300),calls=[],body=quoteBody(o.operation);
  if(options.routeFee!==undefined){body.quote.route[0][0].fee=String(options.routeFee);body.quote.route[0][0].address=options.routePool;}
  const client=createTradingClient({apiKey:'synthetic-integration-credential-only',fetchImpl:async(url,init)=>{
    const path=new URL(url).pathname.split('/').at(-1),request=JSON.parse(init.body);calls.push({path,request});
    if(path==='quote')return jsonResponse(body);
    if(path==='check_approval')return jsonResponse({requestId:'synthetic-approval',approval:null,cancel:null});
    assert.equal(path,'swap');
    const deadline=options.returnedDeadline==='default-30m'?o.operation.intent.createdAt+1803:options.returnedDeadline==='beyond-owner'?o.operation.intent.expiresAt+1:request.deadline+1;
    const data=encodeOutcomeRouter({tokenIn:candidate.tokenIn,tokenOut:candidate.tokenOut,recipient:account,fee:options.routeFee??500,amountInRaw:'500',amountOutMinimumRaw:'300',deadline:String(deadline),minHopPriceX36:null})+suffix(options.metadataMismatch?mismatchedQuoteId:quoteId);
    return jsonResponse({requestId:'synthetic-swap',swap:{chainId:11155111,from:account,to:candidate.router,value:'0x00',data}});
  }});
  const acquired=await getQuote(o.operation,client,{now:()=>o.now,...(options.rpc?{rpc:options.rpc}:{}),...(options.inspection?{preparationMode:'UNSIGNED_INSPECTION'}:{})});
  // This intentionally incomplete synthetic state opts into the public source
  // revision without fabricating runtime readiness. Assertions inspect the
  // independently relevant metadata, construction-mode and deadline findings.
  const state=await sealPreflightState({schemaVersion:'aftercheck.preflight-state.v2',profileRevision:PUBLIC_OUTCOME_PROFILE_REVISION,chainId:11155111,acquiredAt:o.now,
    block:{hash:'0x'+'b'.repeat(64),parentHash:'0x'+'c'.repeat(64),number:'0x100',timestamp:'0x'+o.now.toString(16)},canonicalBlockHash:'0x'+'b'.repeat(64),state:[],errors:[]});
  const record=options.rpc?acquired.record:{...acquired.record,preflightState:state};
  return {...o,acquired,record,calls,assessment:(await evaluateRecord(record)).preflight};
}

test('Public v2 preflight binds the complete API metadata to its exact retained quote ID',async()=>{
  const valid=await acquire();assert.equal(valid.assessment.checks.find(c=>c.id==='quoteMetadata')?.result,'PASS');
  assert.ok(valid.record.prepared.transaction.data.endsWith(suffix(quoteId)));
  const mismatch=await acquire({metadataMismatch:true});assert.equal(mismatch.assessment.decision,'UNKNOWN');
  assert.equal(mismatch.assessment.checks.find(c=>c.id==='quoteMetadata')?.result,'UNKNOWN');
  assert.ok(mismatch.record.prepared.transaction.data.endsWith(suffix(mismatchedQuoteId)));
  const legacy=await evaluateRecord({...valid.record,preflightState:null});
  assert.equal(legacy.preflight.decision,'UNSUPPORTED');assert.ok(legacy.preflight.checks.some(c=>c.id==='routerSemantics'));
});

test('Unsigned inspection is explicitly incomplete even when the API returns exact supported calldata',async()=>{
  const result=await acquire({inspection:true});
  assert.equal(result.calls.find(c=>c.path==='quote').request.generatePermitAsTransaction,true);
  const swap=result.calls.find(c=>c.path==='swap').request;
  assert.equal(swap.simulateTransaction,false);assert.equal('safetyMode' in swap,false);
  assert.equal(result.assessment.checks.find(c=>c.id==='quoteMetadata')?.result,'PASS');
  assert.equal(result.assessment.checks.find(c=>c.id==='preparationSimulation')?.result,'UNKNOWN');
  assert.equal(result.assessment.decision,'AWAITING_REQUIRED_INPUT');
});

test('Public preparation requires retained API action provenance in addition to a matching metadata trailer',async()=>{
  const result=await acquire(),record=result.record;
  const withoutSource=await prepareExecution(record.operation,record.quote,record.prepared.transaction,record.prepared.preparedAt);
  assert.equal(withoutSource.acquisition,undefined);
  const assessment=(await evaluateRecord({...record,prepared:withoutSource})).preflight;
  assert.equal(assessment.checks.find(c=>c.id==='quoteMetadata')?.result,'PASS');
  assert.equal(assessment.checks.find(c=>c.id==='preparationSource')?.result,'UNKNOWN');
  assert.equal(assessment.decision,'AWAITING_REQUIRED_INPUT');
});

test('Normal preparation uses simulated /swap without SAFE while retaining raw returned bytes and owner limits',async()=>{
  const result=await acquire(),swap=result.calls.find(c=>c.path==='swap').request;
  assert.deepEqual(result.calls.map(c=>c.path),['quote','check_approval','swap']);
  assert.equal(swap.simulateTransaction,true);assert.equal('safetyMode' in swap,false);assert.equal(swap.swapSource,'WALLET');
  assert.equal(swap.deadline,result.operation.intent.expiresAt-5);
  assert.equal(result.record.operation.intent.expiresAt,result.operation.intent.expiresAt);
  assert.equal(result.record.prepared.transaction.value,'0');
  assert.equal(JSON.parse(result.record.prepared.acquisition.responseText).swap.value,'0x00');
  assert.equal(result.assessment.checks.find(c=>c.id==='deadline')?.result,'PASS');
  assert.equal(result.assessment.checks.some(c=>c.id==='preparationSimulation'),false);
});

test('Deadline headroom never replaces checking the actual returned deadline against the frozen owner expiry',async()=>{
  const result=await acquire({returnedDeadline:'beyond-owner'});
  assert.equal(result.calls.find(c=>c.path==='swap').request.deadline,result.operation.intent.expiresAt-5);
  assert.equal(result.assessment.checks.find(c=>c.id==='deadline')?.result,'VIOLATION');
  assert.equal(result.assessment.decision,'DENY');
  const close=await acquire({validity:5});assert.deepEqual(close.calls.map(c=>c.path),['quote','check_approval']);
  assert.equal(close.record.prepared,null);assert.ok(close.acquired.errors.includes('OUTCOME_OPERATION_TOO_CLOSE_TO_EXPIRY'));
});

const grant=(allocated=3)=>({assignment:'synthetic-integration',grant:'child-fixture',ceiling:{TRADING_API:25,PUBLIC_RPC:150},previouslyConsumed:{TRADING_API:0,PUBLIC_RPC:0},allocated:{TRADING_API:allocated,PUBLIC_RPC:0}});
async function exists(path){try{await access(path);return true;}catch{return false;}}
async function childContext(){
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-live-integration-')),o=await operation();
  const paths={operation:join(dir,'operation.json'),policy:join(dir,'policy.json'),proposal:join(dir,'proposal.json'),grant:join(dir,'grant.json'),ledger:join(dir,'ledger.json'),preload:join(dir,'mock-fetch.mjs'),trace:join(dir,'fetches.txt')};
  await writeFile(paths.operation,JSON.stringify(o.operation));await writeFile(paths.policy,JSON.stringify(o.policy));await writeFile(paths.proposal,JSON.stringify(o.proposal));await writeFile(paths.grant,JSON.stringify(grant()));
  await writeFile(paths.preload,"import {appendFile} from 'node:fs/promises'; globalThis.fetch=async()=>{await appendFile(process.env.AFTERCHECK_TEST_TRACE,'mock-dispatch\\n');return new Response('private-upstream-body-must-not-leak',{status:401,headers:{'content-type':'application/json'}});};\n");
  const env={...process.env,AFTERCHECK_UNISWAP_API_KEY:'synthetic-child-credential-only',AFTERCHECK_REQUEST_GRANT_FILE:paths.grant,AFTERCHECK_REQUEST_LEDGER_FILE:paths.ledger,AFTERCHECK_TEST_TRACE:paths.trace};
  delete env.AFTERCHECK_RPC_URL;
  const run=(script,args,overrides={})=>spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs','--import',paths.preload,script,...args],{encoding:'utf8',env:{...env,...overrides},timeout:15000});
  return {dir,paths,env,run};
}

test('CLI refuses missing or conflicting budget sources before any fetch',async()=>{
  const c=await childContext();try{
    let result=c.run('bin/outcome.mjs',['quote',c.paths.operation,join(c.dir,'missing')],{AFTERCHECK_REQUEST_GRANT_FILE:''});
    assert.equal(result.status,1);assert.match(result.stderr,/AFTERCHECK_REQUEST_GRANT_FILE_REQUIRED/);assert.equal(await exists(c.paths.trace),false);
    await writeFile(c.paths.grant,JSON.stringify({...grant(),allocated:{TRADING_API:26,PUBLIC_RPC:0}}));
    result=c.run('bin/outcome.mjs',['quote',c.paths.operation,join(c.dir,'invalid')]);
    assert.equal(result.status,1);assert.match(result.stderr,/BUDGET_INVALID_GRANT/);assert.equal(await exists(c.paths.trace),false);
  }finally{await rm(c.dir,{recursive:true,force:true});}
});

test('CLI exhausted allocation dispatches nothing and exports the unchanged durable counter with an incomplete record',async()=>{
  const c=await childContext();try{
    await writeFile(c.paths.grant,JSON.stringify(grant(0)));const out=join(c.dir,'exhausted');
    const result=c.run('bin/outcome.mjs',['quote',c.paths.operation,out]);assert.equal(result.status,3,result.stdout+result.stderr);
    assert.equal(await exists(c.paths.trace),false);
    const ledger=JSON.parse(await readFile(join(out,'acquisition-log.json'),'utf8')),record=JSON.parse(await readFile(join(out,'outcome-record.json'),'utf8'));
    assert.equal(ledger.requestBudget.attempts.length,0);assert.equal(ledger.requestBudget.grant.allocated.TRADING_API,0);
    assert.equal(record.quote,null);assert.equal(record.prepared,null);assert.ok(ledger.errors.length);
  }finally{await rm(c.dir,{recursive:true,force:true});}
});

test('CLI and reference agent count an unsuccessful source response and retain no private error body',async()=>{
  for(const reference of [false,true]){
    const c=await childContext();try{
      const out=join(c.dir,reference?'reference-failed':'cli-failed');
      const result=reference?c.run('scripts/reference-outcome-agent.mjs',[c.paths.policy,c.paths.proposal,out]):c.run('bin/outcome.mjs',['quote',c.paths.operation,out]);
      assert.equal(result.status,3,result.stdout+result.stderr);assert.equal((await readFile(c.paths.trace,'utf8')).trim(),'mock-dispatch');
      const text=await readFile(join(out,'acquisition-log.json'),'utf8'),ledger=JSON.parse(text),record=JSON.parse(await readFile(join(out,'outcome-record.json'),'utf8'));
      assert.equal(ledger.requestBudget.attempts.length,1);assert.equal(ledger.requestBudget.attempts[0].status,'RESPONDED');assert.equal(ledger.requestBudget.attempts[0].httpStatus,401);
      assert.equal(record.quote,null);assert.equal(record.prepared,null);assert.equal((text+result.stdout+result.stderr).includes('private-upstream-body'),false);
    }finally{await rm(c.dir,{recursive:true,force:true});}
  }
});

test('Budget source loader rejects symlinks and grant mutation cannot increase authorization',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-source-'));try{
    const file=join(dir,'grant.json'),link=join(dir,'grant-link.json');await writeFile(file,JSON.stringify(grant(1)));await symlink(file,link);
    await assert.rejects(requestBudgetFromEnvironment({AFTERCHECK_REQUEST_GRANT_FILE:link,AFTERCHECK_REQUEST_LEDGER_FILE:join(dir,'ledger.json')}),/BUDGET_INVALID_GRANT_FILE/);
    const original=grant(1),budget=new RequestBudget(join(dir,'ledger.json'),original);original.allocated.TRADING_API=25;
    assert.equal(budget.grant.allocated.TRADING_API,1);assert.throws(()=>{budget.grant.allocated.TRADING_API=25;});
    assert.throws(()=>{budget.grant.ceiling.TRADING_API=100;});
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('An occupied or symlinked budget staging file prevents dispatch and cannot overwrite its target',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-stage-'));try{
    const path=join(dir,'ledger.json'),outside=join(dir,'outside.txt');await writeFile(outside,'UNCHANGED');await symlink(outside,path+'.next');
    const budget=new RequestBudget(path,grant(1));let dispatched=0;
    const fetch=budget.fetch('TRADING_API',async()=>{dispatched++;return jsonResponse({});});
    await assert.rejects(fetch('https://trade-api.gateway.uniswap.org/v1/quote',{method:'POST',body:'{}'}));
    assert.equal(dispatched,0);assert.equal(await readFile(outside,'utf8'),'UNCHANGED');assert.equal(await exists(path),false);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('A returned default-duration deadline remains DENY under a shorter frozen policy',async()=>{
 const r=await acquire({validity:600,returnedDeadline:'default-30m'});
 const deadline=r.assessment.checks.find(c=>c.id==='deadline');
 assert.equal(deadline.result,'VIOLATION');assert.equal(BigInt(deadline.observed)-BigInt(deadline.required),1203n);assert.equal(r.assessment.decision,'DENY');
 assert.equal(r.calls.find(c=>c.path==='swap').request.deadline,r.operation.intent.expiresAt-5);
});
test('Live adapter selects actual fee-100 revision and never reads a fallback pool for an unsupported route',async()=>{
 const calls=[];const block={hash:'0x'+'b'.repeat(64),parentHash:'0x'+'c'.repeat(64),number:'0x100',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)};
 const rpc={async call(method,params){calls.push({method,params});if(method==='eth_chainId')return'0xaa36a7';if(method==='eth_getBlockByNumber')return block;return'0x';}};
 const r=await acquire({routeFee:100,routePool:'0xfeed501c2b21d315f04946f85fc6416b640240b5',rpc});
 assert.equal(r.record.preflightState.profileRevision,PUBLIC_OUTCOME_PROFILE_REVISION_100);
 assert.equal(calls.length,25);assert.ok(calls.some(r=>r.method==='eth_getCode'&&r.params[0]==='0xfeed501c2b21d315f04946f85fc6416b640240b5'));
 assert.ok(!calls.some(r=>r.method==='eth_getCode'&&r.params[0]===candidate.pool));
 assert.notEqual(r.assessment.decision,'ALLOW_ADVISORY');
 calls.length=0;const unsupported=await acquire({routeFee:100,routePool:'0x'+'1'.repeat(40),rpc});
 assert.equal(calls.length,0);assert.equal(unsupported.record.preflightState,null);assert.ok(unsupported.acquired.errors.includes('OUTCOME_ROUTE_PROFILE_UNQUALIFIED'));assert.notEqual(unsupported.assessment.decision,'ALLOW_ADVISORY');
});
