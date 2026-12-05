import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeOutcomeRouter, encodeOutcomeRouter, OUTCOME_EXECUTE_SELECTOR,
  OUTCOME_ROUTER_VERSION, OUTCOME_PROFILE, SEPOLIA_OUTCOME_ROUTER, OUTCOME_MAX_INPUT
} from '../src/outcome-router.ts';

const sender = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const recipient = '0xcccccccccccccccccccccccccccccccccccccccc';
const tokenIn = '0x1111111111111111111111111111111111111111';
const tokenOut = '0x2222222222222222222222222222222222222222';
const a = value => '0x' + BigInt(value).toString(16).padStart(40, '0');
const word = value => BigInt(value).toString(16).padStart(64, '0');
const options = overrides => ({tokenIn, tokenOut, recipient, fee: 3000, amountInRaw: '500',
  amountOutMinimumRaw: '350', deadline: '2000000000', ...overrides});
// Independently laid-out ABI fixture: fixed head/tail offsets calculated from the
// official six-field tuple. This is intentionally not produced by the encoder.
const goldenWords = [
  '0000000000000000000000000000000000000000000000000000000000000060',
  '00000000000000000000000000000000000000000000000000000000000000a0',
  '0000000000000000000000000000000000000000000000000000000077359400',
  '0000000000000000000000000000000000000000000000000000000000000001',
  '0000000000000000000000000000000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000000000001',
  '0000000000000000000000000000000000000000000000000000000000000020',
  '0000000000000000000000000000000000000000000000000000000000000140',
  '000000000000000000000000cccccccccccccccccccccccccccccccccccccccc',
  '00000000000000000000000000000000000000000000000000000000000001f4',
  '000000000000000000000000000000000000000000000000000000000000015e',
  '00000000000000000000000000000000000000000000000000000000000000c0',
  '0000000000000000000000000000000000000000000000000000000000000001',
  '0000000000000000000000000000000000000000000000000000000000000120',
  '000000000000000000000000000000000000000000000000000000000000002b',
  '1111111111111111111111111111111111111111000bb8222222222222222222',
  '2222222222222222222222000000000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000000000000'
];
const golden = '0x3593564c' + goldenWords.join('');
function replaceWord(index, value, data = golden) {
  return data.slice(0, 10 + index * 64) + (typeof value === 'string' && value.length === 64 ? value : word(value)) + data.slice(10 + (index + 1) * 64);
}
function reject(data, source = sender, pattern) {
  const result = decodeOutcomeRouter(data, source);
  assert.equal(result.supported, false);
  assert.equal(result.action, null);
  assert.equal(typeof result.reason, 'string');
  if (pattern) assert.match(result.reason, pattern);
}

test('Outcome router pins the distinct UR 2.1.2 profile and deadline execute selector', () => {
  assert.equal(OUTCOME_ROUTER_VERSION, '2.1.2');
  assert.equal(OUTCOME_PROFILE, 'uniswap-universal-router-2.1.2-v3-single-exact-in');
  assert.equal(SEPOLIA_OUTCOME_ROUTER, '0x7e4f6c5e954da5c61b3423d81e2277431ac043f3');
  assert.equal(OUTCOME_EXECUTE_SELECTOR, '0x3593564c');
});

test('Independent one-command ABI fixture decodes exact intended quantities and identities', () => {
  assert.equal((golden.length - 2) / 2, 580);
  const result = decodeOutcomeRouter(golden, sender);
  assert.deepEqual(result, {supported: true, reason: null, action: {tokenIn, tokenOut, recipient,
    recipientEncoded: recipient, payer: sender, amountInRaw: '500', amountOutMinimumRaw: '350',
    fee: 3000, deadline: '2000000000', minHopPriceX36: null}});
  assert.equal(encodeOutcomeRouter(options()), golden);
});

test('Uppercase hex identities normalize while retaining exact numeric data', () => {
  const result = decodeOutcomeRouter('0x' + golden.slice(2).toUpperCase(), '0x' + sender.slice(2).toUpperCase());
  assert.equal(result.supported, true);
  assert.equal(result.action.recipient, recipient);
  assert.equal(result.action.payer, sender);
});

