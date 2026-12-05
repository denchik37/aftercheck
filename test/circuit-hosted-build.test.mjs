import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync,symlinkSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {prepareCircuitRuntime,runtimeSources} from '../scripts/circuit/prepare-hosted-runtime.mjs';
import {prepareHostedReview} from '../scripts/circuit/prepare-hosted-release.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const origin='https://aftercheck-control-tower-p5fhe.ondigitalocean.app';
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('CIRCUIT_')));
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-circuit-build-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const paths=[...runtimeSources,'package.json','package-lock.json','LICENSE','.do/app.yaml',
    'scripts/circuit/prepare-hosted-runtime.mjs','web/circuit.html','web/circuit-panel.js','web/circuit-panel.css',
    'web/circuit-replay-worker.js','web/control-tower.css','web/public-demo.css',
    'web/assets/browser-build.json','web/circuit-assets/circuit-build.json'];
  for(const manifest of ['web/assets/browser-build.json','web/circuit-assets/circuit-build.json'])
    paths.push(...JSON.parse(readFileSync(join(root,manifest),'utf8')).assets.map(entry=>'web/'+entry.path));
  for(const path of paths){mkdirSync(dirname(join(directory,path)),{recursive:true});copyFileSync(join(root,path),join(directory,path));}
  writeFileSync(join(directory,'.gitignore'),'output/\nbuild/\n');
  function git(args){const result=spawnSync('git',args,{cwd:directory,encoding:'utf8',timeout:10_000});assert.equal(result.status,0,'Fixture Git operation must succeed');return result.stdout.trim();}
  git(['init','--quiet']);
  const commit=()=>{git(['add','.']);git(['-c','user.name=Aftercheck test','-c','user.email=test@example.invalid','commit','--quiet','-m','Controlled build fixture']);return git(['rev-parse','HEAD']);};
  const sourceSha=commit();
  const build=(name='build/runtime',revision=sourceSha)=>prepareCircuitRuntime({root:directory,destination:join(directory,name),sourceSha:revision});
  return {directory,sourceSha,commit,build};
}
function reviewFixture(t){
  const f=fixture(t),runtime=f.build(),runtimeDirectory=join(f.directory,'build/runtime'),publicDirectory=join(f.directory,'build/public');
  mkdirSync(publicDirectory,{recursive:true});
  const files=runtime.files.filter(entry=>entry.path.startsWith('web/')&&entry.path!=='web/circuit.html').map(entry=>({...entry,path:entry.path.slice(4)}));
  for(const entry of files){mkdirSync(dirname(join(publicDirectory,entry.path)),{recursive:true});copyFileSync(join(runtimeDirectory,'web',entry.path),join(publicDirectory,entry.path));}
  writeFileSync(join(publicDirectory,'release.json'),JSON.stringify({schemaVersion:'aftercheck.public-release.v1',sourceSha:f.sourceSha,
    uncommittedCandidate:false,financialAuthority:'NONE',files}));
  const qualification={schemaVersion:'aftercheck.circuit-hosted-qualification-input.v1',applicationId:'39307ee1-94c3-4507-b085-f0919302bcbc',
    publicOrigin:origin,backendSourceSha:f.sourceSha,staticSourceSha:f.sourceSha,runtimeArtifactDigest:runtime.artifactDigest,
    staticAppSpecSha256:sha256(readFileSync(join(f.directory,'.do/app.yaml'))),trustedProxyAddresses:['10.42.0.2'],
    proxyQualification:{evidenceSha256:'a'.repeat(64),hostHeader:new URL(origin).host,forwardedProto:'https',noForwardedOrForwardedHost:true,directBackendInaccessible:true},
    callbackPrivacy:{evidenceSha256:'b'.repeat(64),queryStringsExcluded:true,requestBodiesExcluded:true,authorizationHeadersExcluded:true},
    internalProbe:{port:8081,isolationEvidenceSha256:'c'.repeat(64)},linkingEnabled:false};
  const review=(input=qualification)=>prepareHostedReview({root:f.directory,runtimeDirectory,publicDirectory,qualification:input});
  return {...f,runtime,runtimeDirectory,publicDirectory,qualification,review};
}

