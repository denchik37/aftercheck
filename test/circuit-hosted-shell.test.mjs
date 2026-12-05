import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {createCircuitHostedShell} from '../src/circuit/hosted-shell.mjs';
import {createCircuitServer} from '../src/circuit/server.mjs';
import {circuitRegistration} from '../src/circuit/registration.ts';
import {syntheticCircuit} from './helpers/circuit-service-fixture.mjs';

const root=resolve(import.meta.dirname,'..'),sourceSha='b'.repeat(40);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sorted=value=>Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?
  Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
async function source(){
  const indexBytes=await readFile(join(root,'web/index.html'));
  const release={schemaVersion:'aftercheck.public-release.v1',sourceSha,uncommittedCandidate:false,
    financialAuthority:'NONE',liveCoordination:false,publicFinancialAcquisition:false,
    files:[{path:'index.html',bytes:indexBytes.length,sha256:hash(indexBytes)}]};
  return {indexBytes,release,releaseBytes:Buffer.from(JSON.stringify(release)+'\n')};
}
test('Hosted native shell has a distinct reproducible digest and preserves every public release byte except its explicit Circuit mode',async()=>{
  const input=await source(),before=Buffer.from(input.indexBytes),first=createCircuitHostedShell(input),again=createCircuitHostedShell(input);
  assert.deepEqual(first,again);assert.deepEqual(input.indexBytes,before);
  assert.equal(first.bytes.toString(),before.toString().replace('data-circuit-mode="replay"','data-circuit-mode="service"'));
  const {artifactDigest,...definition}=first.manifest;
  assert.equal(artifactDigest,hash('aftercheck.circuit-hosted-shell.v1\n'+JSON.stringify(sorted(definition))));
  assert.equal(first.manifest.sourceReleaseSha256,hash(input.releaseBytes));
  assert.equal(first.manifest.sha256,hash(first.bytes));assert.notEqual(first.manifest.sha256,input.release.files[0].sha256);
  assert.equal(first.manifest.route,'/circuit/');
  assert.equal(first.manifest.callbackReturnPath,'/circuit/#integrations');assert.equal(first.manifest.financialAuthority,'NONE');
});

test('Hosted shell rejects altered or ambiguous source and cannot enable mutable treasury or an uncommitted release',async()=>{
  const original=await source();
  for(const change of [r=>{r.uncommittedCandidate=true;},r=>{r.liveCoordination=true;},r=>{r.publicFinancialAcquisition=true;},
    r=>{r.financialAuthority='EXECUTE';},r=>{r.files[0].sha256='a'.repeat(64);},r=>{r.files.push({...r.files[0]});},r=>{r.sourceSha='unknown';}]){
    const release=structuredClone(original.release);change(release);
    assert.throws(()=>createCircuitHostedShell({...original,releaseBytes:Buffer.from(JSON.stringify(release))}),/HOSTED_SHELL_REJECTED/);
  }
  for(const alter of [s=>s+'<div data-circuit-panel data-circuit-mode="replay"></div>',
    s=>s.replace('data-circuit-operations','unrelated-slot'),s=>s.replace('data-circuit-mode="replay"','data-circuit-mode="service"')]){
    const indexBytes=Buffer.from(alter(original.indexBytes.toString())),release=structuredClone(original.release);
    release.files[0]={path:'index.html',bytes:indexBytes.length,sha256:hash(indexBytes)};
    assert.throws(()=>createCircuitHostedShell({indexBytes,releaseBytes:Buffer.from(JSON.stringify(release))}),/HOSTED_SHELL_REJECTED/);
  }
});

