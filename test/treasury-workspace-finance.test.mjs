import '../scripts/offline-guard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deriveDisplay} from '../src/public-demo.ts';
import {workspaceAmount, workspaceAttention, workspaceFacts} from '../web/treasury-workspace.js';

const raw=n=>(BigInt(n)*10n**18n).toString();
const bytes=readFileSync(new URL('../web/demo-evidence/evidence/current-capital-package.json',import.meta.url),'utf8');
const states=new Map(),copy=value=>structuredClone(value);
const actor=(s,id)=>s.operations.find(o=>o.actorId===id);
const expected=[
  [5,1000000,0,600000],[7,1000000,0,600000],[9,1000000,400000,200000],[11,1000000,400000,200000],
  [13,1000000,600000,0],[14,1000000,600000,0],[15,1000000,600000,0],[16,600000,200000,0]
];
test.before(async()=>{for(const [sequence] of expected)states.set(sequence,await deriveDisplay(bytes,sequence));});

test('workspace partitions every recomputed checkpoint against independent exact raw expectations',()=>{
  for(const [sequence,balance,held,available] of expected){
    const data=states.get(sequence),f=workspaceFacts(data,'retained');
    assert.deepEqual([f.balance,f.reserve,f.held,f.available,f.deficit],
      [raw(balance),raw(400000),raw(held),raw(available),'0'],String(sequence));
    assert.equal(BigInt(f.balance),BigInt(f.reserve)+BigInt(f.held)+BigInt(f.available));
    assert.equal(f.ready,sequence===16);
    assert.equal(f.demand,raw(950000));assert.equal(f.initialCapacity,raw(600000));
  }
});

test('receipt success retains both holds and final partition never counts Clock debit twice',()=>{
  const receipt=workspaceFacts(states.get(15),'retained'),settled=workspaceFacts(states.get(16),'retained');
  assert.equal(actor(states.get(15),'clock').feedback.reports.outcome.verdict,'PASS');
  assert.deepEqual(receipt.commitments.map(x=>[x.actorId,x.requestedDebitRaw]),[['clock',raw(400000)],['tide',raw(200000)]]);
  assert.equal(receipt.ready,false);assert.equal(receipt.uncommitted,raw(400000));
  assert.deepEqual(settled.commitments.map(x=>[x.actorId,x.requestedDebitRaw]),[['tide',raw(200000)]]);
  assert.equal(settled.balance,raw(600000));assert.equal(settled.uncommitted,raw(400000));
  assert.equal(settled.ready,true);
});

test('readiness requires all supported outcome dimensions and exact closure snapshot',()=>{
  const mutations=[
    ['binding',s=>actor(s,'clock').feedback.reports.outcome.binding='MISMATCH'],
    ['execution',s=>actor(s,'clock').feedback.reports.outcome.execution='REVERTED'],
    ['support',s=>actor(s,'clock').feedback.reports.outcome.support='UNSUPPORTED'],
    ['coverage',s=>actor(s,'clock').feedback.reports.outcome.coverage='PARTIAL'],
    ['verdict',s=>actor(s,'clock').feedback.reports.outcome.verdict='UNKNOWN'],
    ['observed output',s=>actor(s,'clock').feedback.comparison.observedOutput.status='UNAVAILABLE'],
    ['missing observed amount',s=>actor(s,'clock').feedback.comparison.observedOutput.amountRaw=null],
    ['nonraw observed amount',s=>actor(s,'clock').feedback.comparison.observedOutput.amountRaw=398784],
    ['malformed observed amount',s=>actor(s,'clock').feedback.comparison.observedOutput.amountRaw='398784.09'],
    ['Clock state',s=>actor(s,'clock').reservation.state='SETTLED_AWAITING_SNAPSHOT'],
    ['closure snapshot',s=>actor(s,'clock').reservation.closedSnapshotId='another-snapshot'],
    ['Tide state',s=>actor(s,'tide').reservation.state='HANDOFF_STARTED'],
    ['Echo decision',s=>s.agents.find(a=>a.actorId==='echo').result.decision='ACCEPTED'],
    ['Echo reason',s=>s.agents.find(a=>a.actorId==='echo').result.reasonCode='UNKNOWN']
  ];
  for(const [name,mutate] of mutations){const s=copy(states.get(16));mutate(s);const f=workspaceFacts(s,'retained');
    assert.equal(f.ready,false,name);assert.notEqual(workspaceAttention(s,'retained','overview',f).tone,'pass',name);}
});

