#!/usr/bin/env node
/** Repeatable retained/synthetic demonstrations, never live acquisition. */
import './offline-guard.mjs';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {createConformanceBaseline} from '../src/conformance-baseline.ts';
import {observeOutcome} from '../src/conformance-observation.ts';
import {exportConformancePackage, conformancePackageFiles, replayConformance} from '../src/conformance-package.ts';
import {writeConformanceDirectory} from '../src/conformance-io.ts';
import {prepareExecution,recordQuote} from '../src/outcome-contracts.ts';
import {canonicalJson} from '../src/json-codec.ts';
import assert from 'node:assert/strict';

const out=resolve(process.argv[2]??'output/conformance-demo');
if(process.argv.length>3)throw new Error('Usage: node scripts/conformance-demo.mjs [new-output-directory]');
const local=JSON.parse(await readFile(new URL('../examples/outcomes/accepted/outcome-package.json',import.meta.url),'utf8'));
const actual=JSON.parse(await readFile(new URL('../docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json',import.meta.url),'utf8'));
const latest=p=>Math.max(p.record.evaluatedAt,p.record.executionEvidence?.acquiredAt??0,...p.record.registrations.map(r=>r.registeredAt));
const cases=[];
async function save(name,input,revision,provenance,evaluatedAt,options={}){
  const baseline=await createConformanceBaseline(revision),observation=await observeOutcome(input,{id:name,provenance,evaluatedAt,maxAgeSeconds:300,...options});
  const p=await exportConformancePackage(baseline,observation);await writeConformanceDirectory(join(out,name),await conformancePackageFiles(p));
  const replayed=await replayConformance(p);
  cases.push({name,provenance,semantic:p.report.semantic.status,transport:p.report.transport.status,acquisition:p.report.acquisition.status,freshness:p.report.freshness.status,preflight:p.report.f1.preflight.decision,verdict:p.report.f1.outcome.verdict,finality:p.report.f1.outcome.observationFinality,packageDigest:p.digest,replayedDigest:replayed.digest});
}
await save('controlled-compatible',local,'local-uniswap-2.1.2-v1','CONTROLLED_EVM',latest(local));
await save('retained-api-preparation',actual,'sepolia-usdc-weth-500-2026-12-03.v1','RETAINED_TRADING_API',latest(actual));
await save('retained-stale',local,'local-uniswap-2.1.2-v1','CONTROLLED_EVM',latest(local)+3601);
const unsupported=structuredClone(local.record);unsupported.registrations=[];unsupported.executionEvidence=null;
// Deliberate test mutation: canonical command word now contains allow-revert.
const tx={...unsupported.prepared.transaction,data:unsupported.prepared.transaction.data.slice(0,266)+'80'+unsupported.prepared.transaction.data.slice(268)};
const response=JSON.parse(unsupported.quote.responseText);response.transaction={...response.transaction,data:tx.data};
unsupported.quote=await recordQuote(unsupported.operation,{revision:unsupported.quote.revision,acquiredAt:unsupported.quote.acquiredAt,source:unsupported.quote.source,requestText:unsupported.quote.requestText,responseText:JSON.stringify(response)});
unsupported.prepared=await prepareExecution(unsupported.operation,unsupported.quote,tx,unsupported.prepared.preparedAt);
await save('synthetic-unsupported',unsupported,'local-uniswap-2.1.2-v1','SYNTHETIC_FIXTURE',unsupported.evaluatedAt);
const unavailable={...structuredClone(actual.record),quote:null,prepared:null,preflightState:null,registrations:[],executionEvidence:null};
await save('synthetic-auth-failure',unavailable,'sepolia-usdc-weth-500-2026-12-03.v1','SYNTHETIC_FIXTURE',unavailable.evaluatedAt,{attempts:[{attempt:1,endpoint:'/quote',startedAt:unavailable.evaluatedAt,finishedAt:unavailable.evaluatedAt,status:'FAILED',httpStatus:401,error:'TRADING_API_AUTHENTICATION_ERROR'}]});
// Fixed expectations come from the retained cases and deliberate mutations,
// not from a second evaluation of whichever report the implementation returns.
assert.deepEqual(cases.map(c=>[c.name,c.semantic,c.transport,c.freshness,c.preflight,c.verdict]),[
  ['controlled-compatible','COMPATIBLE','OK','FRESH','ALLOW_ADVISORY','PASS'],
  ['retained-api-preparation','COMPATIBLE','OK','FRESH','DENY','UNKNOWN'],
  ['retained-stale','COMPATIBLE','OK','STALE','ALLOW_ADVISORY','PASS'],
  ['synthetic-unsupported','UNSUPPORTED','OK','FRESH','UNSUPPORTED','UNKNOWN'],
  ['synthetic-auth-failure','UNKNOWN','AUTH_ERROR','FRESH','AWAITING_REQUIRED_INPUT','UNKNOWN']
]);
await mkdir(out,{recursive:true});
const summary={schemaVersion:'aftercheck.conformance-demo.v1',liveRequests:0,publicRpcRequests:0,cases};
await writeFile(join(out,'summary.json'),canonicalJson(summary)+'\n',{flag:'wx',mode:0o600});
console.log(canonicalJson(summary));
