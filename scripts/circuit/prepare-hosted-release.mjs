#!/usr/bin/env node
/** Validate a private deployment review packet. Never calls DigitalOcean or enables account linking. */
import {readFileSync,writeFileSync,lstatSync,realpathSync,existsSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isIP} from 'node:net';
import {createHash} from 'node:crypto';
import {parseJson} from '../../src/json-codec.ts';
import {runtimeSources} from './prepare-hosted-runtime.mjs';
import {circuitRegistration,CIRCUIT_PRODUCTION_REDIRECT} from '../../src/circuit/registration.ts';

const origin='https://aftercheck-control-tower-p5fhe.ondigitalocean.app';
const appId='39307ee1-94c3-4507-b085-f0919302bcbc';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const fail=code=>{throw new Error(code);};
const safePath=path=>typeof path==='string'&&/^[A-Za-z0-9_./-]+$/.test(path)&&!path.startsWith('/')&&
  !path.split('/').some(part=>!part||part==='.'||part==='..');
function fields(value,names){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==[...names].sort().join(','))fail('CIRCUIT_HOSTED_REVIEW_FIELDS');
}
function bytes(path,limit=2_000_000){
  path=resolve(path);const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>limit||realpathSync(path)!==path)fail('CIRCUIT_HOSTED_REVIEW_FILE');
  return readFileSync(path);
}
function json(path,limit=100_000){return parseJson(bytes(path,limit).toString('utf8'),limit);}