test('stale or inactive context cannot produce favorable attention with unchanged numbers',()=>{
  for(const mutate of [s=>s.capital.status='PAUSED',s=>s.capital.status='FROZEN',
    s=>s.capital.snapshot.freshness='STALE',s=>s.capital.snapshot.freshness='UNKNOWN']){
    const s=copy(states.get(16));mutate(s);const f=workspaceFacts(s,'retained');
    assert.equal(f.balance,raw(600000));assert.equal(f.held,raw(200000));
    assert.equal(f.coherent,false);assert.equal(f.ready,false);
    assert.equal(workspaceAttention(s,'retained','overview',f).title,'Financial context unavailable');
  }
});

test('absent or malformed closure identities cannot match one another into readiness',()=>{
  for(const identity of [undefined,null,'','another-snapshot',123]){
    const s=copy(states.get(16));s.capital.snapshot.id=identity;
    actor(s,'clock').reservation.closedSnapshotId=identity;
    s.capital.commitments.find(r=>r.actorId==='clock').closedSnapshotId=identity;
    assert.equal(workspaceFacts(s,'retained').ready,false,String(identity));
  }
});

test('authoritative counted Tide hold and operation projection must agree exactly',()=>{
  const mutations=[
    ['state',s=>s.capital.commitments.find(r=>r.actorId==='tide').state='PENDING'],
    ['hold id',s=>s.capital.commitments.find(r=>r.actorId==='tide').id='different-hold'],
    ['operation id',s=>s.capital.commitments.find(r=>r.actorId==='tide').operationId='different-operation'],
    ['projected debit',s=>actor(s,'tide').reservation.requestedDebitRaw=raw(200001)],
    ['projected actor',s=>actor(s,'tide').reservation.actorId='echo'],
    ['projected closure',s=>actor(s,'tide').reservation.closedSnapshotId=s.capital.snapshot.id],
    ['Clock closure',s=>s.capital.commitments.find(r=>r.actorId==='clock').closedSnapshotId='different-snapshot'],
    ['Clock operation',s=>s.capital.commitments.find(r=>r.actorId==='clock').operationId='different-clock-operation']
  ];
  for(const [name,mutate] of mutations){const s=copy(states.get(16));mutate(s);
    assert.equal(workspaceFacts(s,'retained').ready,false,name);}
});

test('paused Echo feedback does not borrow an earlier capacity denial or promise that Tide fits',()=>{
  const s=copy(states.get(16));const echo=s.agents.find(a=>a.actorId==='echo');
  echo.result={status:'WAITING',decision:{decision:'DENIED',reasonCode:'LANE_PAUSED'}};
  s.authoring={activeDraft:{obligations:[{label:'Local obligation',amountRaw:raw(350000)}],bufferRaw:raw(50000)}};
  assert.equal(workspaceFacts(s,'local').ready,false);
  const waiting=copy(states.get(9));waiting.agents.find(a=>a.actorId==='echo').result={decision:{decision:'DENIED',reasonCode:'LANE_PAUSED'}};
  const attention=workspaceAttention(waiting,'local','agents',workspaceFacts(waiting,'local'));
  assert.doesNotMatch(attention.title,/Echo.s request does not fit/i);
});

test('conflicting raw arithmetic, snapshot, reserve or hold totals are rejected',()=>{
  const mutations=[s=>s.capital.capacity.balanceRaw=raw(600001),s=>s.capital.capacity.reserveFloorRaw=raw(399999),
    s=>s.capital.capacity.outstandingRaw=raw(199999),s=>s.capital.capacity.advisoryAvailableRaw='1',
    s=>s.capital.capacity.deficitRaw='1',s=>s.capital.snapshot.balanceRaw=raw(600001),
    s=>s.capital.mandate.reserveFloorRaw=raw(399999),
    s=>s.capital.commitments.find(r=>r.actorId==='tide').requestedDebitRaw=raw(199999),
    s=>s.capital.commitments.find(r=>r.actorId==='clock').state='UNRECOGNIZED_HOLD'];
  for(const mutate of mutations){const s=copy(states.get(16));mutate(s);assert.throws(()=>workspaceFacts(s,'retained'),/WORKSPACE_PARTITION_CONFLICT/);}
  for(const invalid of [600000,NaN,'6e23','-1','01',null,'9'.repeat(79)]){
    const s=copy(states.get(16));s.capital.capacity.balanceRaw=invalid;
    assert.throws(()=>workspaceFacts(s,'retained'),/WORKSPACE_CAPITAL_UNAVAILABLE/);
  }
});

test('a coherent deficit retains exposure but cannot establish payday readiness',()=>{
  const s=copy(states.get(16));s.capital.capacity.balanceRaw=raw(590000);s.capital.snapshot.balanceRaw=raw(590000);
  s.capital.capacity.deficitRaw=raw(10000);s.capital.status='FROZEN';
  const f=workspaceFacts(s,'retained');assert.equal(f.deficit,raw(10000));assert.equal(f.held,raw(200000));
  assert.equal(f.available,'0');assert.equal(f.uncommitted,raw(390000));assert.equal(f.coherent,false);assert.equal(f.ready,false);
});

