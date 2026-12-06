import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {join, basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {verifyEvidence} from '../src/verify.ts';
import {canonicalJson} from '../src/json.ts';
import {createTowerServer} from '../src/control-tower/server.mjs';

const root = new URL('../', import.meta.url);
const web = new URL('web/', root);
const html = readFileSync(new URL('report-viewer.html', web), 'utf8');
const workspace = readFileSync(new URL('inspector.html', web), 'utf8');
const read = path => readFileSync(new URL(path, root), 'utf8');
const appSpec = read('.do/app.yaml');
const deployTemplate = read('.do/deploy.template.yaml');
const cases = [
  ['pass', 'pass', 'PASS', 'COMPLETE', null],
  ['input-cap-violation', 'violation', 'VIOLATION', 'COMPLETE', 'maxInputRaw'],
  ['output-threshold-violation', 'output-threshold', 'VIOLATION', 'COMPLETE', 'minReceivedRaw'],
  ['reserve-unknown', 'reserve', 'UNKNOWN', 'PARTIAL', 'reserveFloorRaw']
];

test('public sample downloads match fresh verifier results and load in the actual inspector parser', () => {
  const evidence = JSON.parse(read('examples/sepolia/evidence.json'));
  const context = vm.createContext({TextEncoder});
  const parser = html.match(/<script id="report-parser">([\s\S]*?)<\/script>/)[1];
  new vm.Script(parser + '\nglobalThis.parseReport = AftercheckReports.parseReport;').runInContext(context);
  for (const [name, policyName, verdict, coverage, attention] of cases) {
    const policy = JSON.parse(read('examples/sepolia/policy-' + policyName + '.json'));
    const fresh = verifyEvidence(evidence, policy);
    const saved = read('web/samples/' + name + '.json');
    assert.equal(saved, canonicalJson(fresh) + '\n', name + ' must not contain hand-edited or stale results');
    const report = context.parseReport(saved);
    assert.deepEqual([report.execution, report.support, report.coverage, report.verdict],
      ['SUCCEEDED', 'SUPPORTED', coverage, verdict]);
    assert.equal(report.evidenceClass, 'RPC_RECEIPT');
    assert.equal(report.policySource, 'SUPPLIED_RETROSPECTIVE');
    assert.equal(report.evidenceDigest, evidence.digest);
    assert.equal(report.transactionHash, evidence.transactionHash);
    if (attention) assert.ok(report.checks.some(check => check.id === attention && check.result === verdict));
    assert.match(html, new RegExp('href="samples/' + name + '\\.json" download="aftercheck-' + name + '\\.json"'));
  }
});

test('static publication includes only reviewed browser modules, genuine evidence, and viewer assets', () => {
  const published = [];
  function walk(dir, prefix = '') {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const path = prefix + entry.name;
      assert.ok(!entry.isSymbolicLink(), 'A public asset must not escape the web root via a symlink');
      if (entry.isDirectory()) walk(new URL(entry.name + '/', dir), path + '/');
      else { assert.ok(entry.isFile()); published.push(path); }
    }
  }
  walk(web);
  const manifest = JSON.parse(read('web/assets/browser-build.json'));
  const approvedModules = ['browser-engine', 'json-codec', 'evidence-core', 'verify-core', 'uniswap',
    'policy', 'values', 'report', 'amounts', 'browser-export', 'browser-workspace', 'token-precision',
    'outcome-workspace','outcome-contracts','outcome-router','outcome-api-json','outcome-quote','outcome-package',
    'outcome-engine','outcome-deployments','outcome-preflight-state','outcome-reconcile','outcome-token-boundary','outcome-feedback','gateway-preparation'];
  const approvedAssets = approvedModules.map(name => 'assets/' + name + '.js');
  const outcomeCases=[['accepted','accepted'],['violation','policy-violation'],['mismatch','execution-mismatch'],['unknown','reserve-unknown']];
  const outcomeFiles=outcomeCases.map(([name])=>'evidence/outcome-'+name+'.json');
  // Exact separately retained actual development captures; source and full
  // experiment chronology are documented in F1_PROTECTION_GAP.md. No scaled data.
  const protectionCases=[['protection-gap','4aedebe8017c10fa931d8e397ac401a5acf23936bfd2375eead1830ca940661d'],
    ['protected-positive','444e74ab3329b1e7c7a938475553117c385d74d67b90cf218455f34855d1c58b']];
  for(const[name,hash]of protectionCases){
    const file='evidence/outcome-'+name+'.json';outcomeFiles.push(file);
    assert.equal(createHash('sha256').update(readFileSync(new URL(file,web))).digest('hex'),hash,'New controlled sample bytes must retain their original capture identity');
  }
  assert.deepEqual(manifest.assets.map(asset => asset.path).sort(), approvedAssets.sort());
  const legacyPublished = ['inspector.html', 'workspace.css', 'report-viewer.html', 'evidence/sepolia.json',
    'outcomes.html','outcomes.css','control-tower.html','control-tower.css','control-tower.js',...outcomeFiles,
    'assets/browser-build.json', ...approvedAssets, ...cases.map(([name]) => 'samples/' + name + '.json')];
  const publicReplay = JSON.parse(read('web/demo-assets/public-build.json'));
  const publicEvidence = JSON.parse(read('web/demo-evidence/public-evidence-manifest.json'));
  const additive = [...publicReplay.assets.map(a=>a.path),'demo-assets/public-build.json',
    ...publicEvidence.assets.filter(a=>a.path.startsWith('demo-evidence/')).map(a=>a.path),'demo-evidence/public-evidence-manifest.json'];
  const publicUi = ['index.html','public-demo.css','public-demo.js','public-replay-worker.js'];
  const workspaceUi=['public-experience.js','treasury-workspace.js','treasury-workspace.css'];
  const circuitReplay=JSON.parse(read('web/circuit-assets/circuit-build.json'));
  assert.deepEqual(circuitReplay.assets.map(a=>a.path).sort(),['circuit-assets/circuit-contracts.js','circuit-assets/circuit-package.js']);
  const circuitAssets=['circuit-assets/circuit-build.json',...circuitReplay.assets.map(a=>a.path)];
  const circuitUi=['circuit-panel.js','circuit-panel.css','circuit-replay-worker.js','circuit.html'];
  const developerManifest=JSON.parse(read('web/developer-reference-manifest.json'));
  const developerUi=['developers.html','developers.css','developers.js'];
  const developerData=['developer-reference.json','developer-schemas.json','developer-evidence/f7-originals.tar.xz',
    ...['quickstart','capabilities','demo','gateway','hummingbot','condor','mcp'].map(n=>'developer-guides/'+n+'.md')];
  assert.deepEqual(developerManifest.assets.map(a=>a.path).sort(),developerData.toSorted());
  assert.equal(new Set(additive).size,additive.length,'Additive public assets have unique exact paths');
  assert.deepEqual(published.sort(), [...legacyPublished,...additive,...publicUi,...workspaceUi,...circuitAssets,...circuitUi,
    ...developerUi,...developerData,'developer-reference-manifest.json'].sort());
  // Preserve the exact original budget and give reviewed retained data and its
  // pure replay graph separate limits; no unlisted tree becomes public.
  const bytes = legacyPublished.reduce((sum, path) => sum + readFileSync(new URL(path, web)).length, 0);
  assert.ok(bytes < 3 * 1024 * 1024, 'Keep both static workflows and complete controlled packages below 3 MiB');
  assert.ok(additive.filter(p=>p.startsWith('demo-assets/')).reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=256_000);
  assert.ok(additive.filter(p=>p.startsWith('demo-evidence/')).reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=8*1024*1024);
  assert.ok(publicUi.reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=100_000,'Separate public presentation budget');
  assert.ok(workspaceUi.reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=60_000,'Preserved V2 additive presentation budget, now shared with the native workspace');
  assert.ok(circuitReplay.assets.reduce((n,a)=>n+a.bytes,0)<=90_000,'Separate capability-free Circuit replay budget');
  assert.ok(circuitUi.reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=70_000,'Separate Circuit UI budget');
  assert.ok(developerUi.reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=70_000,'Separate developer UI budget');
  assert.ok(developerData.reduce((n,p)=>n+readFileSync(new URL(p,web)).length,0)<=1_200_000,'Bounded retained developer reference');
  for(const entry of [...publicReplay.assets,...publicEvidence.assets,...circuitReplay.assets,...developerManifest.assets]){
    const data=readFileSync(new URL(entry.path,web));
    assert.equal(data.length,entry.bytes,entry.path);
    assert.equal(createHash('sha256').update(data).digest('hex'),entry.sha256,entry.path);
  }
  for(const[name,fixture]of outcomeCases)assert.deepEqual(readFileSync(new URL('evidence/outcome-'+name+'.json',web)),readFileSync(new URL('examples/outcomes/'+fixture+'/outcome-package.json',root)),'Controlled sample must preserve the exported package exactly');
  assert.ok(readFileSync(new URL('evidence/sepolia.json', web)).length < 256 * 1024);
  for (const asset of manifest.assets) {
    const data = readFileSync(new URL(asset.path, web));
    assert.equal(data.length, asset.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), asset.sha256);
    assert.ok(data.length < 128 * 1024, 'No oversized runtime module: ' + asset.path);
  }
  assert.deepEqual(readFileSync(new URL('evidence/sepolia.json', web)),
    readFileSync(new URL('examples/sepolia/evidence.json', root)), 'Publish the original capture bytes unchanged');
  assert.equal(createHash('sha256').update(html).digest('hex'),
    '8fc5fef9b8ea2e52cd9448e1b5d32efc4c41f2f6b8f395260957031d5dcd958a',
    'Keep the previously deployed standalone report viewer byte-for-byte as the fallback');
  assert.match(html, /LOCAL REPORTS · NO UPLOADS/);
  assert.match(html, /Hosted page and public sample downloads use the network/);
  assert.match(html, /Importing a saved report processes its contents on this device without uploading them/);
});

