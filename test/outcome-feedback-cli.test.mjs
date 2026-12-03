import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {canonicalJson} from '../src/json-codec.ts';
import {operationFeedback} from '../src/outcome-feedback.ts';

const sample=JSON.parse(await readFile(new URL('../examples/outcomes/accepted/outcome-record.json',import.meta.url),'utf8'));
const run=(script,args)=>spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--import','./scripts/offline-guard.mjs',script,...args],{encoding:'utf8'});
const json=value=>canonicalJson(value)+'\n';
test('feedback CLI exports deterministic shared findings offline without rewriting the original record or inventing an environment',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-feedback-cli-'));
  try{
    const result=run('bin/outcome.mjs',['feedback','examples/outcomes/accepted/outcome-package.json',dir]);
    assert.equal(result.status,0,result.stdout+result.stderr);
    assert.equal(await readFile(join(dir,'outcome-record.json'),'utf8'),json(sample));
    assert.equal(await readFile(join(dir,'operation-feedback.json'),'utf8'),json(await operationFeedback(sample)));
    const ports=JSON.parse(await readFile(join(dir,'normalized-action.json'),'utf8'));
    assert.equal(ports.environment,null);assert.equal(ports.action,null);
    assert.equal(ports.admission.status,'BLOCKED');assert.ok(ports.admission.reasonCodes.includes('EXISTING_EXECUTION_ATTEMPT'));
    assert.equal(ports.executionAuthority,'NONE');assert.equal(ports.fundsReserved,false);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('feedback CLI rejects invalid input and unrelated output without replacing retained evidence',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-feedback-preserve-'));
  try{
    await mkdir(join(dir,'saved'));await writeFile(join(dir,'saved','owner-notes.txt'),'retain exactly\n');
    const rejected=run('bin/outcome.mjs',['feedback','examples/outcomes/accepted/outcome-record.json',join(dir,'saved')]);
    assert.equal(rejected.status,1);assert.match(rejected.stderr,/OUTPUT_CONTAINS_UNMANAGED_FILES/);
    assert.equal(await readFile(join(dir,'saved','owner-notes.txt'),'utf8'),'retain exactly\n');
    const bad=run('bin/outcome.mjs',['feedback','examples/outcomes/accepted/outcome-record.json',join(dir,'new'),'--wrong','anything']);
    assert.equal(bad.status,1);assert.match(bad.stderr,/OUTCOME_INVALID_ARGUMENTS/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('reference consumer waits on encoded protection feedback and preserves owner policy and exact calldata',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-feedback-consumer-'));
  try{
    // Explicit synthetic lifecycle projection of the retained original controlled
    // violation; the real new prospective experiment is exercised separately.
    const retained=JSON.parse(await readFile('examples/outcomes/policy-violation/outcome-record.json','utf8'));
    const prospective={...retained,registrations:[],executionEvidence:null};
    await writeFile(join(dir,'input.json'),json(prospective));
    const result=run('scripts/reference-feedback-agent.mjs',[join(dir,'input.json'),join(dir,'saved')]);
    assert.equal(result.status,0,result.stdout+result.stderr);
    const response=JSON.parse(await readFile(join(dir,'saved','reference-response.json'),'utf8'));
    assert.equal(response.action,'WAIT');assert.equal(response.state,'WAIT_FOR_PROTECTED_PROPOSAL');
    assert.ok(response.consumedReasonCodes.includes('PROTECTION_GAP'));
    assert.equal(response.ownerPolicyChanged,false);assert.equal(response.preparedActionChanged,false);
    assert.equal(await readFile(join(dir,'saved','outcome-record.json'),'utf8'),json(prospective));
    assert.equal(response.policyDigest,prospective.operation.policyDigest);
    assert.equal(response.preparedDigest,prospective.prepared.digest);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('reference consumer preserves existing attempt uncertainty and never turns a captured allow into handoff permission',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-feedback-history-'));
  try{
    const first=run('scripts/reference-feedback-agent.mjs',['examples/outcomes/accepted/outcome-record.json',join(dir,'existing')]);
    assert.equal(first.status,0,first.stderr);
    const response=JSON.parse(await readFile(join(dir,'existing','reference-response.json'),'utf8'));
    assert.equal(response.state,'WAIT_FOR_EXISTING_ATTEMPT_RECONCILIATION');
    const synthetic={...sample,registrations:[],executionEvidence:null};
    await writeFile(join(dir,'synthetic.json'),json(synthetic));
    const second=run('scripts/reference-feedback-agent.mjs',[join(dir,'synthetic.json'),join(dir,'captured')]);
    assert.equal(second.status,0,second.stderr);
    assert.equal(JSON.parse(await readFile(join(dir,'captured','reference-response.json'),'utf8')).state,'WAIT_FOR_CURRENT_ASSESSMENT');
  }finally{await rm(dir,{recursive:true,force:true});}
});
