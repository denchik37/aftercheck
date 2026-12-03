import test from 'node:test';
import assert from 'node:assert/strict';
import {parseApiJson} from '../src/outcome-api-json.ts';
import {buildQuoteRequest, createTradingClient, TRADING_API_ORIGIN} from '../src/outcome-trading-api.ts';

// Constructed transport fixtures; no response in this file is claimed as a live API observation.
const apiKey = 'TEST_ONLY_TRANSPORT_CREDENTIAL';
const tokenIn = '0x1111111111111111111111111111111111111111';
const tokenOut = '0x2222222222222222222222222222222222222222';
const account = '0x3333333333333333333333333333333333333333';
const quoteRequest = () => buildQuoteRequest({chainId: 11155111, account, recipient: account, tokenIn, tokenOut, amountIn: '9007199254740993'});
const quoteBody = '{"requestId":"test-quote","routing":"CLASSIC","quote":{"tradeType":"EXACT_INPUT","input":{"amount":"9007199254740993"},"priceImpact":0.125,"slippage":0.5},"permitData":null}';
const respond = (body = quoteBody, options = {}) => async () => new Response(body, {headers: {'content-type': 'application/json'}, ...options});

test('API JSON allows decimal metadata while retaining exact financial strings', () => {
  const parsed = parseApiJson(quoteBody);
  assert.equal(parsed.quote.input.amount, '9007199254740993');
  assert.equal(parsed.quote.priceImpact, 0.125);
  assert.equal(parsed.quote.slippage, 0.5);
  assert.equal(Object.getPrototypeOf(parsed), null);
});

test('API JSON rejects duplicate escaped keys, unsafe integers, invalid numbers and prototype pollution', () => {
  for (const text of ['{"amount":"1","amount":"2"}', '{"amount":"1","amou\\u006et":"2"}',
    '{"x":9007199254740993}', '{"x":1e9999}', '{"x":-0}', '{"x":01}', '{"x":1.}',
    '{"__proto__":{}}', '{"constructor":{}}', '{"x":1} {}', '[1,]', '{"x":1,}']) {
    assert.throws(() => parseApiJson(text));
  }
  assert.throws(() => parseApiJson('['.repeat(50) + '1' + ']'.repeat(50)), /COMPLEXITY/);
  assert.throws(() => parseApiJson('"🦄"', 5), /SIZE/);
});

test('quote builder uses exact positive amounts, explicit recipient and limited Permit2 amount', () => {
  const request = quoteRequest();
  assert.equal(request.amount, '9007199254740993');
  assert.equal(request.permitAmount, 'EXACT');
  assert.equal(request.recipient, account);
  assert.deepEqual(request.protocols, ['V3']);
  assert.equal(request.slippageTolerance, 0.5);
  for (const amountIn of ['0', '-1', '+1', '01', '1.0', '1e18', ((1n << 256n)).toString(), 10]) {
    assert.throws(() => buildQuoteRequest({chainId: 11155111, account, recipient: account, tokenIn, tokenOut, amountIn}), /INVALID_REQUEST/);
  }
  for (const slippageBps of [0, 1, 50, 100, 10000]) {
    const request = buildQuoteRequest({chainId: 11155111, account, recipient: account, tokenIn, tokenOut, amountIn: '1', slippageBps});
    assert.equal(request.slippageTolerance, Number(`${Math.floor(slippageBps / 100)}.${String(slippageBps % 100).padStart(2, '0')}`));
  }
});

test('quote client fixes official origin/version, omits cookies, forbids redirects and captures exact bodies', async () => {
  let observed;
  const client = createTradingClient({apiKey, fetchImpl: async (url, init) => { observed = {url, init}; return new Response(quoteBody, {headers: {'content-type': 'application/json'}}); }});
  const result = await client.quote(quoteRequest());
  assert.equal(observed.url, `${TRADING_API_ORIGIN}/quote`);
  assert.equal(observed.init.method, 'POST');
  assert.equal(observed.init.redirect, 'error');
  assert.equal(observed.init.credentials, 'omit');
  assert.equal(observed.init.cache, 'no-store');
  assert.equal(observed.init.headers['x-api-key'], apiKey);
  assert.equal(observed.init.headers['x-universal-router-version'], '2.1.2');
  assert.deepEqual(JSON.parse(observed.init.headers['x-agent-info']), {decision_origin: 'human_mediated', integration_name: 'aftercheck', version: 'outcome-v1'});
  assert.equal(result.responseText, quoteBody);
  assert.equal(result.requestText, observed.init.body);
  assert.equal(result.endpoint, '/quote');
  assert.ok(Number.isSafeInteger(result.receivedAt));
  assert.equal(result.attempts[0].status, 'SUCCEEDED');
  assert.equal(result.attempts[0].httpStatus, 200);
  assert.equal(client.usedRequests, 1);
  assert.equal(client.remainingRequests, 24);
  assert.doesNotMatch(JSON.stringify(result), /TEST_ONLY_TRANSPORT_CREDENTIAL/);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.attempts));
  assert.ok(Object.isFrozen(result.attempts[0]));
});

