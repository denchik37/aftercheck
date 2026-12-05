#!/usr/bin/env node
/** Prepare an executable, restricted Docker context. Does not build, push or deploy an image. */
import {readFileSync,writeFileSync,lstatSync,realpathSync,existsSync,mkdirSync,readdirSync,rmSync} from 'node:fs';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {prepareCircuitRuntime} from './prepare-hosted-runtime.mjs';
import {verifyContainerContents} from './container-entrypoint.mjs';
import {createCircuitHostedShell} from '../../src/circuit/hosted-shell.mjs';
import {validateManifest} from '../release/core.mjs';

// Official library/node tag API, observed 2026-12-05. Pin the multi-platform manifest, not a mutable tag alone.
export const CIRCUIT_NODE_IMAGE='node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530';
const builder='scripts/circuit/prepare-hosted-container.mjs',entrypoint='scripts/circuit/container-entrypoint.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw new Error(code);};
function bytes(path,limit=8_000_000){
  path=resolve(path);const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>limit||realpathSync(path)!==path)fail('CIRCUIT_CONTAINER_INPUT');
  return readFileSync(path);
}
function inventory(root,paths){
  let count=0;
  function visit(directory){for(const entry of readdirSync(directory,{withFileTypes:true})){
    if(++count>650||entry.isSymbolicLink())fail('CIRCUIT_CONTAINER_INPUT');
    const path=resolve(directory,entry.name),name=relative(root,path).split(sep).join('/');
    if(entry.isDirectory())visit(path);else if(!entry.isFile()||!paths.has(name))fail('CIRCUIT_CONTAINER_UNLISTED_INPUT');
  }}
  visit(root);
}
function dockerfile(sourceSha,runtimeArtifactDigest){
  return `FROM ${CIRCUIT_NODE_IMAGE} AS dependencies\nWORKDIR /dependency\nCOPY runtime/package.json runtime/package-lock.json ./\nRUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cache /tmp/aftercheck-npm && rm -rf /tmp/aftercheck-npm\n\n`+
    `FROM ${CIRCUIT_NODE_IMAGE}\nWORKDIR /opt/aftercheck\nENV NODE_ENV=production NODE_OPTIONS="" CIRCUIT_HOSTED_LINKING_ENABLED=false\n`+
    `LABEL org.opencontainers.image.source="https://github.com/denchik37/aftercheck" org.opencontainers.image.revision="${sourceSha}" org.aftercheck.runtime-digest="${runtimeArtifactDigest}"\n`+
    'COPY --from=dependencies --chown=0:0 /dependency/node_modules ./runtime/node_modules\n'+
    'COPY --chown=0:0 runtime/ ./runtime/\nCOPY --chown=0:0 public/ ./public/\nCOPY --chown=0:0 hosted/ ./hosted/\n'+
    'COPY --chown=0:0 container-entrypoint.mjs circuit-container.json ./\nUSER 1000:1000\n'+
    'RUN node --disable-warning=ExperimentalWarning --experimental-strip-types container-entrypoint.mjs --verify-artifact\n'+
    'EXPOSE 8080\nSTOPSIGNAL SIGTERM\nENTRYPOINT ["node","--disable-warning=ExperimentalWarning","--experimental-strip-types","container-entrypoint.mjs"]\n';
}