// This filesystem mutation shares the same sequential test file as the exact
// publication inventory above. Other test workers cannot observe a transient
// unlisted marker while checking that inventory.
test('CT-11 unlisted private JSON under the web tree is never a public asset', async t => {
  const directory = await mkdtemp(join(fileURLToPath(web), 'publication-test-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  await mkdir(join(directory, 'credentials'), {mode:0o700});
  await writeFile(join(directory, 'credentials/operator.json'),
    '{"testMarker":"UNLISTED_PUBLICATION_REGRESSION"}\n', {mode:0o600});
  const app = {state:async () => ({}), command:async () => ({})};
  const server = await createTowerServer({app});
  t.after(() => server.close());
  const response = await fetch(server.url + '/' + basename(directory) + '/credentials/operator.json');
  assert.equal(response.status, 404);
  assert.equal((await response.text()).includes('UNLISTED_PUBLICATION_REGRESSION'), false);
  for (const path of ['/', '/inspector.html', '/outcomes.html', '/assets/browser-engine.js', '/evidence/outcome-protected-positive.json']) {
    assert.equal((await fetch(server.url + path)).status, 200, 'Reviewed asset remains available: ' + path);
  }
  const legacy = await fetch(server.url + '/report-viewer.html');
  assert.equal(legacy.status, 200);
  assert.equal(await legacy.text(), html, 'Legacy viewer bytes remain unchanged');
  const policy = legacy.headers.get('content-security-policy');
  const scriptPolicy = policy.split(';').find(directive => directive.trim().startsWith('script-src')).trim().split(/\s+/).slice(1);
  const expectedHashes = [...html.matchAll(/<script id="[^"]+">([\s\S]*?)<\/script>/g)]
    .map(match => "'sha256-" + createHash('sha256').update(match[1], 'utf8').digest('base64') + "'");
  assert.equal(expectedHashes.length, 3);
  assert.deepEqual(scriptPolicy.sort(), expectedHashes.sort(), 'Only the three exact reviewed inline scripts are permitted');
  assert.match(policy, /connect-src 'none'/);
});

test('browser workspace restricts networking and keeps imported values inert', () => {
  const csp = workspace.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
  for (const value of ["default-src 'none'", "script-src 'self'", "connect-src 'self'",
    "object-src 'none'", "form-action 'none'", "base-uri 'none'"]) assert.ok(csp.includes(value), value);
  assert.doesNotMatch(workspace, /<iframe\b|<(?:script|link|img)\b[^>]*(?:src|href)="https?:/i);
  const source = read('src/browser-workspace.ts');
  assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write\s*\(/);
  assert.doesNotMatch(source, /\b(?:localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\b/);
  assert.doesNotMatch(source, /ethereum\.request|requestAccounts|eth_sendTransaction|wallet_/);
});

test('committed browser assets reproduce from the exact pinned compiler and reviewed source graph', () => {
  const result = spawnSync(process.execPath, ['scripts/build-browser.mjs', '--check'],
    {cwd: fileURLToPath(root), encoding: 'utf8', timeout: 30_000});
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Verified .* browser assets/);
});

test('the public sample generator checks committed artifacts with networking disabled', () => {
  const result = spawnSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    fileURLToPath(new URL('scripts/public-samples.mjs', root)), '--check'
  ], {cwd: fileURLToPath(root), encoding: 'utf8', timeout: 30_000});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Public samples verified: 4/);
  assert.match(read('scripts/public-samples.mjs'), /import '\.\/offline-guard\.mjs'/);
});

test('DigitalOcean launch files build the same bounded static release from the verified branch', () => {
  for (const spec of [appSpec, deployTemplate]) {
    assert.match(spec, /^\s*name: aftercheck-control-tower$/m);
    assert.match(spec, /static_sites:/);
    assert.match(spec, /^\s*- name: control-tower$/m);
    assert.match(spec, /component:\s+name: control-tower/);
    assert.doesNotMatch(spec, /name: inspector\b|name: aftercheck\s*$/m);
    assert.match(spec, /branch: release\/digitalocean/);
    assert.match(spec, /source_dir: \//);
    const buildCommand = spec.split('build_command: |\n')[1]?.split(/\n\s+output_dir:/)[0];
    assert.ok(buildCommand, 'The provider builds in a clean worktree, preserving older accepted source compatibility');
    assert.deepEqual(buildCommand.trim().split('\n').map(line => line.trim()), [
      'set -eu',
      'aftercheck_build_dir=$(mktemp -d)',
      'test "$PUBLIC_RELEASE_SOURCE_SHA" = "$(git rev-parse HEAD)"',
      'git worktree add --detach "$aftercheck_build_dir" HEAD',
      'node "$aftercheck_build_dir/scripts/build-public-release.mjs"',
      'test ! -L build',
      'test ! -L build/public',
      'test ! -e build/public',
      'mkdir -p build',
      'cp -R "$aftercheck_build_dir/build/public" build/public'
    ]);
    assert.match(spec, /output_dir: build\/public/);
    assert.match(spec, /index_document: index\.html/);
    assert.match(spec, /key: PUBLIC_RELEASE_SOURCE_SHA\s+scope: BUILD_TIME\s+value: \$\{_self.COMMIT_HASH\}/);
    assert.doesNotMatch(spec, /^\s*(services|workers|jobs|functions|databases):/m);
  }
  assert.match(appSpec, /deploy_on_push: true/);
  assert.match(appSpec, /repo: denchik37\/aftercheck/);
  assert.match(deployTemplate, /^spec:/);
  assert.doesNotMatch(deployTemplate, /deploy_on_push:/);
  assert.match(deployTemplate, /repo_clone_url: https:\/\/github\.com\/denchik37\/aftercheck\.git/);
  assert.equal(read('.nvmrc').trim(), '24');
});

test('ordinary CI cannot dispatch authenticated public-RPC CRE simulation', () => {
  const workflow = read('.github/workflows/cre.yml');
  const [compile, simulate] = workflow.split(/^  simulate:\s*$/m);
  assert.ok(simulate, 'The optional simulator remains available for an authorized manual run');
  assert.match(compile, /workflow_dispatch:\s+inputs:\s+run_public_simulation:[\s\S]*?default: false\s+type: boolean/);
  assert.match(compile, /^  compile:\s*$/m);
  assert.doesNotMatch(compile, /^    if:/m, 'The ordinary compilation gate remains unconditional');
  assert.doesNotMatch(compile, /secrets\.CRE_API_KEY|scripts\/cre-simulate\.mjs/);
  assert.match(simulate, /^    if: github\.event_name == 'workflow_dispatch' && inputs\.run_public_simulation == true$/m);
  assert.match(simulate, /secrets\.CRE_API_KEY/);
  assert.equal((simulate.match(/node scripts\/cre-simulate\.mjs /g) ?? []).length, 3);
  assert.match(simulate, /Consume and verify actual simulation results/);
});
