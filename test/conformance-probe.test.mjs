// Every transport in this file is injected. No public API/RPC request is made.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile, writeFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTestnetOperation, TESTNET_OPERATION_CANDIDATE} from '../src/outcome-testnet.ts';
import {outcomeDigest} from '../src/outcome-contracts.ts';
import {encodeOutcomeRouter} from '../src/outcome-router.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION, PUBLIC_OUTCOME_PROFILE_REVISION_100} from '../src/outcome-token-boundary.ts';
import {probeConformance, resolveConformanceProbeTemplate, resolveConformanceProbeLimits, parseConformanceProbeGrant, conformanceGrantFromEnvironment} from '../src/conformance-probe.ts';
import {compareConformance} from '../src/conformance-compare.ts';
import {RequestBudget} from '../src/outcome-request-budget.ts';

const candidate = TESTNET_OPERATION_CANDIDATE;
const account = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const apiKey = 'synthetic-f2-transport-credential';
const quoteId = '12345678-1234-1234-1234-123456789abc';
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
function quoteBody(fee = 500) {
  return {requestId: 'synthetic-f2-quote', routing: 'CLASSIC', permitData: null, quote: {
    quoteId, tradeType: 'EXACT_INPUT', chainId: 11155111, swapper: account,
    input: {token: candidate.tokenIn, amount: '500'}, output: {token: candidate.tokenOut, amount: '350', recipient: account},
    route: [[{type: 'v3-pool', address: fee === 100 ? '0xfeed501c2b21d315f04946f85fc6416b640240b5' : candidate.pool,
      tokenIn: {address: candidate.tokenIn, chainId: 11155111, decimals: '6'}, tokenOut: {address: candidate.tokenOut, chainId: 11155111, decimals: '18'}, fee: String(fee), amountIn: '500', amountOut: '350'}]],
    aggregatedOutputs: [{token: candidate.tokenOut, amount: '350', recipient: account, bps: 10000}], txFailureReasons: []
  }};
}
function swapBody(request, fee = 500) {
  const data = encodeOutcomeRouter({tokenIn: candidate.tokenIn, tokenOut: candidate.tokenOut, recipient: account, fee,
    amountInRaw: '500', amountOutMinimumRaw: '300', deadline: String(request.deadline + 1), minHopPriceX36: null}) + '756e69780000' + quoteId.replaceAll('-', '');
  return {requestId: 'synthetic-f2-swap', swap: {chainId: 11155111, from: account, to: candidate.router, value: '0x00', data}};
}
async function setup(templateInput = {}, limitInput = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-f2-probe-'));
  const now = Math.floor(Date.now() / 1000);
  const {operation} = await createTestnetOperation({schemaVersion: 'aftercheck.testnet-parameters.v1', operationId: 'synthetic-f2-operation', policyId: 'synthetic-f2-policy', agentId: 'synthetic-f2-agent', account, recipient: account,
    amountInRaw: '500', maxInputRaw: '500', minOutputRaw: '300', quoteMaxAgeSeconds: 300, validForSeconds: 1000}, now - 1);
  const template = resolveConformanceProbeTemplate(templateInput);
  const limits = resolveConformanceProbeLimits(limitInput, template);
  const grant = {schemaVersion: 'aftercheck.conformance-grant.v1', purpose: 'AFTERCHECK_F2_CONFORMANCE', authorizationId: 'synthetic-f2-grant', authorizedAt: now - 1, expiresAt: now + 600,
    profileRevision: PUBLIC_OUTCOME_PROFILE_REVISION, operationDigest: await outcomeDigest(operation), template, limits,
    budget: {ceiling: {TRADING_API: 25, PUBLIC_RPC: 250}, previouslyConsumed: {TRADING_API: 0, PUBLIC_RPC: 0}, allocated: {TRADING_API: limits.maxApiRequests, PUBLIC_RPC: limits.maxRpcRequests}}};
  const calls = [];
  const fetchImpl = async (url, init) => {
    const request = JSON.parse(init.body); calls.push({url, request, headers: new Headers(init.headers)});
    if (url.endsWith('/quote')) return json(quoteBody());
    if (url.endsWith('/check_approval')) return json({requestId: 'synthetic-f2-approval', approval: null, cancel: null});
    if (url.endsWith('/swap')) return json(swapBody(request));
    throw new Error('UNEXPECTED_TEST_ENDPOINT');
  };
  const context = {apiKey, grant, ledgerPath: join(dir, 'ledger.json'), fetchImpl, provenance: 'SYNTHETIC_FIXTURE'};
  const run = (overrides = {}, templateOverride = {}) => probeConformance(PUBLIC_OUTCOME_PROFILE_REVISION, {operation, ...template, ...templateOverride}, limits, {...context, ...overrides});
  return {dir, operation, grant, template, limits, calls, context, run};
}

