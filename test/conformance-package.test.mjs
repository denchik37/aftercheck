import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {canonicalJson} from '../src/json-codec.ts';
import {createConformanceBaseline} from '../src/conformance-baseline.ts';
import {observeOutcome} from '../src/conformance-observation.ts';
import {compareConformance} from '../src/conformance-compare.ts';
import {exportConformancePackage, replayConformance, conformancePackageFiles} from '../src/conformance-package.ts';
import {renderConformanceHtml, compatibilityView} from '../src/conformance-presentation.ts';
import {sealOutcomeEvidence} from '../src/outcome-reconcile.ts';
import {recordQuote, prepareExecution} from '../src/outcome-contracts.ts';

const root=resolve(import.meta.dirname,'..');
const source=()=>readFile(new URL('../examples/outcomes/accepted/outcome-package.json',import.meta.url),'utf8').then(JSON.parse);
const hash=(domain,value)=>'0x'+createHash('sha256').update(canonicalJson({domain:`aftercheck.conformance.${domain}.v1`,value})).digest('hex');
const latest=r=>Math.max(r.evaluatedAt,r.executionEvidence?.acquiredAt??0,...r.registrations.map(x=>x.registeredAt));
async function fixture(){const original=await source(),baseline=await createConformanceBaseline('local-uniswap-2.1.2-v1');
  const observation=await observeOutcome(original,{id:'retained-controlled-package',provenance:'CONTROLLED_EVM',evaluatedAt:latest(original.record),maxAgeSeconds:300});
  return{original,baseline,observation,package:await exportConformancePackage(baseline,observation)};
}
const refixture=fixture();
test('CF-10/IN-07 complete package replay recomputes original F1 reports and independent F2 identities',async()=>{
  const{original,package:p}=await refixture;
  assert.equal(p.report.semantic.status,'COMPATIBLE');assert.equal(p.report.f1.outcome.verdict,'PASS');
  assert.equal(canonicalJson(p.report.f1.preflight),canonicalJson(original.preflight));
  assert.equal(canonicalJson(p.report.f1.outcome),canonicalJson(original.outcome));
  const{digest,...payload}=p;assert.equal(digest,hash('package',payload));
  const{digest:reportDigest,...report}=p.report;assert.equal(reportDigest,hash('report',report));
  assert.equal(canonicalJson(await replayConformance(canonicalJson(p))),canonicalJson(p));
  const files=await conformancePackageFiles(p);
  assert.deepEqual(Object.keys(files).sort(),['README.txt','baseline.json','compatibility-view.json','compatibility.html','compatibility.md','conformance-package.json','conformance.json','observation.json'].sort());
  assert.equal(files['conformance-package.json'],canonicalJson(p)+'\n');
  assert.equal(JSON.parse(files['compatibility-view.json']).reportDigest,p.report.digest);
});
test('CF-10 supplied favorable report is rejected even after all attacker-controlled hashes are recomputed',async()=>{
  const p=structuredClone((await refixture).package);
  p.report.semantic.status='INCOMPATIBLE';p.report.f1.outcome.verdict='VIOLATION';
  let{digest,...payload}=p.report;p.report.digest=hash('report',payload);p.manifest.artifacts.report=p.report.digest;
  ({digest,...payload}=p);p.digest=hash('package',payload);
  await assert.rejects(replayConformance(p),/SUPPLIED_REPORT_MISMATCH/);
});
test('CF-10 strict package shape, duplicate JSON and manifest binding reject ambiguous exports',async()=>{
  const{package:p}=await refixture;
  await assert.rejects(replayConformance('{"schemaVersion":"a","schemaVersion":"b"}'),/DUPLICATE/);
  const extra={...p,fetchUrl:'https://example.invalid'};await assert.rejects(replayConformance(extra),/INVALID_FIELDS/);
  const forged=structuredClone(p);forged.manifest.artifacts.observation='0x'+'0'.repeat(64);
  const{digest,...payload}=forged;forged.digest=hash('package',payload);
  await assert.rejects(replayConformance(forged),/MANIFEST_MISMATCH/);
  await assert.rejects(replayConformance(' '.repeat(8_000_001)),/SIZE_LIMIT/);
});
test('CF-09/IN-02 stale and superseded monitor records leave original captured F1 reports unchanged',async()=>{
  const{original,baseline,package:p}=await refixture;
  const observation=await observeOutcome(original,{id:'retained-now-stale',provenance:'CONTROLLED_EVM',evaluatedAt:latest(original.record)+3601,maxAgeSeconds:300});
  const stale=await compareConformance(baseline,observation);assert.equal(stale.freshness.status,'STALE');
  assert.equal(stale.semantic.status,'COMPATIBLE');assert.equal(stale.currentOperationAdmission,'NEVER_FROM_MONITOR');
  assert.equal(canonicalJson(stale.f1),canonicalJson(p.report.f1));
  const superseded=await observeOutcome(original,{id:'retained-superseded',provenance:'CONTROLLED_EVM',evaluatedAt:latest(original.record),maxAgeSeconds:300,supersededBy:'0x'+'a'.repeat(64)});
  assert.equal((await compareConformance(baseline,superseded)).freshness.status,'SUPERSEDED');
  assert.equal(canonicalJson(original),canonicalJson(await source()));
});
test('CF-09 later outcome evidence cannot be presented as known at original preflight time',async()=>{
  const{original,baseline}=await refixture;
  // Explicit synthetic timestamp variant, not a relabeled original capture.
  const record=structuredClone(original.record),{digest,...evidence}=record.executionEvidence;
  record.executionEvidence=await sealOutcomeEvidence({...evidence,acquiredAt:record.evaluatedAt+1});
  const observation=await observeOutcome(record,{id:'future-evidence-context',provenance:'SYNTHETIC_FIXTURE',evaluatedAt:record.evaluatedAt,maxAgeSeconds:300});
  const result=await compareConformance(baseline,observation);
  assert.equal(result.freshness.status,'UNKNOWN');assert.equal(result.semantic.status,'UNKNOWN');
  assert.ok(result.findings.some(f=>f.code==='OBSERVATION_TIME_CONFLICT'));
  assert.ok(!result.findings.some(f=>f.code==='PROFILE_COMPATIBLE_AT_CAPTURE'));
  assert.equal(result.f1.outcome.verdict,original.outcome.verdict);
});
test('CF-10/CF-11 actual separate process replays with networking disabled and no credential requirement',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-f2-offline-'));
  try{
    const{package:p}=await refixture,file=join(dir,'conformance-package.json');await writeFile(file,canonicalJson(p));
    const code=`import {readFileSync} from 'node:fs'; import {replayConformance} from './src/conformance-package.ts'; const p=await replayConformance(readFileSync(process.argv[1],'utf8')); console.log(JSON.stringify({digest:p.digest,verdict:p.report.f1.outcome.verdict,semantic:p.report.semantic.status}));`;
    const run=spawnSync(process.execPath,['--import','./scripts/offline-guard.mjs','--input-type=module','-e',code,file],{cwd:root,encoding:'utf8',timeout:30000,env:{PATH:process.env.PATH}});
    assert.equal(run.status,0,run.stdout+run.stderr);
    assert.deepEqual(JSON.parse(run.stdout),{digest:p.digest,verdict:'PASS',semantic:'COMPATIBLE'});
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('IN-09 isolated presentation escapes hostile evidence and contains no executable or network graph',async()=>{
  const{package:p}=await refixture,report=structuredClone(p.report);
  const hostile='</style><script>globalThis.leaked=true</script><img src="https://example.invalid/x">';
  report.findings[0].message=hostile;report.findings[0].actual=hostile;report.findings[0].action=hostile;report.findings[0].evidenceRefs=[hostile];
  const html=renderConformanceHtml(report);
  assert.ok(!html.includes(hostile));assert.ok(!html.includes('<script'));assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;script&gt;'));assert.match(html,/default-src 'none'/);assert.match(html,/form-action 'none'/);
  assert.equal(compatibilityView(p.report).originalF1.policyVerdict,'PASS');
  assert.equal(compatibilityView(p.report).dimensions.length,6);
});
test('IN-09 actual upstream request ID stays inert through comparison and Markdown package export',async()=>{
  const original=JSON.parse(await readFile(new URL('../docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json',import.meta.url),'utf8'));
  // Explicitly synthetic upstream text; no report is hand-edited and no URL is fetched.
  const record=structuredClone(original.record),body=JSON.parse(record.quote.responseText);
  const hostile='![x](https://example.invalid/x)';body.requestId=hostile;
  const responseText=JSON.stringify(body),quote=record.quote,prepared=record.prepared;
  record.quote=await recordQuote(record.operation,{revision:quote.revision,acquiredAt:quote.acquiredAt,source:quote.source,requestText:quote.requestText,responseText,approval:quote.approval});
  record.prepared=await prepareExecution(record.operation,record.quote,prepared.transaction,prepared.preparedAt,prepared.acquisition);
  record.registrations=[];record.executionEvidence=null;
  const baseline=await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const options={id:'synthetic-markdown-export',provenance:'SYNTHETIC_FIXTURE',evaluatedAt:latest(record),maxAgeSeconds:300};
  const previous=await observeOutcome(original,{...options,id:'retained-markdown-comparison',provenance:'RETAINED_TRADING_API'});
  const observation=await observeOutcome(record,options);
  const p=await exportConformancePackage(baseline,observation,previous),files=await conformancePackageFiles(p);
  assert.equal(p.report.semantic.status,'COMPATIBLE');assert.equal(p.report.comparison.status,'EXPECTED_VARIATION');
  assert.equal(p.report.findings.find(f=>f.code==='OBSERVED_VALUE_CHANGED'&&f.invariant==='comparison.quoteRequestId')?.actual,hostile);
  assert.equal(p.observation.input.quote.responseText,responseText);
  const exported=JSON.parse(files['conformance-package.json']);
  assert.equal(exported.observation.input.quote.responseText,responseText);
  assert.equal(JSON.parse(exported.observation.input.quote.responseText).requestId,hostile);
  assert.equal((await replayConformance(exported)).digest,p.digest);
  assert.ok(!files['compatibility.html'].includes('<img'));
  assert.ok(!files['compatibility.html'].includes('src="https://example.invalid/x"'));
  assert.ok(!files['compatibility.md'].includes(hostile),'Export must not retain active Markdown image syntax');
  assert.ok(files['compatibility.md'].includes('\\[x\\]'),'The image label must be literal, not an active Markdown link');
});
