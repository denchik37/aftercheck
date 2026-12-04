import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateCapitalTrigger} from '../scripts/capital-agent.mjs';

test('Clock actually waits until due and returns its configured exact DCA input',()=>{
  const trigger={kind:'DEMO_CLOCK',dueAt:100,intervalSeconds:86400,amountInRaw:'400000000000000000000000'};
  assert.equal(evaluateCapitalTrigger('clock',trigger,99).eligible,false);
  assert.equal(evaluateCapitalTrigger('clock',trigger,100).amountInRaw,'400000000000000000000000');
});
test('Echo requires an eligible past leader event and labels its synthetic trigger',()=>{
  const trigger={kind:'DEMO_LEADER_EVENT',eventId:'demo-1',eventAt:100,leaderAction:'EXACT_INPUT_BUY',eligible:true,amountInRaw:'350000000000000000000000'};
  assert.equal(evaluateCapitalTrigger('echo',trigger,99).eligible,false);
  assert.equal(evaluateCapitalTrigger('echo',{...trigger,eligible:false},100).eligible,false);
  assert.equal(evaluateCapitalTrigger('echo',{...trigger,leaderAction:'OTHER'},100).eligible,false);
  assert.equal(evaluateCapitalTrigger('echo',trigger,100).source,'EXPLICIT_DEMO_LEADER_EVENT');
});
test('Tide computes exact excess allocation above 2^53 and waits at or below target',()=>{
  const trigger={kind:'DEMO_ALLOCATION',currentInputRaw:'1000000000000000000000000',targetInputRaw:'800000000000000000000000'};
  assert.equal(evaluateCapitalTrigger('tide',trigger,100).amountInRaw,'200000000000000000000000');
  assert.equal(evaluateCapitalTrigger('tide',{...trigger,currentInputRaw:trigger.targetInputRaw},100).eligible,false);
  assert.equal(evaluateCapitalTrigger('tide',{...trigger,currentInputRaw:'1'},100).eligible,false);
  assert.throws(()=>evaluateCapitalTrigger('tide',{...trigger,currentInputRaw:1},100));
});
