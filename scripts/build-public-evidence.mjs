// Curated, immutable original downloads plus a deterministic convenience view.
// The browser recomputes from packages; presentation.json is never an authority.
import {readFileSync,writeFileSync,readdirSync,lstatSync,existsSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {canonicalJson,parseJson} from '../src/json-codec.ts';
import {deriveDisplay,replayPublicPackage} from '../src/public-demo.ts';
import {guardConformanceEvidence} from '../src/conformance-observation.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),check=process.argv.includes('--check');
if(process.argv.slice(2).some(a=>a!=='--check'))throw new Error('PUBLIC_EVIDENCE_BUILD_USAGE');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const definition=parseJson(readFileSync(resolve(root,'scripts/public-evidence-inputs.json'),'utf8'));
const raw=new Map(),assets=[];
for(const entry of [...definition.packages,...definition.captures]){
  if(!/^(?:demo-evidence\/(?:evidence|captures)\/|evidence\/)[a-z0-9.-]+$/.test(entry.path))throw new Error('PUBLIC_EVIDENCE_PATH');
  const file=resolve(root,'web',entry.path),info=lstatSync(file);
  if(!info.isFile()||info.isSymbolicLink())throw new Error('PUBLIC_EVIDENCE_FILE_TYPE');
  const bytes=readFileSync(file);
  if(bytes.length!==entry.bytes||sha256(bytes)!==entry.sha256)throw new Error('PUBLIC_EVIDENCE_ORIGINAL_BYTES: '+entry.id);
  assets.push({path:entry.path,bytes:bytes.length,sha256:sha256(bytes)});
  if(entry.kind){
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),parsed=parseJson(text,8_000_000);
    guardConformanceEvidence(parsed);
    if(parsed.digest!==entry.packageDigest)throw new Error('PUBLIC_EVIDENCE_PACKAGE_IDENTITY');
    const replay=await replayPublicPackage(text);
    if(replay.kind!==entry.kind||replay.status!=='REPRODUCED')throw new Error('PUBLIC_EVIDENCE_REPLAY_KIND');
    raw.set(entry.id,{text,replay});
  }
}
const recordingPath='demo-evidence/source-recording-manifest.json',recording=readFileSync(resolve(root,'web',recordingPath));
if(sha256(recording)!==definition.sourceRecordingManifestSha256)throw new Error('PUBLIC_EVIDENCE_RECORDING_MANIFEST');
assets.push({path:recordingPath,bytes:recording.length,sha256:sha256(recording)});
const capital=raw.get('payday-capital'),parsedCapital=parseJson(capital.text);
if(parsedCapital.sourceRevision!==definition.sourceRevision)throw new Error('PUBLIC_EVIDENCE_SOURCE_REVISION');
const catalog={schemaVersion:'aftercheck.public-evidence-catalog.v1',mode:'RETAINED_CONTROLLED_EVM',
  sourceRevision:definition.sourceRevision,sourceTree:definition.sourceTree,recordedAtStart:definition.recordedAtStart,recordedAtEnd:definition.recordedAtEnd,
  packages:definition.packages,captures:definition.captures,checkpoints:definition.checkpoints,
  maximumImportBytes:8_000_000,executionAuthorized:false,liveCoordination:false,publicAcquisitionRequests:0,
  limitations:[
    'These are retained actual disposable local EVM observations and explicitly labeled synthetic conformance cases. No public chain or real funds are used by this page.',
    'Browser replay recomputes complete reports at captured times; it creates no reservations, current capacity, live quote or execution authority.',
    'The separate adverse and positive controls are distinct experiments, never stages of the canonical Payday Clock operation.',
    'The coordinator package contains the frozen reserve policy and original event history. Operator authoring database and private session records are excluded.',
    'Local actor, source and timestamp records are producer claims, not independently witnessed consent or consensus proofs.',
    'Original packages and screenshots retain their exact bytes. Derived presentation data is a convenience projection; source packages remain authoritative.'
  ]};
const checkpoints=[];
for(const checkpoint of definition.checkpoints)checkpoints.push({...checkpoint,display:await deriveDisplay(capital.text,checkpoint.sequence)});
const presentation={schemaVersion:'aftercheck.public-evidence-presentation.v1',sourceRevision:definition.sourceRevision,
  packageDigest:parsedCapital.digest,derivedBy:'src/public-demo.ts#deriveDisplay',authority:'CONVENIENCE_ONLY_RECOMPUTE_SOURCE_PACKAGE',checkpoints};
const outputs=new Map([
  ['demo-evidence/catalog.json',JSON.stringify(catalog,null,2)+'\n'],
  ['demo-evidence/presentation.json',canonicalJson(presentation)+'\n']
]);
for(const[path,text]of outputs)assets.push({path,bytes:Buffer.byteLength(text),sha256:sha256(text)});
const allowed=new Set(assets.filter(a=>a.path.startsWith('demo-evidence/')).map(a=>a.path));
allowed.add('demo-evidence/public-evidence-manifest.json');
function walk(directory){for(const e of readdirSync(directory,{withFileTypes:true})){
  const path=resolve(directory,e.name);
  if(e.isSymbolicLink()||!e.isDirectory()&&!e.isFile())throw new Error('PUBLIC_EVIDENCE_UNSAFE_TYPE');
  if(e.isDirectory())walk(path);else if(!allowed.has(relative(resolve(root,'web'),path).replaceAll('\\','/')))throw new Error('PUBLIC_EVIDENCE_UNLISTED_ASSET');
}}
walk(resolve(root,'web/demo-evidence'));
const manifest={schemaVersion:'aftercheck.public-evidence-build.v1',sourceRevision:definition.sourceRevision,
  inputDefinitionSha256:sha256(readFileSync(resolve(root,'scripts/public-evidence-inputs.json'))),
  generatorSha256:sha256(readFileSync(fileURLToPath(import.meta.url))),
  projectionSourceSha256:sha256(readFileSync(resolve(root,'src/public-demo.ts'))),
  originalPackagesChanged:false,independentReplayPerformed:true,assets:assets.sort((a,b)=>a.path.localeCompare(b.path,'en')),
  maximumAdditionalBytes:8*1024*1024,maximumReplayGraphBytes:256_000,originalInspectorOutcomeBudgetBytes:3*1024*1024};
outputs.set('demo-evidence/public-evidence-manifest.json',JSON.stringify(manifest,null,2)+'\n');
const bytes=assets.filter(a=>a.path.startsWith('demo-evidence/')).reduce((n,a)=>n+a.bytes,0)+Buffer.byteLength(outputs.get('demo-evidence/public-evidence-manifest.json'));
if(bytes>manifest.maximumAdditionalBytes)throw new Error('PUBLIC_EVIDENCE_ADDITIVE_BUDGET');
const failures=[];
for(const[path,text]of outputs){const file=resolve(root,'web',path);if(check){if(!existsSync(file)||readFileSync(file,'utf8')!==text)failures.push(path);}else writeFileSync(file,text);}
if(failures.length)throw new Error('PUBLIC_EVIDENCE_STALE: '+failures.join(', '));
console.log(JSON.stringify({mode:check?'CHECKED':'BUILT',packages:definition.packages.length,checkpoints:checkpoints.length,additionalBytes:bytes,maximumAdditionalBytes:manifest.maximumAdditionalBytes}));
