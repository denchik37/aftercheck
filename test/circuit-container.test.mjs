import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runtimeSources} from '../scripts/circuit/prepare-hosted-runtime.mjs';
import {prepareHostedContainer,CIRCUIT_NODE_IMAGE} from '../scripts/circuit/prepare-hosted-container.mjs';
import {verifyContainerContents,hostedContainerConfiguration} from '../scripts/circuit/container-entrypoint.mjs';
import {prepareDigitalOceanCandidate} from '../scripts/circuit/prepare-do-candidate.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-container-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const browser=['circuit-panel.js','circuit-panel.css','circuit-replay-worker.js','control-tower.css','public-demo.css',
    'index.html','inspector.html','outcomes.html','report-viewer.html','assets/browser-build.json','circuit-assets/circuit-build.json'];
  for(const name of ['assets/browser-build.json','circuit-assets/circuit-build.json'])
    browser.push(...JSON.parse(readFileSync(join(root,'web',name),'utf8')).assets.map(entry=>entry.path));
  const paths=[...runtimeSources,'package.json','package-lock.json','LICENSE','.do/app.yaml',
    'scripts/circuit/prepare-hosted-runtime.mjs','scripts/circuit/prepare-hosted-container.mjs',
    'scripts/circuit/container-entrypoint.mjs','web/circuit.html',...browser.map(path=>'web/'+path)];
  for(const path of paths){mkdirSync(dirname(join(directory,path)),{recursive:true});copyFileSync(join(root,path),join(directory,path));}
  writeFileSync(join(directory,'.gitignore'),'output/\nbuild/\n');
  function git(args){const result=spawnSync('git',args,{cwd:directory,encoding:'utf8',timeout:10_000});assert.equal(result.status,0);return result.stdout.trim();}
  git(['init','--quiet']);git(['add','.']);git(['-c','user.name=Aftercheck test','-c','user.email=test@example.invalid','commit','--quiet','-m','Controlled container fixture']);
  const sourceSha=git(['rev-parse','HEAD']),publicDirectory=join(directory,'build/public');mkdirSync(publicDirectory,{recursive:true});
  const files=[];
  for(const path of browser){const bytes=readFileSync(join(directory,'web',path));mkdirSync(dirname(join(publicDirectory,path)),{recursive:true});
    writeFileSync(join(publicDirectory,path),bytes);files.push({path,bytes:bytes.length,sha256:hash(bytes)});}
  const release={schemaVersion:'aftercheck.public-release.v1',sourceSha,version:'0.2.0',mode:'RETAINED_EVIDENCE_BROWSER_VERIFICATION',
    uncommittedCandidate:false,financialAuthority:'NONE',liveCoordination:false,publicFinancialAcquisition:false,files};
  writeFileSync(join(publicDirectory,'release.json'),JSON.stringify(release,null,2)+'\n');
  const destination=join(directory,'build/container');
  const build=(out=destination)=>prepareHostedContainer({root:directory,sourceSha,publicDirectory,destination:out});
  return {directory,sourceSha,publicDirectory,destination,build,release};
}