test('retained qualifications cannot be reused as live execution or current capacity authority',()=>{
  for(const [field,value] of [['historicalOnly',false],['executionAuthorized',true],['createsReservation',true],['currentCapacityEstablished',true]]){
    const s=copy(states.get(16));s[field]=value;assert.throws(()=>workspaceFacts(s,'retained'),/WORKSPACE_RETAINED_SCOPE/);
  }
  assert.throws(()=>workspaceFacts(states.get(16),'live'),/WORKSPACE_STATE_UNAVAILABLE/);
  assert.equal(states.get(16).authoringRecordIncluded,false);
});

test('local readiness uses the actual active draft, never the public fictional breakdown or an unsaved draft',()=>{
  // Explicit presentation fixture: public financial outputs, local authoring
  // field shapes. This is not a new local-EVM execution or authoring record.
  const s=copy(states.get(16));delete s.authoring;
  assert.equal(workspaceFacts(s,'local').ready,false);
  s.authoring={draft:{obligations:[{label:'Draft only',amountRaw:raw(350000)}],bufferRaw:raw(50000)}};
  assert.equal(workspaceFacts(s,'local').obligationTotal,null);
  s.authoring.activeDraft={obligations:[{label:'Actual active obligation',amountRaw:raw(350000)}],bufferRaw:raw(50000)};
  assert.equal(workspaceFacts(s,'local').obligationTotal,raw(400000));assert.equal(workspaceFacts(s,'local').ready,true);
  s.authoring.draft.obligations[0].amountRaw=raw(1);
  assert.equal(workspaceFacts(s,'local').obligationTotal,raw(400000));
  s.authoring.activeDraft.obligations[0].amountRaw=raw(350001);
  assert.equal(workspaceFacts(s,'local').ready,false);
});

test('an unactivated local observation has no accepted partition or readiness',()=>{
  const s=copy(states.get(5));s.capital={...s.capital,capacity:null,mandate:null,snapshot:null};
  s.authoring={draft:{id:'draft'},review:null};
  assert.equal(workspaceFacts(s,'local'),null);
  assert.equal(workspaceAttention(s,'local','overview',null).primary.id,'review-mandate');
  s.authoring.review={draftId:'draft'};
  assert.equal(workspaceAttention(s,'local','mandate',null).primary.id,'activate-mandate');
});

test('local nested client decisions and newer tool decisions preserve the same qualified outcome',()=>{
  const s=copy(states.get(16));s.authoring={activeDraft:{obligations:[{label:'Local obligation',amountRaw:raw(350000)}],bufferRaw:raw(50000)}};
  const echo=s.agents.find(a=>a.actorId==='echo');echo.result={decision:echo.result};
  assert.equal(workspaceFacts(s,'local').ready,true);
  echo.resultContext={completedLaneRevision:10,completedAt:20};
  echo.integration={latestAssessment:{completionRevision:11,completedAt:21,capitalDecision:'DENIED',reasonCode:'INSUFFICIENT_CAPITAL'}};
  assert.equal(workspaceFacts(s,'local').ready,true);
  echo.integration.latestAssessment.reasonCode='CURRENT_CAPACITY_UNAVAILABLE';
  assert.equal(workspaceFacts(s,'local').ready,false);
});

test('local configured demand excludes participants disabled by the owner mandate',()=>{
  const s=copy(states.get(5));for(const agent of s.agents)agent.enabled=agent.actorId!=='echo';
  assert.equal(workspaceFacts(s,'local').demand,raw(600000));
  // The disabled profile's fixed proposal is not an authorized current request.
  s.agents.find(a=>a.actorId==='echo').amountInRaw='not-an-active-request';
  assert.equal(workspaceFacts(s,'local').demand,raw(600000));
  assert.equal(workspaceFacts(states.get(5),'retained').demand,raw(950000));
});

test('amount presentation preserves raw precision above Number safe integer range',()=>{
  assert.equal(workspaceAmount('398784096490231969549054',18),'398,784.096490231969549054');
  assert.equal(workspaceAmount('398784096490231969549054',18,true),'398,784.09649…');
  assert.equal(workspaceAmount('9007199254740993123456789',0),'9,007,199,254,740,993,123,456,789');
  assert.equal(workspaceAmount('1',18),'0.000000000000000001');
  assert.equal(workspaceAmount(1,18),'Unavailable');assert.equal(workspaceAmount('-1',18),'Unavailable');
  assert.equal(workspaceAmount('1',37),'Unavailable');
});
