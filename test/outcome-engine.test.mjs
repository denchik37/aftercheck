import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePreflight, verifyOutcome, comparePreparedTransaction} from '../src/outcome-engine.ts';
import {inspectQuote, validateQuotePrivacy, validatePreparedAcquisition} from '../src/outcome-quote.ts';
import {parseApiJson} from '../src/outcome-api-json.ts';
import {prepareExecution, recordQuote} from '../src/outcome-contracts.ts';
import {decodeOutcomeRouter, encodeOutcomeRouter} from '../src/outcome-router.ts';
import {sealPreflightState, parsePreflightState} from '../src/outcome-preflight-state.ts';
import {sealOutcomeEvidence} from '../src/outcome-reconcile.ts';
import {loadRecord, loadExpectations, rewriteRecord, reseal} from './helpers/outcome-record-fixture.mjs';

const accepted=await loadRecord('accepted'), denied=await loadRecord('policy-violation'), mismatched=await loadRecord('execution-mismatch');
const preflight=r=>evaluatePreflight(r.operation,r.quote,r.prepared,{evaluatedAt:r.evaluatedAt,state:r.preflightState});
const outcome=r=>verifyOutcome(r.operation,r.quote,r.prepared,r.registrations.at(-1)??null,r.executionEvidence);
const finding=(r,id)=>r.checks.find(c=>c.id===id);
const other='0x'+'e'.repeat(40),otherHash='0x'+'f'.repeat(64);
async function alteredCalldata(record,changes){
  const a=decodeOutcomeRouter(record.prepared.transaction.data,record.prepared.transaction.from).action;
  const tx={...record.prepared.transaction,data:encodeOutcomeRouter({tokenIn:a.tokenIn,tokenOut:a.tokenOut,recipient:a.recipientEncoded,fee:a.fee,
    amountInRaw:a.amountInRaw,amountOutMinimumRaw:a.amountOutMinimumRaw,deadline:a.deadline,minHopPriceX36:a.minHopPriceX36,...changes})};
  const response=JSON.parse(record.quote.responseText);response.transaction=tx;
  return rewriteRecord(record,{quote:{responseText:JSON.stringify(response)},preparedTransaction:tx});
}
function syntheticApiQuote(mutate=()=>{}){
  // Official API-shaped synthetic schema fixture; this is not a captured API response.
  const p=accepted.operation.policy,i=accepted.operation.intent;
  const request={type:'EXACT_INPUT',tokenInChainId:11155111,tokenOutChainId:11155111,tokenIn:p.tokenIn,tokenOut:p.tokenOut,amount:i.amountInRaw,
    swapper:p.account,recipient:p.recipient,protocols:['V3'],slippageTolerance:0.5};
  const response={routing:'CLASSIC',quote:{chainId:11155111,swapper:p.account,tradeType:'EXACT_INPUT',
    input:{token:p.tokenIn,amount:i.amountInRaw},output:{token:p.tokenOut,amount:'996999005991991025',recipient:p.recipient},
    route:[[{type:'v3-pool',address:inspectQuote(accepted.quote).pool,fee:'3000',amountIn:i.amountInRaw,amountOut:'996999005991991025',
      tokenIn:{address:p.tokenIn,chainId:11155111,buyFeeBps:'0',sellFeeBps:'0'},tokenOut:{address:p.tokenOut,chainId:11155111,buyFeeBps:'0',sellFeeBps:'0'}}]],
    aggregatedOutputs:[{token:p.tokenOut,recipient:p.recipient,amount:'996999005991991025',minAmount:'990000000000000000',bps:10000}],
    txFailureReasons:[],gasFeeUSD:'0.03'},swapTransaction:null,permitData:null};
  mutate({request,response});
  return {...accepted.quote,source:'UNISWAP_TRADING_API',requestText:JSON.stringify(request),responseText:JSON.stringify(response)};
}

test('Actual controlled accepted case has advisory ALLOW and independently expected matched outcome',async()=>{
  const before=await preflight(accepted),after=await outcome(accepted),expected=await loadExpectations('accepted');
  assert.equal(before.decision,'ALLOW_ADVISORY');assert.equal(before.executionAuthority,'NONE');
  assert.equal(after.binding,'MATCH');assert.equal(after.execution,'SUCCEEDED');assert.equal(after.verdict,'PASS');
  assert.equal(after.effects.amountInRaw,expected.actualInputBalanceReductionRaw);assert.equal(after.effects.amountOutRaw,expected.actualRecipientBalanceIncreaseRaw);
  assert.equal(after.effects.amountOutRaw,'996999005991991025');assert.equal(after.observationFinality,'LOCAL_EVM_NO_CONSENSUS_FINALITY');
});

