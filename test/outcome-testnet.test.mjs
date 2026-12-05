import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createTestnetOperation, TESTNET_OPERATION_CANDIDATE} from '../src/outcome-testnet.ts';
import {createIntent} from '../src/outcome-contracts.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {evaluateRecord, parseOutcomeRecord} from '../src/outcome-package.ts';
import {operationReferences} from '../src/outcome-lineage.ts';
import {qualifiedOutcomeDeployment} from '../src/outcome-deployments.ts';

const T = 1796325207;
// Clearly synthetic addresses for schema tests. No ownership or public execution
// is represented. The generator itself never fills in an account or recipient.
const parameters = {schemaVersion: 'aftercheck.testnet-parameters.v1', operationId: 'owner-supplied-test',
  policyId: 'owner-policy-test', agentId: 'owner-agent-test', account: '0x' + '11'.repeat(20), recipient: '0x' + '22'.repeat(20),
  amountInRaw: '1000000', maxInputRaw: '1000000', minOutputRaw: '123456789012345', quoteMaxAgeSeconds: 30, validForSeconds: 600};

test('testnet preparation uses explicitly supplied financial requirements and actual existing schemas without network evidence', async () => {
  const result = await createTestnetOperation(parameters, T);
  assert.equal(result.policy.account, parameters.account); assert.equal(result.policy.recipient, parameters.recipient);
  assert.equal(result.policy.minOutputRaw, parameters.minOutputRaw); assert.equal(result.policy.maxInputRaw, parameters.maxInputRaw);
  assert.equal(result.operation.intent.amountInRaw, parameters.amountInRaw);
  assert.equal(result.policy.createdAt, T); assert.equal(result.policy.expiresAt, T + 600);
  assert.equal(result.policy.chainId, 11155111); assert.equal(result.policy.tokenIn, TESTNET_OPERATION_CANDIDATE.tokenIn);
  assert.equal(result.policy.tokenOut, TESTNET_OPERATION_CANDIDATE.tokenOut); assert.equal(result.policy.router, TESTNET_OPERATION_CANDIDATE.router);
  assert.equal(canonicalJson(await createIntent(result.policy, result.proposal)), canonicalJson(result.operation));
  assert.equal(canonicalJson(await parseOutcomeRecord(result.record)), canonicalJson(result.record));
  assert.equal(result.record.quote, null); assert.equal(result.record.prepared, null); assert.equal(result.record.executionEvidence, null);
  assert.deepEqual(result.record.registrations, []); assert.equal(Object.hasOwn(result.policy, 'approvalRequirement'), false);
  assert.equal((await evaluateRecord(result.record)).preflight.decision, 'AWAITING_REQUIRED_INPUT');
});
test('missing owner inputs never obtain guessed defaults, backdated input times or quote-derived minimums', async () => {
  for (const field of ['account', 'recipient', 'minOutputRaw', 'maxInputRaw', 'amountInRaw', 'quoteMaxAgeSeconds', 'validForSeconds']) {
    const changed = {...parameters}; delete changed[field];
    await assert.rejects(createTestnetOperation(changed, T), /INVALID_FIELDS/);
  }
  for (const extra of [{createdAt: T - 10}, {chainId: 1}, {tokenIn: '0x' + '33'.repeat(20)}, {apiKey: 'fixture-only-not-a-real-key'}]) {
    await assert.rejects(createTestnetOperation({...parameters, ...extra}, T), /INVALID_FIELDS/);
  }
});
test('a legacy public template stays unqualified without explicit versioned state even after registry expansion', async () => {
  const result = await createTestnetOperation(parameters, T);
  assert.equal(qualifiedOutcomeDeployment(11155111, result.policy.router), null);
  const environment = {schemaVersion: 'aftercheck.environment.v1', kind: 'PUBLIC_TESTNET', chainId: 11155111,
    genesisHash: '0x' + '99'.repeat(32), instanceId: null, forkOrigin: null};
  const refs = await operationReferences(result.record, environment);
  assert.equal(refs.profile.qualification, 'UNQUALIFIED'); assert.equal(refs.profile.registryEntryDigest, null);
  assert.equal(Object.hasOwn(refs.profile, 'profileRevision'), false); assert.equal(refs.debit.status, 'UNAVAILABLE');
});
test('raw precision, owner maximum and deliberately denied proposal stay distinct', async () => {
  const raw = '9007199254740993123';
  const result = await createTestnetOperation({...parameters, amountInRaw: raw, maxInputRaw: '9007199254740993122', minOutputRaw: '999999999999999999999'}, T);
  assert.equal(result.operation.intent.amountInRaw, raw); assert.equal(result.policy.maxInputRaw, '9007199254740993122');
  assert.equal(result.policy.minOutputRaw, '999999999999999999999');
  assert.equal((await evaluateRecord(result.record)).preflight.decision, 'DENY');
  await assert.rejects(createTestnetOperation({...parameters, amountInRaw: 1000000}, T));
  await assert.rejects(createTestnetOperation({...parameters, amountInRaw: '1e6'}, T));
  await assert.rejects(createTestnetOperation({...parameters, amountInRaw: (1n << 160n).toString()}, T), /EXCEEDS_PROFILE/);
});
test('optional broader policies are preserved only when explicitly required, with bounded expiry and freshness', async () => {
  const result = await createTestnetOperation({...parameters, reserveFloorRaw: '1000000', maxGasCostWei: '1000000000000000', approvalRequirement: 'EXISTING_PERMIT2_ALLOWANCE'}, T);
  assert.equal(result.policy.reserveFloorRaw, '1000000'); assert.equal(result.policy.maxGasCostWei, '1000000000000000');
  assert.equal(result.policy.approvalRequirement, 'EXISTING_PERMIT2_ALLOWANCE');
  for (const changed of [{validForSeconds: 0}, {validForSeconds: 3601}, {quoteMaxAgeSeconds: 0}, {quoteMaxAgeSeconds: 3601}]) {
    await assert.rejects(createTestnetOperation({...parameters, ...changed}, T), /VALIDITY_RANGE/);
  }
});
test('create-testnet CLI creates real policy/proposal files offline before any quote and never reads credentials', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-testnet-create-'));
  try {
    const input = join(dir, 'parameters.json'), guard = join(dir, 'guard.mjs'), output = join(dir, 'created');
    await writeFile(input, canonicalJson(parameters));
    await writeFile(guard, `Date.now=()=>${T}*1000;const original=process.env;process.env=new Proxy(original,{get(target,key){if(key==='AFTERCHECK_UNISWAP_API_KEY'||key==='AFTERCHECK_RPC_URL')throw new Error('TEST_CREDENTIAL_WAS_READ');return Reflect.get(target,key);}});globalThis.fetch=()=>{throw new Error('TEST_NETWORK_WAS_ATTEMPTED');};`);
    const result = spawnSync(process.execPath, ['--experimental-strip-types', '--import', guard, 'bin/outcome.mjs', 'create-testnet', input, output], {encoding: 'utf8'});
    assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /Quote\/preparation\/execution are not established/);
    assert.deepEqual((await readdir(output)).sort(), ['README.txt', 'candidate-profile.json', 'operation.json', 'outcome-record.json', 'owner-parameters.json', 'policy.json', 'proposal.json'].sort());
    const policy = JSON.parse(await readFile(join(output, 'policy.json'), 'utf8')), proposal = JSON.parse(await readFile(join(output, 'proposal.json'), 'utf8'));
    assert.equal(policy.createdAt, T); assert.equal(policy.expiresAt, T + 600); assert.equal(policy.minOutputRaw, parameters.minOutputRaw);
    assert.equal(Object.hasOwn(policy, 'approvalRequirement'), false);
    const operation = JSON.parse(await readFile(join(output, 'operation.json'), 'utf8'));
    assert.equal(canonicalJson(await createIntent(policy, proposal)), canonicalJson(operation));
    const record = JSON.parse(await readFile(join(output, 'outcome-record.json'), 'utf8'));
    assert.equal(record.quote, null); assert.equal(record.prepared, null);
    assert.match(await readFile(join(output, 'README.txt'), 'utf8'), /Unsigned inspection never establishes advisory ALLOW/);
    const repeated = spawnSync(process.execPath, ['--experimental-strip-types', '--import', guard, 'bin/outcome.mjs', 'create-testnet', input, output], {encoding: 'utf8'});
    assert.equal(repeated.status, 1); assert.match(repeated.stderr, /OUTCOME_TESTNET_OUTPUT_ALREADY_EXISTS/);
    assert.equal(canonicalJson(JSON.parse(await readFile(join(output, 'operation.json'), 'utf8'))), canonicalJson(operation));
  } finally { await rm(dir, {recursive: true, force: true}); }
});