test('read-only check_approval and swap preserve their distinct response transaction fields', async () => {
  const seen = [];
  const client = createTradingClient({apiKey, fetchImpl: async (url, init) => {
    seen.push({url, body: JSON.parse(init.body)});
    return new Response(url.endsWith('/check_approval') ? '{"requestId":"approval","approval":null,"cancel":null}' : '{"requestId":"swap","swap":{"to":"0x01","data":"0x02","value":"0"}}', {headers: {'content-type': 'application/json'}});
  }});
  await client.checkApproval({walletAddress: account, token: tokenIn, amount: '1', chainId: 11155111});
  await client.swap({quote: {tradeType: 'EXACT_INPUT'}, deadline: 1800000000, simulateTransaction: true});
  assert.equal(seen[0].url, `${TRADING_API_ORIGIN}/check_approval`);
  assert.equal(seen[1].url, `${TRADING_API_ORIGIN}/swap`);
  assert.equal(client.usedRequests, 2);
  assert.equal(typeof client.sendTransaction, 'undefined');
});

test('valid unsupported-route response remains retained for deterministic unsupported classification', async () => {
  const body = '{"requestId":"unqualified","routing":"DUTCH_V3","quote":{"input":{"amount":"1"}},"permitData":null}';
  const result = await createTradingClient({apiKey, fetchImpl: respond(body)}).quote(quoteRequest());
  assert.equal(result.responseText, body);
});

test('missing prepared transaction is retained as quote evidence without inventing calldata', async () => {
  const result = await createTradingClient({apiKey, fetchImpl: respond()}).quote(quoteRequest());
  assert.equal(Object.hasOwn(parseApiJson(result.responseText), 'swapTransaction'), false);
});

test('credentials, signatures, non-V3 routing and unexpected request fields never reach fetch', async () => {
  let calls = 0;
  const client = createTradingClient({apiKey, fetchImpl: async () => { calls++; return new Response(quoteBody); }});
  for (const request of [{...quoteRequest(), apiKey}, {...quoteRequest(), signature: '0x1234'},
    {...quoteRequest(), protocols: ['V3', 'V4']}, {...quoteRequest(), swapSource: 'UNIVERSAL_ROUTER'},
    {...quoteRequest(), tokenOutChainId: 1}, {...quoteRequest(), permitAmount: 'FULL'}, {...quoteRequest(), endpoint: 'https://other.invalid'},
    {...quoteRequest(), recipient: apiKey}, {...quoteRequest(), amount: 9007199254740992}]) {
    await assert.rejects(client.quote(request));
  }
  await assert.rejects(client.swap({quote: {tradeType: 'EXACT_INPUT'}, signature: '0x1234'}), /SIGNATURE_NOT_ALLOWED/);
  assert.equal(calls, 0); assert.equal(client.usedRequests, 0);
});

test('getters and toJSON cannot change the captured request or inject credentials', async () => {
  let invoked = false;
  const withGetter = quoteRequest();
  Object.defineProperty(withGetter, 'amount', {enumerable: true, get() { invoked = true; return apiKey; }});
  const client = createTradingClient({apiKey, fetchImpl: respond()});
  await assert.rejects(client.quote(withGetter), /INVALID_REQUEST/);
  assert.equal(invoked, false);
  await assert.rejects(client.quote({...quoteRequest(), toJSON() { invoked = true; return apiKey; }}));
  assert.equal(invoked, false);
  const protocols = ['V3'];
  Object.defineProperty(protocols, '0', {get() { invoked = true; return 'V3'; }});
  await assert.rejects(client.quote({...quoteRequest(), protocols}), /INVALID_REQUEST/);
  assert.equal(invoked, false);
});

