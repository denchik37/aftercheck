import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {exportOutcomePackage,replayOutcomePackage,outcomePackageFiles,parseOutcomeRecord,evaluateRecord} from '../src/outcome-package.ts';
import {outcomeDigest,registerExecution} from '../src/outcome-contracts.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {loadRecord,loadExpectations,rewriteRecord,reseal} from './helpers/outcome-record-fixture.mjs';

const accepted=await loadRecord('accepted'),denied=await loadRecord('policy-violation'),mismatched=await loadRecord('execution-mismatch'),reserve=await loadRecord('reserve-unknown');
const otherHash='0x'+'f'.repeat(64);

test('Full package deterministically recomputes each real controlled outcome and exact independent amounts',async()=>{
  for(const [name,record,expectedVerdict]of [['accepted',accepted,'PASS'],['policy-violation',denied,'VIOLATION'],['execution-mismatch',mismatched,'UNKNOWN'],['reserve-unknown',reserve,'UNKNOWN']]){
    const p=await exportOutcomePackage(record),replayed=await replayOutcomePackage(canonicalJson(p)),expected=await loadExpectations(name);
    assert.equal(p.outcome.verdict,expectedVerdict);assert.equal(canonicalJson(replayed.outcome),canonicalJson(p.outcome));
    assert.equal(canonicalJson(replayed.preflight),canonicalJson(p.preflight));
    assert.equal(replayed.outcome.effects.amountOutRaw,expected.actualRecipientBalanceIncreaseRaw);
    assert.equal((await exportOutcomePackage(record)).digest,p.digest);
  }
});

test('Manifest hashes every material input, retained artifact, evaluation time and recomputed report',async()=>{
  const p=await exportOutcomePackage(accepted),a=p.manifest.artifacts;
  for(const key of ['operation','policy','intent','quote','preparedExecution','preflightState','registrations','executionEvidence','preflight','outcome','evaluationTime'])assert.match(a[key],/^0x[0-9a-f]{64}$/);
  assert.equal(a.policy,await outcomeDigest(accepted.operation.policy));assert.equal(a.outcome,await outcomeDigest(p.outcome));
  assert.equal(a.evaluationTime,await outcomeDigest(accepted.evaluatedAt));
  assert.match(p.manifest.limitations.join(' '),/never from this package/);
});

test('Changing any protected record payload without updating its digest is rejected',async()=>{
  const p=await exportOutcomePackage(accepted);
  for(const change of [x=>{x.record.operation.policy.minOutputRaw='1';},x=>{x.record.quote.responseText='{}';},
    x=>{x.record.prepared.transaction.data+='00';},x=>{x.record.executionEvidence.receipt.status='0x0';},
    x=>{x.record.evaluatedAt++;},x=>{x.outcome.verdict='VIOLATION';}]){
    const bad=structuredClone(p);change(bad);await assert.rejects(()=>replayOutcomePackage(bad),/DIGEST_MISMATCH/);
  }
});

test('Resealing the outer package does not conceal inner policy, quote, calldata or evidence tampering',async()=>{
  const p=await exportOutcomePackage(accepted);
  for(const change of [x=>{x.record.operation.policy.minOutputRaw='1';},x=>{x.record.quote.responseText='{}';},
    x=>{x.record.prepared.transaction.data+='00';},x=>{x.record.executionEvidence.receipt.logs[0].data='0x'+'0'.repeat(64);}]){
    const bad=structuredClone(p);change(bad);await assert.rejects(async()=>replayOutcomePackage(await reseal(bad)));
  }
});

test('Forged supplied outcome is rejected even when the attacker recomputes the outer package hash',async()=>{
  const p=structuredClone(await exportOutcomePackage(denied));p.outcome.verdict='PASS';p.outcome.actualPolicyVerdict='PASS';
  const bad=await reseal(p);await assert.rejects(()=>replayOutcomePackage(bad),/SUPPLIED_REPORT_MISMATCH/);
});

test('Forged report plus recomputed manifest hashes is still checked against actual evaluator results',async()=>{
  const p=structuredClone(await exportOutcomePackage(denied));p.outcome.verdict='PASS';p.outcome.actualPolicyVerdict='PASS';
  p.manifest.artifacts.outcome=await outcomeDigest(p.outcome);
  await assert.rejects(async()=>replayOutcomePackage(await reseal(p)),/MANIFEST_MISMATCH/);
});

test('Supplied advisory ALLOW cannot replace an actually denied preflight',async()=>{
  const p=structuredClone(await exportOutcomePackage(denied));p.preflight.decision='ALLOW_ADVISORY';
  await assert.rejects(async()=>replayOutcomePackage(await reseal(p)),/SUPPLIED_REPORT_MISMATCH/);
});

