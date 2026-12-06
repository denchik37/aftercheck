#!/usr/bin/env node
/** Prepare a bounded Circuit runtime from an exact clean source. Does not deploy or contact a provider. */
import {readFileSync,writeFileSync,lstatSync,realpathSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {circuitRegistration,CIRCUIT_PRODUCTION_REDIRECT} from '../../src/circuit/registration.ts';

export const runtimeSources=Object.freeze([
  'bin/circuit.mjs',
  'src/circuit/http.mjs','src/circuit/hosted-shell.mjs','src/circuit/oauth.ts','src/circuit/registration.ts','src/circuit/server.mjs','src/circuit/service.mjs',
  'src/circuit/transport.ts','src/circuit/ledger.ts','src/circuit/sqlite-ledger.ts',
  'src/circuit/postgres-ledger.ts','src/circuit/ledger-transfer.ts',
  'src/circuit-contracts.ts','src/circuit-package.ts','src/json-codec.ts',
  'src/outcome-contracts.ts','src/outcome-router.ts','src/values.ts',
  // Pure offline native-envelope validation shared by outcome contracts. No
  // Gateway runtime, signer, agent transport or optional dependency is included.
  'src/gateway-preparation.ts','src/outcome-api-json.ts',
]);
const fixedBrowser=Object.freeze([
  'web/circuit.html','web/circuit-panel.js','web/circuit-panel.css','web/circuit-replay-worker.js',
  'web/control-tower.css','web/public-demo.css',
]);
const buildScript='scripts/circuit/prepare-hosted-runtime.mjs';
const builtins=new Set(['node:http','node:net','node:crypto','node:fs','node:fs/promises','node:path','node:url','node:sqlite']);
const packages=new Set(['pg','pg-cloudflare','pg-connection-string','pg-int8','pg-pool','pg-protocol','pg-types',
  'pgpass','postgres-array','postgres-bytea','postgres-date','postgres-interval','split2','xtend']);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw new Error(code);};
const safePath=path=>typeof path==='string'&&/^[A-Za-z0-9_./-]+$/.test(path)&&!path.startsWith('/')&&
  !path.split('/').some(part=>!part||part==='.'||part==='..');