test('CI-15/17 runtime artifact is deterministic, excludes private authority and installs only the locked production graph offline',t=>{
  const f=fixture(t);
  mkdirSync(join(f.directory,'output/private'),{recursive:true});writeFileSync(join(f.directory,'output/private/qualification.sqlite'),'private-ledger-marker');
  const first=f.build(),second=f.build('build/second');assert.deepEqual(first,second);
  assert.equal(first.includesLedgerState,false);assert.equal(first.defaultHostedLinking,'HELD');
  assert.equal(first.registration.appId,'control-tower-prod1');assert.equal(first.registration.redirectUri,origin+'/circuit/linked');
  for(const entry of first.files){
    assert(!/(?:^|\/)(?:\.git|output|test|tests|capital-store|capital-coordinator|executor|anvil|circuit-ledger\.mjs)(?:\.|\/|$)/.test(entry.path));
    assert.equal(sha256(readFileSync(join(f.directory,'build/runtime',entry.path))),entry.sha256);
  }
  assert.deepEqual(JSON.parse(readFileSync(join(f.directory,'build/runtime/package.json'),'utf8')).dependencies,{pg:'8.23.1'});
  assert(!Object.keys(JSON.parse(readFileSync(join(f.directory,'build/runtime/package-lock.json'),'utf8')).packages).some(path=>path.includes('typescript')||path.includes('@types/')));
  // Root npm ci already cached these exact tarballs. No network or install scripts are allowed here.
  const installed=join(f.directory,'output/installed-runtime');cpSync(join(f.directory,'build/runtime'),installed,{recursive:true});
  const install=spawnSync('npm',['ci','--offline','--ignore-scripts','--omit=dev','--no-audit','--no-fund'],{cwd:installed,env,encoding:'utf8',timeout:30_000});
  assert.equal(install.status,0,'Prepared production lock must install from the already installed dependency cache without networking');
  const boot=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','bin/circuit.mjs'],{cwd:installed,env,encoding:'utf8',timeout:10_000});
  assert.equal(boot.status,1);assert.equal(boot.stderr.trim(),'CIRCUIT_START_USAGE','Every packaged runtime import resolves before the safe missing-configuration error');
});

test('CI-15/17 runtime preparation rejects source mismatch, dirty/untracked input and existing or unsafe output',t=>{
  const f=fixture(t);
  assert.throws(()=>f.build('build/runtime','0'.repeat(40)),/SOURCE_MISMATCH/);
  assert.throws(()=>f.build('web/runtime'),/OUTPUT_PATH/);
  writeFileSync(join(f.directory,'unreviewed.txt'),'unexpected');assert.throws(()=>f.build(),/UNCOMMITTED_SOURCE/);rmSync(join(f.directory,'unreviewed.txt'));
  f.build();assert.throws(()=>f.build(),/OUTPUT_EXISTS/);
});

test('CI-15 runtime import expansion and modified locked dependencies cannot enter the hosted artifact',t=>{
  const f=fixture(t),server=join(f.directory,'src/circuit/server.mjs');
  writeFileSync(server,readFileSync(server,'utf8')+"\nimport '../capital-store.ts';\n");
  const changed=f.commit();assert.throws(()=>f.build('build/runtime',changed),/UNREVIEWED_IMPORT/);
  const g=fixture(t),path=join(g.directory,'package.json'),value=JSON.parse(readFileSync(path,'utf8'));
  value.dependencies.pg='^8.23.1';writeFileSync(path,JSON.stringify(value));const revision=g.commit();
  assert.throws(()=>g.build('build/runtime',revision),/DEPENDENCIES/);
});