test('Hosted namespace serves only its pinned artifact, independent of root assets, and preserves the exact callback',async t=>{
  const input=await source(),directory=await mkdtemp(join(tmpdir(),'aftercheck-native-shell-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const pinnedAsset=Buffer.from('// Controlled distinct pinned asset.\n');
  input.release.files.push({path:'circuit-panel.js',bytes:pinnedAsset.length,sha256:hash(pinnedAsset)});
  input.releaseBytes=Buffer.from(JSON.stringify(input.release)+'\n');
  await writeFile(join(directory,'index.html'),input.indexBytes);await writeFile(join(directory,'release.json'),input.releaseBytes);
  await writeFile(join(directory,'circuit-panel.js'),pinnedAsset);
  const provider=await syntheticCircuit(t),running=await createCircuitServer({port:0,transport:provider.transport,sourceSha,
    provenance:'SYNTHETIC_FIXTURE',publicDirectory:directory});t.after(()=>running.close());
  const fetchPath=(path,options={})=>fetch(running.url+path,{redirect:'manual',...options});
  const canonical=await fetchPath('/circuit');assert.equal(canonical.status,308);assert.equal(canonical.headers.get('location'),'/circuit/');
  assert.equal(canonical.headers.get('referrer-policy'),'no-referrer');
  const hosted=await fetchPath('/circuit/'),bytes=Buffer.from(await hosted.arrayBuffer());
  assert.equal(hosted.status,200);assert.equal(hosted.headers.get('cache-control'),'no-store');
  const manifest=await(await fetchPath('/circuit/circuit-shell.json')).json();assert.equal(hash(bytes),manifest.sha256);
  assert.equal(bytes.toString(),createCircuitHostedShell(input).bytes.toString());
  assert.deepEqual(Buffer.from(await(await fetchPath('/circuit/circuit-panel.js')).arrayBuffer()),pinnedAsset);
  assert.notDeepEqual(Buffer.from(await(await fetchPath('/circuit-panel.js')).arrayBuffer()),pinnedAsset);
  assert.deepEqual(Buffer.from(await(await fetchPath('/circuit/index.html')).arrayBuffer()),input.indexBytes);
  assert.deepEqual(Buffer.from(await(await fetchPath('/circuit/release.json')).arrayBuffer()),input.releaseBytes);
  assert.deepEqual(Buffer.from(await(await fetchPath('/')).arrayBuffer()),input.indexBytes);
  assert.deepEqual(Buffer.from(await(await fetchPath('/release.json')).arrayBuffer()),input.releaseBytes);
  const callback=await fetchPath('/circuit/linked?code=private-code&state=unmatched');
  assert.equal(callback.status,303);assert.equal(callback.headers.get('location'),'/circuit/#integrations');
  assert(!JSON.stringify([...callback.headers]).includes('private-code'));
  for(const path of ['/circuit?next=https://attacker.invalid','/circuit-shell.json','/circuit/circuit-shell.json?private=excluded',
    '/circuit/linked/circuit-panel.js','/circuit/%6cinked','/circuit/api/circuit/status','/circuit/.env',
    '/circuit/src/circuit/server.mjs','/circuit/circuit-panel.js.map','/circuit/%2e%2e/.env','/circuit//circuit-panel.js'])
    assert.equal((await fetchPath(path)).status,404,path);
  assert.equal((await fetchPath('/circuit/',{method:'HEAD'})).status,200);
  assert.equal(await(await fetchPath('/circuit/',{method:'HEAD'})).text(),'');
  const ready=await(await fetchPath('/readyz')).json();assert.deepEqual(ready.hostedShell,manifest);
  for(const path of ['/api/command','/api/state','/api/execute'])assert((await fetchPath(path)).status>=400);
  assert.equal(provider.calls.length,0,'Shell, callbacks without a binding, cached status and readiness acquire no provider observations');
});

test('Hosted artifact rejects collisions with its callback, metadata and release routes and duplicate manifest paths',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'aftercheck-native-collision-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const provider=await syntheticCircuit(t);
  for(const path of ['linked','circuit-shell.json','release.json','index.html']){
    const input=await source();input.release.files.push({path,bytes:0,sha256:hash('')});
    await writeFile(join(directory,'index.html'),input.indexBytes);
    await writeFile(join(directory,'release.json'),JSON.stringify(input.release));
    await assert.rejects(createCircuitServer({port:0,transport:provider.transport,sourceSha,
      provenance:'SYNTHETIC_FIXTURE',publicDirectory:directory}),/CIRCUIT_PUBLIC_RELEASE/);
  }
  assert.equal(provider.calls.length,0);
});

async function client(){
  const context=vm.createContext({URL,document:{querySelector:()=>null},location:{origin:'http://127.0.0.1:4173'}});
  vm.runInContext(await readFile(join(root,'web/circuit-panel.js'),'utf8'),context);
  return vm.runInContext('({state,acceptSession,forgetPrivateSession,apply,snapshot,report,hasCleanupAuthority})',context);
}
function status(revision=12){return {schemaVersion:'aftercheck.circuit-state.v1',mode:'PAPER_ONLY',revision,
  capabilities:{liveTrading:false},registration:circuitRegistration('http://127.0.0.1:4173/circuit/linked'),
  snapshot:{privateMarker:'old-private-observation'},report:{privateMarker:'old-private-report'}};}

test('Session loss clears every private observation and rejects late responses while a new identity can accept revision zero',async()=>{
  const ui=await client();ui.acceptSession({authenticated:true,csrfToken:'a'.repeat(64)});
  const oldEpoch=ui.state.epoch;assert.equal(ui.apply(status(),1,oldEpoch),true);
  assert.equal(ui.acceptSession({authenticated:false}),false);assert.equal(ui.state.data,null);assert.equal(ui.state.csrf,null);
  assert.equal(ui.snapshot(),null);assert.equal(ui.report(),null);assert.equal(ui.apply(status(),2,oldEpoch),false);
  ui.acceptSession({authenticated:true,csrfToken:'b'.repeat(64)});
  assert.equal(ui.apply(status(0),3,ui.state.epoch),true);assert.equal(ui.state.data.revision,0);
  const previous=ui.state.epoch;ui.acceptSession({authenticated:true,csrfToken:'c'.repeat(64)});
  assert.equal(ui.state.data,null);assert.equal(ui.apply(status(),4,previous),false);
  assert.equal(ui.apply(status(0),5,ui.state.epoch),true);
});

test('An explicitly imported retained package survives private session loss without becoming a connected snapshot',async()=>{
  const ui=await client();ui.acceptSession({authenticated:true,csrfToken:'a'.repeat(64)});
  ui.apply(status(),1,ui.state.epoch);ui.state.imported=true;
  ui.state.replay={snapshot:{retainedMarker:'retained-file'},report:{retainedMarker:'retained-report'}};
  ui.forgetPrivateSession();assert.equal(ui.state.data,null);assert.equal(ui.state.authenticated,false);
  assert.equal(ui.state.imported,true);assert.equal(ui.snapshot().retainedMarker,'retained-file');
  assert.equal(ui.report().retainedMarker,'retained-report');
});

test('Owner-scoped cleanup remains available after an observed stopped status until the service confirms durable cleanup',async()=>{
  const ui=await client();ui.acceptSession({authenticated:true,csrfToken:'a'.repeat(64)});
  const stopped={id:'owned-paper-session',environment:'PAPER',status:'stopped',hasProviderError:false};
  ui.state.data={capabilities:{paperStop:true},ownedSessionIds:[stopped.id],cleanupSessionIds:[stopped.id]};
  assert.equal(ui.hasCleanupAuthority(stopped),true);
  ui.state.data.cleanupSessionIds=[];assert.equal(ui.hasCleanupAuthority(stopped),false);
  ui.state.data.cleanupSessionIds=[stopped.id];ui.state.data.ownedSessionIds=[];assert.equal(ui.hasCleanupAuthority(stopped),false);
  ui.state.data.ownedSessionIds=[stopped.id];ui.state.data.capabilities.paperStop=false;assert.equal(ui.hasCleanupAuthority(stopped),false);
  ui.state.data.capabilities.paperStop=true;ui.forgetPrivateSession();assert.equal(ui.hasCleanupAuthority(stopped),false);
});
