/** Actual bounded Docker qualification. No image push, infrastructure mutation, secrets or provider calls. */
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {prepareHostedContainer,CIRCUIT_NODE_IMAGE} from './prepare-hosted-container.mjs';
import {prepareDigitalOceanCandidate} from './prepare-do-candidate.mjs';

const root=resolve('.'),context=resolve('build/circuit-container'),output=resolve('output/circuit-container');
const capture=(command,args,timeout=30_000)=>execFileSync(command,args,{cwd:root,encoding:'utf8',timeout,stdio:['ignore','pipe','pipe']}).trim();
const fail=code=>{throw new Error(code);};
let imageName;
try{
  const sourceSha=capture('git',['rev-parse','HEAD']);
  execFileSync(process.execPath,['scripts/build-public-release.mjs'],{cwd:root,stdio:'inherit',timeout:60_000});
  const manifest=prepareHostedContainer({root,publicDirectory:resolve('build/public'),destination:context,sourceSha});
  mkdirSync(output,{recursive:true});
  writeFileSync(resolve(output,'context.json'),JSON.stringify(manifest,null,2)+'\n');
  writeFileSync(resolve(output,'digitalocean-candidate.json'),JSON.stringify(prepareDigitalOceanCandidate({root,containerDirectory:context}),null,2)+'\n');
  imageName='aftercheck-circuit-controlled:'+sourceSha;
  execFileSync('docker',['build','--pull','--network','default','--tag',imageName,context],{cwd:root,stdio:'inherit',timeout:300_000});
  const inspection=JSON.parse(capture('docker',['image','inspect',imageName]))[0];
  if(!/^sha256:[a-f0-9]{64}$/.test(inspection.Id??'')||inspection.Config?.User!=='1000:1000'||
    inspection.Config?.Labels?.['org.opencontainers.image.revision']!==sourceSha||
    inspection.Config?.Labels?.['org.aftercheck.runtime-digest']!==manifest.runtimeArtifactDigest||
    JSON.stringify(inspection.Config?.Entrypoint)!==JSON.stringify(['node','--disable-warning=ExperimentalWarning','--experimental-strip-types','container-entrypoint.mjs']))
    fail('CIRCUIT_CONTAINER_IMAGE_IDENTITY');
  const bounded=['run','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges',
    '--pids-limit','64','--memory','128m'];
  const verified=JSON.parse(capture('docker',[...bounded,imageName,'--verify-artifact']));
  if(verified.sourceSha!==sourceSha||verified.contextDigest!==manifest.contextDigest||verified.uid!==1000||verified.providerRequests!==0)
    fail('CIRCUIT_CONTAINER_IMAGE_VERIFICATION');
  const refusal=spawnSync('docker',[...bounded,imageName],{encoding:'utf8',timeout:30_000});
  if(refusal.status!==1||refusal.stdout||refusal.stderr.trim()!=='CIRCUIT_CONTAINER_PROXY_REQUIRED')
    fail('CIRCUIT_CONTAINER_MISSING_CONFIGURATION');
  const checked=capture('docker',[...bounded,'--entrypoint','node',imageName,'--input-type=module','-e',
    "import{existsSync,writeFileSync,readFileSync}from'node:fs';"+
    "if(process.getuid()!==1000)process.exit(1);"+
    "for(const p of['.git','test','scripts','runtime/bin/circuit-ledger.mjs','runtime/bin/control-tower.mjs','runtime/src/capital-store.ts','runtime/output'])if(existsSync(p))process.exit(2);"+
    "const p=JSON.parse(readFileSync('runtime/package.json'));if(p.scripts||JSON.stringify(p.dependencies)!==JSON.stringify({pg:'8.23.1'}))process.exit(3);"+
    "try{writeFileSync('runtime/forbidden-write','x');process.exit(4)}catch(e){if(!['EACCES','EROFS'].includes(e.code))process.exit(5)}"+
    "console.log('CIRCUIT_CONTAINER_RESTRICTED_RUNTIME_VERIFIED')"]);
  if(checked!=='CIRCUIT_CONTAINER_RESTRICTED_RUNTIME_VERIFIED')fail('CIRCUIT_CONTAINER_RUNTIME_BOUNDARY');
  const result={schemaVersion:'aftercheck.circuit-container-qualification.v1',status:'VERIFIED_CONTROLLED_NOT_DEPLOYED',sourceSha,
    baseImage:CIRCUIT_NODE_IMAGE,imageId:inspection.Id,imageIdKind:'LOCAL_IMAGE_CONFIGURATION_DIGEST_NOT_REGISTRY_MANIFEST',
    contextDigest:manifest.contextDigest,runtimeArtifactDigest:manifest.runtimeArtifactDigest,
    publicReleaseSha256:manifest.publicReleaseSha256,hostedShellArtifactDigest:manifest.hostedShellArtifactDigest,
    imagePlatform:{os:inspection.Os,architecture:inspection.Architecture},runtimeUid:verified.uid,
    checks:{imageBuilt:true,artifactHashes:true,sourceLabels:true,nonRoot:true,readOnly:true,networkDenied:true,
      missingConfigurationFailsClosed:true,restrictedProductionDependencies:true,noTreasuryOrSignerRuntime:true},
    defaultHostedLinking:'HELD',providerRequests:0,providerSessions:0,registryPushes:0,deployments:0,
    candidateSha256:createHash('sha256').update(readFileSync(resolve(output,'digitalocean-candidate.json'))).digest('hex'),
    limitations:['No PostgreSQL resource, hosted ingress or account linking is qualified by this image smoke test.',
      'The existing mandatory real PostgreSQL/TLS suite qualifies ledger semantics separately.',
      'The image remains local to this disposable CI runner and was not published.']};
  writeFileSync(resolve(output,'qualification.json'),JSON.stringify(result,null,2)+'\n');
  process.stdout.write(JSON.stringify(result)+'\n');
}catch(error){
  process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_CONTAINER_QUALIFICATION_FAILED')+'\n');
  process.exitCode=1;
}finally{
  if(imageName)spawnSync('docker',['image','rm','--force',imageName],{timeout:30_000,stdio:'ignore'});
}