test('Actual controlled denied experiment executed successfully but violates the original output policy',async()=>{
  const before=await preflight(denied),after=await outcome(denied),expected=await loadExpectations('policy-violation');
  assert.equal(before.decision,'DENY');assert.equal(after.execution,'SUCCEEDED');assert.equal(after.binding,'MATCH');assert.equal(after.verdict,'VIOLATION');
  assert.equal(finding(after,'minOutputRaw').result,'VIOLATION');assert.equal(after.effects.amountOutRaw,expected.actualRecipientBalanceIncreaseRaw);
  assert.ok(BigInt(after.effects.amountOutRaw)>=BigInt(after.effects.encodedMinimumRaw));assert.ok(BigInt(after.effects.amountOutRaw)<BigInt(denied.operation.policy.minOutputRaw));
});

test('Actual changed-recipient execution is not attached as the outcome of the frozen prepared action',async()=>{
  const before=await preflight(mismatched),after=await outcome(mismatched),expected=await loadExpectations('execution-mismatch');
  assert.equal(before.decision,'ALLOW_ADVISORY');assert.equal(after.binding,'MISMATCH');assert.ok(after.bindingDifferences.includes('data'));
  assert.equal(after.verdict,'UNKNOWN');assert.equal(after.actualPolicyVerdict,'VIOLATION');assert.equal(finding(after,'recipient').result,'VIOLATION');
  assert.equal(after.effects.amountOutRaw,expected.actualRecipientBalanceIncreaseRaw);assert.match(after.limitations.join(' '),/differs from the frozen prepared action/);
});

test('Actual reserve experiment retains its original requirement and reports UNKNOWN despite successful execution',async()=>{
  const record=await loadRecord('reserve-unknown'),expected=await loadExpectations('reserve-unknown');
  const before=await preflight(record),after=await outcome(record);
  assert.equal(record.operation.policy.reserveFloorRaw,'1');assert.equal(before.decision,'UNKNOWN');
  assert.equal(after.binding,'MATCH');assert.equal(after.execution,'SUCCEEDED');assert.equal(after.verdict,'UNKNOWN');
  assert.equal(after.coverage,'PARTIAL');assert.equal(finding(after,'reserveFloorRaw').result,'UNKNOWN');
  assert.equal(after.effects.amountOutRaw,expected.actualRecipientBalanceIncreaseRaw);
});

test('Quote-only and intent-only assessment cannot become prepared-action ALLOW',async()=>{
  const quoteOnly=await preflight({...accepted,prepared:null});assert.equal(quoteOnly.decision,'AWAITING_REQUIRED_INPUT');
  const intentOnly=await preflight({...accepted,prepared:null,quote:null});assert.equal(intentOnly.decision,'AWAITING_REQUIRED_INPUT');
  assert.equal(finding(quoteOnly,'preparedAction').result,'UNKNOWN');
});

test('A known owner-policy denial survives independent missing state and reserve uncertainty',async()=>{
  const r=await rewriteRecord(accepted,{policy:{maxInputRaw:'999999999999999999',reserveFloorRaw:'0'},preflightState:null});
  const before=await preflight(r);assert.equal(before.decision,'DENY');assert.equal(finding(before,'maxInputRaw').result,'VIOLATION');
  assert.equal(finding(before,'reserveFloorRaw').result,'UNKNOWN');assert.equal(finding(before,'state').result,'UNKNOWN');
  const after=await outcome(r);assert.equal(after.verdict,'VIOLATION');assert.equal(after.coverage,'PARTIAL');assert.equal(finding(after,'reserveFloorRaw').result,'UNKNOWN');
});

test('Encoded output protection is enforced even while quoted output exceeds owner minimum',async()=>{
  const r=await alteredCalldata(accepted,{amountOutMinimumRaw:'980000000000000000'}),before=await preflight(r);
  assert.equal(finding(before,'quoteOutput').result,'PASS');assert.equal(finding(before,'encodedOutputProtection').result,'VIOLATION');assert.equal(before.decision,'DENY');
});

