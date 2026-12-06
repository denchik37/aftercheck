// Deterministic, credential-free static release assembly. The provider and CI
// execute this same allowlisted build at the same exact Git source revision.
import {readFileSync,writeFileSync,lstatSync,existsSync,mkdirSync,rmSync,renameSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const arguments_=process.argv.slice(2);
if(arguments_.some(a=>a!=='--allow-dirty'))throw new Error('PUBLIC_BUILD_USAGE');
const allowDirty=arguments_.includes('--allow-dirty');
if(Number(process.versions.node.split('.')[0])!==24)throw new Error('PUBLIC_BUILD_REQUIRES_NODE_24');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const git=args=>spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10_000});
const headResult=git(['rev-parse','HEAD']),head=headResult.status===0?headResult.stdout.trim():null;
const supplied=process.env.PUBLIC_RELEASE_SOURCE_SHA;
if(supplied!==undefined&&!/^[a-f0-9]{40}$/.test(supplied))throw new Error('PUBLIC_BUILD_SOURCE_INVALID');
if(head&&supplied&&head!==supplied)throw new Error('PUBLIC_BUILD_SOURCE_MISMATCH');
const sourceSha=supplied??head;
if(!sourceSha||!/^[a-f0-9]{40}$/.test(sourceSha))throw new Error('PUBLIC_BUILD_SOURCE_UNAVAILABLE');
const status=git(['status','--porcelain','--untracked-files=normal']);
if(status.status!==0)throw new Error('PUBLIC_BUILD_WORKTREE_UNAVAILABLE');
const dirty=Boolean(status.stdout.trim());
if(dirty&&!allowDirty)throw new Error('PUBLIC_BUILD_UNCOMMITTED_SOURCE');
if(supplied&&dirty)throw new Error('PUBLIC_BUILD_PROVIDER_SOURCE_DIRTY');

