/** Constructed bytecode/captures for source-comparison boundaries, never live evidence. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {PUBLIC_SIGNATURE_SOURCE as pin} from './public-signature-source.mjs';
import {loadSignatureCheckerArtifact, verifySignatureCheckerRuntime, verifySignatureCheckerCapture} from './public-signature-proof.mjs';

const artifact = loadSignatureCheckerArtifact();
const observed = () => {
  const bytes = Buffer.from(artifact.evm.deployedBytecode.object, 'hex');
  Buffer.from(pin.libraryAddress.slice(2), 'hex').copy(bytes, 1);
  return bytes;
};
const result = bytes => verifySignatureCheckerRuntime(artifact, '0x' + bytes.toString('hex'));

test('linked library accepts only its explicit address relocation and precise metadata digest exception', () => {
  const actual = observed();
  const matched = result(actual);
  assert.equal(matched.executableBytes, 1688);
  assert.equal(matched.metadata.identical, true);
  assert.equal(matched.prohibitedOpcodes.SELFDESTRUCT, 0);
  assert.equal(matched.prohibitedOpcodes.DELEGATECALL, 0);
  assert.equal(matched.prohibitedOpcodes.SSTORE, 0);
  assert.equal(matched.STATICCALL, 2);
  actual[pin.executableBytes + 10] ^= 0x01;
  assert.equal(result(actual).metadata.identical, false);
});

test('wrong library address, executable mutation, malformed bytes and metadata format fail', () => {
  for (const offset of [1, 21, 100, pin.executableBytes, pin.runtimeBytes - 3]) {
    const actual = observed(); actual[offset] ^= 0x01;
    assert.throws(() => result(actual), `Changed byte ${offset}`);
  }
  assert.throws(() => verifySignatureCheckerRuntime(artifact, '0x' + observed().toString('hex') + 'z'));
  assert.throws(() => verifySignatureCheckerRuntime({...artifact, compiler: '0.6.13'}, '0x' + observed().toString('hex')));
  const changed = structuredClone(artifact); changed.evm.deployedBytecode.object = '00' + changed.evm.deployedBytecode.object.slice(2);
  assert.throws(() => verifySignatureCheckerRuntime(changed, '0x' + observed().toString('hex')));
});

function capture() {
  const block = {number: '0x100', hash: '0x' + '99'.repeat(32)};
  return {chainId: 11155111, evidenceClass: 'SYNTHETIC_TEST', observations: [
    {key: 'chain.identity', method: 'eth_chainId', params: [], result: '0xaa36a7'},
    {key: 'block.observed', method: 'eth_getBlockByNumber', params: ['latest', false], result: {...block}},
    {key: 'block.canonical', method: 'eth_getBlockByNumber', params: [block.number, false], result: {...block}},
    {key: 'tokenSignatureChecker.code', method: 'eth_getCode', params: [pin.libraryAddress, {blockHash: block.hash, requireCanonical: true}], result: '0x' + observed().toString('hex')}
  ]};
}

test('library capture verifies canonical hash-bound identity without inventing public provenance', () => {
  const c = capture(), proof = verifySignatureCheckerCapture(c, artifact);
  assert.equal(proof.status, 'MATCHED_REVIEWED_READ_ONLY_LIBRARY');
  assert.equal(proof.evidenceClass, 'SYNTHETIC_TEST');
  assert.equal(proof.networkRequests, 0);
  delete c.evidenceClass;
  assert.equal(verifySignatureCheckerCapture(c, artifact).evidenceClass, 'UNSPECIFIED');
  for (const change of [
    c => { c.chainId = 1; },
    c => { c.observations[0].result = '0x1'; },
    c => { c.observations[2].result.hash = '0x' + '88'.repeat(32); },
    c => { c.observations[3].params[1] = 'latest'; },
    c => { c.observations[3].params.push({}); },
    c => { c.observations.push(c.observations[3]); }
  ]) {
    const c = capture(); change(c);
    assert.equal(verifySignatureCheckerCapture(c, artifact).status, 'REJECTED');
  }
  c.observations.pop();
  assert.equal(verifySignatureCheckerCapture(c, artifact).status, 'INCOMPLETE');
});