test('A prepared minimum above quoted output cannot receive an advisory ALLOW',async()=>{
  const r=await alteredCalldata(accepted,{amountOutMinimumRaw:'1000000000000000000'}),before=await preflight(r);
  assert.notEqual(before.decision,'ALLOW_ADVISORY');assert.equal(before.decision,'DENY');
});

test('The per-hop price floor is evaluated against quoted amounts with exact integer division',async()=>{
  const view=inspectQuote(accepted.quote),price=BigInt(view.amountOutRaw)*10n**36n/BigInt(view.amountInRaw);
  const atFloor=await preflight(await alteredCalldata(accepted,{minHopPriceX36:price.toString()}));assert.equal(atFloor.decision,'ALLOW_ADVISORY');
  const above=await preflight(await alteredCalldata(accepted,{minHopPriceX36:(price+1n).toString()}));assert.equal(above.decision,'DENY');
});

test('A nonempty hop-price array cannot ignore Solidity uint256 multiplication overflow',async()=>{
  const huge=(((1n<<256n)-1n)/10n**36n+1n).toString();
  const response=JSON.parse(accepted.quote.responseText);response.amountOutRaw=huge;
  response.simulation.result='0x'+BigInt(huge).toString(16).padStart(64,'0')+response.simulation.result.slice(66);
  const adjusted=await rewriteRecord(accepted,{quote:{responseText:JSON.stringify(response)}});
  const r=await alteredCalldata(adjusted,{minHopPriceX36:'0'});
  assert.equal((await preflight(r)).decision,'DENY');
});

test('Native value, wrong sender, wrong router and wrong prepared recipient cannot pass',async()=>{
  for(const txChange of [{value:'1'},{from:other},{to:other}]){
    const r=await rewriteRecord(accepted,{preparedTransaction:{...accepted.prepared.transaction,...txChange}});
    assert.equal((await preflight(r)).decision,'DENY');
  }
  assert.equal((await preflight(await alteredCalldata(accepted,{recipient:other}))).decision,'DENY');
});

test('Unsupported router command and wrong version are distinguished from supported financial findings',async()=>{
  const data=accepted.prepared.transaction.data;
  const r=await rewriteRecord(accepted,{preparedTransaction:{...accepted.prepared.transaction,data:'0x24856bc3'+data.slice(10)}});
  const before=await preflight(r);assert.notEqual(before.decision,'ALLOW_ADVISORY');assert.equal(finding(before,'routerSemantics').result,'UNKNOWN');
  const old=structuredClone(accepted);old.prepared.routerVersion='2.1.1';await assert.rejects(()=>preflight(old));
});

test('Freshness, deadline and operation expiry use captured timestamps rather than current wall time',async()=>{
  const stale={...accepted,evaluatedAt:accepted.quote.acquiredAt+accepted.operation.policy.quoteMaxAgeSeconds+1};
  assert.equal((await preflight(stale)).decision,'DENY');
  const expired=await alteredCalldata(accepted,{deadline:String(accepted.evaluatedAt-1)});assert.equal((await preflight(expired)).decision,'DENY');
  const outlives=await alteredCalldata(accepted,{deadline:String(accepted.operation.policy.expiresAt+1)});assert.equal((await preflight(outlives)).decision,'DENY');
  const future={...accepted,evaluatedAt:accepted.operation.intent.createdAt-1};assert.equal((await preflight(future)).decision,'UNKNOWN');
});

test('Required future gas, reserve and allowance provenance remain UNKNOWN when not provable',async()=>{
  for(const constraint of [{reserveFloorRaw:'0'},{maxGasCostWei:'999999999999999999'},{approvalRequirement:'EXISTING_PERMIT2_ALLOWANCE'}]){
    const r=await rewriteRecord(accepted,{policy:constraint});assert.equal((await preflight(r)).decision,'UNKNOWN');
  }
});

test('Missing or insufficient pre-execution balances and allowances never become ALLOW',async()=>{
  assert.equal((await preflight({...accepted,preflightState:null})).decision,'UNKNOWN');
  for(const key of ['token.allowance','permit2.allowance','token.balance']){
    const s=structuredClone(accepted.preflightState),row=s.state.find(x=>x.key===key);
    row.result=key==='permit2.allowance'?'0x'+'0'.repeat(192):'0x'+'0'.repeat(64);
    const r=await preflight({...accepted,preflightState:await reseal(s)});assert.notEqual(r.decision,'ALLOW_ADVISORY');
  }
});