function safe(path){return typeof path==='string'&&/^[a-zA-Z0-9_./-]+$/.test(path)&&!path.startsWith('/')&&!path.split('/').some(s=>s===''||s==='.'||s==='..');}
function sourceBytes(path){
  if(!safe(path))throw new Error('PUBLIC_BUILD_PATH');
  let directory=root;
  for(const part of path.split('/')){directory=resolve(directory,part);const info=lstatSync(directory);if(info.isSymbolicLink())throw new Error('PUBLIC_BUILD_SYMLINK');}
  const info=lstatSync(directory);if(!info.isFile()||info.size>8_000_000)throw new Error('PUBLIC_BUILD_FILE_TYPE_OR_SIZE');
  return readFileSync(directory);
}
const json=path=>JSON.parse(sourceBytes(path).toString('utf8'));
const selected=new Map();
const linkedCore=new Map();
function add(path,binding=null,sourcePath='web/'+path){
  if(!safe(path))throw new Error('PUBLIC_BUILD_OUTPUT_PATH');
  const bytes=sourceBytes(sourcePath);
  if(binding&&(bytes.length!==binding.bytes||sha256(bytes)!==binding.sha256))throw new Error('PUBLIC_BUILD_ASSET_INTEGRITY: '+path);
  if(selected.has(path)&&!selected.get(path).equals(bytes))throw new Error('PUBLIC_BUILD_DUPLICATE_ASSET');
  selected.set(path,bytes);
}
const fixed=[
  'index.html','public-demo.js','public-demo.css','public-replay-worker.js','control-tower.css',
  'public-experience.js','treasury-workspace.js','treasury-workspace.css',
  'circuit-panel.js','circuit-panel.css','circuit-replay-worker.js',
  'developers.html','developers.css','developers.js',
  'inspector.html','workspace.css','outcomes.html','outcomes.css','report-viewer.html',
  'evidence/sepolia.json','evidence/outcome-accepted.json','evidence/outcome-violation.json',
  'evidence/outcome-mismatch.json','evidence/outcome-unknown.json','evidence/outcome-protection-gap.json','evidence/outcome-protected-positive.json',
  'samples/pass.json','samples/input-cap-violation.json','samples/output-threshold-violation.json','samples/reserve-unknown.json'
];
for(const path of fixed)add(path);
// The public URL opens retained mode; the original local operator page and
// server remain unchanged in source and continue to use their authenticated UI.
add('control-tower.html',null,'web/index.html');
for(const [path,schema,prefix]of[
  ['assets/browser-build.json','aftercheck.browser-build.v1','assets/'],
  ['demo-assets/public-build.json','aftercheck.public-replay-build.v1','demo-assets/'],
  ['circuit-assets/circuit-build.json','aftercheck.circuit-replay-build.v1','circuit-assets/'],
  ['demo-evidence/public-evidence-manifest.json','aftercheck.public-evidence-build.v1',null],
  ['developer-reference-manifest.json','aftercheck.developer-reference-build.v1',null]
]){
  const manifest=json('web/'+path);
  if(manifest.schemaVersion!==schema||!Array.isArray(manifest.assets)||manifest.assets.length>100)throw new Error('PUBLIC_BUILD_MANIFEST');
  for(const asset of manifest.assets){
    if(prefix&&!asset.path.startsWith(prefix))throw new Error('PUBLIC_BUILD_MANIFEST_SCOPE');
    if(!prefix){
      const permitted=path==='developer-reference-manifest.json'?/^(developer-reference\.json$|developer-schemas\.json$|developer-guides\/[a-z-]+\.md$|developer-evidence\/f7-originals\.tar\.xz$)/:/^(demo-evidence\/|evidence\/outcome-(unknown|mismatch)\.json$)/;
      if(!permitted.test(asset.path))throw new Error('PUBLIC_BUILD_EVIDENCE_SCOPE');
    }
    if(!/^[a-f0-9]{64}$/.test(asset.sha256)||!Number.isSafeInteger(asset.bytes)||asset.bytes<0)throw new Error('PUBLIC_BUILD_MANIFEST_VALUE');
    add(asset.path,asset);
    if(path==='assets/browser-build.json')linkedCore.set(asset.path,asset);
  }
  for(const source of manifest.sources??[]){if(sha256(sourceBytes(source.path))!==source.sha256)throw new Error('PUBLIC_BUILD_SOURCE_GRAPH_STALE');}
  if(path==='assets/browser-build.json'&&sha256(sourceBytes('scripts/build-browser.mjs'))!==manifest.generatorDigest)throw new Error('PUBLIC_BUILD_GENERATOR_STALE');
  if(path==='demo-assets/public-build.json'&&sha256(sourceBytes('scripts/build-public-replay.mjs'))!==manifest.generatorDigest)throw new Error('PUBLIC_BUILD_GENERATOR_STALE');
  if(path==='circuit-assets/circuit-build.json'&&sha256(sourceBytes('scripts/build-circuit-replay.mjs'))!==manifest.generatorDigest)throw new Error('PUBLIC_BUILD_GENERATOR_STALE');
  if(path==='developer-reference-manifest.json'&&sha256(sourceBytes('scripts/build-developer-reference.mjs'))!==manifest.generatorSha256)throw new Error('PUBLIC_BUILD_DEVELOPER_SOURCE_STALE');
  if(path==='demo-evidence/public-evidence-manifest.json'){
    for(const[file,expected]of[['scripts/public-evidence-inputs.json',manifest.inputDefinitionSha256],['scripts/build-public-evidence.mjs',manifest.generatorSha256],['src/public-demo.ts',manifest.projectionSourceSha256]]){
      if(sha256(sourceBytes(file))!==expected)throw new Error('PUBLIC_BUILD_EVIDENCE_SOURCE_STALE');
    }
  }
  for(const core of manifest.linkedCoreAssets??[]){
    const binding=linkedCore.get(core.path);
    if(!binding||core.bytes!==binding.bytes||core.sha256!==binding.sha256)throw new Error('PUBLIC_BUILD_LINKED_CORE_SCOPE');
    add(core.path,core);
  }
  add(path);
}
const catalog=json('web/demo-evidence/catalog.json');
for(const entry of [...catalog.packages,...catalog.captures]){
  if(!selected.has(entry.path)||sha256(selected.get(entry.path))!==entry.sha256||selected.get(entry.path).length!==entry.bytes)throw new Error('PUBLIC_BUILD_CATALOG_BINDING');
}
const totalBytes=[...selected.values()].reduce((n,b)=>n+b.length,0);
if(totalBytes>12*1024*1024)throw new Error('PUBLIC_BUILD_TOTAL_BUDGET');
const release={schemaVersion:'aftercheck.public-release.v1',sourceSha,version:json('package.json').version,
  mode:'RETAINED_EVIDENCE_BROWSER_VERIFICATION',uncommittedCandidate:dirty,
  financialAuthority:'NONE',liveCoordination:false,publicFinancialAcquisition:false,
  evidenceProvenance:{canonicalSourceSha:catalog.sourceRevision,recordedAtStart:catalog.recordedAtStart,recordedAtEnd:catalog.recordedAtEnd,
    originalPackages:catalog.packages.map(p=>({id:p.id,kind:p.kind,sha256:p.sha256,packageDigest:p.packageDigest,provenance:p.provenance}))},
  files:[...selected].map(([path,bytes])=>({path,bytes:bytes.length,sha256:sha256(bytes)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)};
const build=resolve(root,'build');
if(existsSync(build)&&(!lstatSync(build).isDirectory()||lstatSync(build).isSymbolicLink()))throw new Error('PUBLIC_BUILD_OUTPUT_TYPE');
mkdirSync(build,{recursive:true});
const temporary=resolve(build,'public-staging'),output=resolve(build,'public');
for(const path of [temporary,output])if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw new Error('PUBLIC_BUILD_OUTPUT_SYMLINK');
rmSync(temporary,{recursive:true,force:true});mkdirSync(temporary);
for(const[path,bytes]of selected){const outputPath=resolve(temporary,path);mkdirSync(dirname(outputPath),{recursive:true});writeFileSync(outputPath,bytes,{mode:0o644});}
writeFileSync(resolve(temporary,'release.json'),JSON.stringify(release,null,2)+'\n',{mode:0o644});
rmSync(output,{recursive:true,force:true});renameSync(temporary,output);
console.log(JSON.stringify({schemaVersion:release.schemaVersion,sourceSha,uncommittedCandidate:dirty,mode:release.mode,files:selected.size+1,bytes:totalBytes,output:'build/public'}));
