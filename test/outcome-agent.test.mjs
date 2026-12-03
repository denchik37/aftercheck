import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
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
test('an unresolved permit prerequisite never fabricates a prepared transaction or asks a signer',async()=>{
  const op=await operation();let calls=0;const body=officialShape(op,false);body.permitData={domain:{name:'Permit2'},types:{},values:{}};
  const client=createTradingClient({apiKey:'fixture-only-credential',fetchImpl:async(url)=>{calls++;return response(new URL(url).pathname.endsWith('/quote')?body:{requestId:'fixture',approval:null,cancel:null});}});
  const acquired=await getQuote(op,client);assert.equal(calls,2);assert.equal(acquired.record.prepared,null);assert.equal((await evaluateRecord(acquired.record)).outcome.verdict,'UNKNOWN');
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
