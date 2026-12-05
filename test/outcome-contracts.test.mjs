import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  createIntent, parseOperation, parseOutcomePolicy, parseAgentIntent, recordQuote, parseQuoteEvidence,
  prepareExecution, parsePreparedExecution, parseExecutionTransaction, registerExecution, parseExecutionReference,
  outcomeDigest, OUTCOME_EVALUATOR
} from '../src/outcome-contracts.ts';
import {parseJson, canonicalJson} from '../src/json-codec.ts';
import {loadRecord, rewriteRecord, reseal} from './helpers/outcome-record-fixture.mjs';

const record = await loadRecord();
const policy = changes => ({...structuredClone(record.operation.policy), ...changes});
const proposal = changes => {const {policyDigest,policyId,...p}=structuredClone(record.operation.intent);return {...p,...changes};};
const quoteArgs = changes => ({revision:record.quote.revision,acquiredAt:record.quote.acquiredAt,source:record.quote.source,
  requestText:record.quote.requestText,responseText:record.quote.responseText,...changes});
const otherHash='0x'+'f'.repeat(64);

test('Outcome contracts hash original policy and intent with an independent canonical SHA256 oracle', async () => {
  const op = await createIntent(policy(), proposal());
  const digest = value => '0x'+createHash('sha256').update(canonicalJson(value)).digest('hex');
  assert.equal(op.policyDigest,digest(op.policy));assert.equal(op.intentDigest,digest(op.intent));
  assert.equal(op.intent.policyDigest,op.policyDigest);assert.equal(op.intent.policyId,op.policy.policyId);
  assert.equal((await parseOperation(op)).intentDigest,op.intentDigest);
  assert.ok(Object.isFrozen(op));assert.ok(Object.isFrozen(op.policy));assert.ok(Object.isFrozen(op.intent));
});

test('Raw values above 2^53 and uint256 maximum remain exact without numeric coercion', async () => {
  const maximum=((1n<<256n)-1n).toString();
  const op=await createIntent(policy({maxInputRaw:maximum,minOutputRaw:'90071992547409935'}),proposal({amountInRaw:'90071992547409935'}));
  assert.equal(op.policy.maxInputRaw,maximum);assert.equal(op.intent.amountInRaw,'90071992547409935');
  assert.equal(op.policy.minOutputRaw,'90071992547409935');
});

test('Policy financial fields reject negative, overflow, decimals, unsafe numbers and unknown constraints', () => {
  for(const field of ['maxInputRaw','minOutputRaw','reserveFloorRaw','maxGasCostWei'])for(const value of ['-1','01','1e3','1.5',' 1',(1n<<256n).toString(),1,1n])assert.throws(()=>parseOutcomePolicy(policy({[field]:value})));
  assert.throws(()=>parseOutcomePolicy(policy({maxInputRaw:'0'})));
  assert.throws(()=>parseOutcomePolicy(policy({hiddenRequiredConstraint:'ignored'})));
  assert.throws(()=>parseOutcomePolicy(policy({schemaVersion:'aftercheck.outcome-policy.v2'})));
  assert.throws(()=>parseOutcomePolicy(policy({profileId:'arbitrary-router'})));
});

test('Required fields, participant identities, expiry windows and bounded quote freshness validate strictly', () => {
  for(const field of Object.keys(record.operation.policy)){const p=policy();delete p[field];assert.throws(()=>parseOutcomePolicy(p));}
  for(const change of [{account:'0x123'},{recipient:'0x'+'0'.repeat(40)},{tokenOut:record.operation.policy.tokenIn},
    {expiresAt:record.operation.policy.createdAt},{quoteMaxAgeSeconds:0},{quoteMaxAgeSeconds:3601},{provenance:'SIGNED_AND_AUTHENTICATED'}])assert.throws(()=>parseOutcomePolicy(policy(change)));
  const p=parseOutcomePolicy(policy({reserveFloorRaw:'0',maxGasCostWei:'0',approvalRequirement:'EXISTING_PERMIT2_ALLOWANCE'}));
  assert.equal(p.reserveFloorRaw,'0');assert.equal(p.maxGasCostWei,'0');assert.equal(p.approvalRequirement,'EXISTING_PERMIT2_ALLOWANCE');
});

