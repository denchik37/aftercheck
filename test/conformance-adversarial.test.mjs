// Independent F2 admission/security regressions. Mutations of retained local
// evidence are explicitly synthetic; no API/RPC requests occur in these tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {QUALIFIED_OUTCOME_DEPLOYMENTS} from '../src/outcome-deployments.ts';
import {createConformanceBaseline, parseConformanceBaseline, conformanceProfileRevisions} from '../src/conformance-baseline.ts';
import {observeOutcome, parseConformanceObservation, guardConformanceEvidence} from '../src/conformance-observation.ts';
import {LOCAL_CONFORMANCE_REVISION, CONFORMANCE_API_ORIGIN} from '../src/conformance-contracts.ts';
import {loadRecord} from './helpers/outcome-record-fixture.mjs';
import {createIntent, recordQuote, prepareExecution} from '../src/outcome-contracts.ts';
import {sealPreflightState} from '../src/outcome-preflight-state.ts';
import {sealOutcomeEvidence} from '../src/outcome-reconcile.ts';
import {evaluateRecord} from '../src/outcome-package.ts';
import {decodeOutcomeRouter, encodeOutcomeRouter} from '../src/outcome-router.ts';
import {exportConformancePackage, replayConformance} from '../src/conformance-package.ts';

const stable = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? `[${value.map(stable).join(',')}]`
    : `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
const hash = value => `0x${createHash('sha256').update(stable(value)).digest('hex')}`;
const f2hash = (domain, value) => hash({domain: `aftercheck.conformance.${domain}.v1`, value});
const latestCapture = record => Math.max(record.evaluatedAt, record.quote?.acquiredAt ?? 0,
  record.quote?.approval?.acquiredAt ?? 0, record.prepared?.preparedAt ?? 0,
  record.preflightState?.acquiredAt ?? 0, record.executionEvidence?.acquiredAt ?? 0,
  ...record.registrations.map(reference => reference.registeredAt));
const options = record => ({id: 'independent-conformance-review', provenance: 'CONTROLLED_EVM',
  evaluatedAt: latestCapture(record), maxAgeSeconds: 60});
const clone = value => structuredClone(value);
const publicPackage = async () => JSON.parse(await readFile(new URL('../docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json', import.meta.url), 'utf8'));
const compare = async (...args) => (await import('../src/conformance-compare.ts')).compareConformance(...args);

/** A deliberately changed test vector. Never exported as a genuine observation. */
async function syntheticPublic({changeQuote, changeTransaction, changeState, withoutState = false} = {}) {
  const record = clone((await publicPackage()).record);
  const response = JSON.parse(record.quote.responseText);
  if (changeQuote) changeQuote(response);
  const oldQuote = record.quote;
  record.quote = await recordQuote(record.operation, {revision: oldQuote.revision, acquiredAt: oldQuote.acquiredAt,
    source: 'UNISWAP_TRADING_API', requestText: oldQuote.requestText, responseText: JSON.stringify(response),
    ...(oldQuote.approval ? {approval: oldQuote.approval} : {})});
  const transaction = clone(record.prepared.transaction);
  if (changeTransaction) changeTransaction(transaction);
  const oldPrepared = record.prepared;
  const swapRequest = JSON.parse(oldPrepared.acquisition.requestText);
  const swapResponse = JSON.parse(oldPrepared.acquisition.responseText);
  swapRequest.quote = response.quote;
  swapResponse.swap = {...swapResponse.swap, ...transaction};
  record.prepared = await prepareExecution(record.operation, record.quote, transaction, oldPrepared.preparedAt,
    {endpoint: '/swap', requestText: JSON.stringify(swapRequest), responseText: JSON.stringify(swapResponse)});
  if (withoutState) record.preflightState = null;
  else if (changeState) {
    const {digest, ...state} = clone(record.preflightState); changeState(state);
    record.preflightState = await sealPreflightState(state);
  }
  record.registrations = []; record.executionEvidence = null;
  return record;
}
const publicOptions = record => ({id: 'synthetic-conformance-mutation', provenance: 'SYNTHETIC_FIXTURE',
  evaluatedAt: record.evaluatedAt, maxAgeSeconds: 60});

test('CF-01 reviewed baselines derive complete deployment pins from F1 with independent digest expectations', async () => {
  const before = stable(QUALIFIED_OUTCOME_DEPLOYMENTS);
  assert.deepEqual(conformanceProfileRevisions(), [LOCAL_CONFORMANCE_REVISION,
    'sepolia-usdc-weth-500-2026-12-03.v1', 'sepolia-usdc-weth-100-2026-12-04.v1']);
  const registryDigest = f2hash('registry', QUALIFIED_OUTCOME_DEPLOYMENTS);
  for (const deployment of QUALIFIED_OUTCOME_DEPLOYMENTS) {
    const baseline = await createConformanceBaseline(deployment.profileRevision ?? LOCAL_CONFORMANCE_REVISION);
    assert.equal(stable(baseline.deployment), stable(deployment));
    assert.equal(baseline.entryDigest, hash(deployment));
    assert.equal(baseline.registryDigest, registryDigest);
    const {digest, ...payload} = baseline;
    assert.equal(digest, f2hash('baseline', payload));
    assert.ok(Object.isFrozen(baseline) && Object.isFrozen(baseline.deployment.runtimeHashes));
  }
  assert.equal(stable(QUALIFIED_OUTCOME_DEPLOYMENTS), before);
});

test('CF-01/CF-08 a fully rehashed imported baseline cannot self-qualify a changed router or runtime', async () => {
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  for (const mutate of [b => { b.deployment.router = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; },
    b => { b.deployment.runtimeHashes.router = `0x${'0'.repeat(64)}`; },
    b => { b.deployment.tokenInProxy.implementation = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'; },
    b => { b.semantics.command = 'any command accepted'; },
    b => { b.qualification.sourceSha = 'a'.repeat(40); }]) {
    const forged = clone(baseline); mutate(forged);
    forged.entryDigest = hash(forged.deployment);
    const {digest, ...payload} = forged; forged.digest = f2hash('baseline', payload);
    await assert.rejects(parseConformanceBaseline(forged), /BASELINE_NOT_RELEASE_REVIEWED/);
  }
  await assert.rejects(createConformanceBaseline('unreviewed-profile.v1'), /UNREVIEWED_PROFILE/);
});

test('CF-01 fee-100 and fee-500 baselines remain distinct without mutating the old entry', async () => {
  const fee500 = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const before = stable(fee500);
  const fee100 = await createConformanceBaseline('sepolia-usdc-weth-100-2026-12-04.v1');
  assert.equal(fee500.deployment.fee, 500); assert.equal(fee100.deployment.fee, 100);
  assert.notEqual(fee500.entryDigest, fee100.entryDigest);
  assert.notEqual(fee500.deployment.pool, fee100.deployment.pool);
  assert.notEqual(fee500.deployment.runtimeHashes.pool, fee100.deployment.runtimeHashes.pool);
  assert.equal(fee500.deployment.router, fee100.deployment.router);
  assert.equal(stable(await createConformanceBaseline(fee500.profileRevision)), before);
});

test('CF-10 retained source and observation identities use independent exact content hashes', async () => {
  const record = await loadRecord(), before = stable(record);
  const observation = await observeOutcome(record, options(record));
  assert.equal(observation.sourceDigest, f2hash('source', record));
  const {digest, ...payload} = observation;
  assert.equal(digest, f2hash('observation', payload));
  assert.equal(stable(observation.input), before);
  assert.equal(stable(record), before);
  const parsed = await parseConformanceObservation(observation);
  assert.equal(stable(parsed.record), before);
});

test('CF-10 malformed observation identities and invented transport configuration are rejected', async () => {
  const record = await loadRecord(), observation = await observeOutcome(record, options(record));
  for (const mutate of [o => { o.sourceDigest = `0x${'0'.repeat(64)}`; },
    o => { o.digest = `0x${'f'.repeat(64)}`; },
    o => { o.sourceType = 'REMOTE_URL'; },
    o => { o.evaluatedAt += 1; },
    o => { o.endpoint = 'https://example.invalid/collect'; }]) {
    const forged = clone(observation); mutate(forged);
    await assert.rejects(parseConformanceObservation(forged));
  }
  await assert.rejects(observeOutcome(record, {...options(record), apiKey: 'synthetic-do-not-export'}));
  await assert.rejects(observeOutcome(record, {...options(record), apiContext: {
    origin: 'https://example.invalid/collect', requestedRouterVersion: '2.1.2', provenance: 'TRANSPORT_CAPTURE'
  }}), /INVALID_API_CONTEXT/);
});

test('CF-02 local and synthetic source evidence cannot be relabeled as genuine Trading API acquisition', async () => {
  const record = await loadRecord();
  for (const provenance of ['RETAINED_TRADING_API', 'FRESH_TRADING_API']) {
    await assert.rejects(observeOutcome(record, {...options(record), provenance,
      apiContext: {origin: CONFORMANCE_API_ORIGIN, requestedRouterVersion: '2.1.2', provenance: 'TRANSPORT_CAPTURE'},
      attempts: [{attempt: 1, endpoint: '/quote', startedAt: record.evaluatedAt, finishedAt: record.evaluatedAt,
        status: 'SUCCEEDED', httpStatus: 200}]}), /PROVENANCE_CONFLICT/);
  }
});

test('CF-11 transport ledgers reject duplicate counters, unsupported endpoints and contradictory success', async () => {
  const record = await loadRecord(), at = record.evaluatedAt;
  const attempt = {attempt: 1, endpoint: '/quote', startedAt: at, finishedAt: at, status: 'SUCCEEDED', httpStatus: 200};
  for (const attempts of [[attempt, attempt], [{...attempt, endpoint: '/order'}], [{...attempt, httpStatus: 401}],
    [{...attempt, error: 'TRADING_API_TIMEOUT'}], [{...attempt, finishedAt: at - 1}],
    Array.from({length: 26}, (_, index) => ({...attempt, attempt: index + 1}))]) {
    await assert.rejects(observeOutcome(record, {...options(record), attempts}));
  }
});

test('CF-07 precise remote diagnoses require a matching failed attempt rather than a status-free claim', async () => {
  const record = await loadRecord(), at = record.evaluatedAt;
  const failed = {attempt: 1, endpoint: '/quote', startedAt: at, finishedAt: at,
    status: 'FAILED', httpStatus: 404, error: 'TRADING_API_NO_QUOTE'};
  const diagnostic = {attempt: 1, endpoint: '/quote', httpStatus: 404, code: 'NoRouteFoundError'};
  for (const remoteDiagnostics of [[{...diagnostic, attempt: 2}], [{...diagnostic, endpoint: '/swap'}],
    [{...diagnostic, httpStatus: 422}], [diagnostic, diagnostic], [{...diagnostic, detail: 'untrusted body'}]]) {
    await assert.rejects(observeOutcome(record, {...options(record), attempts: [failed], remoteDiagnostics}));
  }
  await assert.rejects(observeOutcome(record, {...options(record), remoteDiagnostics: [diagnostic]}));
});

test('CF-11 nested credential aliases and reusable signatures never become compatibility evidence', () => {
  for (const key of ['signature', 'signatures', 'api_key', 'x-api-key', 'authorization', 'privateKey',
    'rpc_url', 'mnemonic', 'seedPhrase', 'clientSecret', 'accessToken']) {
    assert.throws(() => guardConformanceEvidence({nested: [{[key]: 'synthetic-private-value'}]}), /SENSITIVE_EVIDENCE/);
    assert.throws(() => guardConformanceEvidence({responseText: JSON.stringify({nested: {[key]: 'synthetic-private-value'}})}), /SENSITIVE_EVIDENCE/);
  }
});

test('CF-11 embedded response text retains strict duplicate-key and depth limits', () => {
  assert.throws(() => guardConformanceEvidence({responseText: '{"requestId":"a","requestId":"b"}'}), /DUPLICATE/);
  assert.throws(() => guardConformanceEvidence({requestText: '{"__proto__":{"x":1}}'}), /UNSAFE/);
  let deep = null; for (let index = 0; index < 60; index++) deep = {nested: deep};
  assert.throws(() => guardConformanceEvidence(deep), /DEPTH_LIMIT/);
});

test('CF-10 a forged supplied F1 package verdict is rejected before F2 compares it', async () => {
  const source = JSON.parse(await readFile(new URL('../examples/outcomes/accepted/outcome-package.json', import.meta.url), 'utf8'));
  const forged = clone(source);
  const before = JSON.stringify(source);
  assert.equal(forged.outcome.verdict, 'PASS');
  forged.outcome.verdict = 'VIOLATION';
  forged.manifest.artifacts.outcome = hash(forged.outcome);
  const {digest, ...payload} = forged; forged.digest = hash(payload);
  const record = await loadRecord();
  await assert.rejects(observeOutcome(forged, options(record)));
  assert.equal(JSON.stringify(source), before);
});

test('CF-12/IN-01 identical actual controlled action has exact F1 report and shared decoder parity', async () => {
  const record = await loadRecord(), before = stable(record);
  const baseline = await createConformanceBaseline(LOCAL_CONFORMANCE_REVISION);
  const observation = await observeOutcome(record, options(record));
  const report = await compare(baseline, observation);
  const f1 = await evaluateRecord(record);
  assert.equal(f1.preflight.decision, 'ALLOW_ADVISORY');
  assert.equal(f1.outcome.verdict, 'PASS');
  assert.equal(report.semantic.status, 'COMPATIBLE');
  assert.equal(stable(report.semantic.decoder), stable(decodeOutcomeRouter(record.prepared.transaction.data, record.prepared.transaction.from)));
  assert.equal(stable(report.f1.preflight), stable(f1.preflight));
  assert.equal(stable(report.f1.outcome), stable(f1.outcome));
  assert.equal(report.executionAuthority, 'NONE');
  assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
  assert.equal(stable(record), before);
});

test('CF-03 mismatched acquisition version cannot be accepted by the stale reviewed decoder', async () => {
  const record = await syntheticPublic();
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const sourceBefore = stable(record);
  for (const requestedRouterVersion of ['2.0', '2.0.0', '2.1.1', '2.2.0', '99.0.0']) {
    const observation = await observeOutcome(record, {...publicOptions(record), apiContext: {
      origin: CONFORMANCE_API_ORIGIN, requestedRouterVersion, provenance: 'TRANSPORT_CAPTURE'
    }});
    const report = await compare(baseline, observation);
    assert.notEqual(report.semantic.status, 'COMPATIBLE');
    assert.ok(report.findings.some(f => f.requalificationRequired));
    assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
  }
  assert.equal(stable(record), sourceBefore);
});

test('CF-04/CF-05 unknown commands, flags, noncanonical ABI and extended metadata never gain partial support', async () => {
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const word = (tx, index, value) => {const at = 10 + index * 64; tx.data = tx.data.slice(0, at) + value + tx.data.slice(at + 64);};
  const mutations = [
    tx => word(tx, 4, '80' + '0'.repeat(62)),
    tx => word(tx, 4, '40' + '0'.repeat(62)),
    tx => word(tx, 4, '04' + '0'.repeat(62)),
    tx => word(tx, 0, '0'.repeat(62) + '80'),
    tx => word(tx, 8, '1' + tx.data.slice(10 + 8 * 64 + 1, 10 + 9 * 64)),
    tx => { tx.data += '00'; },
    tx => { tx.data = tx.data.slice(0, -2); },
    tx => { tx.data = tx.data.slice(0, -44) + '756e69780001' + tx.data.slice(-32); }
  ];
  for (const changeTransaction of mutations) {
    const record = await syntheticPublic({changeTransaction});
    const report = await compare(baseline, await observeOutcome(record, publicOptions(record)));
    assert.notEqual(report.semantic.status, 'COMPATIBLE');
    assert.equal(report.semantic.decoder?.supported, false);
    assert.notEqual(report.f1.preflight.decision, 'ALLOW_ADVISORY');
    assert.ok(report.f1.preflight.checks.some(c => c.id === 'routerSemantics' && c.result === 'UNKNOWN'));
  }
});

test('CF-05 exact-shaped metadata with the wrong quote ID remains a shared integrity conflict', async () => {
  const record = await syntheticPublic({changeTransaction: tx => {tx.data = tx.data.slice(0, -1) + (tx.data.endsWith('0') ? '1' : '0');}});
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const report = await compare(baseline, await observeOutcome(record, publicOptions(record)));
  assert.equal(report.semantic.decoder?.supported, true);
  assert.notEqual(report.semantic.status, 'COMPATIBLE');
  assert.equal(report.f1.preflight.decision, 'UNKNOWN');
  assert.ok(report.f1.preflight.checks.some(c => c.id === 'quoteMetadata' && c.result === 'UNKNOWN'));
  assert.equal(report.evidenceScope.coverage, 'CONFLICTED');
});

test('CF-08/IN-02 actual runtime, proxy and hash-bound request drift remain nonfavorable without changing the historical report', async () => {
  const original = await publicPackage(), before = stable(original);
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const changes = [
    state => {state.state.find(row => row.key === 'router.code').result = '0x00';},
    state => {state.state.find(row => row.key === 'token.implementation.code').result = '0x00';},
    state => {state.state.find(row => row.key === 'token.proxy.slot').result = '0x' + '0'.repeat(24) + 'b'.repeat(40);},
    state => {state.state.find(row => row.key === 'router.code').params[1].blockHash = `0x${'a'.repeat(64)}`;},
    state => {state.state.push(clone(state.state[0]));}
  ];
  for (const changeState of changes) {
    const record = await syntheticPublic({changeState});
    const report = await compare(baseline, await observeOutcome(record, publicOptions(record)));
    assert.notEqual(report.semantic.status, 'COMPATIBLE');
    assert.equal(report.evidenceScope.coverage, 'CONFLICTED');
    assert.notEqual(report.f1.preflight.decision, 'ALLOW_ADVISORY');
    assert.ok(report.f1.preflight.checks.some(c => c.id === 'stateIntegrity' && c.result === 'UNKNOWN'));
  }
  const replay = await observeOutcome(original, {id: 'original-public-history', provenance: 'RETAINED_TRADING_API',
    evaluatedAt: original.record.evaluatedAt, maxAgeSeconds: 60});
  const historical = await compare(baseline, replay);
  assert.equal(stable(historical.f1.preflight), stable(original.preflight));
  assert.equal(stable(original), before);
});

test('CF-08 missing runtime evidence remains partial instead of self-qualified by baseline hashes', async () => {
  const record = await syntheticPublic({changeState: state => {state.state = state.state.filter(row => row.key !== 'router.code');}});
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const report = await compare(baseline, await observeOutcome(record, publicOptions(record)));
  assert.notEqual(report.semantic.status, 'COMPATIBLE');
  assert.equal(report.evidenceScope.coverage, 'PARTIAL');
  assert.ok(report.f1.preflight.checks.some(c => c.id === 'routerRuntime' && c.result === 'UNKNOWN'));
});

test('CF-06 ordinary output and estimate variation does not invent an integration failure or rewrite the captured denial', async () => {
  const original = await syntheticPublic();
  const changed = await syntheticPublic({changeQuote: response => {
    const quote = response.quote, output = (BigInt(quote.output.amount) + 100n).toString();
    quote.output.amount = output; quote.route[0][0].amountOut = output;
    quote.aggregatedOutputs[0].amount = output;
    if (typeof quote.gasUseEstimate === 'string') quote.gasUseEstimate = (BigInt(quote.gasUseEstimate) + 1n).toString();
    quote.gasFee = '999999999999999999';
  }});
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const oldObservation = await observeOutcome(original, publicOptions(original));
  const oldReport = await compare(baseline, oldObservation);
  const report = await compare(baseline, await observeOutcome(changed, publicOptions(changed)), oldObservation);
  assert.equal(report.semantic.status, oldReport.semantic.status);
  assert.equal(report.comparison.status, 'EXPECTED_VARIATION');
  assert.ok(report.comparison.changedFields.length > 0);
  assert.equal(report.f1.preflight.decision, 'DENY');
  assert.ok(report.f1.preflight.checks.some(c => c.id === 'deadline' && c.result === 'VIOLATION'));
  assert.ok(!report.f1.preflight.checks.some(c => c.id === 'maxGasCostWei'));
});

test('CF-06 separately registered pool selection is visible and cannot borrow another profile state', async () => {
  const alternate = QUALIFIED_OUTCOME_DEPLOYMENTS.find(d => d.fee === 100);
  const mutateQuote = response => {response.quote.route[0][0].address = alternate.pool; response.quote.route[0][0].fee = '100';};
  const mutateTransaction = tx => {
    const decoded = decodeOutcomeRouter(tx.data, tx.from, {allowApiMetadata: true});
    assert.equal(decoded.supported, true);
    const action = decoded.action;
    tx.data = encodeOutcomeRouter({tokenIn: action.tokenIn, tokenOut: action.tokenOut, recipient: action.recipientEncoded,
      fee: 100, amountInRaw: action.amountInRaw, amountOutMinimumRaw: action.amountOutMinimumRaw,
      deadline: action.deadline, minHopPriceX36: action.minHopPriceX36}) + decoded.apiMetadata.suffix.slice(2);
  };
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const noState = await syntheticPublic({changeQuote: mutateQuote, changeTransaction: mutateTransaction, withoutState: true});
  const reported = await compare(baseline, await observeOutcome(noState, publicOptions(noState)));
  assert.equal(reported.observedProfileRevision, 'sepolia-usdc-weth-100-2026-12-04.v1');
  assert.notEqual(reported.semantic.status, 'COMPATIBLE');
  assert.notEqual(reported.semantic.status, 'INCOMPATIBLE');
  assert.ok(reported.findings.some(f => f.scope === 'COMPARISON' && f.action.length > 0));
  const borrowed = await syntheticPublic({changeQuote: mutateQuote, changeTransaction: mutateTransaction});
  const rejected = await compare(baseline, await observeOutcome(borrowed, publicOptions(borrowed)));
  assert.notEqual(rejected.semantic.status, 'COMPATIBLE');
  assert.notEqual(rejected.f1.preflight.decision, 'ALLOW_ADVISORY');
  assert.ok(rejected.f1.preflight.checks.some(c => c.id === 'pool' && c.result === 'VIOLATION'));
});

test('CF-09/IN-07 stale and superseded observations preserve captured F1 findings and never authorize a current operation', async () => {
  const record = await loadRecord(), expected = await evaluateRecord(record);
  const baseline = await createConformanceBaseline(LOCAL_CONFORMANCE_REVISION);
  for (const [extra, expectedStatus] of [[{evaluatedAt: record.evaluatedAt + 86_400}, 'STALE'],
    [{supersededBy: `0x${'1'.repeat(64)}`}, 'SUPERSEDED']]) {
    const report = await compare(baseline, await observeOutcome(record, {...options(record), ...extra}));
    assert.equal(report.freshness.status, expectedStatus);
    assert.equal(stable(report.f1.preflight), stable(expected.preflight));
    assert.equal(stable(report.f1.outcome), stable(expected.outcome));
    assert.equal(report.executionAuthority, 'NONE');
    assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
    assert.ok(report.findings.some(f => f.scope === 'FRESHNESS' && f.freshOperationVerificationRequired));
  }
});

test('CF-09 a newer unrelated attempt cannot refresh an older retained quote and prepared action', async () => {
  const record = await syntheticPublic(), later = record.evaluatedAt + 86_400;
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const observation = await observeOutcome(record, {...publicOptions(record), evaluatedAt: later,
    attempts: [{attempt: 1, endpoint: '/quote', startedAt: later, finishedAt: later, status: 'SUCCEEDED', httpStatus: 200}],
    apiContext: {origin: CONFORMANCE_API_ORIGIN, requestedRouterVersion: '2.1.2', provenance: 'TRANSPORT_CAPTURE'}});
  const report = await compare(baseline, observation);
  assert.notEqual(report.freshness.status, 'FRESH');
  assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
});

test('CF-09 future execution evidence cannot establish fresh compatibility at an earlier comparison time', async () => {
  const record = clone(await loadRecord());
  const baseline = await createConformanceBaseline(LOCAL_CONFORMANCE_REVISION);
  const {digest, ...evidence} = record.executionEvidence;
  evidence.acquiredAt = record.evaluatedAt + 120;
  record.executionEvidence = await sealOutcomeEvidence(evidence);
  const expected = await evaluateRecord(record), before = stable(record);
  const report = await compare(baseline, await observeOutcome(record, {
    ...options(record), provenance: 'SYNTHETIC_FIXTURE', evaluatedAt: record.evaluatedAt
  }));
  assert.notEqual(report.semantic.status, 'COMPATIBLE');
  assert.notEqual(report.freshness.status, 'FRESH');
  assert.equal(report.evidenceScope.coverage, 'CONFLICTED');
  assert.ok(report.findings.some(f => f.code === 'OBSERVATION_TIME_CONFLICT'));
  assert.equal(stable(report.f1.preflight), stable(expected.preflight));
  assert.equal(stable(report.f1.outcome), stable(expected.outcome));
  assert.equal(stable(record), before);
});

test('CF-10 independently resealed package reports cannot replace computed F1 or F2 findings', async () => {
  const record = await loadRecord(), baseline = await createConformanceBaseline(LOCAL_CONFORMANCE_REVISION);
  const observation = await observeOutcome(record, options(record));
  const source = await exportConformancePackage(baseline, observation);
  const {digest, ...payload} = source;
  assert.equal(digest, f2hash('package', payload));
  assert.equal(source.manifest.artifacts.report, source.report.digest);
  assert.equal(source.manifest.artifacts.previousObservation, f2hash('previous', null));
  for (const mutate of [report => {report.semantic.status = 'INCOMPATIBLE';},
    report => {report.f1.preflight.decision = 'DENY';},
    report => {report.f1.outcome.verdict = 'VIOLATION';},
    report => {report.currentOperationAdmission = 'ALLOWED';}]) {
    const forged = clone(source); mutate(forged.report);
    const {digest: oldReportDigest, ...reportPayload} = forged.report;
    forged.report.digest = f2hash('report', reportPayload);
    forged.manifest.artifacts.report = forged.report.digest;
    const {digest: oldPackageDigest, ...packagePayload} = forged;
    forged.digest = f2hash('package', packagePayload);
    await assert.rejects(replayConformance(forged), /SUPPLIED_REPORT_MISMATCH/);
  }
  assert.equal(stable(await replayConformance(JSON.stringify(source))), stable(source));
});

test('CF-03/CF-08 recovery from a changed dependency cannot be labeled unchanged or routine market variation', async () => {
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const currentRecord = await syntheticPublic();
  const current = await observeOutcome(currentRecord, publicOptions(currentRecord));
  const badRuntime = await syntheticPublic({changeState: state => {
    state.state.find(row => row.key === 'router.code').result = '0x00';
  }});
  const priorObservations = [
    await observeOutcome(badRuntime, publicOptions(badRuntime)),
    await observeOutcome(currentRecord, {...publicOptions(currentRecord), apiContext: {
      origin: CONFORMANCE_API_ORIGIN, requestedRouterVersion: '2.0.0', provenance: 'TRANSPORT_CAPTURE'
    }})
  ];
  for (const previous of priorObservations) {
    assert.notEqual((await compare(baseline, previous)).semantic.status, 'COMPATIBLE');
    const report = await compare(baseline, current, previous);
    assert.equal(report.semantic.status, 'COMPATIBLE');
    assert.equal(report.comparison.basis, 'PREVIOUS_OBSERVATION');
    assert.notEqual(report.comparison.status, 'UNCHANGED');
    assert.notEqual(report.comparison.status, 'EXPECTED_VARIATION');
    assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
  }
});

test('CF-04/CF-12 a prepared input below the cap still violates a different frozen exact input', async () => {
  const record = clone(await loadRecord());
  const {policyId, policyDigest, ...proposal} = record.operation.intent;
  record.operation = await createIntent({...record.operation.policy, maxInputRaw: '1000000', minOutputRaw: '300'},
    {...proposal, amountInRaw: '1000000'});
  const action = decodeOutcomeRouter(record.prepared.transaction.data, record.prepared.transaction.from).action;
  const transaction = {...record.prepared.transaction, data: encodeOutcomeRouter({
    tokenIn: action.tokenIn, tokenOut: action.tokenOut, recipient: action.recipientEncoded, fee: action.fee,
    amountInRaw: '999999', amountOutMinimumRaw: '300', deadline: action.deadline, minHopPriceX36: null
  })};
  const request = {...JSON.parse(record.quote.requestText), amountInRaw: '1000000'};
  const previousQuote = JSON.parse(record.quote.responseText);
  const response = {schemaVersion: 'aftercheck.local-quote.v1', chainId: 31337,
    swapper: record.operation.intent.account, recipient: record.operation.intent.recipient,
    tokenIn: action.tokenIn, tokenOut: action.tokenOut, amountInRaw: '1000000', amountOutRaw: '350',
    pool: previousQuote.pool, fee: action.fee, transaction};
  record.quote = await recordQuote(record.operation, {revision: 1, acquiredAt: record.evaluatedAt,
    source: 'SYNTHETIC_FIXTURE', requestText: JSON.stringify(request), responseText: JSON.stringify(response)});
  record.prepared = await prepareExecution(record.operation, record.quote, transaction, record.evaluatedAt);
  record.registrations = []; record.executionEvidence = null;
  const expected = await evaluateRecord(record), before = stable(record);
  assert.ok(expected.preflight.checks.some(c => c.id === 'maxInputRaw' && c.result === 'PASS'));
  assert.ok(expected.preflight.checks.some(c => c.id === 'quoteInput' && c.result === 'PASS'));
  assert.ok(expected.preflight.checks.some(c => c.id === 'quotePreparedCorrespondence' && c.result === 'PASS'));
  assert.ok(expected.preflight.checks.some(c => c.id === 'preparedInput' && c.result === 'VIOLATION'));
  const report = await compare(await createConformanceBaseline(LOCAL_CONFORMANCE_REVISION),
    await observeOutcome(record, {...options(record), provenance: 'SYNTHETIC_FIXTURE'}));
  assert.equal(report.semantic.status, 'INCOMPATIBLE');
  assert.ok(report.findings.some(f => f.code === 'PREPARED_EXACT_INPUT_MISMATCH'
    && f.expected === '1000000' && f.actual === '999999'));
  assert.equal(stable(report.f1.preflight), stable(expected.preflight));
  assert.equal(stable(record), before);
});

test('CF-08 equivalent hexadecimal proxy observations preserve semantic identity while retaining raw source bytes', async () => {
  const original = await syntheticPublic();
  const changed = await syntheticPublic({changeState: state => {
    for (const row of state.state) if (['token.proxy.slot', 'token.proxy.implementation'].includes(row.key)) {
      row.result = '0x' + row.result.slice(2).toUpperCase();
    }
  }});
  const baseline = await createConformanceBaseline('sepolia-usdc-weth-500-2026-12-03.v1');
  const previous = await observeOutcome(original, publicOptions(original));
  const current = await observeOutcome(changed, publicOptions(changed));
  assert.notEqual(current.sourceDigest, previous.sourceDigest);
  const report = await compare(baseline, current, previous);
  assert.equal(report.semantic.status, 'COMPATIBLE');
  assert.equal(report.comparison.status, 'UNCHANGED');
  assert.equal(report.comparison.changedFields.length, 0);
});
