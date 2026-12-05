import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {qualificationOperation,assertPublicQualificationDisclosure} from '../scripts/qualification-operation.mjs';
import {getQuote, createTradingClient} from '../src/outcome-agent.ts';

const time=1796333231;
// Synthetic owner-input shape only; these addresses imply no ownership.
const parameters={schemaVersion:'aftercheck.testnet-parameters.v1',operationId:'synthetic-owner-flow',policyId:'synthetic-policy',agentId:'synthetic-agent',account:'0x'+'11'.repeat(20),recipient:'0x'+'22'.repeat(20),amountInRaw:'1000000',maxInputRaw:'1000000',minOutputRaw:'20000000000000',quoteMaxAgeSeconds:60,validForSeconds:3600};
const plan={schemaVersion:'aftercheck.live-owner-plan.v1',disclosure:'PUBLIC_APPROVED',preparationMode:'SIMULATED',rpcScope:'PREFLIGHT_V2',ownerParameters:parameters};

test('public owner acquisition refuses missing or private disclosure before reading owner inputs',async()=>{
  for(const disclosure of [undefined,'PRIVATE_PENDING_REVIEW','PUBLIC','']){
    const privatePlan={...plan,disclosure,get ownerParameters(){throw Error('OWNER_INPUT_WAS_READ');}};
    assert.throws(()=>assertPublicQualificationDisclosure(privatePlan),/OWNER_QUALIFICATION_PUBLIC_DISCLOSURE_REQUIRED/);
    await assert.rejects(qualificationOperation(privatePlan,time),/OWNER_QUALIFICATION_PUBLIC_DISCLOSURE_REQUIRED/);
  }
});

test('owner qualification freezes the original explicit policy before the production adapter dispatches',async()=>{
  const selected=await qualificationOperation(plan,time),op=selected.operation;
  assert.equal(selected.feasibilityOnly,false);assert.equal(op.policy.createdAt,time);
  assert.equal(op.policy.minOutputRaw,parameters.minOutputRaw);assert.equal(op.policy.expiresAt,time+3600);
  assert.equal(op.intent.account,parameters.account);assert.equal(op.intent.recipient,parameters.recipient);
  assert.equal(Object.hasOwn(op.policy,'approvalRequirement'),false);
  const calls=[];
  const client=createTradingClient({apiKey:'synthetic-only',fetchImpl:async(url,init)=>{
    calls.push({body:JSON.parse(init.body),policyDigest:op.policyDigest,intentDigest:op.intentDigest});
    return new Response('{}',{status:401,headers:{'content-type':'application/json'}});
  }});
  await assert.rejects(getQuote(op,client,{now:()=>time+1,preparationMode:'SIMULATED'}));
  assert.equal(calls.length,1);assert.ok(calls[0].policyDigest&&calls[0].intentDigest);
  assert.equal(calls[0].body.swapper,parameters.account);assert.equal(calls[0].body.recipient,parameters.recipient);
  assert.equal(calls[0].body.amount,parameters.amountInRaw);assert.equal(calls[0].body.generatePermitAsTransaction,false);
  assert.equal(op.policy.minOutputRaw,parameters.minOutputRaw);
});
test('owner mode refuses inspection, missing state scope, absent financial inputs and unknown plan types',async()=>{
  for(const changed of [{...plan,preparationMode:'UNSIGNED_INSPECTION'},{...plan,rpcScope:'ACCOUNT_PREREQUISITES'}])await assert.rejects(qualificationOperation(changed,time),/OWNER_QUALIFICATION_REQUIRES_SIMULATED_PREFLIGHT/);
  const missing={...parameters};delete missing.minOutputRaw;
  await assert.rejects(qualificationOperation({...plan,ownerParameters:missing},time),/INVALID_FIELDS/);
  await assert.rejects(qualificationOperation({...plan,schemaVersion:'unreviewed-plan'},time),/QUALIFICATION_PLAN_SCHEMA/);
});
test('existing feasibility plans retain the same explicit illustrative operation and prospective labels',async()=>{
  const actualPlan=JSON.parse(await readFile(new URL('../.github/qualification/active.json',import.meta.url),'utf8'));
  const selected=await qualificationOperation(actualPlan,time);
  assert.equal(selected.feasibilityOnly,true);assert.equal(selected.operation.policy.minOutputRaw,'1');
  assert.equal(selected.operation.intent.account,actualPlan.account);
  assert.equal(selected.operation.policy.expiresAt,time+1800);
  assert.match(selected.operation.intent.purpose,/illustrative policy, no owner wallet/);
});
