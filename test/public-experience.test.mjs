import '../scripts/offline-guard.mjs';
import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deriveDisplay,replayPublicPackage} from '../src/public-demo.ts';
import {storyFacts,assertStoryScene,STORY_OBLIGATIONS} from '../web/public-experience.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const capital=read('web/demo-evidence/evidence/current-capital-package.json');
const displays=new Map(),raw=n=>(BigInt(n)*10n**18n).toString();
const clock=d=>d.operations.find(o=>o.actorId==='clock');
let adverse;
before(async()=>{
  for(const sequence of [5,7,9,11,13,14,15,16])displays.set(sequence,await deriveDisplay(capital,sequence));
  adverse=await replayPublicPackage(read('web/demo-evidence/evidence/retained-protection-gap.json'));
});

test('guided allocation uses original recomputed capital at every checkpoint',()=>{
  const expected=[
    [5,1000000,0,600000,1000000],[7,1000000,0,600000,1000000],
    [9,1000000,400000,200000,600000],[11,1000000,400000,200000,600000],
    [13,1000000,600000,0,400000],[14,1000000,600000,0,400000],
    [15,1000000,600000,0,400000],[16,600000,200000,0,400000]
  ];
  for(const[sequence,balance,held,available,uncommitted]of expected){
    const f=storyFacts(displays.get(sequence));
    assert.deepEqual([f.balance,f.reserve,f.held,f.available,f.uncommitted],
      [raw(balance),raw(400000),raw(held),raw(available),raw(uncommitted)],'sequence '+sequence);
    assert.equal(f.commitments.reduce((sum,r)=>sum+BigInt(r.requestedDebitRaw),0n),BigInt(raw(held)));
    assert.equal(f.reserveMatchesScenario,true);
  }
});

test('request preview and fictional obligation arithmetic remain exact and distinct',()=>{
  const initial=displays.get(5),f=storyFacts(initial);
  assert.equal(initial.summary.proposedDemandRaw,'0','quotes have not yet been acquired at initial prefix');
  assert.equal(f.demand,raw(950000),'preview sums original registered intents, not later quotes or revisions');
  assert.equal(f.initialCapacity,raw(600000));
  assert.equal(f.hypotheticalRemaining,raw(50000));
  assert.equal(f.hypotheticalReserveShortfall,raw(350000));
  assert.deepEqual(STORY_OBLIGATIONS.map(x=>x.raw),[raw(250000),raw(100000),raw(50000)]);
  assert.equal(f.obligations,raw(400000));
  assert.equal(initial.authoringRecordIncluded,false,'fictional breakdown is not an exported authoring record');
  assert.equal(BigInt(raw(250000))+BigInt(raw(100000))-BigInt(f.hypotheticalRemaining),BigInt(raw(300000)),
    'payment-only shortfall differs from reserve shortfall');
});

test('receipt does not release Clock and final reserve still accounts for Tide',()=>{
  const observed=displays.get(15),settled=displays.get(16);
  assert.equal(clock(observed).feedback.reports.outcome.verdict,'PASS');
  assert.equal(clock(observed).reservation.state,'SETTLED_AWAITING_SNAPSHOT');
  assert.deepEqual(storyFacts(observed).commitments.map(r=>r.actorId),['clock','tide']);
  assert.equal(clock(settled).reservation.state,'CLOSED_SETTLED');
  assert.equal(clock(settled).reservation.closedSnapshotId,settled.capital.snapshot.id);
  const final=storyFacts(settled);
  assert.deepEqual(final.commitments.map(r=>r.actorId),['tide']);
  assert.equal(final.uncommitted,raw(400000));
  assert.equal(final.obligationsCovered,true);
  assert.equal(final.available,'0');
  assert.equal(BigInt(final.uncommitted)-BigInt(raw(250000))-BigInt(raw(100000)),BigInt(raw(50000)));
});