test('HTTP authentication, rate limiting, simulation and provider errors are classified without raw-body exposure', async () => {
  for (const [status, code] of [[401, 'AUTHENTICATION_ERROR'], [429, 'RATE_LIMIT'], [422, 'SIMULATION_OR_BUILD_ERROR'], [503, 'SERVER_ERROR'], [504, 'UPSTREAM_TIMEOUT']]) {
    const client = createTradingClient({apiKey, fetchImpl: respond(`private ${apiKey}`, {status})});
    await assert.rejects(client.quote(quoteRequest()), error => {
      assert.equal(error.code, `TRADING_API_${code}`); assert.equal(error.httpStatus, status);
      assert.doesNotMatch(error.message, /TEST_ONLY|private/); return true;
    });
    assert.equal(client.attempts.length, 1);
    assert.equal(client.attempts[0].httpStatus, status);
    assert.equal(client.attempts[0].status, 'FAILED');
    assert.doesNotMatch(JSON.stringify(client.attempts), /TEST_ONLY|private/);
  }
});

test('malformed, duplicated, non-JSON and empty success envelopes are rejected', async () => {
  for (const body of ['[]', '{}', '{"requestId":"x","requestId":"y","routing":"CLASSIC","quote":{}}', 'not json',
    '{"requestId":"x","routing":"CLASSIC","quote":[]}']) {
    const client = createTradingClient({apiKey, fetchImpl: respond(body)});
    await assert.rejects(client.quote(quoteRequest()), /INVALID_JSON|INVALID_ENVELOPE/);
    assert.equal(client.usedRequests, 1);
  }
  await assert.rejects(createTradingClient({apiKey, fetchImpl: respond(quoteBody, {headers: {'content-type': 'text/html'}})}).quote(quoteRequest()), /INVALID_CONTENT_TYPE/);
});

test('credential echo and embedded signature responses are rejected, including JSON-escaped credentials', async () => {
  for (const body of [quoteBody.replace('test-quote', apiKey), quoteBody.replace('test-quote', apiKey.replaceAll('T', '\\u0054')),
    quoteBody.replace('"permitData":null', '"signature":"0x1234"')]) {
    const client = createTradingClient({apiKey, fetchImpl: respond(body)});
    await assert.rejects(client.quote(quoteRequest()), /CREDENTIAL_IN_BODY|SIGNATURE_NOT_ALLOWED/);
    assert.doesNotMatch(JSON.stringify(client.attempts), /TEST_ONLY|0x1234/);
  }
});

test('credentials in nested property names are rejected before sending or retaining exact bodies', async () => {
  let calls = 0;
  const client = createTradingClient({apiKey, fetchImpl: async () => { calls++; return new Response(quoteBody); }});
  const request = {quote: {tradeType: 'EXACT_INPUT', metadata: {[`prefix-${apiKey}-suffix`]: 'opaque'}}};
  await assert.rejects(client.swap(request), /CREDENTIAL_IN_BODY/);
  assert.equal(calls, 0); assert.equal(client.usedRequests, 0);

  const body = JSON.parse(quoteBody);
  body.quote.metadata = {[apiKey]: 'opaque'};
  const raw = JSON.stringify(body);
  const escapedKey = JSON.stringify(apiKey).replaceAll('T', '\\u0054');
  for (const responseText of [raw, raw.replace(JSON.stringify(apiKey), escapedKey)]) {
    const responseClient = createTradingClient({apiKey, fetchImpl: respond(responseText)});
    await assert.rejects(responseClient.quote(quoteRequest()), /CREDENTIAL_IN_BODY/);
    assert.equal(responseClient.usedRequests, 1);
    assert.equal(responseClient.attempts[0].status, 'FAILED');
    assert.doesNotMatch(JSON.stringify(responseClient.attempts), /TEST_ONLY_TRANSPORT_CREDENTIAL/);
  }
});

test('nested plural signatures and credential aliases cannot be sent or retained', async () => {
  for (const field of ['signature', 'signatures', 'SIGNATURES', 'private_key', 'api_key', 'authorization',
    'access_token', 'x-api-key', 'secret', 'rpcUrl', 'rpc_url', 'mnemonic', 'seedPhrase', 'client_secret']) {
    let calls = 0;
    const expected = /^signatures?$/i.test(field) ? /SIGNATURE_NOT_ALLOWED/ : /CREDENTIAL_IN_BODY/;
    const client = createTradingClient({apiKey, fetchImpl: async () => { calls++; return new Response(quoteBody); }});
    await assert.rejects(client.swap({quote: {tradeType: 'EXACT_INPUT', metadata: [{[field]: ['TEST_ONLY_REUSABLE_MATERIAL']}]}}), expected);
    assert.equal(calls, 0); assert.equal(client.usedRequests, 0);

    const body = JSON.parse(quoteBody);
    body.quote.metadata = [{[field]: ['TEST_ONLY_REUSABLE_MATERIAL']}];
    const responseClient = createTradingClient({apiKey, fetchImpl: respond(JSON.stringify(body))});
    await assert.rejects(responseClient.quote(quoteRequest()), expected);
    assert.doesNotMatch(JSON.stringify(responseClient.attempts), /TEST_ONLY_REUSABLE_MATERIAL/);
  }
});