test('CI-15 runtime preparation rejects linked source files and mismatched generated browser bytes',t=>{
  const f=fixture(t),source=join(f.directory,'src/circuit/oauth.ts'),copy=join(f.directory,'src/circuit/other.ts');
  copyFileSync(source,copy);rmSync(source);symlinkSync('other.ts',source);const revision=f.commit();
  assert.throws(()=>f.build('build/runtime',revision),/RUNTIME_FILE/);
  const g=fixture(t),asset=join(g.directory,'web/circuit-assets/circuit-package.js');
  writeFileSync(asset,readFileSync(asset,'utf8')+'\n// changed\n');const modified=g.commit();
  assert.throws(()=>g.build('build/runtime',modified),/ASSET_INTEGRITY/);
});

test('CI-17 review packet binds compatible static/backend assets and remains held, manual and non-deployable',t=>{
  const f=reviewFixture(t),before=readFileSync(join(f.directory,'.do/app.yaml')),review=f.review();
  assert.equal(review.deployable,false);assert.equal(review.service.automaticDeploy,false);assert.equal(review.service.fixedInstanceCount,1);
  assert.equal(review.service.linkingEnabled,false);assert.equal(review.service.publicEnvironment.CIRCUIT_HOSTED_LINKING_ENABLED,'false');
  assert.equal(review.providerRegistration.appId,'control-tower-prod1');assert.equal(review.providerRegistration.displayName,'Control Tower Production-1');
  assert.equal(review.service.publicEnvironment.CIRCUIT_APP_ID,'control-tower-prod1');
  assert.equal(review.returnUrl,origin+'/circuit/linked');assert.equal(review.ledgerSchemaVersion,1);
  assert.deepEqual(before,readFileSync(join(f.directory,'.do/app.yaml')),'Review preparation never rewrites the accepted static app spec');
  assert.deepEqual(review.service.secretEnvironmentNames,['CIRCUIT_OPERATOR_ACCESS_CODE','CIRCUIT_DATABASE_URL','CIRCUIT_DATABASE_CA']);
});

test('CI-17 review refuses changed origin/revisions, broad or unqualified proxy trust, absent privacy evidence and linking enablement',t=>{
  const f=reviewFixture(t);
  for(const edit of [
    q=>q.publicOrigin='https://aftercheck-g4nsb.ondigitalocean.app',q=>q.backendSourceSha='0'.repeat(40),
    q=>q.staticSourceSha='0'.repeat(40),q=>q.linkingEnabled=true,q=>q.trustedProxyAddresses=['0.0.0.0'],
    q=>q.trustedProxyAddresses=['10.0.0.0/8'],q=>q.trustedProxyAddresses=[],q=>q.proxyQualification.evidenceSha256=null,
    q=>q.proxyQualification.directBackendInaccessible=false,q=>q.callbackPrivacy.queryStringsExcluded=false,
    q=>q.callbackPrivacy.evidenceSha256=null,q=>q.internalProbe.isolationEvidenceSha256=null,
    q=>q.internalProbe.port=8080,q=>q.CIRCUIT_DATABASE_URL='must-not-be-exported',
  ]){const q=structuredClone(f.qualification);edit(q);assert.throws(()=>f.review(q),/CIRCUIT_HOSTED_/);}
});

test('CI-15/17 review rejects extra private files, artifact tampering and incompatible public assets',t=>{
  const f=reviewFixture(t),extra=join(f.runtimeDirectory,'.env');writeFileSync(extra,'private-input-marker');
  assert.throws(()=>f.review(),/UNLISTED_FILE/);rmSync(extra);
  const asset=join(f.publicDirectory,'circuit-panel.js');writeFileSync(asset,readFileSync(asset,'utf8')+'\n// changed\n');
  assert.throws(()=>f.review(),/FRONTEND_INCOMPATIBLE/);
  const g=reviewFixture(t),server=join(g.runtimeDirectory,'src/circuit/server.mjs');writeFileSync(server,'changed');
  assert.throws(()=>g.review(),/ARTIFACT/);
});