test('Duplicate JSON keys, malformed versions, prototype keys and oversized packages fail safely',async()=>{
  const p=await exportOutcomePackage(accepted),text=canonicalJson(p);
  await assert.rejects(()=>replayOutcomePackage('{"digest":"'+p.digest+'",'+text.slice(1)),/DUPLICATE_JSON_KEY/);
  await assert.rejects(()=>replayOutcomePackage('{"__proto__":{}}'));
  await assert.rejects(()=>replayOutcomePackage(' '.repeat(8_000_001)),/SIZE_LIMIT/);
  for(const change of [x=>{x.schemaVersion='aftercheck.outcome-package.v2';},x=>{x.evaluatorVersion='unrecognized';},
    x=>{x.record.qualifiedDeployment={router:'attacker'};},x=>{x.externalEvidenceUrl='https://invalid/never-fetch';}]){
    const bad=structuredClone(p);change(bad);await assert.rejects(async()=>replayOutcomePackage(await reseal(bad)));
  }
});

test('A package cannot import a substitute qualified deployment registry',async()=>{
  const r={...accepted,qualifiedDeployments:[{router:'attacker'}]};await assert.rejects(()=>parseOutcomeRecord(r),/INVALID_FIELDS/);
  const p=structuredClone(await exportOutcomePackage(accepted));p.manifest.qualifiedRuntimeHashes={router:otherHash};
  await assert.rejects(async()=>replayOutcomePackage(await reseal(p)),/MANIFEST_MISMATCH/);
});

test('Registration history rejects duplicates, unrelated operations, noncurrent replacements and time reversal',async()=>{
  const first=accepted.registrations[0];
  for(const history of [[first,first],[{...first,operationId:'different'}],
    [first,{...first,transactionHash:otherHash,replaces:null,registeredAt:first.registeredAt+1}],
    [first,{...first,transactionHash:otherHash,replaces:first.transactionHash,registeredAt:first.registeredAt-1}]]){
    await assert.rejects(()=>parseOutcomeRecord({...accepted,registrations:history}));
  }
});

test('A replacement association cannot retain the previous transaction receipt as its current outcome',async()=>{
  const histories=await registerExecution(accepted.operation,accepted.prepared,otherHash,accepted.registrations[0].registeredAt+1,
    accepted.registrations,accepted.registrations[0].transactionHash);
  await assert.rejects(()=>parseOutcomeRecord({...accepted,registrations:histories}),/CURRENT_EXECUTION_MISMATCH/);
  const pending=await evaluateRecord({...accepted,registrations:histories,executionEvidence:null});
  assert.equal(pending.outcome.execution,'PENDING');assert.equal(pending.outcome.verdict,'UNKNOWN');assert.equal(pending.outcome.transactionHash,otherHash);
});

test('Portable package retains required reserve, gas and allowance constraints rather than silently deleting them',async()=>{
  const changed=await rewriteRecord(accepted,{policy:{reserveFloorRaw:'0',maxGasCostWei:'999999999999999999',approvalRequirement:'EXISTING_PERMIT2_ALLOWANCE'}});
  const p=await exportOutcomePackage(changed),r=await replayOutcomePackage(p);
  assert.equal(r.record.operation.policy.reserveFloorRaw,'0');assert.equal(r.preflight.decision,'UNKNOWN');assert.equal(r.outcome.verdict,'UNKNOWN');
  assert.equal(r.outcome.checks.find(c=>c.id==='reserveFloorRaw').result,'UNKNOWN');assert.equal(r.outcome.checks.find(c=>c.id==='approvalRequirement').result,'UNKNOWN');
});

test('Export file set contains complete raw inputs, machine results, readable report and PowerShell replay instructions',async()=>{
  const files=await outcomePackageFiles(accepted);
  for(const name of ['outcome-package.json','manifest.json','operation.json','intent.json','policy.json','quote.json','prepared-execution.json',
    'preflight-state.json','preflight.json','registrations.json','execution-evidence.json','outcome.json','outcome.md','README.txt'])assert.equal(typeof files[name],'string');
  assert.equal((await replayOutcomePackage(files['outcome-package.json'])).outcome.verdict,'PASS');
  assert.match(files['README.txt'],/npm\.cmd run outcome -- replay/);assert.match(files['outcome.md'],/Prepared action binding: \*\*MATCH\*\*/);
  assert.match(files['outcome.md'],/LOCAL_EVM_NO_CONSENSUS_FINALITY/);
});

test('Package export snapshots caller inputs before async evaluation and manifest construction',async()=>{
  const r=structuredClone(accepted),pending=exportOutcomePackage(r);r.operation.policy.maxInputRaw='1';r.executionEvidence.receipt.status='0x0';
  const p=await pending;assert.equal(p.outcome.verdict,'PASS');assert.equal((await replayOutcomePackage(p)).outcome.verdict,'PASS');
});

test('Actual child-process replay succeeds with all common Node networking entry points blocked',async()=>{
  const p=await exportOutcomePackage(denied);
  const script="import fs from 'node:fs'; import {replayOutcomePackage} from './src/outcome-package.ts'; const p=fs.readFileSync(0,'utf8'); const r=await replayOutcomePackage(p); console.log(JSON.stringify({verdict:r.outcome.verdict,output:r.outcome.effects.amountOutRaw,decision:r.preflight.decision}));";
  const child=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs','--input-type=module','-e',script],
    {cwd:new URL('../',import.meta.url),input:canonicalJson(p),encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
  assert.equal(child.status,0,child.stderr);const r=JSON.parse(child.stdout.trim());
  assert.equal(r.verdict,'VIOLATION');assert.equal(r.decision,'DENY');assert.equal(r.output,'996997017979937173');
});
