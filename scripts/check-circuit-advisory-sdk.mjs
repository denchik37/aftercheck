#!/usr/bin/env node
/** Explicit, credential-free SDK retrieval and typecheck. Does not install or
 * execute Circuit CLI/agent code, contact partner API or upload a strategy. */
import {readFile,writeFile,mkdir,mkdtemp,lstat} from 'node:fs/promises';
import {resolve,dirname,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {loadAdvisorySources} from './circuit-advisory-sources.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sdkUrl='https://api.circuit.org/dev/sdk.d.ts';
const expectedSha256='285819115d665434675209fc0d48f1623f689baeda97c5ddd3b752216e3678de';
const maximumBytes=262_144,timeoutMs=15_000;
const args=process.argv.slice(2);
if(!(args.length===1&&args[0]==='--fetch-public')&&!(args.length===2&&args[0]==='--sdk-file'))
  throw new Error('Use --fetch-public for one fixed unauthenticated GET, or --sdk-file <already downloaded declarations>');
function git(...args){const result=spawnSync('git',args,{cwd:root,encoding:'utf8'});if(result.status!==0)throw new Error('Source identity unavailable');return result.stdout.trim();}
if(git('status','--porcelain','--untracked-files=normal'))throw new Error('A clean committed source tree is required');
const sourceSha=git('rev-parse','HEAD'),sourceTree=git('rev-parse','HEAD^{tree}');
if(!/^[a-f0-9]{40}$/.test(sourceSha)||!/^[a-f0-9]{40}$/.test(sourceTree))throw new Error('Invalid source identity');
let bytes;
if(args[0]==='--sdk-file'){
  const path=resolve(args[1]),stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>maximumBytes)throw new Error('SDK file must be a bounded regular file');
  bytes=await readFile(path);
}else{
  const controller=new AbortController();let reader,timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();void reader?.cancel().catch(()=>{});reject(new Error('SDK retrieval deadline'));},timeoutMs);});
  try{
    bytes=await Promise.race([(async()=>{
      const response=await fetch(sdkUrl,{redirect:'error',credentials:'omit',cache:'no-store',signal:controller.signal,headers:{'Accept':'text/plain'}});
      if(response.status!==200||response.redirected||response.url!==sdkUrl||!response.body)throw new Error('SDK public retrieval failed');
      const length=response.headers.get('content-length');if(length!==null&&(!/^[0-9]+$/.test(length)||Number(length)>maximumBytes))throw new Error('SDK response size limit');
      reader=response.body.getReader();const chunks=[];let total=0;
      while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maximumBytes)throw new Error('SDK response size limit');chunks.push(value);}
      return Buffer.concat(chunks,total);
    })(),deadline]);
  }finally{clearTimeout(timer);controller.abort();void reader?.cancel().catch(()=>{});}
}
if(bytes.length>maximumBytes)throw new Error('SDK response size limit');
const sdkSha256=createHash('sha256').update(bytes).digest('hex');
if(sdkSha256!==expectedSha256)throw new Error('SDK digest changed; review and requalification required');
const declaration=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const output=join(root,'output');await mkdir(output,{recursive:true});if((await lstat(output)).isSymbolicLink())throw new Error('Symlink output refused');
const directory=await mkdtemp(join(output,'circuit-sdk-check-'));await mkdir(join(directory,'shared'));
const writes=await loadAdvisorySources(root);
for(const item of writes)await writeFile(join(directory,item.target),item.content,{flag:'wx'});
await writeFile(join(directory,'circuit-sdk.d.ts'),declaration,{flag:'wx'});
await writeFile(join(directory,'package.json'),'{"private":true,"type":"module"}\n',{flag:'wx'});
const compilerPackage=JSON.parse(await readFile(join(root,'node_modules/typescript/package.json'),'utf8'));
if(compilerPackage.version!=='5.9.3')throw new Error('Use the pinned repository TypeScript compiler');
const command=[join(root,'node_modules/typescript/bin/tsc'),'--noEmit','--strict','--skipLibCheck','--target','ES2023','--lib','ES2023,DOM,DOM.Iterable',
  '--module','NodeNext','--moduleResolution','NodeNext','--allowImportingTsExtensions','--types','node',join(directory,'index.ts'),join(directory,'circuit-sdk.d.ts')];
const result=spawnSync(process.execPath,command,{cwd:root,encoding:'utf8',timeout:30_000,maxBuffer:65_536});
const report={schemaVersion:'aftercheck.circuit-sdk-typecheck.v1',sourceSha,sourceTree,sdkUrl,sdkSha256,sdkBytes:bytes.length,
  compilerVersion:compilerPackage.version,scope:'ENTRY_AND_CLIENT_TYPES_AGAINST_PINNED_OFFICIAL_DECLARATIONS',
  sdkInternalsChecked:false,circuitCliCheckExecuted:false,agentExecuted:false,uploaded:false,authenticatedRequests:0,
  publicRequests:args[0]==='--fetch-public'?1:0,status:result.status===0?'PASSED':'FAILED',
  files:writes.map(({source,target,sourceSha256,sha256})=>({source,target,sourceSha256,sha256}))};
await writeFile(join(directory,'typecheck.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({...report,reportPath:relative(root,join(directory,'typecheck.json'))},null,2)+'\n');
if(result.status!==0){
  process.stderr.write((result.stdout??'')+(result.stderr??''));
  if(result.error)process.stderr.write('SDK typecheck execution failed.\n');
  process.exitCode=1;
}
