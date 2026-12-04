import {canonicalJson, parseJson} from './json-codec.ts';
import {exactFields, immutable, detach} from './outcome-contracts.ts';
import {requireRecord, hash32} from './values.ts';
import {parseConformanceBaseline, conformanceDigest} from './conformance-baseline.ts';
import {parseConformanceObservation} from './conformance-observation.ts';
import {compareConformance} from './conformance-compare.ts';
import {renderConformanceMarkdown, renderConformanceHtml, compatibilityView} from './conformance-presentation.ts';
import {CONFORMANCE_EVALUATOR, type ConformancePackage} from './conformance-contracts.ts';

export async function exportConformancePackage(baselineInput:unknown,observationInput:unknown,previousObservationInput:unknown|null=null):Promise<ConformancePackage>{
  const baseline=await parseConformanceBaseline(baselineInput),{observation}=await parseConformanceObservation(observationInput);
  const previousObservation=previousObservationInput===null?null:(await parseConformanceObservation(previousObservationInput)).observation;
  const report=await compareConformance(baseline,observation,previousObservation);
  const artifacts={baseline:baseline.digest,observation:observation.digest,previousObservation:await conformanceDigest('previous',previousObservation),report:report.digest};
  const manifest:ConformancePackage['manifest']={schemaVersion:'aftercheck.conformance-manifest.v1',hashAlgorithm:'SHA256_DOMAIN_CANONICAL_JSON',artifacts};
  const payload:Omit<ConformancePackage,'digest'>={schemaVersion:'aftercheck.conformance-package.v1',evaluatorVersion:CONFORMANCE_EVALUATOR,baseline,observation,previousObservation,report,manifest};
  return immutable({...payload,digest:await conformanceDigest('package',payload)});
}
/** Validates exact domains and recomputes F1 and F2; no clock, transport or IO. */
export async function replayConformance(input:unknown):Promise<ConformancePackage>{
  const supplied=requireRecord(typeof input==='string'?parseJson(input):detach(input),'conformance package');
  exactFields(supplied,['schemaVersion','evaluatorVersion','baseline','observation','previousObservation','report','manifest','digest']);
  if(supplied.schemaVersion!=='aftercheck.conformance-package.v1'||supplied.evaluatorVersion!==CONFORMANCE_EVALUATOR)throw new TypeError('CONFORMANCE_UNSUPPORTED_PACKAGE');
  const{digest,...payload}=supplied;
  if(hash32(digest)!==await conformanceDigest('package',payload))throw new TypeError('CONFORMANCE_PACKAGE_DIGEST_MISMATCH');
  const regenerated=await exportConformancePackage(supplied.baseline,supplied.observation,supplied.previousObservation);
  if(canonicalJson(supplied.report)!==canonicalJson(regenerated.report))throw new TypeError('CONFORMANCE_SUPPLIED_REPORT_MISMATCH');
  if(canonicalJson(supplied.manifest)!==canonicalJson(regenerated.manifest))throw new TypeError('CONFORMANCE_MANIFEST_MISMATCH');
  if(canonicalJson(supplied)!==canonicalJson(regenerated))throw new TypeError('CONFORMANCE_PACKAGE_CONTENT_MISMATCH');
  return regenerated;
}
export async function conformancePackageFiles(input:unknown):Promise<Record<string,string>>{
  const p=await replayConformance(input),json=(x:unknown)=>canonicalJson(x)+'\n';
  return {'conformance-package.json':json(p),'baseline.json':json(p.baseline),'observation.json':json(p.observation),'conformance.json':json(p.report),'compatibility-view.json':json(compatibilityView(p.report)),'compatibility.md':renderConformanceMarkdown(p.report),'compatibility.html':renderConformanceHtml(p.report),'README.txt':[
    'Aftercheck integration conformance package v1','',
    'Open compatibility.html locally for the actual report and next actions. It loads no scripts or network resources.',
    'The complete, bounded conformance-package.json is the authoritative portable replay input.',
    'Other files are convenience extracts. Replay recomputes all reports and rejects supplied-report tampering even after hashes are recomputed.',
    'Use the matching source revision and Node.js 24+. From the Aftercheck checkout:',
    'node --experimental-strip-types --import ./scripts/offline-guard.mjs bin/conformance.mjs replay /path/conformance-package.json /path/new-replay-directory',
    'PowerShell: use node.exe with the same arguments; paths containing spaces must be quoted.',
    'There is no network acquisition during replay, no automatic profile admission and no current execution permission.',
    'The original F1 interpretation remains at the retained evaluation time. F2 freshness belongs to its separate explicit comparison context.',
    'Observation labels and local timestamps are claims, not provider authentication or independent chronology. Digests bind retained content only.',
    'The package retains the original permitted source data and may contain private account-associated policy/evidence. Publication requires a separate content review.',
    'No archive extraction, executable scripts, arbitrary imported URLs or credential configuration is accepted by this format.',''
  ].join('\n')};
}