test('Proposal cannot assign principal policy identity or digest', async () => {
  await assert.rejects(()=>createIntent(policy(),proposal({policyDigest:otherHash})));
  await assert.rejects(()=>createIntent(policy(),proposal({policyId:'replacement-policy'})));
  await assert.rejects(()=>createIntent(policy(),proposal({createdAt:record.operation.policy.createdAt-1})));
});

test('Policy and intent mutation creates new identities; old digest combinations are rejected', async () => {
  const original=record.operation,newRecord=await rewriteRecord(record,{policy:{revision:2,minOutputRaw:'1'},intent:{revision:2}});
  assert.notEqual(newRecord.operation.policyDigest,original.policyDigest);assert.notEqual(newRecord.operation.intentDigest,original.intentDigest);
  for(const change of [p=>{p.policy.minOutputRaw='1';},p=>{p.intent.amountInRaw='1';},p=>{p.intent.policyDigest=otherHash;}]){
    const op=structuredClone(original);change(op);await assert.rejects(()=>parseOperation(op));
  }
});

test('createIntent snapshots policy and proposal before its first asynchronous digest', async () => {
  const p=policy(),i=proposal(),task=createIntent(p,i);p.maxInputRaw='1';i.agentId='changed-after-start';
  const op=await task;assert.equal(op.policy.maxInputRaw,record.operation.policy.maxInputRaw);assert.equal(op.intent.agentId,record.operation.intent.agentId);
});

test('Strict JSON rejects duplicate escaped keys, unsafe integer amounts and unknown schemas', () => {
  for(const input of ['{"amount":"1","amount":"2"}','{"amount":"1","\\u0061mount":"2"}','{"amount":90071992547409935}','{"__proto__":{}}'])assert.throws(()=>parseJson(input));
  assert.throws(()=>parseAgentIntent({...record.operation.intent,schemaVersion:'unrecognized'}));
  assert.throws(()=>parseExecutionTransaction({...record.prepared.transaction,unknown:'field'}));
});

test('Quote evidence freezes exact request and response bytes, source and acquisition time', async () => {
  const q=await recordQuote(record.operation,quoteArgs());
  assert.equal(q.requestText,record.quote.requestText);assert.equal(q.responseText,record.quote.responseText);assert.equal(q.source,'LOCAL_EVM_SIMULATION');
  assert.equal(q.digest,record.quote.digest);assert.ok(Object.isFrozen(q));
  const inputs=quoteArgs(),task=recordQuote(record.operation,inputs);inputs.responseText='{}';
  assert.equal((await task).responseText,record.quote.responseText);
});

test('Malformed quote schema, chronology, revisions, artifact identity and digest cannot be imported', async () => {
  for(const change of [q=>{q.schemaVersion='new';},q=>{q.routerVersion='2.0';},q=>{q.operationId='other';},q=>{q.policyDigest=otherHash;},
    q=>{q.responseText='{}';},q=>{q.acquiredAt=record.operation.intent.createdAt-1;},q=>{q.revision=0;}]){
    const q=structuredClone(record.quote);change(q);await assert.rejects(()=>parseQuoteEvidence(q,record.operation));
  }
});

test('Refreshing a quote changes its digest and invalidates the previously prepared assessment identity', async () => {
  const q=await recordQuote(record.operation,quoteArgs({revision:2}));assert.notEqual(q.digest,record.quote.digest);
  await assert.rejects(()=>parsePreparedExecution(record.prepared,record.operation,q));
});

test('Prepared action binds exact bytes with an independent byte-level SHA256 digest', async () => {
  const p=await prepareExecution(record.operation,record.quote,record.prepared.transaction,record.prepared.preparedAt);
  const expected='0x'+createHash('sha256').update(Buffer.from(p.transaction.data.slice(2),'hex')).digest('hex');
  assert.equal(p.calldataDigest,expected);assert.equal(p.evaluatorVersion,OUTCOME_EVALUATOR);assert.equal(p.digest,record.prepared.digest);
  assert.ok(Object.isFrozen(p.transaction));
});

