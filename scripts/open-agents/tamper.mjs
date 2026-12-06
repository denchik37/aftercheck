// Adversarial review of actual exported inputs; no acquisition or mutation.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {outcomeDigest,prepareExecution} from '../../src/outcome-contracts.ts';
import {replayOutcomePackage,exportOutcomePackage} from '../../src/outcome-package.ts';
import {sealCapitalEvent,sealCapitalPackage,replayCapitalPackage} from '../../src/capital-package.ts';
const directory=resolve(process.argv[2]??'');
if(!process.argv[2]||process.argv.length!==3)throw new Error('OPEN_AGENTS_TAMPER_USAGE');
const original=JSON.parse(await readFile(join(directory,'outcome-package.json'),'utf8'));
const gap=JSON.parse(await readFile(join(directory,'gap-outcome-package.json'),'utf8'));
const capital=JSON.parse(await readFile(join(directory,'capital-package.json'),'utf8'));
const clone=x=>JSON.parse(JSON.stringify(x));const findings=[];
async function reject(name,fn){await assert.rejects(fn);findings.push({name,result:'REJECTED'});}
const changed=clone(original);changed.outcome.verdict='UNKNOWN';
await reject('original-package-report-tamper',()=>replayOutcomePackage(changed));
const forged=clone(gap);forged.preflight.decision='ALLOW_ADVISORY';forged.outcome.verdict='PASS';
forged.manifest.artifacts.preflight=await outcomeDigest(forged.preflight);forged.manifest.artifacts.outcome=await outcomeDigest(forged.outcome);
const {digest:_,...payload}=forged;forged.digest=await outcomeDigest(payload);
await reject('fully-rehashed-favorable-claim-over-actual-denied-inputs',()=>replayOutcomePackage(forged));
const missing=clone(original.record);missing.executionEvidence=null;
const missingPackage=await exportOutcomePackage(missing);assert.equal((await replayOutcomePackage(missingPackage)).outcome.verdict,'UNKNOWN');
findings.push({name:'missing-execution-observation',result:'UNKNOWN'});
const unsupported=clone(original.record);
unsupported.prepared=await prepareExecution(unsupported.operation,unsupported.quote,
  {...unsupported.prepared.transaction,data:'0xdeadbeef'},unsupported.prepared.preparedAt);
unsupported.registrations=[];unsupported.executionEvidence=null;
const unsupportedResult=await replayOutcomePackage(await exportOutcomePackage(unsupported));
assert.equal(unsupportedResult.preflight.decision,'DENY');assert.equal(unsupportedResult.outcome.verdict,'UNKNOWN');
assert.equal(unsupportedResult.preflight.checks.find(check=>check.id==='routerSemantics').result,'UNKNOWN');
findings.push({name:'unrecognized-selector-cannot-inherit-qualified-execution',result:'DENY_UNKNOWN'});
const conflict=clone(original.record);conflict.registrations[0].chainId=1;
await reject('conflicting-execution-chain',()=>exportOutcomePackage(conflict));
const rebuilt=clone(capital);let changedEvent=false;
for(let i=0;i<rebuilt.events.length;i++){
  const {digest,...event}=rebuilt.events[i];event.previousDigest=i===0?null:rebuilt.events[i-1].digest;
  if(!changedEvent&&event.command.kind==='ASSESS_AND_HOLD'&&event.result.decision==='DENIED'){
    event.result.decision='ACCEPTED';event.result.reasonCode='FORGED_ACCEPTANCE';changedEvent=true;
  }
  rebuilt.events[i]=await sealCapitalEvent(event);
}
assert(changedEvent);rebuilt.head=rebuilt.events.at(-1).digest;
const {schemaVersion,evaluatorVersion,trust,digest,...capitalPayload}=rebuilt;
const fullyRehashed=await sealCapitalPackage(capitalPayload);
await reject('fully-rehashed-capital-denial-to-acceptance',()=>replayCapitalPackage(fullyRehashed));
await writeFile(join(directory,'tamper-qualification.json'),JSON.stringify({schemaVersion:'aftercheck.open-agents-adversarial-replay.v1',
  status:'VERIFIED_CONTROLLED',findings},null,2)+'\n');
console.log(JSON.stringify({status:'VERIFIED_CONTROLLED',cases:findings.length}));
