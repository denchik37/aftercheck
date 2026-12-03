#!/usr/bin/env node
/** Explicit, one-shot public-testnet acquisition. Never signs or sends transactions. */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {parseJson,canonicalJson} from '../src/json-codec.ts';
import {createIntent} from '../src/outcome-contracts.ts';
import {getQuote,createTradingClient} from '../src/outcome-agent.ts';
import {inspectQuote,rejectSensitiveEvidence} from '../src/outcome-quote.ts';
import {outcomePackageFiles,evaluateRecord} from '../src/outcome-package.ts';
import {RpcClient} from '../src/rpc.ts';
import {RequestBudget} from '../src/outcome-request-budget.ts';
import {SEPOLIA_CANDIDATE} from '../src/outcome-deployments.ts';
import {decodeOutcomeRouter} from '../src/outcome-router.ts';

const output=resolve(process.argv[2]??'output/live-qualification');
const plan=parseJson(await readFile('.github/qualification/active.json','utf8'));
const source=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
const endpoint='https://ethereum-sepolia-rpc.publicnode.com';
if(plan.schemaVersion!=='aftercheck.live-qualification-plan.v1'||process.env.GITHUB_REF_NAME!==plan.branch||process.env.GITHUB_RUN_ATTEMPT!=='1'||process.env.AFTERCHECK_RPC_URL!==endpoint)throw new Error('QUALIFICATION_RUN_NOT_AUTHORIZED');
const key=process.env.AFTERCHECK_UNISWAP_API_KEY;
if(!key)throw new Error('QUALIFICATION_KEY_UNAVAILABLE');
await mkdir(output,{recursive:true});
const budget=new RequestBudget(join(output,'request-ledger.json'),plan.grant);
const now=()=>Math.floor(Date.now()/1000),started=now();
const errors=[];
const safeCode=e=>e instanceof Error&&/^[A-Z][A-Z_0-9]{0,80}$/.test(e.message)?e.message:'QUALIFICATION_UNAVAILABLE';
// Review the actual text before any publication. Credentials and reusable signatures
// are refused, not masked. Input identities are deliberately public feasibility data.
async function save(name,value){
  rejectSensitiveEvidence(value);
  const text=canonicalJson(value)+'\n';
  if(text.includes(key)||text.includes(encodeURIComponent(key))||/https?:\/\/[^"\s]+[?@]/.test(text))throw new Error('QUALIFICATION_PUBLICATION_REJECTED');
  await writeFile(join(output,name),text,{mode:0o600});
}
const policy={schemaVersion:'aftercheck.outcome-policy.v1',policyId:'sepolia-feasibility-'+plan.phase,revision:1,provenance:'RECORDED_PROSPECTIVELY_LOCAL',chainId:11155111,account:plan.account,recipient:plan.account,tokenIn:plan.tokenIn,tokenOut:plan.tokenOut,maxInputRaw:plan.amountInRaw,minOutputRaw:plan.illustrativeMinOutputRaw,profileId:'uniswap-universal-router-2.1.2-v3-single-exact-in',router:SEPOLIA_CANDIDATE.router,quoteMaxAgeSeconds:60,createdAt:started,expiresAt:started+1800,approvalRequirement:'EXISTING_PERMIT2_ALLOWANCE'};
const proposal={schemaVersion:'aftercheck.agent-intent.v1',operationId:'sepolia-feasibility-'+plan.phase,revision:1,agentId:'aftercheck-qualification',decisionOrigin:'human_mediated',chainId:11155111,account:plan.account,recipient:plan.account,tokenIn:plan.tokenIn,tokenOut:plan.tokenOut,amountInRaw:plan.amountInRaw,createdAt:started,expiresAt:started+1800,purpose:'Read-only feasibility with a public documentation address; illustrative policy, no owner wallet or authority to execute.'};
const operation=await createIntent(policy,proposal);
await save('operation-before-acquisition.json',operation);
const client=createTradingClient({apiKey:key,maxRequests:plan.grant.allocated.TRADING_API,timeoutMs:15000,fetchImpl:budget.fetch('TRADING_API')});
const rpc=new RpcClient(endpoint,{fetchImpl:budget.fetch('PUBLIC_RPC'),timeoutMs:12000,totalTimeoutMs:120000});
let record={operation,quote:null,prepared:null,preflightState:null,evaluatedAt:now(),registrations:[],executionEvidence:null};
try{const result=await getQuote(operation,client,{preparationMode:plan.preparationMode??'SIMULATED',...(plan.rpcScope==='PREFLIGHT_V2'?{rpc}:{})});record=result.record;errors.push(...result.errors);}catch(e){errors.push(safeCode(e));}
await save('outcome-record.json',record);
const files=await outcomePackageFiles(record);
for(const [name,text]of Object.entries(files)){
  if(name.endsWith('.json'))await save(name,parseJson(text));
  else{if(text.includes(key))throw new Error('QUALIFICATION_PUBLICATION_REJECTED');await writeFile(join(output,name),text,{mode:0o600});}
}
await save('api-attempts.json',{attempts:client.attempts,errors});
const quote=record.quote?inspectQuote(record.quote):null;
// Discovery can use the retained earlier public pool candidate even when the API
// route is unavailable; this is labeled separately and never qualifies a route.
const pool=quote?.pool??plan.fallbackPool,fee=quote?.fee??plan.fallbackFee;
const observations=[];
async function observe(key,method,params){
  const observation={key,method,params};
  try{observation.result=await rpc.call(method,params);}catch(e){observation.error=safeCode(e);}
  observations.push(observation);await save('public-observations.json',{schemaVersion:'aftercheck.public-qualification-observations.v1',source,tree,chainId:11155111,provider:'Ethereum Sepolia PublicNode',purpose:'Read-only feasibility and deployment qualification, no execution evidence',poolSource:quote?.pool?'ACTUAL_API_ROUTE':'EARLIER_RETAINED_PUBLIC_CANDIDATE',pool,fee,observations});
  return observation.result;
}
if(plan.rpcScope==='PREFLIGHT_V2'){
 await save('public-observations.json',{schemaVersion:'aftercheck.public-qualification-observations.v1',source,tree,chainId:11155111,provider:'Ethereum Sepolia PublicNode',purpose:'Read-only v2 preflight, no execution evidence',preflightStateDigest:record.preflightState?.digest??null,observations});
}else{
const chain=await observe('chain.identity','eth_chainId',[]);
if(chain==='0xaa36a7'&&plan.rpcScope==='PREPARED_SIMULATION'){
 const block=await observe('block.observed','eth_getBlockByNumber',['latest',false]);
 if(block&&/^0x[0-9a-f]{64}$/i.test(block.hash)&&typeof block.number==='string'){
  const context={blockHash:block.hash,requireCanonical:true};
  if(record.prepared){const t=record.prepared.transaction;await observe('prepared.ethCall','eth_call',[{from:t.from,to:t.to,data:t.data,value:'0x0'},context]);}
  await observe('block.canonical','eth_getBlockByNumber',[block.number,false]);
  await observe('chain.after','eth_chainId',[]);
 }
}else if(chain==='0xaa36a7'&&plan.rpcScope==='ACCOUNT_PREREQUISITES'){
 const block=await observe('block.observed','eth_getBlockByNumber',['latest',false]);
 if(block&&/^0x[0-9a-f]{64}$/i.test(block.hash)&&typeof block.number==='string'){
  const context={blockHash:block.hash,requireCanonical:true},word=v=>v.replace(/^0x/,'').padStart(64,'0');
  const call=(key,to,data)=>observe(key,'eth_call',[{to,data},context]);
  await observe('sender.code','eth_getCode',[plan.account,context]);
  await observe('sender.nativeBalance','eth_getBalance',[plan.account,context]);
  await call('token.balance',plan.tokenIn,'0x70a08231'+word(plan.account));
  await call('token.allowance',plan.tokenIn,'0xdd62ed3e'+word(plan.account)+word(SEPOLIA_CANDIDATE.permit2));
  await call('permit2.allowance',SEPOLIA_CANDIDATE.permit2,'0x927da105'+word(plan.account)+word(plan.tokenIn)+word(SEPOLIA_CANDIDATE.router));
  await call('token.paused',plan.tokenIn,'0x5c975abb');
  for(const[name,who]of [['account',plan.account],['permit2',SEPOLIA_CANDIDATE.permit2],['pool',pool]])await call('token.blacklisted.'+name,plan.tokenIn,'0xfe575a87'+word(who));
  await observe('tokenImplementation.storage','eth_getStorageAt',[plan.tokenIn,'0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3',context]);
  await observe('tokenSignatureChecker.code','eth_getCode',['0x36939d5a1ca73901058f3fa2ba0b7546e7144d7a',context]);
  await call('token.proxyAdmin',plan.tokenIn,'0xf851a440');
  await observe('token.upgrades','eth_getLogs',[{address:plan.tokenIn,blockHash:block.hash,topics:['0xbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b']}]);
  if(record.prepared){const t=record.prepared.transaction;await observe('prepared.ethCall','eth_call',[{from:t.from,to:t.to,data:t.data,value:'0x0'},context]);}
  await observe('block.canonical','eth_getBlockByNumber',[block.number,false]);
  await observe('chain.after','eth_chainId',[]);
 }
}else if(chain==='0xaa36a7'){
 const block=await observe('block.observed','eth_getBlockByNumber',['latest',false]);
 if(block&&/^0x[0-9a-f]{64}$/i.test(block.hash)&&typeof block.number==='string'){
  const context={blockHash:block.hash,requireCanonical:true};
  const code=(key,address)=>observe(key,'eth_getCode',[address,context]);
  const call=(key,to,data)=>observe(key,'eth_call',[{to,data},context]);
  const word=v=>v.replace(/^0x/,'').padStart(64,'0');
  await observe('block.finalized','eth_getBlockByNumber',['finalized',false]);
  await observe('block.genesis','eth_getBlockByNumber',['0x0',false]);
  await code('router.code',SEPOLIA_CANDIDATE.router);
  await code('factory.code',SEPOLIA_CANDIDATE.factory);
  await code('permit2.code',SEPOLIA_CANDIDATE.permit2);
  await code('tokenIn.code',plan.tokenIn);await code('tokenOut.code',plan.tokenOut);await code('pool.code',pool);
  const implementation='0xda317c1d3e835dd5f1be459006471acaa1289068';
  await code('tokenImplementation.code',implementation);
  await observe('tokenImplementation.storage','eth_getStorageAt',[plan.tokenIn,'0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3',context]);
  await call('tokenImplementation.address',plan.tokenIn,'0x5c60da1b');
  await call('factory.pool',SEPOLIA_CANDIDATE.factory,'0x1698ee82'+word(plan.tokenIn)+word(plan.tokenOut)+word(fee.toString(16)));
  for(const [name,selector]of Object.entries({factory:'0xc45a0155',token0:'0x0dfe1681',token1:'0xd21220a7',fee:'0xddca3f43',tickSpacing:'0xd0c93a7c',maxLiquidityPerTick:'0x70cf754a',liquidity:'0x1a686502',slot0:'0x3850c7bd'}))await call('pool.'+name,pool,selector);
  await call('tokenIn.decimals',plan.tokenIn,'0x313ce567');await call('tokenOut.decimals',plan.tokenOut,'0x313ce567');
  await call('token.paused',plan.tokenIn,'0x5c975abb');
  await code('sender.code',plan.account);
  await observe('block.canonical','eth_getBlockByNumber',[block.number,false]);
  await observe('chain.after','eth_chainId',[]);
 }
}else errors.push('QUALIFICATION_CHAIN_UNAVAILABLE_OR_WRONG');
}
const assessment=await evaluateRecord(record),ledger=await budget.snapshot();
const rpcAttempts=ledger.attempts.filter(a=>a.resource==='PUBLIC_RPC').length;
await save('summary.json',{schemaVersion:'aftercheck.live-qualification-summary.v1',source,tree,phase:plan.phase,startedAt:started,finishedAt:now(),feasibilityOnly:true,executionAuthority:'NONE',quoteAcquired:record.quote!==null,quoteView:quote,prepared:record.prepared!==null,preparedSemantics:record.prepared?decodeOutcomeRouter(record.prepared.transaction.data,record.prepared.transaction.from,record.preflightState?.schemaVersion==='aftercheck.preflight-state.v2'?{allowApiMetadata:true}:undefined):null,preflight:assessment.preflight,outcome:assessment.outcome,errors,apiAttempts:client.attempts,rpcAttempts,budget:{prior:plan.grant.previouslyConsumed,used:{TRADING_API:ledger.attempts.filter(a=>a.resource==='TRADING_API').length,PUBLIC_RPC:rpcAttempts},allocated:plan.grant.allocated,ceiling:plan.grant.ceiling},redactions:'No response text silently rewritten. Credential-bearing or reusable-signature fields are rejected by transport and publication gates.'});
console.log(`Qualification recorded: quote=${record.quote!==null}; preflight=${assessment.preflight.decision}; api=${client.attempts.length}; rpc=${rpcAttempts}; public execution=0.`);
