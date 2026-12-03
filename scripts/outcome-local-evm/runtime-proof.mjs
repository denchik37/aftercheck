import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {AbiCoder, TypedDataEncoder, keccak256, toUtf8Bytes, zeroPadValue, toBeHex} from 'ethers';

const sha256 = value => '0x' + createHash('sha256').update(value).digest('hex');
const word = value => typeof value === 'string' && value.startsWith('0x') ? zeroPadValue(value, 32).toLowerCase() : toBeHex(value, 32).toLowerCase();
const shortString = value => Buffer.from(value, 'utf8').toString('hex').padEnd(62, '0') + Buffer.byteLength(value).toString(16).padStart(2, '0');

export function expectedRouterImmutables(deployment) {
  return {
    _cachedDomainSeparator: TypedDataEncoder.hashDomain({name: 'UniversalRouter', version: '2', chainId: 31337, verifyingContract: deployment.router}),
    _cachedChainId: word(31337), _cachedThis: word(deployment.router),
    _hashedName: keccak256(toUtf8Bytes('UniversalRouter')), _hashedVersion: keccak256(toUtf8Bytes('2')),
    _name: '0x' + shortString('UniversalRouter'), _version: '0x' + shortString('2'),
    SPOKE_POOL: word(0), V3_POSITION_MANAGER: word(0), V4_POSITION_MANAGER: word(0),
    WETH9: word(deployment.tokenOut), PERMIT2: word(deployment.permit2),
    UNISWAP_V2_FACTORY: word(0), UNISWAP_V2_PAIR_INIT_CODE_HASH: word(0),
    UNISWAP_V3_FACTORY: word(deployment.factory), UNISWAP_V3_POOL_INIT_CODE_HASH: '0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54',
    poolManager: word(0)
  };
}
export function expectedPermitImmutables(permit2) {
  const domain = keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32','bytes32','uint256','address'], [keccak256(toUtf8Bytes('EIP712Domain(string name,uint256 chainId,address verifyingContract)')), keccak256(toUtf8Bytes('Permit2')), 31337, permit2]));
  return {_CACHED_DOMAIN_SEPARATOR: domain, _CACHED_CHAIN_ID: word(31337)};
}

/** Prove observed runtime equals compiler output at every non-immutable byte,
 * and each compiler-declared immutable equals its independently supplied value. */
export function verifyCompiledRuntime(label, artifact, observed, expectedValues = {}) {
  const compiledHex = artifact.evm?.deployedBytecode?.object ?? artifact.deployedBytecode.slice(2);
  const expected = Buffer.from(compiledHex, 'hex');
  const actual = Buffer.from(observed.slice(2), 'hex');
  assert.equal(actual.length, expected.length, `${label} runtime length`);
  const variables = [];
  for (const [id, positions] of Object.entries(artifact.evm?.deployedBytecode?.immutableReferences ?? {})) {
    const name = artifact.immutableVariables[id]?.name;
    assert(name && Object.hasOwn(expectedValues, name), `${label}: explicitly qualified immutable ${name ?? id}`);
    for (const position of positions) {
      assert.equal(position.length, 32);
      assert.equal('0x' + actual.subarray(position.start, position.start + position.length).toString('hex'), expectedValues[name].toLowerCase(), `${label}.${name} immutable value`);
      expected.fill(0, position.start, position.start + position.length);
      actual.fill(0, position.start, position.start + position.length);
    }
    variables.push({name, expected: expectedValues[name], positions});
  }
  assert.deepEqual(actual, expected, `${label} observed code must equal compiled code outside immutable slots`);
  return {label, comparison: 'COMPILER_IMMUTABLE_RELOCATIONS_AND_EXACT_REMAINDER', runtimeSha256: sha256(Buffer.from(observed.slice(2), 'hex')), compiledRuntimeSha256: sha256(Buffer.from(compiledHex, 'hex')), maskedRuntimeSha256: sha256(actual), variables};
}

/** The published V3 artifact omits compiler immutableReferences. Decode EVM
 * opcodes to admit only all-zero PUSH32 relocations, check each substituted word
 * against independently known pool immutables, and compare every other byte.
 * This is explicitly separate from compiler-reference-slot verification above. */
