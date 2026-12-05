import '../scripts/offline-guard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {canonicalJson} from '../src/json-codec.ts';
import {outcomeDigest} from '../src/outcome-contracts.ts';
import {deriveDisplay,replayPublicPackage} from '../src/public-demo.ts';
import {replayPublicPackage as replayBrowser} from '../web/demo-assets/public-demo.js';

const root=new URL('../',import.meta.url),read=path=>readFileSync(new URL(path,root),'utf8');
const catalog=JSON.parse(read('web/demo-evidence/catalog.json'));
const sample=id=>read('web/'+catalog.packages.find(p=>p.id===id).path);
const capital=sample('payday-capital'),raw=n=>(BigInt(n)*10n**18n).toString();

test('public retained downloads preserve every fixed original byte identity',()=>{
  const definitions=JSON.parse(read('scripts/public-evidence-inputs.json'));
  assert.deepEqual(catalog.packages,definitions.packages);
  for(const entry of [...definitions.packages,...definitions.captures]){
    const bytes=readFileSync(new URL('web/'+entry.path,root));
    assert.equal(bytes.length,entry.bytes,entry.id);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.id);
  }
  assert.equal(catalog.sourceRevision,'219fa2df0a457c360d857aea57e38ba2dd223635');
  assert.equal(catalog.publicAcquisitionRequests,0);
});

test('browser pure graph reproduces complete original operation, capital and conformance CLI results',async()=>{
  for(const id of ['adverse','payday-capital','clock-conformance']){
    const entry=catalog.packages.find(p=>p.id===id),text=sample(id);
    const browser=await replayBrowser(text),source=await replayPublicPackage(text);
    assert.deepEqual(browser,source,id+' complete generated/source parity');
    const cli=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types',
      'scripts/control-tower/replay.mjs',entry.kind,'web/'+entry.path],
      {cwd:fileURLToPath(root),encoding:'utf8',timeout:120_000,maxBuffer:16_000_000});
    assert.equal(cli.status,0,cli.stderr);assert.equal(canonicalJson(browser),canonicalJson(JSON.parse(cli.stdout)),id+' independent complete CLI result');
    assert.equal(browser.historicalOnly,true);assert.equal(browser.createsReservation,false);
    assert.equal(browser.currentCapacityEstablished,false);assert.equal(browser.executionAuthorized,false);
  }
});

test('all canonical checkpoints match independent raw-unit expectations and preserve uncertainty before settlement',async()=>{
  const expected=[
    [5,1000000,0,600000],[7,1000000,0,600000],[9,1000000,400000,200000],[11,1000000,400000,200000],
    [13,1000000,600000,0],[14,1000000,600000,0],[15,1000000,600000,0],[16,600000,200000,0]
  ];
  const displays=[];
  for(const[sequence,balance,held,available]of expected){
    const display=await deriveDisplay(capital,sequence);displays.push(display);
    const c=display.capital.capacity;
    assert.equal(c.balanceRaw,raw(balance));assert.equal(c.reserveFloorRaw,raw(400000));
    assert.equal(c.outstandingRaw,raw(held));assert.equal(c.advisoryAvailableRaw,raw(available));assert.equal(c.deficitRaw,'0');
    // Independent equation, not an expectation obtained from the evaluator.
    assert.equal(BigInt(c.balanceRaw)-BigInt(c.reserveFloorRaw)-BigInt(c.outstandingRaw),BigInt(c.advisoryAvailableRaw));
    assert.equal(display.activity.length,sequence);assert.equal(display.currentCapacityEstablished,false);
    assert.equal(display.authoringRecordIncluded,false);
  }
  const clock=d=>d.operations.find(o=>o.actorId==='clock');
  const denied=clock(displays[1]).feedback;
  assert.equal(denied.assessment.preflight.decision,'DENY');
  assert.equal(denied.comparison.quotedOutput.amountRaw,'398784096490231969549054');
  assert.equal(denied.comparison.ownerMinimum.amountRaw,raw(396000));
  assert.equal(denied.comparison.effectiveEncodedMinimum.amountRaw,raw(388000));
  assert.equal(denied.comparison.protectionGap.amountRaw,raw(8000));
  assert.equal(denied.comparison.observedOutput.amountRaw,null);
  assert.equal(clock(displays[2]).feedback.comparison.ownerMinimum.amountRaw,raw(396000));
  assert.equal(clock(displays[2]).feedback.comparison.effectiveEncodedMinimum.amountRaw,raw(396000));
  assert.equal(displays[3].agents.find(a=>a.actorId==='echo').result.reasonCode,'INSUFFICIENT_CAPITAL');
  assert.equal(displays[4].summary.proposedDemandRaw,raw(950000));
  assert.equal(clock(displays[5]).reservation.state,'HANDOFF_STARTED');
  assert.equal(clock(displays[6]).reservation.state,'SETTLED_AWAITING_SNAPSHOT');
  assert.equal(clock(displays[6]).feedback.reports.outcome.verdict,'PASS');
  assert.equal(clock(displays[7]).reservation.state,'CLOSED_SETTLED');
  assert.equal(displays[7].operations.find(o=>o.actorId==='tide').reservation.state,'HELD_UNHANDED');
  assert.deepEqual(clock(displays[7]).history.map(h=>h.feedback.assessment.preflight.decision),['DENY','ALLOW_ADVISORY']);
});

