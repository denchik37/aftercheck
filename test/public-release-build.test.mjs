import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
function build(args=['--allow-dirty'],environment={}){
  const env={...process.env,...environment};if(!Object.hasOwn(environment,'PUBLIC_RELEASE_SOURCE_SHA'))delete env.PUBLIC_RELEASE_SOURCE_SHA;
  return spawnSync(process.execPath,['scripts/build-public-release.mjs',...args],{cwd:root,env,encoding:'utf8',timeout:30_000});
}
test('public build binds every delivered byte, preserves legacy files, and publishes only static capabilities',()=>{
  const first=build();assert.equal(first.status,0,first.stderr);
  const manifestBytes=readFileSync(join(root,'build/public/release.json'));
  const release=JSON.parse(manifestBytes);
  assert.match(release.sourceSha,/^[a-f0-9]{40}$/);assert.equal(release.mode,'RETAINED_EVIDENCE_BROWSER_VERIFICATION');
  assert.equal(release.financialAuthority,'NONE');assert.equal(release.liveCoordination,false);assert.equal(release.publicFinancialAcquisition,false);
  const files=[];
  function walk(dir,prefix=''){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=prefix+entry.name;assert.equal(entry.isSymbolicLink(),false);if(entry.isDirectory())walk(join(dir,entry.name),path+'/');else{assert.ok(entry.isFile());files.push(path);}}}
  walk(join(root,'build/public'));
  assert.deepEqual(files.filter(p=>p!=='release.json').sort(),release.files.map(f=>f.path).sort());
  for(const entry of release.files){const bytes=readFileSync(join(root,'build/public',entry.path));assert.equal(bytes.length,entry.bytes,entry.path);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.path);assert.ok(lstatSync(join(root,'build/public',entry.path)).isFile());}
  assert.deepEqual(readFileSync(join(root,'build/public/control-tower.html')),readFileSync(join(root,'web/index.html')));
  for(const path of ['inspector.html','outcomes.html','report-viewer.html','evidence/sepolia.json','evidence/outcome-protection-gap.json'])assert.deepEqual(readFileSync(join(root,'build/public',path)),readFileSync(join(root,'web',path)),path);
  assert.equal(files.includes('control-tower.js'),false,'The trusted local operator transport is not shipped in public mode');
  assert.equal(files.includes('circuit.html'),false,'The authenticated Circuit shell is served only by the explicit runtime');
  assert.ok(files.includes('circuit-replay-worker.js')&&files.includes('circuit-assets/circuit-package.js'),'Public mode supports offline provider evidence replay');
  assert.ok(files.every(p=>!/(?:^|\/)(?:\.env|\.git|sessions?|credentials?|private_review|project_sources)(?:\.|\/|$)/.test(p)));
  assert.ok(files.every(p=>!/(?:\.sqlite|\.db|\.map|\.mjs|\.ts)$/.test(p)));
  const second=build();assert.equal(second.status,0,second.stderr);
  const repeated=JSON.parse(readFileSync(join(root,'build/public/release.json')));
  // Other deployment tests briefly create an untracked rejection fixture. Its
  // independently observed dirty-state flag may change; source and bytes may not.
  assert.equal(typeof repeated.uncommittedCandidate,'boolean');
  assert.deepEqual({...repeated,uncommittedCandidate:null},{...release,uncommittedCandidate:null},'Same source and reviewed assets produce identical content metadata');
});
test('provider source identity cannot be guessed, shortened or changed by an input',()=>{
  for(const identity of ['main','abcdefg','$(false)','1'.repeat(40)]){
    const result=build([],{PUBLIC_RELEASE_SOURCE_SHA:identity});assert.notEqual(result.status,0);
    assert.match(result.stderr,/PUBLIC_BUILD_SOURCE_(INVALID|MISMATCH)/);
  }
});