test('CI-15/17 container context binds clean source, restricted runtime, exact public assets and a separately hashed hosted shell',t=>{
  const f=fixture(t),before=readFileSync(join(f.publicDirectory,'index.html')),first=f.build();
  assert.deepEqual(first,f.build(join(f.directory,'build/second')));
  assert.deepEqual(verifyContainerContents(f.destination,{buildContext:true}),first);
  assert.equal(first.baseImage,CIRCUIT_NODE_IMAGE);assert.equal(first.sourceSha,f.sourceSha);
  assert.equal(first.defaultHostedLinking,'HELD');assert.equal(first.appId,'control-tower-prod1');
  const docker=readFileSync(join(f.destination,'Dockerfile'),'utf8');
  assert(docker.includes('USER 1000:1000'));assert(docker.includes('--omit=dev --ignore-scripts'));
  assert(docker.includes(CIRCUIT_NODE_IMAGE));assert(!docker.includes('COPY . '));assert(!docker.includes('git clone'));
  assert(readFileSync(join(f.destination,'public/index.html')).equals(before));
  const hosted=readFileSync(join(f.destination,'hosted/circuit.html'));
  assert.equal(hosted.toString(),before.toString().replace('data-circuit-mode="replay"','data-circuit-mode="service"'));
  const shell=JSON.parse(readFileSync(join(f.destination,'hosted/circuit-shell.json')));
  assert.equal(hash(hosted),shell.sha256);assert.equal(shell.artifactDigest,first.hostedShellArtifactDigest);
  for(const file of first.files){
    assert(!/(?:^|\/)(?:\.git|test|output|capital-store|capital-coordinator|executor|anvil|circuit-ledger\.mjs)(?:\.|\/|$)/.test(file.path));
    assert.equal(hash(readFileSync(join(f.destination,file.path))),file.sha256);
  }
});

test('CI-15 container verification rejects modified build instructions, payloads, unlisted files and links',t=>{
  for(const path of ['Dockerfile','container-entrypoint.mjs','runtime/src/circuit/transport.ts','public/index.html','hosted/circuit.html']){
    const f=fixture(t);f.build();writeFileSync(join(f.destination,path),readFileSync(join(f.destination,path),'utf8')+'\nchanged');
    assert.throws(()=>verifyContainerContents(f.destination,{buildContext:true}),/CIRCUIT_CONTAINER_INTEGRITY/);
  }
  const f=fixture(t);f.build();writeFileSync(join(f.destination,'runtime/private-permit.txt'),'unlisted controlled marker');
  assert.throws(()=>verifyContainerContents(f.destination),/CIRCUIT_CONTAINER_UNLISTED_FILE/);
  const g=fixture(t);g.build();const file=join(g.destination,'public/index.html');rmSync(file);symlinkSync('../hosted/circuit.html',file);
  assert.throws(()=>verifyContainerContents(g.destination),/CIRCUIT_CONTAINER_FILE/);
  const h=fixture(t);h.build();mkdirSync(join(h.destination,'runtime/node_modules'));
  assert.throws(()=>verifyContainerContents(h.destination,{buildContext:true}),/CIRCUIT_CONTAINER_INVENTORY/);
});

test('CI-15 container input rejects extra public files, altered source bindings and dirty builds',t=>{
  const f=fixture(t);writeFileSync(join(f.publicDirectory,'private.txt'),'unlisted controlled marker');
  assert.throws(()=>f.build(),/CIRCUIT_CONTAINER_UNLISTED_INPUT/);
  const g=fixture(t),file=join(g.publicDirectory,'index.html'),changed=Buffer.from(readFileSync(file,'utf8')+'\nchanged');
  writeFileSync(file,changed);const entry=g.release.files.find(file=>file.path==='index.html');entry.bytes=changed.length;entry.sha256=hash(changed);
  writeFileSync(join(g.publicDirectory,'release.json'),JSON.stringify(g.release));
  assert.throws(()=>g.build(),/CIRCUIT_CONTAINER_PUBLIC_SOURCE/);
  const h=fixture(t);writeFileSync(join(h.directory,'unreviewed.txt'),'changed');assert.throws(()=>h.build(),/CIRCUIT_CONTAINER_SOURCE/);
});