export function prepareHostedContainer({root,publicDirectory,destination,sourceSha}){
  root=resolve(root);publicDirectory=resolve(publicDirectory);destination=resolve(destination);
  const output=relative(root,destination);
  if(!/^[a-f0-9]{40}$/.test(sourceSha??'')||!['build','output'].some(parent=>output.startsWith(parent+sep))||
    output.split(sep).some(part=>!part||part==='..')||existsSync(destination))fail('CIRCUIT_CONTAINER_OUTPUT');
  let ancestor=dirname(destination);while(!existsSync(ancestor))ancestor=dirname(ancestor);
  if(!lstatSync(ancestor).isDirectory()||realpathSync(ancestor)!==ancestor)fail('CIRCUIT_CONTAINER_OUTPUT');
  const git=args=>spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10_000});
  if(git(['rev-parse','HEAD']).stdout.trim()!==sourceSha||git(['status','--porcelain','--untracked-files=normal']).stdout.trim())fail('CIRCUIT_CONTAINER_SOURCE');
  if(git(['ls-files','--error-unmatch','--',builder,entrypoint]).status!==0)fail('CIRCUIT_CONTAINER_SOURCE');
  const releaseBytes=bytes(resolve(publicDirectory,'release.json'),128_000),release=JSON.parse(releaseBytes);
  try{validateManifest(release,sourceSha);}catch{fail('CIRCUIT_CONTAINER_PUBLIC_RELEASE');}
  const publicFiles=new Map([['release.json',releaseBytes]]);
  for(const entry of release.files){
    const actual=bytes(resolve(publicDirectory,entry.path));
    if(actual.length!==entry.bytes||hash(actual)!==entry.sha256)fail('CIRCUIT_CONTAINER_PUBLIC_INTEGRITY');
    const sourcePath=entry.path==='control-tower.html'?'web/index.html':'web/'+entry.path;
    if(git(['ls-files','--error-unmatch','--',sourcePath]).status!==0||!actual.equals(bytes(resolve(root,sourcePath))))
      fail('CIRCUIT_CONTAINER_PUBLIC_SOURCE');
    publicFiles.set(entry.path,actual);
  }
  inventory(publicDirectory,new Set(publicFiles.keys()));
  const shell=createCircuitHostedShell({indexBytes:publicFiles.get('index.html'),releaseBytes});
  let created=false;
  try{
    mkdirSync(destination,{recursive:true});created=true;
    const runtime=prepareCircuitRuntime({root,destination:resolve(destination,'runtime'),sourceSha});
    for(const entry of runtime.files.filter(file=>file.path.startsWith('web/')&&file.path!=='web/circuit.html')){
      const publicFile=publicFiles.get(entry.path.slice(4));
      if(!publicFile||publicFile.length!==entry.bytes||hash(publicFile)!==entry.sha256)fail('CIRCUIT_CONTAINER_SHARED_ASSET');
    }
    const files=[];
    function add(path,value,scope='RUNTIME'){
      const target=resolve(destination,path);mkdirSync(dirname(target),{recursive:true});
      writeFileSync(target,value,{flag:'wx',mode:0o644});files.push({path,scope,bytes:Buffer.byteLength(value),sha256:hash(value)});
    }
    for(const entry of runtime.files)files.push({...entry,path:'runtime/'+entry.path,scope:'RUNTIME'});
    const runtimeManifest=bytes(resolve(destination,'runtime/circuit-runtime.json'),128_000);
    files.push({path:'runtime/circuit-runtime.json',scope:'RUNTIME',bytes:runtimeManifest.length,sha256:hash(runtimeManifest)});
    for(const [path,value]of publicFiles)add('public/'+path,value);
    add('hosted/circuit.html',shell.bytes);add('hosted/circuit-shell.json',JSON.stringify(shell.manifest,null,2)+'\n');
    add('container-entrypoint.mjs',bytes(resolve(root,entrypoint)));
    add('Dockerfile',dockerfile(sourceSha,runtime.artifactDigest),'BUILD');
    add('.dockerignore','**\n!Dockerfile\n!circuit-container.json\n!container-entrypoint.mjs\n!runtime/\n!runtime/**\n!public/\n!public/**\n!hosted/\n!hosted/**\nruntime/node_modules\n','BUILD');
    files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    const definition={schemaVersion:'aftercheck.circuit-container.v1',sourceSha,publicOrigin:'https://aftercheck-control-tower-p5fhe.ondigitalocean.app',
      appId:'control-tower-prod1',nodeVersion:'24.22.3',baseImage:CIRCUIT_NODE_IMAGE,runtimeArtifactDigest:runtime.artifactDigest,
      publicReleaseSha256:hash(releaseBytes),hostedShellArtifactDigest:shell.manifest.artifactDigest,
      defaultHostedLinking:'HELD',financialAuthority:'NONE',ledgerGrant:'control-tower-paper-qualification-2026-12-05',
      builderSha256:hash(bytes(resolve(root,builder))),files};
    const manifest={...definition,contextDigest:hash('aftercheck.circuit-container.v1\n'+JSON.stringify(definition))};
    writeFileSync(resolve(destination,'circuit-container.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o644});
    verifyContainerContents(destination,{buildContext:true});return manifest;
  }catch(error){if(created)rmSync(destination,{recursive:true,force:true});throw error;}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const args=process.argv.slice(2),values={};
    for(let i=0;i<args.length;i+=2){if(!['--source-sha','--public-directory','--out'].includes(args[i])||args[i+1]===undefined||values[args[i]])fail('CIRCUIT_CONTAINER_USAGE');values[args[i]]=args[i+1];}
    if(Object.keys(values).length!==3)fail('CIRCUIT_CONTAINER_USAGE');
    const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
    const result=prepareHostedContainer({root,sourceSha:values['--source-sha'],publicDirectory:resolve(root,values['--public-directory']),destination:resolve(root,values['--out'])});
    process.stdout.write(JSON.stringify({status:'CONTEXT_PREPARED_IMAGE_NOT_BUILT',sourceSha:result.sourceSha,contextDigest:result.contextDigest})+'\n');
  }catch(error){process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_CONTAINER_PREPARATION_FAILED')+'\n');process.exitCode=1;}
}
