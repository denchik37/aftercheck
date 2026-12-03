#!/usr/bin/env node
/** Public artifact admission, deliberately separate from secret-bearing acquisition. */
import {readdir,readFile,writeFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {parseJson,canonicalJson} from '../src/json-codec.ts';
import {parseApiJson} from '../src/outcome-api-json.ts';
import {rejectSensitiveEvidence,inspectQuote} from '../src/outcome-quote.ts';
import {decodeOutcomeRouter} from '../src/outcome-router.ts';
import {replayOutcomePackage,outcomePackageFiles} from '../src/outcome-package.ts';
const dir=resolve(process.argv[2]??'output/live-qualification');
const allowed=new Set(['operation-before-acquisition.json','operation.json','outcome-record.json','quote.json','policy.json','intent.json','prepared-execution.json','preflight-state.json','preflight.json','execution-evidence.json','registrations.json','outcome.json','outcome.md','outcome-package.json','manifest.json','README.txt','api-attempts.json','public-observations.json','request-ledger.json','summary.json']);
const manifests=[];
function inspect(value){
 rejectSensitiveEvidence(value);
 if(Array.isArray(value)){for(const item of value)inspect(item);return;}
 if(value&&typeof value==='object')for(const [key,child]of Object.entries(value)){
  if(/^(?:mnemonic|seed.?phrase|client.?secret|private.?key|access.?token|password|authorization|signature|signatures)$/i.test(key)&&child!==null&&child!=='')throw new Error('PUBLICATION_SECRET_FIELD');
  if(['requestText','responseText'].includes(key)&&typeof child==='string')inspect(parseApiJson(child));else inspect(child);
 }
 if(typeof value==='string'&&/(?:-----BEGIN [A-Z ]*PRIVATE KEY|github_pat_|ghp_[A-Za-z0-9]{30}|https?:\/\/[^\s"<>]+[?@])/.test(value))throw new Error('PUBLICATION_SENSITIVE_CONTENT');
}
for(const name of await readdir(dir)){
 if(!allowed.has(name))throw new Error('PUBLICATION_UNREVIEWED_FILE');
 const path=join(dir,name),stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>10_000_000)throw new Error('PUBLICATION_INVALID_FILE');
 const bytes=await readFile(path),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 if(name.endsWith('.json'))inspect(parseJson(text,10_000_000));else inspect(text);
 manifests.push({name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const replay=await replayOutcomePackage(parseJson(await readFile(join(dir,'outcome-package.json'),'utf8'),10_000_000));
if(replay.record.registrations.length||replay.record.executionEvidence!==null||replay.record.operation.intent.chainId!==11155111)throw new Error('PUBLICATION_UNEXPECTED_EXECUTION');
for(const[name,expected]of Object.entries(await outcomePackageFiles(replay.record))){
 if(await readFile(join(dir,name),'utf8')!==expected)throw new Error('PUBLICATION_COMPANION_CONFLICT');
}
if(canonicalJson(parseJson(await readFile(join(dir,'outcome-record.json'),'utf8')))!==canonicalJson(replay.record)||canonicalJson(parseJson(await readFile(join(dir,'operation-before-acquisition.json'),'utf8')))!==canonicalJson(replay.record.operation))throw new Error('PUBLICATION_OPERATION_CONFLICT');
const summary=parseJson(await readFile(join(dir,'summary.json'),'utf8'));
if(typeof summary.feasibilityOnly!=='boolean'||summary.executionAuthority!=='NONE')throw new Error('PUBLICATION_AUTHORITY_SCOPE_CONFLICT');
const ledger=parseJson(await readFile(join(dir,'request-ledger.json'),'utf8'));
if(ledger.schemaVersion!=='aftercheck.request-budget.v1'||!Array.isArray(ledger.attempts)||ledger.attempts.length>175)throw new Error('PUBLICATION_BUDGET_CONFLICT');
const used={TRADING_API:ledger.attempts.filter(a=>a.resource==='TRADING_API').length,PUBLIC_RPC:ledger.attempts.filter(a=>a.resource==='PUBLIC_RPC').length};
const semantic=replay.record.prepared?decodeOutcomeRouter(replay.record.prepared.transaction.data,replay.record.prepared.transaction.from,replay.record.preflightState?.schemaVersion==='aftercheck.preflight-state.v2'?{allowApiMetadata:true}:undefined):null;
if(summary.quoteAcquired!==(replay.record.quote!==null)||summary.prepared!==(replay.record.prepared!==null)||canonicalJson(summary.quoteView)!==canonicalJson(replay.record.quote?inspectQuote(replay.record.quote):null)||canonicalJson(summary.preparedSemantics)!==canonicalJson(semantic)||summary.rpcAttempts!==used.PUBLIC_RPC)throw new Error('PUBLICATION_SEMANTICS_CONFLICT');
if(canonicalJson(summary.preflight)!==canonicalJson(replay.preflight)||canonicalJson(summary.outcome)!==canonicalJson(replay.outcome)||canonicalJson(summary.budget.used)!==canonicalJson(used)||canonicalJson(summary.budget.prior)!==canonicalJson(ledger.grant.previouslyConsumed)||canonicalJson(summary.budget.allocated)!==canonicalJson(ledger.grant.allocated)||canonicalJson(summary.budget.ceiling)!==canonicalJson(ledger.grant.ceiling))throw new Error('PUBLICATION_SUMMARY_CONFLICT');
for(const key of ['TRADING_API','PUBLIC_RPC'])if(used[key]>ledger.grant.allocated[key]||used[key]+ledger.grant.previouslyConsumed[key]>ledger.grant.ceiling[key])throw new Error('PUBLICATION_BUDGET_CONFLICT');
await writeFile(join(dir,'publication-review.json'),canonicalJson({schemaVersion:'aftercheck.publication-review.v1',files:manifests,checks:['fixed filenames and bounded regular files','strict JSON and nested source evidence','credential and reusable-signature fields rejected','independent package recomputation','Sepolia read-only scope and no execution evidence'],limitation:'Engineering publication review; no independent audit or source-authenticity attestation.'})+'\n');
console.log(`Reviewed ${manifests.length} exact files; offline replay reproduced. ${summary.feasibilityOnly?'Public feasibility inputs':'Locally recorded owner-supplied instructions'}; no execution authority.`);
