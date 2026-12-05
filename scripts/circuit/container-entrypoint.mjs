#!/usr/bin/env node
/** Fixed hosted entry point. Verification never opens a database or calls Circuit. */
import {readFileSync,lstatSync,readdirSync,realpathSync,existsSync} from 'node:fs';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {isIP} from 'node:net';

const origin='https://aftercheck-control-tower-p5fhe.ondigitalocean.app';
const appId='control-tower-prod1';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw new Error(code);};
const safePath=path=>typeof path==='string'&&/^[A-Za-z0-9_./-]+$/.test(path)&&!path.startsWith('/')&&
  !path.split('/').some(part=>!part||part==='.'||part==='..');
function safeBytes(root,path,limit=8_000_000){
  if(!safePath(path))fail('CIRCUIT_CONTAINER_PATH');
  const file=resolve(root,path),stat=lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>limit||realpathSync(file)!==file)fail('CIRCUIT_CONTAINER_FILE');
  return readFileSync(file);
}

export function verifyContainerContents(root,{buildContext=false}={}){
  root=resolve(root);
  const manifest=JSON.parse(safeBytes(root,'circuit-container.json',128_000));
  const {contextDigest,...definition}=manifest;
  if(manifest.schemaVersion!=='aftercheck.circuit-container.v1'||
    contextDigest!==hash('aftercheck.circuit-container.v1\n'+JSON.stringify(definition))||
    !/^[a-f0-9]{40}$/.test(manifest.sourceSha??'')||manifest.defaultHostedLinking!=='HELD'||
    manifest.financialAuthority!=='NONE'||manifest.publicOrigin!==origin||manifest.appId!==appId||
    manifest.nodeVersion!=='24.22.3'||!Array.isArray(manifest.files)||manifest.files.length>512)
    fail('CIRCUIT_CONTAINER_MANIFEST');
  const paths=new Set(['circuit-container.json']);let total=0;
  for(const entry of manifest.files){
    if(!safePath(entry.path)||paths.has(entry.path)||!['BUILD','RUNTIME'].includes(entry.scope)||
      !Number.isSafeInteger(entry.bytes)||entry.bytes<1||!/^[a-f0-9]{64}$/.test(entry.sha256??''))fail('CIRCUIT_CONTAINER_MANIFEST');
    if(entry.scope==='BUILD'){
      if(!['Dockerfile','.dockerignore'].includes(entry.path))fail('CIRCUIT_CONTAINER_MANIFEST');
      if(buildContext||existsSync(resolve(root,entry.path))){
        const bytes=safeBytes(root,entry.path);
        if(bytes.length!==entry.bytes||hash(bytes)!==entry.sha256)fail('CIRCUIT_CONTAINER_INTEGRITY');
      }
      paths.add(entry.path);continue;
    }
    if(entry.path!=='container-entrypoint.mjs'&&!/^(?:runtime|public|hosted)\//.test(entry.path))fail('CIRCUIT_CONTAINER_MANIFEST');
    const bytes=safeBytes(root,entry.path);
    if(bytes.length!==entry.bytes||hash(bytes)!==entry.sha256)fail('CIRCUIT_CONTAINER_INTEGRITY');
    total+=bytes.length;paths.add(entry.path);
  }
  if(total>15*1024*1024||!paths.has('runtime/bin/circuit.mjs')||!paths.has('runtime/circuit-runtime.json')||
    !paths.has('public/release.json')||!paths.has('hosted/circuit-shell.json')||!paths.has('container-entrypoint.mjs'))
    fail('CIRCUIT_CONTAINER_MANIFEST');
  let count=0;
  function inventory(directory){
    for(const entry of readdirSync(directory,{withFileTypes:true})){
      if(++count>650)fail('CIRCUIT_CONTAINER_INVENTORY');
      const file=resolve(directory,entry.name),path=relative(root,file).split(sep).join('/');
      if(entry.isSymbolicLink())fail('CIRCUIT_CONTAINER_INVENTORY');
      // npm ci installs this separately from the independently pinned production lock.
      if(path==='runtime/node_modules'){if(buildContext||!entry.isDirectory())fail('CIRCUIT_CONTAINER_INVENTORY');continue;}
      if(entry.isDirectory())inventory(file);
      else if(!entry.isFile()||!paths.has(path))fail('CIRCUIT_CONTAINER_UNLISTED_FILE');
    }
  }
  inventory(root);
  return manifest;
}

export function hostedContainerConfiguration(manifest,env){
  if(env.CIRCUIT_SOURCE_SHA!==undefined&&env.CIRCUIT_SOURCE_SHA!==manifest.sourceSha||
    env.CIRCUIT_APP_ID!==undefined&&env.CIRCUIT_APP_ID!==appId)fail('CIRCUIT_CONTAINER_IDENTITY');
  const enabled=env.CIRCUIT_HOSTED_LINKING_ENABLED??'false';
  if(!['false','true'].includes(enabled))fail('CIRCUIT_CONTAINER_LINKING_CONFIGURATION');
  const peers=env.CIRCUIT_TRUSTED_PROXY_ADDRESSES?.split(',');
  if(!Array.isArray(peers)||peers.length<1||peers.length>16||new Set(peers).size!==peers.length||
    peers.some(peer=>!isIP(peer)||['0.0.0.0','::'].includes(peer)))fail('CIRCUIT_CONTAINER_PROXY_REQUIRED');
  if(!/^[a-f0-9]{64}$/.test(env.CIRCUIT_OPERATOR_ACCESS_CODE??'')||
    typeof env.CIRCUIT_DATABASE_URL!=='string'||!env.CIRCUIT_DATABASE_URL||
    typeof env.CIRCUIT_DATABASE_CA!=='string'||!env.CIRCUIT_DATABASE_CA.includes('-----BEGIN CERTIFICATE-----'))
    fail('CIRCUIT_CONTAINER_SECRETS_REQUIRED');
  return {args:['--database','postgres','--host','0.0.0.0','--port','8080','--origin',origin,
    '--trusted-proxy',peers.join(','),'--probe-host','0.0.0.0','--probe-port','8081','--public-directory','../public'],
    environment:{CIRCUIT_SOURCE_SHA:manifest.sourceSha,CIRCUIT_APP_ID:appId,CIRCUIT_HOSTED_LINKING_ENABLED:enabled}};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const root=dirname(fileURLToPath(import.meta.url));
    if(process.versions.node!=='24.22.3')fail('CIRCUIT_CONTAINER_NODE_VERSION');
    const manifest=verifyContainerContents(root),args=process.argv.slice(2);
    if(args.length===1&&args[0]==='--verify-artifact'){
      process.stdout.write(JSON.stringify({type:'CIRCUIT_CONTAINER_VERIFIED',sourceSha:manifest.sourceSha,
        contextDigest:manifest.contextDigest,runtimeArtifactDigest:manifest.runtimeArtifactDigest,
        defaultHostedLinking:'HELD',providerRequests:0,uid:process.getuid?.()??null})+'\n');
    }else{
      if(args.length)fail('CIRCUIT_CONTAINER_USAGE');
      const configuration=hostedContainerConfiguration(manifest,process.env);
      Object.assign(process.env,configuration.environment);
      process.chdir(resolve(root,'runtime'));
      process.argv=[process.execPath,resolve(root,'runtime/bin/circuit.mjs'),...configuration.args];
      // Fixed reviewed module; no arbitrary command, local-ledger option or request proxy.
      await import('./runtime/bin/circuit.mjs');
    }
  }catch(error){
    process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_CONTAINER_FAILED')+'\n');
    process.exitCode=1;
  }
}