test('Address(1) maps to the original direct sender and remains visible as encoded data', () => {
  const data = replaceWord(8, 1n);
  const result = decodeOutcomeRouter(data, sender);
  assert.equal(result.supported, true);
  assert.equal(result.action.recipient, sender);
  assert.equal(result.action.recipientEncoded, a(1n));
  assert.equal(result.action.payer, sender);
});

test('A literal sender recipient is allowed without falsely marking a dynamic alias', () => {
  const result = decodeOutcomeRouter(replaceWord(8, BigInt(sender)), sender);
  assert.equal(result.supported, true);
  assert.equal(result.action.recipientEncoded, sender);
  assert.equal(result.action.recipient, sender);
});

test('The sixth field is retained exactly instead of silently decoded as the old ABI', () => {
  // 0.7 output/input in 1e36 precision, computed independently from 350 / 500.
  const minimumPrice = '700000000000000000000000000000000000';
  let data = replaceWord(7, 352n);
  data = replaceWord(17, 1n, data) + word(minimumPrice);
  const result = decodeOutcomeRouter(data, sender);
  assert.equal(result.supported, true);
  assert.equal(result.action.minHopPriceX36, minimumPrice);
  assert.equal(result.action.amountInRaw, '500');
  assert.equal(result.action.amountOutMinimumRaw, '350');
  assert.equal(encodeOutcomeRouter(options({minHopPriceX36: minimumPrice})), data);
});

test('An empty price array and an explicit zero price retain distinct semantics', () => {
  const empty = decodeOutcomeRouter(golden, sender);
  const zero = decodeOutcomeRouter(encodeOutcomeRouter(options({minHopPriceX36: '0'})), sender);
  assert.equal(empty.action.minHopPriceX36, null);
  assert.equal(zero.action.minHopPriceX36, '0');
});

test('Large uint amounts and hop price floors retain all digits above 2^53', () => {
  const data = encodeOutcomeRouter(options({amountInRaw: '90071992547409935', amountOutMinimumRaw: '90071992547409934',
    minHopPriceX36: ((1n << 256n) - 1n).toString()}));
  const result = decodeOutcomeRouter(data, sender);
  assert.equal(result.supported, true);
  assert.equal(result.action.amountInRaw, '90071992547409935');
  assert.equal(result.action.amountOutMinimumRaw, '90071992547409934');
  assert.equal(result.action.minHopPriceX36, ((1n << 256n) - 1n).toString());
});

test('Permit2 payment accepts uint160 maximum and rejects overflow or router-balance sentinel', () => {
  const maximum = decodeOutcomeRouter(replaceWord(9, (1n << 160n) - 1n), sender);
  assert.equal(maximum.supported, true);
  assert.equal(maximum.action.amountInRaw, ((1n << 160n) - 1n).toString());
  assert.equal(OUTCOME_MAX_INPUT, (1n << 160n) - 1n);
  for (const bad of [0n, 1n << 160n, 1n << 255n, (1n << 256n) - 1n]) reject(replaceWord(9, bad));
});

test('Only the deadline-bearing execute overload is accepted', () => {
  for (const selector of ['0x24856bc3', '0x04e45aaf', '0x00000000', '0xac9650d8']) reject(selector + golden.slice(10), sender, /deadline-bearing/);
  reject(replaceWord(2, 0n));
  const past = decodeOutcomeRouter(replaceWord(2, 1n), sender);
  assert.equal(past.supported, true); // captured-time policy evaluation owns expiry, not a pure decoder clock
  assert.equal(past.action.deadline, '1');
});

test('Unknown commands, reserved bits and allow-revert flags cannot pass', () => {
  for (const command of ['01', '02', '08', '10', '21', '40', '80', 'ff']) {
    reject(replaceWord(4, command + '0'.repeat(62)), sender, /0x00/);
  }
});

test('Additional commands and missing or surplus inputs are rejected', () => {
  for (const count of [0n, 2n, 3n, (1n << 256n) - 1n]) {
    reject(replaceWord(3, count));
    reject(replaceWord(5, count));
  }
});