export function verifyPublishedPoolRuntime(artifact, observed, deployment) {
  const expected = Buffer.from(artifact.deployedBytecode.slice(2), 'hex');
  const actual = Buffer.from(observed.slice(2), 'hex');
  assert.equal(actual.length, expected.length, 'Pool runtime length');
  const spacing = 60n;
  const minTick = -887272n / spacing * spacing, maxTick = 887272n / spacing * spacing;
  const maximumLiquidityPerTick = ((1n << 128n) - 1n) / ((maxTick - minTick) / spacing + 1n);
  const allowed = new Set([0n, 3000n, spacing, maximumLiquidityPerTick, BigInt(deployment.factory), BigInt(deployment.tokenIn), BigInt(deployment.tokenOut), BigInt(deployment.pool)].map(word));
  const substitutions = [];
  for (let offset = 0; offset < expected.length; offset++) {
    const opcode = expected[offset];
    if (opcode < 0x60 || opcode > 0x7f) continue;
    const pushBytes = opcode - 0x5f;
    if (pushBytes === 32 && expected.subarray(offset + 1, offset + 33).every(byte => byte === 0)) {
      const value = '0x' + actual.subarray(offset + 1, offset + 33).toString('hex');
      assert(allowed.has(value), `Pool immutable PUSH32 word at ${offset + 1} must equal a known deployment value`);
      substitutions.push({start: offset + 1, length: 32, value});
      actual.fill(0, offset + 1, offset + 33);
    }
    offset += pushBytes;
  }
  assert.deepEqual(actual, expected, 'Pool bytecode remainder equals published official artifact');
  assert(substitutions.length > 0, 'Published pool artifact must contain immutable relocations');
  return {label: 'Official Uniswap V3 pool artifact', comparison: 'PUBLISHED_ARTIFACT_ZERO_PUSH32_RELOCATIONS_AND_EXACT_REMAINDER', runtimeSha256: sha256(Buffer.from(observed.slice(2), 'hex')), artifactRuntimeSha256: sha256(Buffer.from(artifact.deployedBytecode.slice(2), 'hex')), maskedRuntimeSha256: sha256(actual), substitutions, maximumLiquidityPerTick: maximumLiquidityPerTick.toString(), limitation: 'The npm artifact omits compiler immutable references; this comparison uses decoded all-zero PUSH32 sites and the known pool immutable value set, alongside independently read pool metadata.'};
}

export function verifyPublishedFactoryRuntime(artifact, observed, address) {
  const expected = Buffer.from(artifact.deployedBytecode.slice(2), 'hex');
  const actual = Buffer.from(observed.slice(2), 'hex');
  assert.equal(actual.length, expected.length, 'Factory runtime length');
  const allowed = new Set([word(0), word(address)]);
  const substitutions = [];
  for (let offset = 0; offset < expected.length; offset++) {
    const opcode = expected[offset];
    if (opcode < 0x60 || opcode > 0x7f) continue;
    const pushBytes = opcode - 0x5f;
    if (pushBytes === 32 && expected.subarray(offset + 1, offset + 33).every(byte => byte === 0)) {
      const value = '0x' + actual.subarray(offset + 1, offset + 33).toString('hex');
      assert(allowed.has(value), 'Factory only substitutes its original NoDelegateCall address');
      if (value !== word(0)) substitutions.push({start: offset + 1, length: 32, value});
      actual.fill(0, offset + 1, offset + 33);
    }
    offset += pushBytes;
  }
  assert.deepEqual(actual, expected, 'Factory bytecode remainder equals published official artifact');
  assert.equal(substitutions.length, 1, 'Single NoDelegateCall original-address substitution');
  return {label: 'Official Uniswap V3 factory artifact', comparison: 'PUBLISHED_ARTIFACT_ZERO_PUSH32_RELOCATIONS_AND_EXACT_REMAINDER', runtimeSha256: sha256(Buffer.from(observed.slice(2), 'hex')), artifactRuntimeSha256: sha256(Buffer.from(artifact.deployedBytecode.slice(2), 'hex')), maskedRuntimeSha256: sha256(actual), substitutions, limitation: 'Published npm artifact omits compiler immutableReferences; only its independently known NoDelegateCall original-address word is substituted.'};
}