test('Preflight conflicting state identity, duplicate keys and runtime drift produce UNKNOWN',async()=>{
  for(const mutate of [s=>{s.state.push(structuredClone(s.state[0]));},s=>{s.state[0].params[1].blockHash=otherHash;},
    s=>{s.canonicalBlockHash=otherHash;},s=>{s.state.find(x=>x.key==='router.code').result='0x6000';},
    s=>{s.acquiredAt=accepted.evaluatedAt+1;}]){
    const s=structuredClone(accepted.preflightState);mutate(s);
    assert.equal((await preflight({...accepted,preflightState:await reseal(s)})).decision,'UNKNOWN');
  }
});

test('Outcome registration and evidence hash/chain identity must agree independently',async()=>{
  await assert.rejects(()=>outcome({...accepted,registrations:[]}));
  const bad=structuredClone(accepted);bad.registrations[0].transactionHash=otherHash;await assert.rejects(()=>outcome(bad));
  const noEvidence=await outcome({...accepted,executionEvidence:null});assert.equal(noEvidence.verdict,'UNKNOWN');assert.equal(noEvidence.execution,'PENDING');
});

test('Prospective instruction, quote and preparation dates later than inclusion produce conflict, not a PASS',async()=>{
  const bt=Number(BigInt(accepted.executionEvidence.block.timestamp)),later=bt+10;
  const whole=await rewriteRecord(accepted,{policy:{createdAt:later},intent:{createdAt:later},quoteTime:later,preparedTime:later,evaluatedAt:later,referenceTime:later});
  for(const r of [whole,await rewriteRecord(accepted,{quoteTime:later,preparedTime:later,referenceTime:later}),await rewriteRecord(accepted,{preparedTime:later,referenceTime:later})]){
    const after=await outcome(r);assert.equal(after.verdict,'UNKNOWN');assert.equal(after.actualPolicyVerdict,'UNKNOWN');assert.equal(after.coverage,'CONFLICTED');
  }
});

test('A captured execution cannot predate its own observed block time',async()=>{
  const e=structuredClone(accepted.executionEvidence);e.acquiredAt=Number(BigInt(e.block.timestamp))-1;
  const r=await outcome({...accepted,executionEvidence:await reseal(e)});assert.equal(r.verdict,'UNKNOWN');assert.equal(r.coverage,'CONFLICTED');
});

test('Actual outcome enforces shorter agent-intent expiry as well as the owner-policy expiry',async()=>{
  const bt=Number(BigInt(accepted.executionEvidence.block.timestamp));
  const r=await rewriteRecord(accepted,{policy:{createdAt:bt-10},intent:{createdAt:bt-10,expiresAt:bt-1},quoteTime:bt-10,preparedTime:bt-9,evaluatedAt:bt-9});
  const after=await outcome(r);assert.equal(after.verdict,'VIOLATION');assert.ok(after.checks.some(c=>c.result==='VIOLATION'&&/expir/i.test(c.id)));
});

test('Required quote freshness also applies at the captured execution time',async()=>{
  const bt=Number(BigInt(accepted.executionEvidence.block.timestamp)),old=bt-301;
  const r=await rewriteRecord(accepted,{policy:{createdAt:old},intent:{createdAt:old},quoteTime:old,preparedTime:old,evaluatedAt:old});
  const after=await outcome(r);assert.equal(after.verdict,'VIOLATION');assert.ok(after.checks.some(c=>c.result==='VIOLATION'&&/fresh/i.test(c.id)));
});

test('Prepared comparison binds exact action fields while leaving nonce and fee configuration outside identity',async()=>{
  const e=structuredClone(accepted.executionEvidence);e.transaction.nonce='0xffffff';e.transaction.gasPrice='0x123';
  assert.equal(comparePreparedTransaction(accepted.prepared,e).binding,'MATCH');
  for(const change of [tx=>{tx.from=other;},tx=>{tx.to=other;},tx=>{tx.value='0x1';},tx=>{tx.input+='00';},tx=>{tx.chainId='0x1';}]){
    const evidence=structuredClone(accepted.executionEvidence);change(evidence.transaction);assert.equal(comparePreparedTransaction(accepted.prepared,evidence).binding,'MISMATCH');
  }
});