test('F2 probe uses two fixed official requests, explicit router version and exact unchanged returned action', async () => {
  const c = await setup();
  try {
    // The test uses the real remaining aggregate numbers but only injected fetch.
    c.grant.budget.previouslyConsumed = {TRADING_API: 23, PUBLIC_RPC: 250};
    const r = await c.run();
    assert.deepEqual(c.calls.map(c => new URL(c.url).pathname), ['/v1/quote', '/v1/swap']);
    assert.ok(c.calls.every(c => c.headers.get('x-universal-router-version') === '2.1.2'));
    assert.ok(c.calls.every(c => c.headers.get('x-api-key') === apiKey));
    assert.equal(c.calls[1].request.simulateTransaction, true);
    assert.equal(c.calls[1].request.swapSource, 'WALLET');
    assert.equal('signature' in c.calls[1].request, false);
    assert.equal(r.observation.input.prepared.transaction.data, JSON.parse(r.observation.input.prepared.acquisition.responseText).swap.data);
    assert.equal(r.observation.input.prepared.transaction.value, '0');
    assert.deepEqual(r.observation.input.operation, c.operation);
    assert.equal(r.observation.input.preflightState, null);
    assert.equal(r.observation.provenance, 'SYNTHETIC_FIXTURE');
    assert.equal(r.observation.apiContext.provenance, 'TRANSPORT_CAPTURE');
    assert.equal(r.acquisitionLog.requestBudget.attempts.length, 2);
    assert.equal(r.acquisitionLog.requestBudget.grant.previouslyConsumed.PUBLIC_RPC, 250);
    assert.equal(r.acquisitionLog.requestBudget.grant.allocated.PUBLIC_RPC, 0);
    assert.equal(JSON.stringify(r).includes(apiKey), false);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Quote-only and unsigned inspection are explicit bounded modes, not execution permission', async () => {
  for (const preparationMode of ['QUOTE_ONLY', 'UNSIGNED_INSPECTION']) {
    const c = await setup({preparationMode});
    try {
      const r = await c.run();
      assert.equal(c.calls.length, preparationMode === 'QUOTE_ONLY' ? 1 : 2);
      assert.equal(c.calls[0].request.generatePermitAsTransaction, preparationMode === 'UNSIGNED_INSPECTION');
      if (preparationMode === 'QUOTE_ONLY') assert.equal(r.observation.input.prepared, null);
      else assert.equal(c.calls[1].request.simulateTransaction, false);
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('Optional approval read is the third request and never submits the returned approval transaction', async () => {
  const c = await setup({checkApproval: true});
  try {
    const r = await c.run();
    assert.deepEqual(c.calls.map(c => new URL(c.url).pathname), ['/v1/quote', '/v1/check_approval', '/v1/swap']);
    assert.equal(r.observation.input.quote.approval.endpoint, '/check_approval');
    assert.equal(r.acquisitionLog.requestBudget.attempts.length, 3);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Missing external permit prerequisite remains recorded and no simulated preparation is attempted', async () => {
  const c = await setup();
  try {
    let count = 0;
    const r = await c.run({fetchImpl: async () => { count++; const body = quoteBody(); body.permitData = {domain: {name: 'Permit2'}, values: {amount: '500'}}; return json(body); }});
    assert.equal(count, 1);
    assert.equal(r.observation.input.prepared, null);
    assert.notEqual(JSON.parse(r.observation.input.quote.responseText).permitData, null);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Explicit grant binds the complete request and limits; a bare or altered F1 grant cannot dispatch', async () => {
  const c = await setup();
  try {
    await assert.rejects(c.run({grant: {assignment: 'old-f1', grant: 'spent-grant', ...c.grant.budget}}));
    await assert.rejects(c.run({}, {slippageBps: 100}), /CONFORMANCE_GRANT_BINDING_MISMATCH/);
    const wrongOperation = structuredClone(c.grant); wrongOperation.operationDigest = '0x' + '1'.repeat(64);
    await assert.rejects(c.run({grant: wrongOperation}), /CONFORMANCE_GRANT_BINDING_MISMATCH/);
    const expired = {...c.grant, authorizedAt: 1, expiresAt: 2};
    await assert.rejects(c.run({grant: expired}), /CONFORMANCE_GRANT_NOT_CURRENT/);
    const tooMuch = structuredClone(c.grant); tooMuch.budget.ceiling.TRADING_API = 26;
    assert.throws(() => parseConformanceProbeGrant(tooMuch));
    assert.equal(c.calls.length, 0);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('A consumed grant cannot rerun, and changed grant metadata cannot reset its durable counter', async () => {
  const c = await setup({preparationMode: 'QUOTE_ONLY'});
  try {
    await c.run(); assert.equal(c.calls.length, 1);
    await assert.rejects(c.run(), /CONFORMANCE_GRANT_ALREADY_USED/);
    assert.equal(c.calls.length, 1);
    await assert.rejects(c.run({grant: {...c.grant, authorizationId: 'different-grant'}}), /BUDGET_GRANT_CONFLICT/);
    assert.equal(c.calls.length, 1);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Synthetic transport cannot be labeled a fresh real API observation', async () => {
  const c = await setup();
  try { await assert.rejects(c.run({provenance: 'FRESH_TRADING_API'}), /CONFORMANCE_INJECTED_TRANSPORT_MUST_BE_SYNTHETIC/); assert.equal(c.calls.length, 0); }
  finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Every failed HTTP request consumes one attempt, preserves its distinction and leaks no error body', async () => {
  for (const status of [401, 403, 404, 422, 429, 503, 504]) {
    const c = await setup();
    try {
      let dispatched = 0;
      const r = await c.run({fetchImpl: async () => { dispatched++; return json({detail: 'private-provider-details-must-stay-private', requestId: 'private-request-id'}, status); }});
      assert.equal(dispatched, 1, String(status));
      assert.equal(r.observation.input.quote, null);
      assert.equal(r.observation.input.prepared, null);
      assert.equal(r.observation.attempts[0].httpStatus, status);
      assert.equal(r.observation.attempts[0].status, 'FAILED');
      assert.equal(r.observation.remoteDiagnostics.length, 0);
      assert.equal(r.acquisitionLog.requestBudget.attempts[0].status, 'RESPONDED');
      assert.equal(JSON.stringify(r).includes('private-provider'), false);
      assert.equal(JSON.stringify(r).includes('private-request-id'), false);
      const report = await compareConformance(r.baseline, r.observation);
      assert.equal(report.transport.status, ({401: 'AUTH_ERROR', 403: 'FORBIDDEN', 404: 'UNAVAILABLE', 422: 'UNAVAILABLE', 429: 'RATE_LIMITED', 503: 'UNAVAILABLE', 504: 'TIMEOUT'})[status]);
      if (status === 404) assert.notEqual(report.acquisition.status, 'NO_ROUTE');
      if (status === 422) assert.notEqual(report.acquisition.status, 'SIMULATION_REJECTED');
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('Only documented allowlisted errorCode can classify no route; malformed and unknown details cannot', async () => {
  for (const body of [
    {errorCode: 'NoRouteFoundError', detail: 'private-details'},
    {errorCode: 'UnsupportedChainError', detail: 'private-details'},
    {errorCode: 'invented-sensitive-code', detail: 'private-details'},
    {error: 'NoRouteFoundError', detail: 'private-details'}
  ]) {
    const c = await setup();
    try {
      const r = await c.run({fetchImpl: async () => json(body, 404)});
      const known = ['NoRouteFoundError', 'UnsupportedChainError'].includes(body.errorCode);
      assert.equal(r.observation.remoteDiagnostics.length, known ? 1 : 0);
      if (known) assert.equal(r.observation.remoteDiagnostics[0].code, body.errorCode);
      assert.equal(JSON.stringify(r).includes('private-details'), false);
      assert.equal(JSON.stringify(r).includes('invented-sensitive-code'), false);
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('CF-07 explicit no-route, observed quote simulation rejection and ambiguous swap construction remain distinct', async () => {
  for (const [scenario, expected, requests] of [
    ['no-route', 'NO_ROUTE', 1],
    ['simulation', 'SIMULATION_REJECTED', 1],
    ['swap-rejection', 'BUILD_OR_SIMULATION_REJECTED', 2]
  ]) {
    const c = await setup();
    try {
      const endpoints = [];
      const r = await c.run({fetchImpl: async (url) => {
        endpoints.push(new URL(url).pathname);
        if (scenario === 'no-route') return json({errorCode: 'NoRouteFoundError'}, 404);
        if (url.endsWith('/swap')) return json({detail: 'synthetic-unspecified-build-or-simulation-failure'}, 422);
        const quote = quoteBody();
        if (scenario === 'simulation') quote.quote.txFailureReasons = ['SYNTHETIC_SIMULATION_FAILED'];
        return json(quote);
      }});
      const report = await compareConformance(r.baseline, r.observation);
      assert.equal(report.acquisition.status, expected, scenario);
      assert.equal(endpoints.length, requests, scenario);
      assert.equal(report.transport.status, scenario === 'simulation' ? 'OK' : 'UNAVAILABLE');
      assert.notEqual(report.semantic.status, 'COMPATIBLE');
      assert.equal(r.observation.input.prepared, null);
      assert.equal(report.currentOperationAdmission, 'NEVER_FROM_MONITOR');
      assert.equal(JSON.stringify(r).includes('synthetic-unspecified-build-or-simulation-failure'), false);
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('Malformed, oversized, duplicate-key and sensitive success responses cannot create a usable quote', async () => {
  const variants = [
    () => new Response('{"requestId":"a","requestId":"b"}', {headers: {'content-type': 'application/json'}}),
    () => new Response('not json', {headers: {'content-type': 'application/json'}}),
    () => json({...quoteBody(), private_key: 'do-not-publish-this'}),
    () => json({...quoteBody(), signature: 'do-not-publish-this'}),
    () => json({...quoteBody(), errorEcho: apiKey}),
    () => new Response('x'.repeat(200), {headers: {'content-type': 'application/json', 'content-length': '99999999'}})
  ];
  for (const response of variants) {
    const c = await setup();
    try {
      const r = await c.run({fetchImpl: async () => response()});
      assert.equal(r.observation.input.quote, null);
      assert.equal(r.observation.attempts[0].status, 'FAILED');
      assert.equal(r.acquisitionLog.requestBudget.attempts.length, 1);
      assert.equal(JSON.stringify(r).includes('do-not-publish'), false);
      assert.equal(JSON.stringify(r).includes(apiKey), false);
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

// Injected stall fixtures allow real ledger reservation/fsync to finish before the
// transport stalls. Exhausting a 40 ms setup deadline can correctly forbid dispatch,
// but does not exercise the transport/body/cancellation behavior asserted here.
test('A timed-out request is counted and never automatically retried', async () => {
  const c = await setup({}, {timeoutMs: 500});
  try {
    let calls = 0;
    const r = await c.run({fetchImpl: async (_url, init) => { calls++; return new Promise((_resolve, reject) => {
      if (init.signal.aborted) reject(new Error('synthetic-abort')); else init.signal.addEventListener('abort', () => reject(new Error('synthetic-abort')), {once: true});
    }); }});
    assert.equal(calls, 1);
    assert.equal(r.observation.attempts[0].error, 'TRADING_API_TIMEOUT');
    assert.equal(r.acquisitionLog.requestBudget.attempts.length, 1);
    assert.equal(r.observation.input.quote, null);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('A stalled error body cannot turn a timeout into an unobserved remote diagnostic', async () => {
  const c = await setup({}, {timeoutMs: 500});
  try {
    let cancelled = false;
    const r = await c.run({fetchImpl: async () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode('{"errorCode":"NoRouteFoundError","detail":"private-partial-body')); },
      cancel() { cancelled = true; }
    }), {status: 404, headers: {'content-type': 'application/json'}})});
    assert.equal(r.observation.attempts[0].error, 'TRADING_API_TIMEOUT');
    assert.equal(r.observation.attempts[0].httpStatus, undefined);
    assert.equal(r.observation.remoteDiagnostics.length, 0);
    assert.equal(r.acquisitionLog.requestBudget.attempts.length, 1);
    assert.equal(JSON.stringify(r).includes('private-partial-body'), false);
    assert.equal(cancelled, true);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('A transport ignoring abort remains durably consumed as RESERVED and cannot be retried', async () => {
  const c = await setup({}, {timeoutMs: 500});
  try {
    let dispatched = 0;
    const r = await c.run({fetchImpl: async () => { dispatched++; return new Promise(() => {}); }});
    assert.equal(dispatched, 1);
    assert.equal(r.observation.attempts[0].error, 'TRADING_API_TIMEOUT');
    assert.equal(r.acquisitionLog.requestBudget.attempts[0].status, 'RESERVED');
    await assert.rejects(c.run(), /CONFORMANCE_GRANT_ALREADY_USED/);
    assert.equal(dispatched, 1);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Oversized and conflicting error bodies leave exact HTTP failure without guessed route cause', async () => {
  for (const body of [JSON.stringify({errorCode: 'NoRouteFoundError', detail: 'x'.repeat(20_000)}), '{"errorCode":"NoRouteFoundError","errorCode":"UnsupportedTokenError"}']) {
    const c = await setup();
    try {
      const r = await c.run({fetchImpl: async () => new Response(body, {status: 404, headers: {'content-type': 'application/json'}})});
      assert.equal(r.observation.attempts[0].httpStatus, 404);
      assert.equal(r.observation.remoteDiagnostics.length, 0);
      assert.notEqual((await compareConformance(r.baseline, r.observation)).acquisition.status, 'NO_ROUTE');
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('Concurrent invocations cannot spend the same single-use grant as two independent probes', async () => {
  const c = await setup({preparationMode: 'QUOTE_ONLY'});
  try {
    const results = await Promise.allSettled([c.run(), c.run()]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter(r => r.status === 'rejected').length, 1);
    assert.match(results.find(r => r.status === 'rejected').reason.message, /CONFORMANCE_GRANT_(BUSY|ALREADY_USED)/);
    assert.equal(c.calls.length, 1);
    assert.equal(JSON.parse(await readFile(c.context.ledgerPath, 'utf8')).attempts.length, 1);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('An unresolved probe lock is never removed or treated as a fresh resource grant', async () => {
  const c = await setup();
  try {
    await writeFile(c.context.ledgerPath + '.probe-lock', 'retained-owner-lock');
    await assert.rejects(c.run(), /CONFORMANCE_GRANT_BUSY/);
    assert.equal(c.calls.length, 0);
    assert.equal(await readFile(c.context.ledgerPath + '.probe-lock', 'utf8'), 'retained-owner-lock');
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('Read-only RPC is opt-in, exactly bounded and follows the actual separately reviewed route', async () => {
  const c = await setup({}, {maxRpcRequests: 25});
  try {
    const methods = [], endpoints = [];
    const now = Math.floor(Date.now() / 1000);
    const block = {hash: '0x' + 'b'.repeat(64), parentHash: '0x' + 'c'.repeat(64), number: '0x100', timestamp: '0x' + now.toString(16)};
    const r = await c.run({fetchImpl: async (url, init) => {
      endpoints.push(url); const request = JSON.parse(init.body);
      if (url.endsWith('/quote')) return json(quoteBody(100));
      if (url.endsWith('/swap')) return json(swapBody(request, 100));
      assert.equal(url, 'https://ethereum-sepolia-rpc.publicnode.com');
      methods.push(request);
      return json({jsonrpc: '2.0', id: request.id, result: request.method === 'eth_chainId' ? '0xaa36a7' : request.method === 'eth_getBlockByNumber' ? block : '0x'});
    }});
    assert.equal(methods.length, 25);
    assert.ok(methods.every(m => !/send|sign/i.test(m.method)));
    assert.equal(r.observation.input.preflightState.profileRevision, PUBLIC_OUTCOME_PROFILE_REVISION_100);
    assert.ok(methods.some(m => m.method === 'eth_getCode' && m.params[0] === '0xfeed501c2b21d315f04946f85fc6416b640240b5'));
    assert.ok(!methods.some(m => m.method === 'eth_getCode' && m.params[0] === candidate.pool));
    assert.equal(r.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'PUBLIC_RPC').length, 25);
    assert.equal(endpoints.length, 27);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('RPC wall time is bounded even when fetch, body reads or body cancellation ignore abort', async () => {
  for (const mode of ['fetch-ignores-abort', 'body-ignores-abort', 'cancel-never-settles']) {
    const c = await setup({preparationMode: 'QUOTE_ONLY'}, {maxRpcRequests: 25, timeoutMs: 500});
    let timer;
    try {
      let rpcCalls = 0;
      const run = c.run({fetchImpl: async (url) => {
        if (url.endsWith('/quote')) return json(quoteBody());
        rpcCalls++;
        if (mode === 'fetch-ignores-abort') return new Promise(() => {});
        if (mode === 'body-ignores-abort') return new Response(new ReadableStream({
          start(controller) { controller.enqueue(new TextEncoder().encode('{"jsonrpc":"2.0"')); }
        }), {headers: {'content-type': 'application/json'}});
        return new Response(new ReadableStream({cancel() { return new Promise(() => {}); }}),
          {headers: {'content-type': 'application/json', 'content-length': '999999999'}});
      }});
      const r = await Promise.race([run, new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('PROBE_WALL_TIME_UNBOUNDED')), 5000); })]);
      assert.equal(rpcCalls, 1, mode);
      assert.equal(r.observation.input.preflightState, null, mode);
      assert.ok(r.acquisitionLog.errors.includes('CONFORMANCE_RPC_TIMEOUT'), mode);
      const rpcAttempts = r.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'PUBLIC_RPC');
      assert.equal(rpcAttempts.length, 1, mode);
      assert.equal(rpcAttempts[0].status, mode === 'fetch-ignores-abort' ? 'RESERVED' : 'RESPONDED', mode);
      await assert.rejects(c.run(), /CONFORMANCE_GRANT_ALREADY_USED/);
    } finally { clearTimeout(timer); await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('A timeout during state capture stops later RPC dispatch while retaining incomplete observations', async () => {
  const c = await setup({preparationMode: 'QUOTE_ONLY'}, {maxRpcRequests: 25, timeoutMs: 500});
  let timer;
  try {
    const now = Math.floor(Date.now() / 1000), methods = [];
    const block = {hash: '0x' + 'b'.repeat(64), parentHash: '0x' + 'c'.repeat(64), number: '0x100', timestamp: '0x' + now.toString(16)};
    const run = c.run({fetchImpl: async (url, init) => {
      if (url.endsWith('/quote')) return json(quoteBody());
      const request = JSON.parse(init.body); methods.push(request.method);
      if (request.method === 'eth_getCode') return new Promise(() => {});
      return json({jsonrpc: '2.0', id: request.id, result: request.method === 'eth_chainId' ? '0xaa36a7' : block});
    }});
    const r = await Promise.race([run, new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('PROBE_WALL_TIME_UNBOUNDED')), 5000); })]);
    assert.deepEqual(methods, ['eth_chainId', 'eth_getBlockByNumber', 'eth_getCode']);
    assert.notEqual(r.observation.input.preflightState, null);
    assert.ok(r.observation.input.preflightState.state.every(row => row.result === undefined));
    assert.equal(r.observation.input.preflightState.canonicalBlockHash, null);
    const attempts = r.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'PUBLIC_RPC');
    assert.equal(attempts.length, 3); assert.equal(attempts.at(-1).status, 'RESERVED');
    assert.notEqual((await compareConformance(r.baseline, r.observation)).semantic.status, 'COMPATIBLE');
  } finally { clearTimeout(timer); await rm(c.dir, {recursive: true, force: true}); }
});

test('Grant expiry after quote forbids every subsequent preparation, approval or RPC dispatch', async () => {
  for (const [template, limits] of [[{}, {}], [{checkApproval: true}, {}], [{preparationMode: 'QUOTE_ONLY'}, {maxRpcRequests: 25}]]) {
    const c = await setup(template, limits);
    try {
      let clock = c.grant.authorizedAt + 1; const paths = [];
      const r = await c.run({now: () => clock, fetchImpl: async (url) => {
        paths.push(new URL(url).pathname);
        assert.ok(url.endsWith('/quote'));
        clock = c.grant.expiresAt + 1;
        return json(quoteBody());
      }});
      assert.deepEqual(paths, ['/v1/quote']);
      assert.equal(r.observation.input.prepared, null);
      assert.equal(r.observation.input.preflightState, null);
      assert.ok(r.acquisitionLog.errors.includes('CONFORMANCE_GRANT_NOT_CURRENT'));
      assert.equal(r.acquisitionLog.requestBudget.attempts.length, 1);
    } finally { await rm(c.dir, {recursive: true, force: true}); }
  }
});

test('Grant validity is rechecked between individual RPC reads', async () => {
  const c = await setup({preparationMode: 'QUOTE_ONLY'}, {maxRpcRequests: 25});
  try {
    let clock = c.grant.authorizedAt + 1, rpcCalls = 0;
    const r = await c.run({now: () => clock, fetchImpl: async (url, init) => {
      if (url.endsWith('/quote')) return json(quoteBody());
      rpcCalls++;
      const request = JSON.parse(init.body); assert.equal(request.method, 'eth_chainId');
      clock = c.grant.expiresAt + 1;
      return json({jsonrpc: '2.0', id: request.id, result: '0xaa36a7'});
    }});
    assert.equal(rpcCalls, 1);
    assert.equal(r.observation.input.preflightState, null);
    assert.ok(r.acquisitionLog.errors.includes('CONFORMANCE_GRANT_NOT_CURRENT'));
    assert.equal(r.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'PUBLIC_RPC').length, 1);
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});

test('A grant expiring while quota reservation awaits IO cannot dispatch afterward', async () => {
  const c = await setup();
  const reserve = RequestBudget.prototype.reserve;
  let clock = c.grant.authorizedAt + 1, dispatched = 0;
  const patched = mock.method(RequestBudget.prototype, 'reserve', async function (...args) {
    const sequence = await reserve.call(this, ...args);
    clock = c.grant.expiresAt + 1;
    return sequence;
  });
  try {
    const r = await c.run({now: () => clock, fetchImpl: async () => { dispatched++; return json(quoteBody()); }});
    assert.equal(dispatched, 0);
    assert.equal(r.observation.input.quote, null);
    assert.ok(r.acquisitionLog.errors.includes('CONFORMANCE_GRANT_NOT_CURRENT'));
    assert.equal(r.acquisitionLog.requestBudget.attempts.length, 1);
    assert.equal(r.acquisitionLog.requestBudget.attempts[0].status, 'TRANSPORT_FAILED');
  } finally { patched.mock.restore(); await rm(c.dir, {recursive: true, force: true}); }
});

test('Grant loader uses dedicated variables, rejects symlinks and does not inherit old F1 grants', async () => {
  const c = await setup();
  try {
    const file = join(c.dir, 'grant.json'), link = join(c.dir, 'grant-link.json');
    await writeFile(file, JSON.stringify(c.grant)); await symlink(file, link);
    await assert.rejects(conformanceGrantFromEnvironment({AFTERCHECK_REQUEST_GRANT_FILE: file, AFTERCHECK_REQUEST_LEDGER_FILE: c.context.ledgerPath}), /AFTERCHECK_CONFORMANCE_GRANT_FILE_REQUIRED/);
    await assert.rejects(conformanceGrantFromEnvironment({AFTERCHECK_CONFORMANCE_GRANT_FILE: link, AFTERCHECK_CONFORMANCE_LEDGER_FILE: c.context.ledgerPath}), /CONFORMANCE_INVALID_INPUT_FILE/);
    const loaded = await conformanceGrantFromEnvironment({AFTERCHECK_CONFORMANCE_GRANT_FILE: file, AFTERCHECK_CONFORMANCE_LEDGER_FILE: c.context.ledgerPath});
    assert.deepEqual(JSON.parse(JSON.stringify(loaded.grant)), JSON.parse(JSON.stringify(c.grant)));
  } finally { await rm(c.dir, {recursive: true, force: true}); }
});