test('Any changed prepared action identity or obsolete version invalidates the stored prepared digest', async () => {
  for(const change of [p=>{p.transaction.value='1';},p=>{p.transaction.to=record.operation.policy.account;},p=>{p.transaction.from=record.operation.policy.tokenIn;},
    p=>{p.transaction.data+='00';},p=>{p.calldataDigest=otherHash;},p=>{p.quoteDigest=otherHash;},p=>{p.policyDigest=otherHash;},
    p=>{p.routerVersion='2.1.1';},p=>{p.profileId='router02';},p=>{p.evaluatorVersion='unknown';}]){
    const p=structuredClone(record.prepared);change(p);await assert.rejects(()=>parsePreparedExecution(p,record.operation,record.quote));
  }
  await assert.rejects(()=>prepareExecution(record.operation,record.quote,record.prepared.transaction,record.quote.acquiredAt-1));
});

test('prepareExecution snapshots both quote and transaction across awaited operation validation', async () => {
  const q=structuredClone(record.quote),tx=structuredClone(record.prepared.transaction);
  const pending=prepareExecution(record.operation,q,tx,record.prepared.preparedAt);q.responseText='{}';tx.value='1';
  const p=await pending;assert.equal(p.quoteDigest,record.quote.digest);assert.equal(p.transaction.value,'0');assert.equal(p.digest,record.prepared.digest);
});

test('Execution registration is idempotent and replacements require the current predecessor', async () => {
  const first=await registerExecution(record.operation,record.prepared,record.registrations[0].transactionHash,record.registrations[0].registeredAt);
  const repeated=await registerExecution(record.operation,record.prepared,record.registrations[0].transactionHash,record.registrations[0].registeredAt+1,first);
  assert.equal(canonicalJson(repeated),canonicalJson(first));
  await assert.rejects(()=>registerExecution(record.operation,record.prepared,otherHash,record.registrations[0].registeredAt+1,first));
  const replaced=await registerExecution(record.operation,record.prepared,otherHash,record.registrations[0].registeredAt+1,first,first[0].transactionHash);
  assert.equal(replaced.length,2);assert.equal(replaced[1].replaces,first[0].transactionHash);
  await assert.rejects(()=>registerExecution(record.operation,record.prepared,'0x'+'e'.repeat(64),record.registrations[0].registeredAt+2,replaced,first[0].transactionHash));
});

test('Execution registration rejects cross-operation transaction association and malformed references', async () => {
  const first=record.registrations,newRecord=await rewriteRecord(record,{intent:{operationId:'different-operation'}});
  await assert.rejects(()=>registerExecution(newRecord.operation,newRecord.prepared,first[0].transactionHash,first[0].registeredAt,first),/DUPLICATE_ASSOCIATION/);
  assert.throws(()=>parseExecutionReference({...first[0],transactionHash:'0x123'}));
  assert.throws(()=>parseExecutionReference({...first[0],schemaVersion:'future'}));
  await assert.rejects(()=>registerExecution(record.operation,record.prepared,otherHash,record.operation.intent.createdAt-1));
});

test('Execution registration never returns an internally nonmonotonic replacement history', async () => {
  const first=await registerExecution(record.operation,record.prepared,record.registrations[0].transactionHash,record.registrations[0].registeredAt+10);
  await assert.rejects(()=>registerExecution(record.operation,record.prepared,otherHash,record.registrations[0].registeredAt+1,first,first[0].transactionHash));
});

test('Execution registration rejects a tampered prepared record before accepting its digest', async () => {
  const p=structuredClone(record.prepared);p.transaction.value='1';
  await assert.rejects(()=>registerExecution(record.operation,p,record.registrations[0].transactionHash,record.registrations[0].registeredAt));
});

test('Quote parser cannot accept an originally mismatched operation changed during its digest await', async () => {
  const op=structuredClone(record.operation);op.intent.operationId='initially-unrelated-operation';
  const task=parseQuoteEvidence(record.quote,op);op.intent.operationId=record.operation.intent.operationId;
  await assert.rejects(()=>task);
});
