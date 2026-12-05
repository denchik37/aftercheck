import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canonicalJson} from '../src/json-codec.ts';
import {evaluateRecord,exportOutcomePackage} from '../src/outcome-package.ts';
import {inspectOperationJournal,maximumExecutableDebit,operationReferences} from '../src/outcome-lineage.ts';

// Existing retained local-EVM evidence, not a new provider or execution claim.
const capital=JSON.parse(await readFile(new URL('../web/demo-evidence/evidence/current-capital-package.json',import.meta.url),'utf8'));
const journal=capital.events.find(event=>event.command.kind==='OBSERVE_OPERATION').command.journal;
const record=journal.snapshots.at(-1).record,environment=journal.environment;

test('Combined journal inspection owns a deeply frozen result and detaches unknown input before its first await',async()=>{
  const input=structuredClone(journal),pending=inspectOperationJournal(input);
  input.environment.instanceId='changed-after-call';
  input.snapshots[0].record.operation.policy.minOutputRaw='1';
  const result=await pending;
  assert.equal(canonicalJson(result.journal),canonicalJson(journal));
  assert.equal(Object.getPrototypeOf(result.journal),null);
  assert.equal(result.projection.active.digest,journal.events.at(-1).snapshotDigest);
  assert.equal(result.projection.attempt.handoffRecorded,true);
  assert.notStrictEqual(result.journal,input);
  for(const value of [result,result.journal,result.journal.events,result.journal.snapshots,
    result.journal.snapshots[0].record.operation.policy,result.projection,result.projection.active.record,
    result.projection.attempt,result.projection.attempt.transactionHashes])assert(Object.isFrozen(value));
  assert.throws(()=>{result.journal.environment.instanceId='other';},TypeError);
  assert.throws(()=>result.projection.attempt.transactionHashes.push('0x'+'0'.repeat(64)),TypeError);
});

test('Combined inspection does not accept supplied validation flags, frozen tampering, or duplicate JSON keys',async()=>{
  await assert.rejects(inspectOperationJournal({...journal,validated:true}));
  const changed=structuredClone(journal);changed.snapshots[0].digest='0x'+'0'.repeat(64);
  await assert.rejects(inspectOperationJournal(Object.freeze(changed)));
  const duplicate=JSON.stringify(journal).replace('"schemaVersion":','"schemaVersion":"forged","schemaVersion":');
  await assert.rejects(inspectOperationJournal(duplicate),/DUPLICATE/);
});

test('Unknown record boundaries preserve detachment timing and private helper results across caller mutation',async()=>{
  const expected=await Promise.all([evaluateRecord(record),exportOutcomePackage(record),
    maximumExecutableDebit(record,environment),operationReferences(record,environment)]);
  const inputs=Array.from({length:4},()=>structuredClone(record)),environments=[structuredClone(environment),structuredClone(environment)];
  const pending=[evaluateRecord(inputs[0]),exportOutcomePackage(inputs[1]),
    maximumExecutableDebit(inputs[2],environments[0]),operationReferences(inputs[3],environments[1])];
  for(const input of inputs){input.operation.policy.minOutputRaw='1';input.prepared.transaction.data='0x';input.evaluatedAt++;}
  for(const value of environments){value.chainId=1;value.kind='PUBLIC_TESTNET';value.instanceId=null;}
  assert.deepEqual(await Promise.all(pending),expected);
});

test('Every exported record boundary still rejects unknown fields and forged prepared input',async()=>{
  const readers=[input=>evaluateRecord(input),input=>exportOutcomePackage(input),
    input=>maximumExecutableDebit(input,environment),input=>operationReferences(input,environment)];
  for(const read of readers){
    await assert.rejects(read({...record,validated:true}));
    const changed=structuredClone(record);changed.prepared.transaction.data='0x';
    await assert.rejects(read(Object.freeze(changed)));
  }
});
