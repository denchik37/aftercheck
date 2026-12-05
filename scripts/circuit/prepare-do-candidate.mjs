#!/usr/bin/env node
/** Additive review candidate only: deliberately not an applyable DigitalOcean app spec. */
import {readFileSync,writeFileSync,lstatSync,realpathSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {verifyContainerContents} from './container-entrypoint.mjs';

const fail=code=>{throw new Error(code);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export function prepareDigitalOceanCandidate({root,containerDirectory}){
  root=resolve(root);containerDirectory=resolve(containerDirectory);
  const container=verifyContainerContents(containerDirectory,{buildContext:true});
  const path=resolve(root,'.do/app.yaml'),stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>32_000||realpathSync(path)!==path)
    fail('CIRCUIT_CANDIDATE_STATIC_SPEC');
  const staticSpec=readFileSync(path);
  const exact=['/circuit','/circuit/linked','/api/login','/api/session','/api/logout'];
  return {schemaVersion:'aftercheck.circuit-do-candidate.v1',deployable:false,status:'HELD_INCOMPLETE_PROVIDER_CANDIDATE',
    target:{applicationId:'39307ee1-94c3-4507-b085-f0919302bcbc',applicationName:'aftercheck-control-tower',
      publicOrigin:container.publicOrigin,productionAppId:container.appId},
    sourceSha:container.sourceSha,containerContextDigest:container.contextDigest,
    runtimeArtifactDigest:container.runtimeArtifactDigest,publicReleaseSha256:container.publicReleaseSha256,
    hostedShellArtifactDigest:container.hostedShellArtifactDigest,
    preserve:{repositoryStaticSpecSha256:hash(staticSpec),staticComponent:'control-tower',staticReleaseBranch:'release/digitalocean',
      staticReleasePolicyUnchanged:true,existingDatabaseAllowance:'NEVER_RESET_OR_RESTORE_FOR_CODE_ROLLBACK'},
    proposedAddition:{service:{name:'circuit',instance_count:1,instance_size_slug:'apps-s-1vcpu-0.5gb',http_port:8080,internal_ports:[8081],
      health_check:{http_path:'/readyz',port:8081,initial_delay_seconds:10,period_seconds:10,timeout_seconds:3,success_threshold:1,failure_threshold:3},
      liveness_health_check:{http_path:'/livez',port:8081,initial_delay_seconds:10,period_seconds:10,timeout_seconds:3,success_threshold:1,failure_threshold:3},
      envs:[{key:'CIRCUIT_HOSTED_LINKING_ENABLED',scope:'RUN_TIME',type:'GENERAL',value:'false'},
        {key:'CIRCUIT_SOURCE_SHA',scope:'RUN_TIME',type:'GENERAL',value:container.sourceSha},
        {key:'CIRCUIT_APP_ID',scope:'RUN_TIME',type:'GENERAL',value:container.appId}]},
      prependIngressRules:[...exact.map(path=>({match:{path:{exact:path}},component:{name:'circuit',preserve_path_prefix:true}})),
        {match:{path:{prefix:'/circuit/'}},component:{name:'circuit',preserve_path_prefix:true}},
        {match:{path:{prefix:'/api/circuit'}},component:{name:'circuit',preserve_path_prefix:true}}],
      retainedCatchall:{match:{path:{prefix:'/'}},component:{name:'control-tower'}}},
    unresolved:{ownerCostApproval:null,currentApplicationSpecAndRevision:null,
      containerRegistryAndImmutablePublishedImageDigest:null,
      existingOrApprovedPostgresResourceAndInitializedGrant:null,
      runtimeSecretBindings:['CIRCUIT_OPERATOR_ACCESS_CODE','CIRCUIT_DATABASE_URL','CIRCUIT_DATABASE_CA'],
      trustedProxyAddresses:null,forwardedHeaderOverwriteAndDirectIngressIsolation:null,
      callbackQueryBodyAndAuthorizationLogExclusion:null,internalProbeIsolation:null,
      pinnedOperationalNamespaceAndEmbeddedAssetAcceptance:null,sourceBoundHostedRuntimeAndRollbackAcceptance:null},
    enablement:{default:'HELD',runtimeFlag:'CIRCUIT_HOSTED_LINKING_ENABLED',
      allowedOnlyAfter:'Reviewed actual ingress, callback privacy, database authority, release/rollback and operator acceptance evidence; then explicitly set the existing flag to true.',
      registrationAcceptanceAloneEnablesLinking:false},
    officialReferences:['https://docs.digitalocean.com/products/app-platform/reference/app-spec/',
      'https://docs.digitalocean.com/products/app-platform/how-to/manage-internal-routing/',
      'https://docs.digitalocean.com/products/app-platform/how-to/manage-health-checks/'],
    limitations:['This is a nondeployable review wrapper, not a DigitalOcean app spec or resource creation request.',
      'The proposed component size has not been purchased or approved by generating this file.',
      'No proxy IP, database identity, secret value, registry location or upstream privacy evidence is fabricated.',
      'The existing static site and its release mechanism are not changed.',
      'Container verification is controlled engineering evidence, not hosted account linking or provider qualification.']};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const args=process.argv.slice(2),values={};
    for(let i=0;i<args.length;i+=2){if(!['--container','--out'].includes(args[i])||args[i+1]===undefined||values[args[i]])fail('CIRCUIT_CANDIDATE_USAGE');values[args[i]]=args[i+1];}
    if(Object.keys(values).length!==2)fail('CIRCUIT_CANDIDATE_USAGE');
    const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),out=resolve(root,values['--out']);
    if(!relative(root,out).startsWith('output'+sep)||existsSync(out))fail('CIRCUIT_CANDIDATE_OUTPUT');
    let ancestor=dirname(out);while(!existsSync(ancestor))ancestor=dirname(ancestor);
    if(!lstatSync(ancestor).isDirectory()||realpathSync(ancestor)!==ancestor)fail('CIRCUIT_CANDIDATE_OUTPUT');
    const result=prepareDigitalOceanCandidate({root,containerDirectory:resolve(root,values['--container'])});
    mkdirSync(dirname(out),{recursive:true,mode:0o700});writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
    process.stdout.write(JSON.stringify({status:result.status,sourceSha:result.sourceSha,deployable:false})+'\n');
  }catch(error){process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_CANDIDATE_FAILED')+'\n');process.exitCode=1;}
}
