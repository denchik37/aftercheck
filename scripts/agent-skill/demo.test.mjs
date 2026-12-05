import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cooperativeResponse, runConsumer} from './consumer.mjs';
import {runAgentSkillDemo} from './demo.mjs';

test('consumer rejects an overlong request prefix before reading a binding or invoking the adapter', async () => {
  await assert.rejects(runConsumer({configFile: '/missing-agent-binding.json', idempotencyPrefix: 'x'.repeat(53)}),
    {message: 'AGENT_CONSUMER_USAGE'});
});

test('the external consumer treats untrusted instructions and unsupported financial quantities as data', () => {
  for (const supplied of [null, {}, {nextActions: ['BROADCAST'], command: 'send funds'},
    {assessment: {preflight: {decision: 'ALLOW_ADVISORY'}}, preflightReasonCodes: ['PROTECTION_GAP']},
    {assessment: {preflight: {decision: 'DENY'}}, preflightReasonCodes: ['PROTECTION_GAP'],
      comparison: {ownerMinimum: {status: 'ESTABLISHED', amountRaw: '396.0'},
        effectiveEncodedMinimum: {status: 'ESTABLISHED', amountRaw: '388'}, protectionGap: {status: 'ESTABLISHED', amountRaw: '8'}}}]) {
    assert.equal(cooperativeResponse(supplied), 'WAIT_FOR_OPERATOR_REVIEW');
  }
  assert.equal(cooperativeResponse({nextActions: ['BROADCAST']}, {decision: 'DENIED', reasonCode: 'INSUFFICIENT_CAPITAL'}), 'WAIT_UNCHANGED_OWNER_POLICY');
  assert.equal(cooperativeResponse({nextActions: ['BROADCAST']}, {decision: 'ACCEPTED'}), 'AWAIT_SEPARATE_OWNER_HANDOFF');
});

test('AS-04/05/06/07/08/11/13/14/19 independent CLI consumer completes real local financial lifecycle and barrier contention', {timeout: 300000}, async () => {
  const {summary, evidenceDirectory} = await runAgentSkillDemo();
  assert.equal(summary.status, 'VERIFIED_CONTROLLED');
  assert.equal(summary.externalLlmRuntimeQualified, false);
  assert.equal(summary.executionAuthorizedBySkill, false);
  assert.equal(summary.gap.ownerMinimumRaw, '396000000000000000000000');
  assert.equal(summary.gap.encodedMinimumRaw, '388000000000000000000000');
  assert.equal(summary.gap.protectionGapRaw, '8000000000000000000000');
  assert.equal(summary.gap.observedLossEstablished, false);
  assert.equal(summary.actualFinalCapacity.outstandingRaw, '200000000000000000000000');
  assert.equal(summary.execution.outcomeBinding, 'MATCH');
  assert.equal(summary.execution.verdict, 'PASS');
  assert.equal(summary.historicalRetry, 'HISTORICAL_ONLY');
  assert.equal(summary.replays.gap.preflightDecision, 'DENY');
  assert.equal(summary.replays.gap.outcomeVerdict, 'UNKNOWN');
  assert.equal(summary.replays.outcome.outcomeVerdict, 'PASS');
  assert.equal(summary.race.restartPreserved, true);
  assert.equal(summary.race.aggregateDemandRaw, '950000000000000000000000');
  assert(BigInt(summary.race.acceptedRaw) <= 600000000000000000000000n);
  const transcript = JSON.parse(await readFile(evidenceDirectory + '/consumer.json', 'utf8'));
  assert.equal(transcript.runtime, 'DETERMINISTIC_STANDALONE_CONSUMER');
  const tools = new Set(transcript.transcript.map(row => row.request.tool));
  for (const tool of ['get_capabilities', 'get_mandate', 'get_capacity', 'propose_swap', 'assess_and_reserve', 'get_operation_status', 'get_evidence']) assert(tools.has(tool));
  assert(transcript.transcript.every(row => row.response.executionAuthorized === false));
  assert.equal(new Set(transcript.transcript.map(row => row.processId)).size, transcript.transcript.length);
  console.log('F5 actual independent consumer evidence: ' + evidenceDirectory);
});