test('CI-03/17 hosted entry point keeps fixed identity and PostgreSQL authority and requires explicit literal proxy trust',t=>{
  const f=fixture(t),manifest=f.build();
  const env={CIRCUIT_TRUSTED_PROXY_ADDRESSES:'127.0.0.1',CIRCUIT_OPERATOR_ACCESS_CODE:'a'.repeat(64),
    CIRCUIT_DATABASE_URL:'postgresql://controlled:fixture@localhost/fixture',CIRCUIT_DATABASE_CA:'-----BEGIN CERTIFICATE-----\nCONTROLLED_FIXTURE_ONLY'};
  const configuration=hostedContainerConfiguration(manifest,env);
  assert.equal(configuration.environment.CIRCUIT_HOSTED_LINKING_ENABLED,'false');
  assert(configuration.args.includes('postgres'));assert(!configuration.args.includes('--ledger'));
  assert.equal(configuration.args[configuration.args.indexOf('--origin')+1],'https://aftercheck-control-tower-p5fhe.ondigitalocean.app');
  // Enabling remains the existing reviewed runtime flag, after separate actual deployment acceptance.
  assert.equal(hostedContainerConfiguration(manifest,{...env,CIRCUIT_HOSTED_LINKING_ENABLED:'true'}).environment.CIRCUIT_HOSTED_LINKING_ENABLED,'true');
  for(const peers of [undefined,'','0.0.0.0','::','10.0.0.0/8','proxy.example','127.0.0.1,127.0.0.1'])
    assert.throws(()=>hostedContainerConfiguration(manifest,{...env,CIRCUIT_TRUSTED_PROXY_ADDRESSES:peers}),/PROXY_REQUIRED/);
  assert.throws(()=>hostedContainerConfiguration(manifest,{...env,CIRCUIT_APP_ID:'control-tower'}),/IDENTITY/);
  assert.throws(()=>hostedContainerConfiguration(manifest,{...env,CIRCUIT_SOURCE_SHA:'0'.repeat(40)}),/IDENTITY/);
  assert.throws(()=>hostedContainerConfiguration(manifest,{...env,CIRCUIT_HOSTED_LINKING_ENABLED:'yes'}),/LINKING_CONFIGURATION/);
  assert.throws(()=>hostedContainerConfiguration(manifest,{...env,CIRCUIT_DATABASE_CA:undefined}),/SECRETS_REQUIRED/);
});

test('CI-17 additive DigitalOcean candidate is held and incomplete, preserves the static release and does not invent resource or proxy identities',t=>{
  const f=fixture(t),spec=readFileSync(join(f.directory,'.do/app.yaml'));f.build();
  const result=prepareDigitalOceanCandidate({root:f.directory,containerDirectory:f.destination});
  assert.equal(result.deployable,false);assert.equal(result.status,'HELD_INCOMPLETE_PROVIDER_CANDIDATE');
  assert.equal(result.preserve.repositoryStaticSpecSha256,hash(spec));assert(readFileSync(join(f.directory,'.do/app.yaml')).equals(spec));
  assert.equal(result.proposedAddition.service.envs[0].value,'false');assert.equal(result.proposedAddition.service.instance_count,1);
  assert.equal(result.unresolved.ownerCostApproval,null);assert.equal(result.unresolved.trustedProxyAddresses,null);
  assert.equal(result.unresolved.containerRegistryAndImmutablePublishedImageDigest,null);
  assert.equal(result.unresolved.existingOrApprovedPostgresResourceAndInitializedGrant,null);
  assert(!('image'in result.proposedAddition.service));assert(!('github'in result.proposedAddition.service));
  assert(result.proposedAddition.prependIngressRules.every(rule=>rule.component.preserve_path_prefix===true));
  const rules=result.proposedAddition.prependIngressRules;
  assert(rules.some(rule=>rule.match.path.exact==='/circuit'));
  assert(rules.some(rule=>rule.match.path.exact==='/circuit/linked'));
  assert(rules.some(rule=>rule.match.path.prefix==='/circuit/'));
  assert(!rules.some(rule=>rule.match.path.exact==='/circuit-shell.json'));
  assert.deepEqual(result.proposedAddition.service.internal_ports,[8081]);
  assert(!result.proposedAddition.prependIngressRules.some(rule=>Object.values(rule.match.path).some(path=>['/readyz','/livez','/'].includes(path))));
  assert.equal(result.proposedAddition.retainedCatchall.component.name,'control-tower');
});
