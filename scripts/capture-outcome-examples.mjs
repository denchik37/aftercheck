// Publish only reviewed, sanitized outputs of the isolated local harness.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalJson} from '../src/json-codec.ts';
import {parseOutcomeRecord,outcomePackageFiles,evaluateRecord} from '../src/outcome-package.ts';
import {qualifiedOutcomeDeployment} from '../src/outcome-deployments.ts';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const capture=resolve(process.argv[2]??resolve(root,'scripts/outcome-local-evm/output'));
const load=async path=>JSON.parse(await readFile(path,'utf8'));
const qualification=await load(resolve(capture,'qualification.json'));
assert.equal(canonicalJson(qualification),canonicalJson(qualifiedOutcomeDeployment(31337,qualification.router)));
const cases=[['accepted','ALLOW_ADVISORY','MATCH','PASS','outcome-accepted.json'],['policy-violation','DENY','MATCH','VIOLATION','outcome-violation.json'],['execution-mismatch','ALLOW_ADVISORY','MISMATCH','UNKNOWN','outcome-mismatch.json'],['reserve-unknown','UNKNOWN','MATCH','UNKNOWN','outcome-unknown.json']];
await mkdir(resolve(root,'web/evidence'),{recursive:true});
for(const[name,advisory,binding,verdict,webName]of cases){
  const source=resolve(capture,'cases',name),out=resolve(root,'examples/outcomes',name);await mkdir(out,{recursive:true});
  const operation=await load(resolve(source,'operation-before-quote.json'));
  const original=await load(resolve(source,'preflight-before-send.json'));
  const record=await parseOutcomeRecord({operation,quote:await load(resolve(source,'quote-before-send.json')),prepared:await load(resolve(source,'prepared-before-send.json')),preflightState:await load(resolve(source,'preflight-state-before-send.json')),evaluatedAt:original.evaluatedAt,registrations:[await load(resolve(source,'execution-reference.json'))],executionEvidence:await load(resolve(source,'execution-evidence.json'))});
  const computed=await evaluateRecord(record),expectations=await load(resolve(source,'independent-expectations.json'));
  assert.equal(computed.preflight.decision,advisory);assert.equal(computed.outcome.binding,binding);assert.equal(computed.outcome.verdict,verdict);
  assert.equal(computed.outcome.execution,'SUCCEEDED');assert.equal(computed.outcome.effects.amountInRaw,expectations.inputAmountRaw);assert.equal(computed.outcome.effects.amountOutRaw,expectations.expectedOutputRaw);
  const files=await outcomePackageFiles(record);files['outcome-record.json']=canonicalJson(record)+'\n';
  for(const[file,text]of Object.entries(files))await writeFile(resolve(out,file),text);
  for(const file of ['independent-expectations.json','experiment-before-send.json'])await copyFile(resolve(source,file),resolve(out,file));
  await writeFile(resolve(root,'web/evidence',webName),files['outcome-package.json']);
  console.log(`${name}: ${computed.preflight.decision}; ${computed.outcome.binding}/${computed.outcome.execution}/${computed.outcome.coverage}/${computed.outcome.verdict}; ${computed.outcome.transactionHash}`);
}
const evidenceDir=resolve(root,'examples/outcomes');
for(const file of ['qualification.json','execution-record.json','runtime-source-comparison.json'])await copyFile(resolve(capture,file),resolve(evidenceDir,file));
console.log('Four actual controlled records exported with independently checked raw amounts. No public API/RPC requests.');
