import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createIntent} from '../src/outcome-contracts.ts';
import {getQuote,createTradingClient} from '../src/outcome-agent.ts';
import {evaluateRecord} from '../src/outcome-package.ts';
import {SEPOLIA_OUTCOME_ROUTER} from '../src/outcome-router.ts';

const sample=JSON.parse(await readFile(new URL('../examples/outcomes/accepted/outcome-record.json',import.meta.url),'utf8'));
async function operation(){const {policyId,policyDigest,...proposal}=sample.operation.intent,t=Math.floor(Date.now()/1000);return createIntent({...sample.operation.policy,chainId:11155111,router:SEPOLIA_OUTCOME_ROUTER,createdAt:t,expiresAt:t+3600},{...proposal,chainId:11155111,createdAt:t,expiresAt:t+3600});}
function officialShape(op,withTransaction=true){
  const i=op.intent,local=JSON.parse(sample.quote.responseText);
  return {requestId:'synthetic-contract-fixture',routing:'CLASSIC',permitData:null,quote:{tradeType:'EXACT_INPUT',chainId:11155111,swapper:i.account,input:{token:i.tokenIn,amount:i.amountInRaw},output:{token:i.tokenOut,amount:local.amountOutRaw,recipient:i.recipient},route:[[{type:'v3-pool',address:local.pool,tokenIn:{address:i.tokenIn,chainId:11155111,decimals:'18'},tokenOut:{address:i.tokenOut,chainId:11155111,decimals:'18'},fee:'3000',amountIn:i.amountInRaw,amountOut:local.amountOutRaw}]],priceImpact:0.12,slippage:0.5,aggregatedOutputs:[{token:i.tokenOut,amount:local.amountOutRaw,recipient:i.recipient,bps:10000}]},...(withTransaction?{swapTransaction:{...sample.prepared.transaction,chainId:11155111,to:SEPOLIA_OUTCOME_ROUTER}}:{})};
}
const response=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
test('developer acquisition connects strict official-shaped quote, approval inspection and exact preparation without self-qualifying Sepolia',async()=>{
  const op=await operation(),paths=[];const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url)=>{const path=new URL(url).pathname.split('/').at(-1);paths.push(path);return response(path==='quote'?officialShape(op):{requestId:'fixture',approval:null,cancel:null});}});
  const acquired=await getQuote(op,client,{now:()=>Math.floor(Date.now()/1000)});
  assert.deepEqual(paths,['quote','check_approval']);assert.equal(acquired.attempts.length,2);assert.ok(acquired.record.prepared);assert.ok(acquired.record.quote.approval);
  assert.equal(acquired.record.prepared.transaction.to,SEPOLIA_OUTCOME_ROUTER);
  const assessment=await evaluateRecord(acquired.record);assert.notEqual(assessment.preflight.decision,'ALLOW_ADVISORY');assert.equal(assessment.outcome.verdict,'UNKNOWN');
});
test('missing embedded transaction uses bounded read-only swap construction and retains exact source bodies',async()=>{
  const op=await operation();let calls=0;const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url)=>{calls++;const path=new URL(url).pathname.split('/').at(-1);return response(path==='quote'?officialShape(op,false):path==='swap'?{requestId:'fixture',swap:{...sample.prepared.transaction,chainId:11155111,to:SEPOLIA_OUTCOME_ROUTER}}:{requestId:'fixture',approval:null,cancel:null});}});
  const acquired=await getQuote(op,client);assert.equal(calls,3);assert.equal(acquired.record.prepared.acquisition.endpoint,'/swap');assert.equal(acquired.record.prepared.quoteDigest,acquired.record.quote.digest);
});
test('live-observed API byte-form 0x00 value normalizes exactly while raw source bytes remain retained',async()=>{
  const op=await operation(),body=officialShape(op);body.swapTransaction.value='0x00';
  const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url)=>response(new URL(url).pathname.endsWith('/quote')?body:{requestId:'fixture',approval:null,cancel:null})});
  const acquired=await getQuote(op,client);
  assert.ok(acquired.record.prepared);
  assert.equal(acquired.record.prepared.transaction.value,'0');
  assert.equal(JSON.parse(acquired.record.quote.responseText).swapTransaction.value,'0x00');
  assert.notEqual((await evaluateRecord(acquired.record)).preflight.decision,'ALLOW_ADVISORY');
});
test('an unresolved permit prerequisite never fabricates a prepared transaction or asks a signer',async()=>{
  const op=await operation();let calls=0;const body=officialShape(op,false);body.permitData={domain:{name:'Permit2'},types:{},values:{}};
  const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url)=>{calls++;return response(new URL(url).pathname.endsWith('/quote')?body:{requestId:'fixture',approval:null,cancel:null});}});
  const acquired=await getQuote(op,client);assert.equal(calls,2);assert.equal(acquired.record.prepared,null);assert.equal((await evaluateRecord(acquired.record)).outcome.verdict,'UNKNOWN');
});
test('unsigned inspection retains genuine construction semantics and cannot become advisory authorization',async()=>{
  const op=await operation(),requests=[],body=officialShape(op,false);
  body.permitTransaction={to:'0x000000000022d473030f116ddee9f6b43ac78ba3',data:'0x1234',value:'0x0',chainId:11155111};
  const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url,init)=>{
    const path=new URL(url).pathname.split('/').at(-1),request=JSON.parse(init.body);requests.push({path,request});
    return response(path==='quote'?body:path==='swap'?{requestId:'fixture',swap:{...sample.prepared.transaction,chainId:11155111,to:SEPOLIA_OUTCOME_ROUTER}}:{requestId:'fixture',approval:null,cancel:null});
  }});
  const acquired=await getQuote(op,client,{preparationMode:'UNSIGNED_INSPECTION'});
  assert.deepEqual(requests.map(r=>r.path),['quote','check_approval','swap']);
  assert.equal(requests[0].request.generatePermitAsTransaction,true);
  assert.equal(requests[2].request.simulateTransaction,false);
  assert.equal('safetyMode' in requests[2].request,false);
  assert.deepEqual(requests[2].request.quote,body.quote);
  assert.equal(acquired.record.prepared.transaction.data,sample.prepared.transaction.data);
  const assessment=await evaluateRecord(acquired.record);
  assert.notEqual(assessment.preflight.decision,'ALLOW_ADVISORY');
  assert.ok(assessment.preflight.checks.some(c=>c.id==='preparationSimulation'&&c.result==='UNKNOWN'));
});
test('acquisition refuses to erase an earlier execution association before any request',async()=>{
  let requests=0;const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async()=>{requests++;throw Error('UNEXPECTED');}});
  await assert.rejects(getQuote(sample.operation,client,{previousRecord:sample,previousQuote:sample.quote}),/OUTCOME_ATTEMPT_FROZEN_REFRESH_FORBIDDEN/);
  assert.equal(requests,0);
});
test('actual CLI replays all four portable records in a network-disabled separate process',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-outcome-cli-'));
  try{
    for(const[name,exit]of [['accepted',0],['policy-violation',2],['execution-mismatch',3],['reserve-unknown',3]]){
      const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs','bin/outcome.mjs','replay',`examples/outcomes/${name}/outcome-package.json`,join(dir,name)],{encoding:'utf8'});
      assert.equal(result.status,exit,result.stdout+result.stderr);
      const actual=JSON.parse(await readFile(join(dir,name,'outcome.json'),'utf8')),expected=JSON.parse(await readFile(`examples/outcomes/${name}/outcome.json`,'utf8'));assert.deepEqual(actual,expected);
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('reference agent saves an incomplete operation and refuses when no acquisition credential exists',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-reference-')),env={...process.env};
  delete env.AFTERCHECK_UNISWAP_API_KEY;delete env.AFTERCHECK_RPC_URL;
  try{
    const op=await operation(),{policyId,policyDigest,...proposal}=op.intent;
    await writeFile(join(dir,'policy.json'),JSON.stringify(op.policy));await writeFile(join(dir,'proposal.json'),JSON.stringify(proposal));
    const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs','scripts/reference-outcome-agent.mjs',join(dir,'policy.json'),join(dir,'proposal.json'),join(dir,'saved')],{encoding:'utf8',env});
    assert.equal(result.status,3,result.stdout+result.stderr);assert.match(result.stdout,/REFUSE_TO_PROCEED/);
    const record=JSON.parse(await readFile(join(dir,'saved','outcome-record.json'),'utf8')),ledger=JSON.parse(await readFile(join(dir,'saved','acquisition-log.json'),'utf8'));
    assert.equal(record.operation.intent.decisionOrigin,'deterministic_simulator');assert.equal(record.quote,null);assert.deepEqual(ledger,{tradingAttempts:[],errors:['AFTERCHECK_UNISWAP_API_KEY_REQUIRED']});
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('reference external-observation mode never retains an old PASS when collection is unavailable',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-reference-observe-')),env={...process.env};
  delete env.AFTERCHECK_UNISWAP_API_KEY;delete env.AFTERCHECK_RPC_URL;
  try{
    const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs','scripts/reference-outcome-agent.mjs','--observe','examples/outcomes/accepted/outcome-record.json',sample.registrations.at(-1).transactionHash,dir],{encoding:'utf8',env});
    assert.equal(result.status,3,result.stdout+result.stderr);
    const record=JSON.parse(await readFile(join(dir,'outcome-record.json'),'utf8')),outcome=JSON.parse(await readFile(join(dir,'outcome.json'),'utf8'));
    assert.equal(record.executionEvidence,null);assert.equal(outcome.verdict,'UNKNOWN');assert.equal(record.registrations.length,1);
  }finally{await rm(dir,{recursive:true,force:true});}
});