test('public replay keeps separate adverse, incomplete and mismatched evidence out of PASS',async()=>{
  const adverse=await replayPublicPackage(sample('adverse'));
  assert.equal(adverse.result.outcome.binding,'MATCH');assert.equal(adverse.result.outcome.execution,'SUCCEEDED');
  assert.equal(adverse.result.outcome.verdict,'VIOLATION');
  assert.equal(adverse.result.outcome.effects.amountOutRaw,'991059641994297716');
  assert.notEqual(adverse.result.record.operation.intent.operationId,JSON.parse(sample('clock-settled')).record.operation.intent.operationId);
  assert.equal((await replayPublicPackage(sample('positive'))).result.outcome.verdict,'PASS');
  assert.equal((await replayPublicPackage(sample('operation-unknown'))).result.outcome.verdict,'UNKNOWN');
  assert.equal((await replayPublicPackage(sample('operation-mismatch'))).result.outcome.binding,'MISMATCH');
  assert.equal((await replayPublicPackage(sample('conformance-unavailable'))).result.report.semantic.status,'UNKNOWN');
});

test('cached checkpoint views cannot accept changed source, invalid ranges, or imported display claims',async()=>{
  await deriveDisplay(capital,5);
  const changed=JSON.parse(capital);changed.events[0].result.decision='DENIED';
  await assert.rejects(deriveDisplay(changed,5),/CAPITAL_PACKAGE_DIGEST/);
  for(const sequence of [0,-1,17,1.5,NaN])await assert.rejects(deriveDisplay(capital,sequence),/PUBLIC_REPLAY_CHECKPOINT/);
  const display=await deriveDisplay(capital,5);
  await assert.rejects(replayPublicPackage(display),/PUBLIC_REPLAY_PACKAGE_KIND/);
  assert.equal((await deriveDisplay(capital,5)).capital.capacity.advisoryAvailableRaw,raw(600000));
});

test('public import strictly bounds JSON and rejects a rehashed supplied financial report',async()=>{
  await assert.rejects(replayPublicPackage('{"a":1,"a":2}'),/Duplicate/i);
  await assert.rejects(replayPublicPackage(' '.repeat(8_000_001)),/byte|limit|size/i);
  const tampered=JSON.parse(sample('adverse'));tampered.outcome.verdict='PASS';
  const{digest,...payload}=tampered;tampered.digest=await outcomeDigest(payload);
  await assert.rejects(replayPublicPackage(canonicalJson(tampered)),/OUTCOME_SUPPLIED_REPORT_MISMATCH/);
});

test('additive browser graph is reproducible and has no acquisition or local runtime capability',()=>{
  const result=spawnSync(process.execPath,['scripts/build-public-replay.mjs','--check'],{cwd:fileURLToPath(root),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(read('web/demo-assets/public-build.json'));
  assert.deepEqual(manifest.authority,{network:false,storage:false,signing:false,acquisition:false,liveCoordination:false});
  assert.ok(!manifest.sources.some(s=>/capital-observer|capital-store|runtime|trading-api/.test(s.path)));
  assert.ok(manifest.sources.some(s=>s.path==='src/capital-observation.ts'));
});