test('EIP7702 transaction types do not gain support from matching financial bytes and empty sender code',async()=>{
  const e=structuredClone(accepted.executionEvidence);e.transaction.type='0x4';e.transaction.authorizationList=[];
  const r=await outcome({...accepted,executionEvidence:await reseal(e)});assert.equal(r.binding,'MATCH');assert.equal(r.support,'UNSUPPORTED');assert.equal(r.verdict,'UNKNOWN');
});

test('Engine snapshots entire operation records before awaited validation',async()=>{
  const r=structuredClone(accepted),task=preflight(r);r.operation.policy.maxInputRaw='1';r.prepared.transaction.value='1';r.preflightState.state=[];
  assert.equal((await task).decision,'ALLOW_ADVISORY');
  const o=structuredClone(accepted),finished=outcome(o);o.executionEvidence.receipt.status='0x0';o.registrations[0].transactionHash=otherHash;
  assert.equal((await finished).verdict,'PASS');
});

test('Strict API JSON permits decimal metadata but rejects duplicate, unsafe or malicious structure',()=>{
  assert.equal(parseApiJson('{"slippageTolerance":0.5}').slippageTolerance,0.5);
  for(const text of ['{"x":1,"x":2}','{"x":90071992547409935}','{"constructor":{}}','{"x":1e9999}','{"x":-0}'])assert.throws(()=>parseApiJson(text));
});

test('Official-shaped one-hop CLASSIC quote is inspected without treating schema fixtures as live observations',()=>{
  const view=inspectQuote(syntheticApiQuote());assert.equal(view.supported,true);assert.equal(view.chainId,11155111);assert.equal(view.amountOutRaw,'996999005991991025');
  assert.equal(view.transaction,null);assert.equal(view.approvalPrerequisite,false);
});

test('Split routes, multihop, non-V3, non-CLASSIC and simulation failures are rejected',()=>{
  for(const mutate of [({response})=>{response.routing='DUTCH_V2';},({response})=>{response.quote.route.push(response.quote.route[0]);},
    ({response})=>{response.quote.route[0].push(response.quote.route[0][0]);},({response})=>{response.quote.route[0][0].type='v4-pool';},
    ({response})=>{response.quote.txFailureReasons=['SIMULATION_FAILED'];},({request})=>{request.protocols=['V3','V4'];},
    ({response})=>{response.quote.tradeType='EXACT_OUTPUT';}])assert.equal(inspectQuote(syntheticApiQuote(mutate)).supported,false);
});

test('Transfer taxes, output fees, multiple recipients and request/quote identity mismatches fail closed',()=>{
  for(const mutate of [({response})=>{response.quote.route[0][0].tokenIn.sellFeeBps='1';},({response})=>{response.quote.portionBips=1;},
    ({response})=>{response.quote.aggregatedOutputs[0].fee='1';},({response})=>{response.quote.aggregatedOutputs.push(response.quote.aggregatedOutputs[0]);},
    ({response})=>{response.quote.aggregatedOutputs[0].recipient=other;},({request})=>{request.amount='1';},
    ({response})=>{response.quote.route[0][0].tokenOut.chainId=1;},({response})=>{response.quote.route[0][0].amountOut='1';}])assert.equal(inspectQuote(syntheticApiQuote(mutate)).supported,false);
});

test('Financial API amounts remain canonical decimal strings even while metadata can be floating point',()=>{
  for(const value of [1,1.5,'1.5','1e18','01','-1',(1n<<256n).toString()]){
    assert.equal(inspectQuote(syntheticApiQuote(({response})=>{response.quote.output.amount=value;})).supported,false);
  }
});

test('Reusable spending signatures and credentials are rejected from any nested quote evidence field',()=>{
  for(const field of ['signature','privateKey','apiKey','x-api-key','authorization','rpcUrl']){
    const quote=syntheticApiQuote(({response})=>{response.extra={nested:{[field]:'sensitive-value'}};});
    assert.throws(()=>validateQuotePrivacy(quote),/SENSITIVE/);assert.throws(()=>inspectQuote(quote),/SENSITIVE/);
  }
});

test('Permit prerequisite remains explicit even when a CLASSIC quote itself is supported',()=>{
  const view=inspectQuote(syntheticApiQuote(({response})=>{response.permitData={domain:{name:'Permit2'}};}));
  assert.equal(view.supported,true);assert.equal(view.approvalPrerequisite,true);
});