test('guided facts reject unavailable or current-authority input instead of favorable defaults',()=>{
  for(const invalid of [null,{}, {historicalOnly:true}])assert.throws(()=>storyFacts(invalid),/STORY_EVIDENCE_UNAVAILABLE/);
  for(const key of ['historicalOnly','executionAuthorized','createsReservation','currentCapacityEstablished']){
    const d=structuredClone(displays.get(16));d[key]=key==='historicalOnly'?false:true;
    assert.throws(()=>storyFacts(d),/STORY_EVIDENCE_UNAVAILABLE/,key);
  }
  const truthy=structuredClone(displays.get(16));truthy.historicalOnly='true';
  assert.throws(()=>storyFacts(truthy),/STORY_EVIDENCE_UNAVAILABLE/);
  const missing=structuredClone(displays.get(16));missing.capital.capacity=null;
  assert.throws(()=>storyFacts(missing),/STORY_EVIDENCE_UNAVAILABLE/);
});

test('frozen, stale, unavailable and differently denominated context cannot support the story',()=>{
  const alterations=[
    d=>{d.capital.status='FROZEN';},d=>{d.capital.snapshot.freshness='STALE';},
    d=>{d.capital.snapshot=null;},d=>{d.initialSnapshot=null;},
    d=>{d.identity.source='SYNTHETIC';},d=>{d.identity.inputAsset.decimals=6;},
    d=>{d.identity.outputAsset.decimals=null;}
  ];
  for(const change of alterations){const d=structuredClone(displays.get(16));change(d);assert.throws(()=>storyFacts(d),/STORY_CONTEXT_UNAVAILABLE/);}
});

test('inconsistent holds, deficits and allocation segments cannot render a clean treasury',()=>{
  const alterations=[
    d=>{d.capital.commitments.find(r=>r.actorId==='clock').state='SETTLED_AWAITING_SNAPSHOT';},
    d=>{d.capital.capacity.deficitRaw='1';},
    d=>{d.capital.capacity.advisoryAvailableRaw=raw(200000);},
    d=>{d.capital.capacity.balanceRaw='0';}
  ];
  for(const change of alterations){const d=structuredClone(displays.get(16));change(d);assert.throws(()=>storyFacts(d),/STORY_ALLOCATION_UNAVAILABLE/);}
});

test('all guided scenes qualify against their actual historical prefixes',()=>{
  for(const[id,sequence,phase]of [
    ['payday',5],['requests',5],['protection',7],['fresh',9],['allocation',11,'echo'],
    ['allocation',13,'tide'],['adverse',13],['outcome',15],['ready',16],['verify',16]
  ])assert.deepEqual(assertStoryScene(displays.get(sequence),id,phase??'echo',id==='adverse'?adverse:null),storyFacts(displays.get(sequence)),id);
  assert.throws(()=>assertStoryScene(displays.get(16),'payday'),/STORY_CHECKPOINT_MISMATCH/);
  assert.throws(()=>assertStoryScene(displays.get(11),'allocation','tide'),/STORY_CHECKPOINT_MISMATCH/);
  assert.throws(()=>assertStoryScene(displays.get(16),'not-a-scene'),/STORY_CHECKPOINT_MISMATCH/);
});

test('protection and fresh preparation claims require exact established comparison and frozen policy',()=>{
  const b=clock(displays.get(7)).feedback,f=clock(displays.get(9)).feedback;
  assert.equal(b.comparison.quotedOutput.amountRaw,'398784096490231969549054');
  assert.equal(b.comparison.protectionGap.amountRaw,raw(8000));
  assert.equal(b.comparison.observedOutput.amountRaw,null);
  assert.equal(b.comparison.observedShortfall.amountRaw,null);
  assert.equal(f.references.policyDigest,'0xe1d5bf992e3b5ae6ae4cf2182a29eadbd487a7a70bcd23fc854ca38bd34bfd4e');
  assert.equal(f.references.policyDigest,b.references.policyDigest);
  assert.notEqual(f.references.preparedDigest,b.references.preparedDigest);
  assert.notEqual(f.references.quoteDigest,b.references.quoteDigest);
  const absent=structuredClone(displays.get(7));clock(absent).feedback.comparison.quotedOutput.status='UNAVAILABLE';
  assert.throws(()=>assertStoryScene(absent,'protection'),/STORY_PROTECTION_UNAVAILABLE/);
  for(const change of [
    d=>{clock(d).feedback.references.policyDigest='0x'+'0'.repeat(64);},
    d=>{clock(d).feedback.reports.preflight.decision='UNKNOWN';},
    d=>{clock(d).feedback.references.preparedDigest=clock(d).history[0].feedback.references.preparedDigest;},
    d=>{clock(d).feedback.comparison.effectiveEncodedMinimum.status='UNSUPPORTED';}
  ]){const d=structuredClone(displays.get(9));change(d);assert.throws(()=>assertStoryScene(d,'fresh'),/STORY_POLICY_LINEAGE_UNAVAILABLE/);}
});