export function prepareHostedReview({root,runtimeDirectory,publicDirectory,qualification}){
  root=resolve(root);runtimeDirectory=resolve(runtimeDirectory);publicDirectory=resolve(publicDirectory);
  fields(qualification,['schemaVersion','applicationId','publicOrigin','backendSourceSha','staticSourceSha','runtimeArtifactDigest',
    'staticAppSpecSha256','trustedProxyAddresses','proxyQualification','callbackPrivacy','internalProbe','linkingEnabled']);
  if(qualification.schemaVersion!=='aftercheck.circuit-hosted-qualification-input.v1'||qualification.applicationId!==appId||
    qualification.publicOrigin!==origin)fail('CIRCUIT_HOSTED_REVIEW_ORIGIN');
  if(qualification.linkingEnabled!==false)fail('CIRCUIT_HOSTED_LINKING_HELD');
  if(!sha(qualification.backendSourceSha)||!sha(qualification.staticSourceSha)||!digest(qualification.runtimeArtifactDigest)||
    !digest(qualification.staticAppSpecSha256))fail('CIRCUIT_HOSTED_REVIEW_REVISION');
  const peers=qualification.trustedProxyAddresses;
  if(!Array.isArray(peers)||peers.length<1||peers.length>16||new Set(peers).size!==peers.length||
    peers.some(peer=>typeof peer!=='string'||!isIP(peer)||['0.0.0.0','::'].includes(peer)))fail('CIRCUIT_HOSTED_REVIEW_PROXY');
  fields(qualification.proxyQualification,['evidenceSha256','hostHeader','forwardedProto','noForwardedOrForwardedHost','directBackendInaccessible']);
  const proxy=qualification.proxyQualification;
  if(!digest(proxy.evidenceSha256)||proxy.hostHeader!==new URL(origin).host||proxy.forwardedProto!=='https'||
    proxy.noForwardedOrForwardedHost!==true||proxy.directBackendInaccessible!==true)fail('CIRCUIT_HOSTED_REVIEW_PROXY');
  fields(qualification.callbackPrivacy,['evidenceSha256','queryStringsExcluded','requestBodiesExcluded','authorizationHeadersExcluded']);
  const privacy=qualification.callbackPrivacy;
  if(!digest(privacy.evidenceSha256)||privacy.queryStringsExcluded!==true||privacy.requestBodiesExcluded!==true||
    privacy.authorizationHeadersExcluded!==true)fail('CIRCUIT_HOSTED_REVIEW_LOG_PRIVACY');
  fields(qualification.internalProbe,['port','isolationEvidenceSha256']);
  const probe=qualification.internalProbe;
  if(!Number.isInteger(probe.port)||probe.port<1024||probe.port>65535||probe.port===8080||!digest(probe.isolationEvidenceSha256))
    fail('CIRCUIT_HOSTED_REVIEW_PROBE');
  const runtime=json(resolve(runtimeDirectory,'circuit-runtime.json'));
  const {artifactDigest,...definition}=runtime;
  const registration=circuitRegistration(CIRCUIT_PRODUCTION_REDIRECT);
  if(runtime.schemaVersion!=='aftercheck.circuit-runtime.v1'||runtime.sourceSha!==qualification.backendSourceSha||
    artifactDigest!==qualification.runtimeArtifactDigest||artifactDigest!==sha256('aftercheck.circuit-runtime.v1\n'+JSON.stringify(definition))||
    runtime.ledgerSchemaVersion!==1||runtime.defaultHostedLinking!=='HELD'||runtime.financialAuthority!=='NONE'||
    JSON.stringify(runtime.registration)!==JSON.stringify(registration)||
    runtime.includesTreasuryRuntime!==false||runtime.includesSigner!==false||runtime.includesLedgerState!==false||
    runtime.includesProviderCredentials!==false||!Array.isArray(runtime.files)||runtime.files.length>100)fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
  const seen=new Set(),webFiles=[];
  for(const entry of runtime.files){
    if(!safePath(entry.path)||seen.has(entry.path)||!digest(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<0)
      fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
    const allowed=runtimeSources.includes(entry.path)||['LICENSE','package.json','package-lock.json','web/circuit.html',
      'web/circuit-panel.js','web/circuit-panel.css','web/circuit-replay-worker.js','web/control-tower.css','web/public-demo.css',
      'web/assets/browser-build.json','web/circuit-assets/circuit-build.json'].includes(entry.path)||
      /^web\/(?:assets\/[a-z0-9-]+\.js|circuit-assets\/circuit-(?:contracts|package)\.js)$/.test(entry.path);
    if(!allowed)fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
    const actual=bytes(resolve(runtimeDirectory,entry.path));
    if(actual.length!==entry.bytes||sha256(actual)!==entry.sha256)fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
    seen.add(entry.path);
    if(entry.path.startsWith('web/')&&entry.path!=='web/circuit.html')webFiles.push({...entry,path:entry.path.slice(4)});
  }
  if(runtimeSources.some(path=>!seen.has(path)))fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
  let directoryEntries=0;
  function inventory(directory){
    for(const entry of readdirSync(directory,{withFileTypes:true})){
      if(++directoryEntries>200)fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
      const path=resolve(directory,entry.name),name=relative(runtimeDirectory,path).split(sep).join('/');
      if(entry.isSymbolicLink())fail('CIRCUIT_HOSTED_REVIEW_ARTIFACT');
      if(entry.isDirectory())inventory(path);
      else if(!entry.isFile()||name!=='circuit-runtime.json'&&!seen.has(name))fail('CIRCUIT_HOSTED_REVIEW_UNLISTED_FILE');
    }
  }
  inventory(runtimeDirectory);
  const release=json(resolve(publicDirectory,'release.json'));
  if(release.schemaVersion!=='aftercheck.public-release.v1'||release.sourceSha!==qualification.staticSourceSha||
    release.uncommittedCandidate!==false||release.financialAuthority!=='NONE'||!Array.isArray(release.files)||release.files.length>250)
    fail('CIRCUIT_HOSTED_REVIEW_STATIC_RELEASE');
  for(const asset of webFiles){
    const matches=release.files.filter(entry=>entry.path===asset.path);
    if(matches.length!==1||matches[0].sha256!==asset.sha256||matches[0].bytes!==asset.bytes)fail('CIRCUIT_HOSTED_REVIEW_FRONTEND_INCOMPATIBLE');
    const actual=bytes(resolve(publicDirectory,asset.path));
    if(actual.length!==asset.bytes||sha256(actual)!==asset.sha256)fail('CIRCUIT_HOSTED_REVIEW_FRONTEND_INCOMPATIBLE');
  }
  if(sha256(bytes(resolve(root,'.do/app.yaml')))!==qualification.staticAppSpecSha256)fail('CIRCUIT_HOSTED_REVIEW_STATIC_SPEC_CHANGED');
  return {schemaVersion:'aftercheck.circuit-hosted-review.v1',deployable:false,status:'PREPARED_REVIEW_ONLY',
    applicationId:appId,applicationName:'aftercheck-control-tower',publicOrigin:origin,returnUrl:origin+'/circuit/linked',providerRegistration:registration,
    backendSourceSha:runtime.sourceSha,runtimeArtifactDigest:artifactDigest,staticSourceSha:release.sourceSha,
    staticReleaseManifestSha256:sha256(bytes(resolve(publicDirectory,'release.json'))),staticAppSpecSha256:qualification.staticAppSpecSha256,
    sharedBrowserBindings:webFiles,ledgerSchemaVersion:1,ledgerGrant:'control-tower-paper-qualification-2026-12-05',
    service:{name:'circuit',fixedInstanceCount:1,automaticDeploy:false,port:8080,linkingEnabled:false,
      command:['node','--disable-warning=ExperimentalWarning','--experimental-strip-types','bin/circuit.mjs',
        '--database','postgres','--host','0.0.0.0','--port','8080','--origin',origin,'--trusted-proxy',peers.join(','),
        '--probe-host','0.0.0.0','--probe-port',String(probe.port)],
      secretEnvironmentNames:['CIRCUIT_OPERATOR_ACCESS_CODE','CIRCUIT_DATABASE_URL','CIRCUIT_DATABASE_CA'],
      publicEnvironment:{CIRCUIT_SOURCE_SHA:runtime.sourceSha,CIRCUIT_HOSTED_LINKING_ENABLED:'false',CIRCUIT_APP_ID:registration.appId}},
    reviewedEvidence:{proxy:proxy.evidenceSha256,callbackPrivacy:privacy.evidenceSha256,internalProbeIsolation:probe.isolationEvidenceSha256},
    requiredBeforeProvisioning:['EXACT_OWNER_COST_APPROVAL','AUTHENTICATED_APPLICATION_AND_DATABASE_INSPECTION','PROVIDER_SPEC_SCHEMA_AND_ROUTE_REVIEW'],
    requiredBeforeLinking:['PRODUCTION_REDIRECT_ACCEPTED','ACTUAL_RELEASE_AND_ROLLBACK_ACCEPTANCE','ACTUAL_PROXY_AND_LOG_PRIVACY_RECHECK'],
    limitations:['A supplied evidence digest is a review reference, not proof of provider behavior or approval.',
      'This review packet is deliberately not a DigitalOcean app spec and cannot create or modify resources.',
      'No deployment, hosted Circuit linking or provider session is established.']};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const args=process.argv.slice(2),values={};
    for(let i=0;i<args.length;i+=2){if(!['--runtime','--public-directory','--qualification','--out'].includes(args[i])||args[i+1]===undefined||values[args[i]])fail('CIRCUIT_HOSTED_REVIEW_USAGE');values[args[i]]=args[i+1];}
    if(Object.keys(values).length!==4)fail('CIRCUIT_HOSTED_REVIEW_USAGE');
    const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=resolve(root,values['--out']);
    if(!relative(root,out).startsWith('output'+sep)||existsSync(out))fail('CIRCUIT_HOSTED_REVIEW_OUTPUT');
    let ancestor=dirname(out);while(!existsSync(ancestor))ancestor=dirname(ancestor);
    if(!lstatSync(ancestor).isDirectory()||realpathSync(ancestor)!==ancestor)fail('CIRCUIT_HOSTED_REVIEW_OUTPUT');
    const review=prepareHostedReview({root,runtimeDirectory:resolve(root,values['--runtime']),publicDirectory:resolve(root,values['--public-directory']),
      qualification:json(resolve(root,values['--qualification']),32_000)});
    mkdirSync(dirname(out),{recursive:true,mode:0o700});writeFileSync(out,JSON.stringify(review,null,2)+'\n',{flag:'wx',mode:0o600});
    process.stdout.write(JSON.stringify({status:review.status,deployable:false,sourceSha:review.backendSourceSha})+'\n');
  }catch(error){process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_HOSTED_REVIEW_FAILED')+'\n');process.exitCode=1;}
}