test('Router payment and noncanonical boolean values are rejected', () => {
  for (const payer of [0n, 2n, 255n, (1n << 256n) - 1n]) reject(replaceWord(12, payer), sender, /payerIsUser/);
});

test('Dynamic pointer aliases, reordered tails and out-of-bounds offsets are rejected', () => {
  for (const [index, canonical] of [[0, 96n], [1, 160n], [6, 32n], [11, 192n], [13, 288n]]) {
    for (const offset of [0n, canonical - 1n, canonical + 32n, (1n << 256n) - 1n]) reject(replaceWord(index, offset));
  }
});

test('ABI address, bytes and path padding must be zero', () => {
  reject(replaceWord(8, '1' + goldenWords[8].slice(1)), sender, /padding/);
  reject(replaceWord(4, '0'.repeat(63) + '1'));
  reject(replaceWord(16, goldenWords[16].slice(0, 63) + '1'), sender, /padding/);
});

test('Only a 43-byte one-pool path is supported', () => {
  for (const length of [0n, 20n, 42n, 44n, 66n, 89n, (1n << 256n) - 1n]) reject(replaceWord(14, length), sender, /one exact V3 pool/);
});

test('Old five-field V3 ABI and forged payload lengths are not silently accepted', () => {
  for (const length of [0n, 288n, 319n, 321n, 351n, 353n, (1n << 256n) - 1n]) reject(replaceWord(7, length));
  // Legacy path offset is 0xa0; its data occupies the new sixth field.
  reject(replaceWord(11, 160n));
});

test('Array cardinality, declared byte lengths and trailing bytes are checked together', () => {
  reject(replaceWord(17, 1n)); // length one with no value
  reject(replaceWord(7, 352n));
  reject(golden + word(0n)); // extra word cannot hide behind an empty array
  reject(replaceWord(17, 2n) + word(1n));
  reject(replaceWord(17, (1n << 256n) - 1n));
  reject(golden + '00');
  reject(golden.slice(0, -2));
});

test('Zero, router, reserved and token recipient aliases are excluded', () => {
  for (const who of [0n, 2n, BigInt(SEPOLIA_OUTCOME_ROUTER), BigInt(tokenIn), BigInt(tokenOut),
    BigInt('0x000000000022d473030f116ddee9f6b43ac78ba3')]) reject(replaceWord(8, who));
});

test('Sender must be an unaliased address; deployed-code checks belong to retained evidence', () => {
  for (const who of [a(0n), a(1n), a(2n), tokenIn, tokenOut, SEPOLIA_OUTCOME_ROUTER, '0x123', null, 2]) reject(golden, who);
});

test('Path tokens must be distinct and cannot alias sender, recipient or reserved contracts', () => {
  for (const override of [{tokenOut: tokenIn}, {tokenIn: a(0n)}, {tokenIn: a(1n)}, {tokenOut: a(2n)},
    {tokenIn: recipient}, {tokenOut: SEPOLIA_OUTCOME_ROUTER}]) assert.throws(() => encodeOutcomeRouter(options(override)));
  reject(encodeOutcomeRouter(options({tokenIn: sender})), sender, /sender alias/);
});

test('The narrow decoder admits only explicitly reviewed standard fee tiers', () => {
  for (const fee of [100, 500, 3000, 10000]) {
    const result = decodeOutcomeRouter(encodeOutcomeRouter(options({fee})), sender);
    assert.equal(result.supported, true);
    assert.equal(result.action.fee, fee);
  }
  for (const fee of [0, 1, 2999, 1000000, 16777215, -1, 3000.5, '3000']) assert.throws(() => encodeOutcomeRouter(options({fee})));
  reject(replaceWord(15, goldenWords[15].slice(0, 40) + '000000' + goldenWords[15].slice(46)));
});

test('Encoder rejects malformed, negative, overflowing and noncanonical financial amounts', () => {
  for (const key of ['amountInRaw', 'amountOutMinimumRaw', 'deadline', 'minHopPriceX36']) {
    for (const value of ['-1', '01', '1e3', '1.0', ' 1', (1n << 256n).toString(), 1, 1n]) {
      assert.throws(() => encodeOutcomeRouter(options({[key]: value})));
    }
  }
});

