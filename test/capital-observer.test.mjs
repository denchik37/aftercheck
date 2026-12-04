import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLocalCapitalObservation, collectLocalCapitalObservation} from '../src/capital-observer.ts';
import {loadRecord} from './helpers/outcome-record-fixture.mjs';

const retained=await loadRecord(),policy=retained.operation.policy,T=retained.evaluatedAt;
const hash=n=>'0x'+n.toString(16).padStart(64,'0'),word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0');
const environment={schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,genesisHash:hash(1),instanceId:'synthetic-observer-tests',forkOrigin:null};
const expectation={environment,account:policy.account,inputAsset:policy.tokenIn,sourceClass:'SYNTHETIC'};
function fixture(){
  const block={number:'0x2',hash:hash(3),parentHash:hash(2),timestamp:'0x'+T.toString(16),transactions:[hash(80)]};
  const context={blockHash:block.hash,requireCanonical:true};
  return {schemaVersion:'aftercheck.capital-balance-observation.v1',sourceClass:'SYNTHETIC',environment,account:policy.account,inputAsset:policy.tokenIn,
    provider:'SYNTHETIC_TEST_INPUT',observedAt:T,calls:[
      {key:'chain',method:'eth_chainId',params:[],result:'0x7a69'},
      {key:'genesis',method:'eth_getBlockByNumber',params:['0x0',false],result:{number:'0x0',hash:hash(1),parentHash:hash(0),timestamp:'0x1',transactions:[]}},
      {key:'block',method:'eth_getBlockByNumber',params:['latest',false],result:block},
      {key:'canonical',method:'eth_getBlockByNumber',params:['0x2',false],result:structuredClone(block)},
      {key:'token.code',method:'eth_getCode',params:[policy.tokenIn,context],result:retained.preflightState.state.find(r=>r.key==='tokenIn.code').result},
      {key:'token.balance',method:'eth_call',params:[{to:policy.tokenIn,data:'0x70a08231'+policy.account.slice(2).padStart(64,'0')},context],result:word(100n*10n**18n)},
      {key:'token.decimals',method:'eth_call',params:[{to:policy.tokenIn,data:'0x313ce567'},context],result:word(18)},
      {key:'ancestor.0',method:'eth_getBlockByHash',params:[hash(2),false],result:{number:'0x1',hash:hash(2),parentHash:hash(1),timestamp:'0x2',transactions:[]}}
    ]};
}
test('capital observer reconstructs exact balance, reviewed precision and actual ancestry from explicitly synthetic RPC rows',async()=>{
  const facts=await validateLocalCapitalObservation(fixture(),expectation);
  assert.equal(facts.balanceRaw,'100000000000000000000');assert.equal(facts.tokenDecimals,18);
  assert.equal(facts.block.number,'2');assert.equal(facts.headers[1].hash,hash(2));assert.equal(facts.sourceClass,'SYNTHETIC');
});
test('capital observer rejects numeric overflow, arbitrary runtime, decimals, changed account and missing exact hash context',async()=>{
  for(const [key,alter]of[
    ['token.balance',row=>row.result='0x'+'1'.repeat(65)],['token.code',row=>row.result='0x6000'],
    ['token.decimals',row=>row.result=word(6)],['token.balance',row=>row.params[0].data='0x70a08231'+hash(99).slice(2)],
    ['token.balance',row=>row.params[1]={blockNumber:'0x2'}],['token.code',row=>row.params[1]={blockHash:hash(3),requireCanonical:false}]
  ]){const o=fixture();alter(o.calls.find(r=>r.key===key));await assert.rejects(validateLocalCapitalObservation(o,expectation));}
});
test('capital observer rejects genesis, canonical, parent number/hash, duplicate transaction and duplicated or surplus RPC records',async()=>{
  const cases=[o=>o.calls.find(r=>r.key==='genesis').result.hash=hash(100),
    o=>o.calls.find(r=>r.key==='canonical').result.hash=hash(100),o=>o.calls.find(r=>r.key==='ancestor.0').result.number='0x0',
    o=>o.calls.find(r=>r.key==='ancestor.0').result.hash=hash(100),o=>o.calls.find(r=>r.key==='block').result.transactions.push(hash(80)),
    o=>o.calls.push(structuredClone(o.calls[0])),o=>o.calls.push({key:'surplus',method:'eth_call',params:[],result:'0x'})];
  for(const alter of cases){const o=fixture();alter(o);await assert.rejects(validateLocalCapitalObservation(o,expectation));}
});
test('synthetic observations cannot acquire real local namespace or public-chain classification',async()=>{
  await assert.rejects(validateLocalCapitalObservation(fixture(),{...expectation,sourceClass:'LOCAL_EVM'}),/SYNTHETIC_NAMESPACE/);
  await assert.rejects(validateLocalCapitalObservation(fixture(),{...expectation,environment:{...environment,instanceId:'ordinary-instance'}}),/SYNTHETIC_NAMESPACE/);
  await assert.rejects(validateLocalCapitalObservation(fixture(),{...expectation,environment:{...environment,kind:'PUBLIC_TESTNET',instanceId:null}}),/LOCAL_ENVIRONMENT_REQUIRED/);
});
test('local collector fails on retained row conflicts rather than repairing identity or using numeric latest state',async()=>{
  const capture=fixture(),localEnvironment={...environment,instanceId:'local-observer-adapter-unit'};
  const rows=new Map(capture.calls.map(r=>[JSON.stringify([r.method,r.params]),r.result]));
  const calls=[];
  const observation=await collectLocalCapitalObservation({call:async(method,params)=>{calls.push({method,params});const value=rows.get(JSON.stringify([method,params]));assert(value!==undefined);return value;}},
    {environment:localEnvironment,account:policy.account,inputAsset:policy.tokenIn,ancestorBlock:{number:'1',hash:hash(2)}},()=>T);
  // This is a fake transport unit case, not an actual observation acceptance claim.
  assert.equal(observation.sourceClass,'LOCAL_EVM');assert.equal(calls.filter(r=>r.method==='eth_call').length,2);
  assert(calls.filter(r=>r.method==='eth_call').every(r=>r.params[1].requireCanonical===true));
  await assert.rejects(collectLocalCapitalObservation({call:async(method,params)=>rows.get(JSON.stringify([method,params]))},
    {environment:localEnvironment,account:policy.account,inputAsset:policy.tokenIn,ancestorBlock:{number:'1',hash:hash(500)}},()=>T),/ANCHOR_CONFLICT/);
});
