import './offline-guard.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseJson,canonicalJson} from '../src/json-codec.ts';
import {replayOutcomePackage,outcomePackageFiles} from '../src/outcome-package.ts';
import {writeOutcomeDirectory} from '../src/output.ts';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const cases=[['accepted','ALLOW_ADVISORY','MATCH','PASS','996999005991991025'],['policy-violation','DENY','MATCH','VIOLATION','996997017979937173'],['execution-mismatch','ALLOW_ADVISORY','MISMATCH','UNKNOWN','996995029973829448'],['reserve-unknown','UNKNOWN','MATCH','UNKNOWN','996993041973667825']];
console.log('Replaying actual controlled local EVM captures; quotes are QuoterV2 simulations, not Trading API responses.');
console.log('Fetch and common Node networking entry points are disabled. No transaction is submitted.');
for(const[name,decision,binding,verdict,expectedOutput]of cases){
  const input=parseJson(await readFile(resolve(root,'examples/outcomes',name,'outcome-package.json'),'utf8'));
  const replay=await replayOutcomePackage(input);
  assert.equal(replay.preflight.decision,decision);assert.equal(replay.outcome.binding,binding);assert.equal(replay.outcome.verdict,verdict);assert.equal(replay.outcome.execution,'SUCCEEDED');
  assert.equal(replay.outcome.effects.amountInRaw,'1000000000000000000');assert.equal(replay.outcome.effects.amountOutRaw,expectedOutput);
  assert.equal(canonicalJson(replay.outcome),canonicalJson(input.outcome));
  await writeOutcomeDirectory(resolve(root,'output/outcome-demo',name),await outcomePackageFiles(replay.record));
  console.log(`${name}: advisory=${decision}; binding=${binding}; execution=SUCCEEDED; outcome=${verdict}; actualOutputRaw=${expectedOutput}`);
}
console.log('Four complete records independently recomputed offline. Local observations are not public consensus or production assurance.');