test('Malformed and oversized calldata fail safely without attacker text in errors', () => {
  for (const data of ['', '0x', null, {}, 1, '0x' + 'ff'.repeat(131073), golden.replace('0x', '0X'), golden.slice(0, -1) + 'g']) {
    reject(data);
  }
  const attack = '<script>alert(1)</script>';
  assert.ok(!decodeOutcomeRouter(attack, sender).reason.includes(attack));
});

const metadataId = '01a23daf28f58000a0fb8e54e5230100';
const metadata = '756e69780000' + metadataId;
const publicOptions = {allowApiMetadata: true};

test('public metadata opt-in admits only the canonical command prefix plus exact outer quote-ID trailer', () => {
  for (const data of [golden, encodeOutcomeRouter(options({minHopPriceX36: '700000000000000000000000000000000000'}))]) {
    const complete = data + metadata, retained = complete;
    const expected = decodeOutcomeRouter(data, sender);
    const decoded = decodeOutcomeRouter(complete, sender, publicOptions);
    assert.equal(decoded.supported, true);
    assert.deepEqual(decoded.action, expected.action);
    assert.deepEqual(decoded.apiMetadata, {format: 'UNISWAP_QUOTE_ID_V1',
      quoteId: '01a23daf-28f5-8000-a0fb-8e54e5230100', suffix: '0x' + metadata});
    assert.equal(complete, retained, 'Caller retains full prepared bytes');
    assert.equal(decodeOutcomeRouter(complete, sender).supported, false, 'Legacy decoder never opts in implicitly');
    assert.equal(decodeOutcomeRouter(complete, sender, {allowApiMetadata: false}).supported, false);
    assert.equal(decodeOutcomeRouter(complete, sender, {allowApiMetadata: 'true'}).supported, false);
    assert.deepEqual(decodeOutcomeRouter(data, sender, publicOptions), expected, 'No optional metadata field invented on canonical input');
    assert.deepEqual(decodeOutcomeRouter('0x' + complete.slice(2).toUpperCase(), sender, publicOptions), decoded);
  }
});

test('wrong, shortened, extended and duplicated metadata tags or quote IDs cannot qualify', () => {
  const invalid = [
    golden + metadata.slice(2), golden + metadata + '00', golden + metadata + metadata,
    golden + '00'.repeat(22), golden + '756e69780001' + metadataId,
    golden + '756e69780000' + metadataId.slice(2),
    golden + '756e69780000' + metadataId + '00',
    golden + metadata.slice(0, -1) + 'g', golden + metadata.slice(0, -1),
    golden + metadata.slice(0, -2) + '0000', golden + word(0n) + metadata
  ];
  for (const data of invalid) {
    const result = decodeOutcomeRouter(data, sender, publicOptions);
    assert.equal(result.supported, false);
    assert.equal(result.action, null);
    assert.equal(Object.hasOwn(result, 'apiMetadata'), false);
  }
});

test('metadata opt-in never relaxes command flags, offsets, lengths, payment or padding', () => {
  const malformed = [
    replaceWord(0, 128n), replaceWord(1, 0n), replaceWord(3, 2n), replaceWord(5, 2n),
    replaceWord(4, '04' + '0'.repeat(62)), replaceWord(4, '80' + '0'.repeat(62)),
    replaceWord(7, 342n), replaceWord(12, 0n), replaceWord(11, 160n), replaceWord(13, 320n),
    replaceWord(14, 65n), replaceWord(17, 1n), replaceWord(16, goldenWords[16].slice(0, -1) + '1')
  ];
  for (const data of malformed) assert.equal(decodeOutcomeRouter(data + metadata, sender, publicOptions).supported, false);
  const withOnePrice = encodeOutcomeRouter(options({minHopPriceX36: '1'}));
  assert.equal(decodeOutcomeRouter(replaceWord(17, 0n, withOnePrice) + metadata, sender, publicOptions).supported, false);
  // Metadata-looking bytes cannot be included in the declared input length.
  assert.equal(decodeOutcomeRouter(replaceWord(7, 342n) + metadata, sender, publicOptions).supported, false);
});