test('response limits apply to announced and streamed bytes and close rejected bodies', async () => {
  for (const announced of [true, false]) {
    let cancelled = false;
    const client = createTradingClient({apiKey, maxResponseBytes: 32, fetchImpl: async () => new Response(new ReadableStream({
      start(controller) { if (!announced) controller.enqueue(new TextEncoder().encode('x'.repeat(33))); },
      cancel() { cancelled = true; }
    }), {headers: announced ? {'content-length': '33'} : {}})});
    await assert.rejects(client.quote(quoteRequest()), /RESPONSE_TOO_LARGE/);
    assert.equal(cancelled, true);
  }
});

test('timeout covers fetch and a stalled response stream, even if fetch ignores AbortSignal', async () => {
  for (const fetchImpl of [async () => new Promise(() => {}), async () => new Response(new ReadableStream())]) {
    const client = createTradingClient({apiKey, timeoutMs: 15, fetchImpl});
    await assert.rejects(client.quote(quoteRequest()), /TIMEOUT/);
    assert.equal(client.attempts[0].error, 'TRADING_API_TIMEOUT');
  }
});

test('caller cancellation terminates in-flight work and pre-aborted requests do not consume budget', async () => {
  const controller = new AbortController();
  const client = createTradingClient({apiKey, fetchImpl: async () => new Promise(() => {})});
  const work = client.quote(quoteRequest(), {signal: controller.signal});
  controller.abort();
  await assert.rejects(work, /CANCELLED/);
  assert.equal(client.usedRequests, 1);
  await assert.rejects(client.quote(quoteRequest(), {signal: controller.signal}), /CANCELLED/);
  assert.equal(client.usedRequests, 1);
});

test('failed attempts and concurrent requests share the same strict budget without retries', async () => {
  let calls = 0;
  const client = createTradingClient({apiKey, maxRequests: 2, fetchImpl: async () => { calls++; throw Error(`URL/?api_key=${apiKey}`); }});
  const outcomes = await Promise.allSettled([client.quote(quoteRequest()), client.quote(quoteRequest()), client.quote(quoteRequest())]);
  assert.equal(calls, 2);
  assert.equal(client.usedRequests, 2); assert.equal(client.remainingRequests, 0);
  assert.equal(client.attempts.length, 2);
  assert.equal(outcomes.filter(item => item.reason?.code === 'TRADING_API_BUDGET_EXHAUSTED').length, 1);
  assert.equal(outcomes.filter(item => item.reason?.code === 'TRADING_API_TRANSPORT_ERROR').length, 2);
  assert.doesNotMatch(JSON.stringify(client.attempts), /URL|api_key|TEST_ONLY/);
});

test('configuration prevents absent credentials, excessive budgets, invalid limits and malformed attribution', () => {
  for (const options of [{apiKey: ''}, {apiKey: 'key\r\nheader'}, {apiKey, maxRequests: 26}, {apiKey, maxRequests: 0},
    {apiKey, timeoutMs: NaN}, {apiKey, maxResponseBytes: 1000001}, {apiKey, maxResponseBytes: -1},
    {apiKey, agentInfo: {decision_origin: 'Autonomous'}}, {apiKey, agentInfo: {decision_origin: 'autonomous', wallet: account}}]) {
    assert.throws(() => createTradingClient(options));
  }
});

test('attribution uses only allowed stable metadata with printable ASCII encoding', async () => {
  let header;
  const client = createTradingClient({apiKey, agentInfo: {decision_origin: 'autonomous', integration_name: 'Aftercheck', version: 'révision'},
    fetchImpl: async (_, init) => { header = init.headers['x-agent-info']; return new Response(quoteBody, {headers: {'content-type': 'application/json'}}); }});
  await client.quote(quoteRequest());
  assert.match(header, /^[\x20-\x7e]+$/);
  assert.equal(JSON.parse(header).version, 'révision');
});