test('coordination labels require actual refusal and commitment decisions',()=>{
  const echo=displays.get(11).agents.find(a=>a.actorId==='echo');
  assert.equal(echo.result.capacityBefore.advisoryAvailableRaw,raw(200000));
  assert.equal(BigInt(echo.amountInRaw)-BigInt(echo.result.capacityBefore.advisoryAvailableRaw),BigInt(raw(150000)));
  const absent=structuredClone(displays.get(11));absent.agents.find(a=>a.actorId==='echo').result=null;
  assert.throws(()=>assertStoryScene(absent,'allocation'),/STORY_COORDINATION_UNAVAILABLE/);
  const declined=structuredClone(displays.get(13));declined.agents.find(a=>a.actorId==='tide').result.decision='DENIED';
  assert.throws(()=>assertStoryScene(declined,'allocation','tide'),/STORY_TIDE_UNAVAILABLE/);
});

test('adverse story requires the separate successful bound violation, not merely a replay success',()=>{
  const f=adverse.result.feedback;
  assert.equal(f.comparison.observedOutput.amountRaw,'991059641994297716');
  assert.equal(f.comparison.ownerMinimum.amountRaw,'996000000000000000');
  assert.equal(f.comparison.effectiveEncodedMinimum.amountRaw,'990000000000000000');
  assert.notEqual(f.references.operationId,clock(displays.get(13)).operationId);
  const alterations=[
    p=>{p.result.feedback.reports.outcome.verdict='PASS';},
    p=>{p.result.feedback.reports.outcome.execution='REVERTED';},
    p=>{p.result.feedback.reports.outcome.binding='MISMATCH';},
    p=>{p.result.feedback.references.operationId=clock(displays.get(13)).operationId;},
    p=>{p.result.feedback.comparison.observedOutput.status='UNAVAILABLE';},
    p=>{p.executionAuthorized=true;}
  ];
  for(const change of alterations){const p=structuredClone(adverse);change(p);assert.throws(()=>assertStoryScene(displays.get(13),'adverse','echo',p),/STORY_EXPERIMENT_UNAVAILABLE/);}
  assert.throws(()=>assertStoryScene(displays.get(13),'adverse'),/STORY_EXPERIMENT_UNAVAILABLE/);
});

test('no favorable outcome or Payday Ready headline can rely on incomplete result dimensions',()=>{
  for(const [key,value]of [['binding','UNAVAILABLE'],['execution','UNKNOWN'],['support','UNSUPPORTED'],['coverage','PARTIAL'],['verdict','UNKNOWN']]){
    for(const [scene,seq]of [['outcome',15],['ready',16]]){
      const d=structuredClone(displays.get(seq));clock(d).feedback.reports.outcome[key]=value;
      assert.throws(()=>assertStoryScene(d,scene),/STORY_OUTCOME_UNAVAILABLE/,scene+' '+key);
    }
  }
  const unavailable=structuredClone(displays.get(16));clock(unavailable).feedback.comparison.observedOutput.status='UNAVAILABLE';
  assert.throws(()=>assertStoryScene(unavailable,'ready'),/STORY_OUTCOME_UNAVAILABLE/);
  const wrongSnapshot=structuredClone(displays.get(16));clock(wrongSnapshot).reservation.closedSnapshotId='0x'+'0'.repeat(64);
  assert.throws(()=>assertStoryScene(wrongSnapshot,'ready'),/STORY_SETTLEMENT_UNAVAILABLE/);
  const uncertain=structuredClone(displays.get(16));uncertain.operations.find(o=>o.actorId==='tide').reservation.state='SUBMISSION_UNCERTAIN';
  assert.throws(()=>assertStoryScene(uncertain,'ready'),/STORY_TIDE_UNAVAILABLE/);
});