function safeBytes(root,path,limit=2_000_000){
  if(!safePath(path))fail('CIRCUIT_RUNTIME_PATH');
  const file=resolve(root,path),info=lstatSync(file);
  if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>limit||realpathSync(file)!==file)fail('CIRCUIT_RUNTIME_FILE');
  return readFileSync(file);
}
function imports(path,bytes){
  const tree=ts.createSourceFile(path,bytes.toString('utf8'),ts.ScriptTarget.ESNext,true,
    path.endsWith('.ts')?ts.ScriptKind.TS:ts.ScriptKind.JS),dependencies=[];
  function visit(node){
    if(ts.isImportEqualsDeclaration(node)||ts.isCallExpression(node)&&
      (node.expression.kind===ts.SyntaxKind.ImportKeyword||ts.isIdentifier(node.expression)&&['require','eval','Function'].includes(node.expression.text)))
      fail('CIRCUIT_RUNTIME_DYNAMIC_CODE');
    if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier){
      if(!ts.isStringLiteral(node.moduleSpecifier))fail('CIRCUIT_RUNTIME_IMPORT');
      dependencies.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);return dependencies;
}
function productionDependencies(root){
  const originalPackage=safeBytes(root,'package.json'),originalLock=safeBytes(root,'package-lock.json');
  const source=JSON.parse(originalPackage),lock=JSON.parse(originalLock);
  if(source.type!=='module'||source.engines?.node!=='24.x'||Object.keys(source.dependencies??{}).join(',')!=='pg'||
    source.dependencies.pg!=='8.23.1'||lock.lockfileVersion!==3||!lock.packages||
    lock.packages['']?.dependencies?.pg!==source.dependencies.pg)fail('CIRCUIT_RUNTIME_DEPENDENCIES');
  const metadata={name:'aftercheck-circuit-runtime',version:source.version,private:true,type:'module',
    engines:{node:'24.x'},dependencies:{pg:source.dependencies.pg}};
  const selected={'':{name:metadata.name,version:metadata.version,dependencies:metadata.dependencies,engines:metadata.engines}};
  for(const [path,value]of Object.entries(lock.packages)){
    if(!path||value.dev===true)continue;
    const name=path.replace(/^node_modules\//,'');
    if(path!=='node_modules/'+name||!packages.has(name)||!/^\d+\.\d+\.\d+$/.test(value.version??'')||
      value.resolved!==`https://registry.npmjs.org/${name}/-/${name}-${value.version}.tgz`||
      !/^sha512-[A-Za-z0-9+/]+=*$/.test(value.integrity??'')||value.hasInstallScript||value.link)
      fail('CIRCUIT_RUNTIME_DEPENDENCIES');
    selected[path]=value;
  }
  if(Object.keys(selected).length!==packages.size+1)fail('CIRCUIT_RUNTIME_DEPENDENCIES');
  return {packageBytes:Buffer.from(JSON.stringify(metadata,null,2)+'\n'),
    lockBytes:Buffer.from(JSON.stringify({name:metadata.name,version:metadata.version,lockfileVersion:3,requires:true,packages:selected},null,2)+'\n'),
    originalPackageSha256:hash(originalPackage),originalLockSha256:hash(originalLock)};
}

export function prepareCircuitRuntime({root,destination,sourceSha}){
  root=resolve(root);destination=resolve(destination);
  if(Number(process.versions.node.split('.')[0])!==24||ts.version!=='5.9.3')fail('CIRCUIT_RUNTIME_BUILD_TOOL_VERSION');
  if(!/^[a-f0-9]{40}$/.test(sourceSha??''))fail('CIRCUIT_RUNTIME_SOURCE_REQUIRED');
  const git=args=>spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10_000});
  const revision=git(['rev-parse','HEAD']),status=git(['status','--porcelain','--untracked-files=normal']);
  if(revision.status!==0||revision.stdout.trim()!==sourceSha)fail('CIRCUIT_RUNTIME_SOURCE_MISMATCH');
  if(status.status!==0||status.stdout.trim())fail('CIRCUIT_RUNTIME_UNCOMMITTED_SOURCE');
  if(git(['ls-files','--error-unmatch','--','package.json','package-lock.json',buildScript]).status!==0)fail('CIRCUIT_RUNTIME_UNTRACKED_FILE');
  const output=relative(root,destination);
  if(!['build','output'].some(parent=>output.startsWith(parent+sep))||output.split(sep).some(part=>!part||part==='..'))fail('CIRCUIT_RUNTIME_OUTPUT_PATH');
  if(existsSync(destination))fail('CIRCUIT_RUNTIME_OUTPUT_EXISTS');
  let ancestor=dirname(destination);
  while(!existsSync(ancestor))ancestor=dirname(ancestor);
  if(!lstatSync(ancestor).isDirectory()||realpathSync(ancestor)!==ancestor)fail('CIRCUIT_RUNTIME_OUTPUT_PATH');
  const files=new Map();
  function add(path,binding=null){
    const bytes=safeBytes(root,path);
    if(binding&&(bytes.length!==binding.bytes||hash(bytes)!==binding.sha256))fail('CIRCUIT_RUNTIME_ASSET_INTEGRITY');
    const tracked=git(['ls-files','--error-unmatch','--',path]);
    if(tracked.status!==0)fail('CIRCUIT_RUNTIME_UNTRACKED_FILE');
    files.set(path,bytes);
  }
  for(const path of runtimeSources)add(path);
  for(const [path,bytes]of files)for(const dependency of imports(path,bytes)){
    if(builtins.has(dependency)||dependency==='pg')continue;
    if(!dependency.startsWith('./')&&!dependency.startsWith('../'))fail('CIRCUIT_RUNTIME_IMPORT');
    const resolved=relative(root,resolve(root,dirname(path),dependency)).split(sep).join('/');
    if(!runtimeSources.includes(resolved))fail('CIRCUIT_RUNTIME_UNREVIEWED_IMPORT');
  }
  for(const path of fixedBrowser)add(path);
  const core=JSON.parse(safeBytes(root,'web/assets/browser-build.json')),
    circuit=JSON.parse(safeBytes(root,'web/circuit-assets/circuit-build.json'));
  if(core.schemaVersion!=='aftercheck.browser-build.v1'||circuit.schemaVersion!=='aftercheck.circuit-replay-build.v1'||
    !Array.isArray(core.assets)||core.assets.length>100||!Array.isArray(circuit.assets)||circuit.assets.length!==2||
    !Array.isArray(circuit.linkedCoreAssets)||circuit.linkedCoreAssets.length>20)fail('CIRCUIT_RUNTIME_ASSET_MANIFEST');
  if(new Set(circuit.assets.map(entry=>entry.path)).size!==2)fail('CIRCUIT_RUNTIME_ASSET_MANIFEST');
  const coreBindings=new Map();
  for(const entry of core.assets){
    if(!/^assets\/[a-z0-9-]+\.js$/.test(entry.path)||coreBindings.has(entry.path))fail('CIRCUIT_RUNTIME_ASSET_MANIFEST');
    add('web/'+entry.path,entry);coreBindings.set(entry.path,entry);
  }
  for(const entry of circuit.assets){
    if(!['circuit-assets/circuit-contracts.js','circuit-assets/circuit-package.js'].includes(entry.path))fail('CIRCUIT_RUNTIME_ASSET_MANIFEST');
    add('web/'+entry.path,entry);
  }
  for(const entry of circuit.linkedCoreAssets){
    const known=coreBindings.get(entry.path);
    if(!known||known.bytes!==entry.bytes||known.sha256!==entry.sha256)fail('CIRCUIT_RUNTIME_ASSET_INTEGRITY');
  }
  for(const path of ['web/assets/browser-build.json','web/circuit-assets/circuit-build.json','LICENSE'])add(path);
  const deps=productionDependencies(root);
  files.set('package.json',deps.packageBytes);files.set('package-lock.json',deps.lockBytes);
  const entries=[...files].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([path,bytes])=>({path,bytes:bytes.length,sha256:hash(bytes)}));
  const bytes=entries.reduce((sum,entry)=>sum+entry.bytes,0);
  if(entries.length>100||bytes>2_000_000)fail('CIRCUIT_RUNTIME_SIZE_LIMIT');
  const definition={schemaVersion:'aftercheck.circuit-runtime.v1',sourceSha,ledgerSchemaVersion:1,
    apiVersion:'0.1',minimumNodeMajor:24,
    entrypoint:'bin/circuit.mjs',mode:'PAPER_ONLY',financialAuthority:'NONE',
    includesTreasuryRuntime:false,includesSigner:false,includesLedgerState:false,includesProviderCredentials:false,
    defaultHostedLinking:'HELD',registration:circuitRegistration(CIRCUIT_PRODUCTION_REDIRECT),
    sourcePackageSha256:deps.originalPackageSha256,sourceLockSha256:deps.originalLockSha256,
    builderSha256:hash(safeBytes(root,buildScript)),files:entries};
  const manifest={...definition,artifactDigest:hash('aftercheck.circuit-runtime.v1\n'+JSON.stringify(definition))};
  mkdirSync(destination,{recursive:true,mode:0o755});
  for(const [path,bytes]of files){const target=resolve(destination,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,bytes,{flag:'wx',mode:0o644});}
  writeFileSync(resolve(destination,'circuit-runtime.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o644});
  return manifest;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const args=process.argv.slice(2),values={};
    for(let i=0;i<args.length;i+=2){if(!['--source-sha','--out'].includes(args[i])||args[i+1]===undefined||values[args[i]])fail('CIRCUIT_RUNTIME_BUILD_USAGE');values[args[i]]=args[i+1];}
    const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
    const manifest=prepareCircuitRuntime({root,sourceSha:values['--source-sha'],destination:resolve(root,values['--out']??'build/circuit-runtime')});
    process.stdout.write(JSON.stringify({sourceSha:manifest.sourceSha,artifactDigest:manifest.artifactDigest,files:manifest.files.length,status:'PREPARED_NOT_DEPLOYED'})+'\n');
  }catch(error){process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_RUNTIME_BUILD_FAILED')+'\n');process.exitCode=1;}
}
