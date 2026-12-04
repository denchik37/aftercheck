import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RequestBudget} from '../src/outcome-request-budget.ts';
const grant={assignment:'f1-2026-12-03',grant:'phase01',ceiling:{TRADING_API:25,PUBLIC_RPC:150},previouslyConsumed:{TRADING_API:1,PUBLIC_RPC:0},allocated:{TRADING_API:2,PUBLIC_RPC:2}};
test('budget consumes failures and interrupted attempts across restarted processes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-'));try{
  let b=new RequestBudget(join(dir,'ledger.json'),grant);await b.reserve('TRADING_API','/quote');
  b=new RequestBudget(join(dir,'ledger.json'),grant);const f=b.fetch('TRADING_API',async()=>{throw new Error('secret upstream text');});
  await assert.rejects(f('https://trade-api.gateway.uniswap.org/v1/quote',{method:'POST',body:'{}'}),/QUALIFICATION_TRANSPORT_FAILED/);
  await assert.rejects(b.reserve('TRADING_API','/quote'),/REQUEST_BUDGET_EXHAUSTED/);
  const s=await b.snapshot();assert.equal(s.attempts.length,2);assert.equal(s.attempts[0].status,'RESERVED');assert.equal(s.attempts[1].status,'TRANSPORT_FAILED');assert.ok(!JSON.stringify(s).includes('secret upstream'));
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('budget rejects wrong endpoints, mutations and changed grants before dispatch',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-'));try{
  const b=new RequestBudget(join(dir,'ledger.json'),grant);let sent=0;const f=b.fetch('PUBLIC_RPC',async()=>{sent++;return new Response('{}');});
  await assert.rejects(f('https://other.invalid',{method:'POST',body:'{}'}),/ENDPOINT_NOT_ALLOWED/);
  await assert.rejects(f('https://ethereum-sepolia-rpc.publicnode.com',{method:'POST',body:'{"method":"eth_sendRawTransaction"}'}),/METHOD_NOT_ALLOWED/);
  assert.equal(sent,0);await b.reserve('PUBLIC_RPC','eth_chainId');
  await assert.rejects(new RequestBudget(join(dir,'ledger.json'),{...grant,allocated:{TRADING_API:3,PUBLIC_RPC:2}}).snapshot(),/GRANT_CONFLICT/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('concurrent clients cannot consume the final grant twice',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-'));try{
  const g={...grant,allocated:{TRADING_API:1,PUBLIC_RPC:0}},path=join(dir,'ledger.json');
  const results=await Promise.allSettled([new RequestBudget(path,g).reserve('TRADING_API','/quote'),new RequestBudget(path,g).reserve('TRADING_API','/quote')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await new RequestBudget(path,g).snapshot()).attempts.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('explicit amended RPC ceiling preserves the original grant and enforces the new ceiling',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'aftercheck-budget-amended-'));try{
  const path=join(dir,'ledger.json');
  const g={...grant,ceiling:{TRADING_API:25,PUBLIC_RPC:200},previouslyConsumed:{TRADING_API:14,PUBLIC_RPC:199},allocated:{TRADING_API:0,PUBLIC_RPC:1}};
  assert.throws(()=>new RequestBudget(path,{...g,ceiling:{TRADING_API:25,PUBLIC_RPC:201}}),/BUDGET_INVALID_GRANT/);
  assert.throws(()=>new RequestBudget(path,{...g,allocated:{TRADING_API:0,PUBLIC_RPC:2}}),/BUDGET_INVALID_GRANT/);
  assert.throws(()=>new RequestBudget(path,{...g,ceiling:{TRADING_API:26,PUBLIC_RPC:200}}),/BUDGET_INVALID_GRANT/);
  const b=new RequestBudget(path,g);await b.reserve('PUBLIC_RPC','eth_chainId');
  await assert.rejects(b.reserve('PUBLIC_RPC','eth_chainId'),/REQUEST_BUDGET_EXHAUSTED/);
  const original=new RequestBudget(join(dir,'old.json'),grant);await original.snapshot();
  await assert.rejects(new RequestBudget(join(dir,'old.json'),{...grant,ceiling:{TRADING_API:25,PUBLIC_RPC:200}}).snapshot(),/GRANT_CONFLICT/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
