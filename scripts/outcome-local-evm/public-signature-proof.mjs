/** Offline linked-library qualification. No provider, wallet or network access. */
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {parseJson} from '../../src/json.ts';
import {PUBLIC_SIGNATURE_SOURCE as pin} from './public-signature-source.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const sha256 = value => '0x' + createHash('sha256').update(value).digest('hex');
const forbidden = new Map([[0x55, 'SSTORE'], [0xff, 'SELFDESTRUCT'], [0xf4, 'DELEGATECALL'],
  [0xf1, 'CALL'], [0xf2, 'CALLCODE'], [0xf0, 'CREATE'], [0xf5, 'CREATE2']]);

/** Solidity's exact 53-byte IPFS/solc trailer is checked structurally; only its
 * 32-byte IPFS digest may differ. No arbitrary suffix stripping is permitted. */
function metadata(code) {
  assert.equal(code.length, pin.runtimeBytes, 'Reviewed library byte length');
  const trailer = code.subarray(pin.executableBytes);
  assert.equal(trailer.subarray(0, 10).toString('hex'), 'a2646970667358221220', 'Exact IPFS CBOR layout');
  assert.equal(trailer.subarray(42).toString('hex'), '64736f6c634300060c0033', 'Exact compiler CBOR layout');
  return trailer.subarray(10, 42);
}

export function verifySignatureCheckerRuntime(artifact, observed) {
  assert.equal(artifact.sourceStandardInputSha256, pin.standardInputSha256, 'Pinned source build');
  assert.equal(artifact.compiler, pin.compiler, 'Pinned compiler');
  assert.equal(artifact.settings?.optimizer?.enabled, true);
  assert.equal(artifact.settings.optimizer.runs, 10_000_000);
  assert.equal(artifact.settings.evmVersion, 'istanbul');
  assert(artifact.evm.deployedBytecode.linkReferences && !Array.isArray(artifact.evm.deployedBytecode.linkReferences)
    && Object.keys(artifact.evm.deployedBytecode.linkReferences).length === 0, 'No additional linked library');
  const compiled = Buffer.from(artifact.evm.deployedBytecode.object, 'hex');
  assert.equal(sha256(compiled), pin.compiledRuntimeSha256, 'Pinned independently reproduced code');
  assert(typeof observed === 'string' && /^0x(?:[0-9a-fA-F]{2})+$/.test(observed), 'Complete runtime bytes');
  const actual = Buffer.from(observed.slice(2), 'hex'), runtimeSha256 = sha256(actual);
  const compiledMetadata = metadata(compiled), actualMetadata = metadata(actual);
  assert.equal(compiled[0], 0x73, 'Solidity library PUSH20 address guard');
  assert.equal(compiled.subarray(1, 21).toString('hex'), '00'.repeat(20));
  assert.equal(actual.subarray(1, 21).toString('hex'), pin.libraryAddress.slice(2), 'Fixed deployed library address');
  actual.fill(0, 1, 21);
  assert.deepEqual(actual.subarray(0, pin.executableBytes), compiled.subarray(0, pin.executableBytes), 'Exact executable with declared address relocation');
  assert.equal(sha256(actual.subarray(0, pin.executableBytes)), pin.compiledExecutableSha256);
  // This supplementary inspection follows PUSH lengths. The primary argument
  // remains the complete source/program match, including its control flow.
  const counts = {};
  for (let offset = 0; offset < pin.executableBytes; offset++) {
    const opcode = compiled[offset];
    assert(!forbidden.has(opcode), 'Linked program contains no state-changing/delegating operation');
    if (opcode === 0xfa) counts.STATICCALL = (counts.STATICCALL ?? 0) + 1;
    if (opcode >= 0x60 && opcode <= 0x7f) offset += opcode - 0x5f;
  }
  assert.equal(counts.STATICCALL, 2);
  return {comparison: 'EXACT_EXECUTABLE_AND_DECLARED_LIBRARY_ADDRESS_WITH_METADATA_DIGEST_EXCEPTION',
    libraryAddress: pin.libraryAddress, runtimeSha256, runtimeBytes: pin.runtimeBytes,
    executableBytes: pin.executableBytes, compiledRuntimeSha256: pin.compiledRuntimeSha256,
    maskedExecutableSha256: pin.compiledExecutableSha256,
    libraryAddressRelocation: {start: 1, length: 20, expected: pin.libraryAddress},
    metadata: {bytes: 53, ipfsDigestStart: pin.executableBytes + 10, ipfsDigestLength: 32,
      identical: actualMetadata.equals(compiledMetadata), observedIpfsDigest: '0x' + actualMetadata.toString('hex'),
      compiledIpfsDigest: '0x' + compiledMetadata.toString('hex'), compiler: '0.6.12'},
    prohibitedOpcodes: Object.fromEntries([...forbidden.values()].map(name => [name, 0])), STATICCALL: 2,
    sourceStandardInputSha256: pin.standardInputSha256,
    sourceReview: 'Read-only signer inspection and ECDSA recovery; signer callback is STATICCALL, no state writes, arbitrary storage, delegation, creation or destruction.'};
}

export function verifySignatureCheckerCapture(capture, artifact, key = 'tokenSignatureChecker.code') {
  const result = {schemaVersion: 'aftercheck.public-signature-library-proof.v1', status: 'INCOMPLETE', chainId: 11155111,
    evidenceClass: ['PUBLIC_RPC_OBSERVATION', 'RETAINED_PUBLIC_RPC_OBSERVATION', 'SYNTHETIC_TEST'].includes(capture?.evidenceClass) ? capture.evidenceClass : 'UNSPECIFIED',
    block: null, proof: null, networkRequests: 0,
    limitations: ['Provider observations are not consensus or storage proofs.',
      'Original source contents are authenticated; removing an upstream absolute build path changes the metadata digest only.',
      'Proxy continuity additionally requires parent and containing implementation/code pins plus complete block-scoped upgrade observations.']};
  try {
    assert.equal(capture.chainId, 11155111);
    assert(Array.isArray(capture.observations) && capture.observations.length <= 150);
    const rows = new Map();
    for (const row of capture.observations) { assert(!rows.has(row.key)); rows.set(row.key, row); }
    const chain = rows.get('chain.identity'); assert.equal(chain?.method, 'eth_chainId'); assert.deepEqual(chain.params, []); assert(!Object.hasOwn(chain, 'error')); assert.equal(chain.result, '0xaa36a7');
    const b = rows.get('block.observed'); assert.equal(b?.method, 'eth_getBlockByNumber'); assert.equal(b.params?.length, 2); assert.equal(b.params[1], false);
    assert(/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(b.result?.number)); assert(/^0x[0-9a-f]{64}$/.test(b.result?.hash));
    assert(b.params[0] === 'latest' || b.params[0] === b.result.number);
    assert(!Object.hasOwn(b, 'error'));
    result.block = {number: b.result.number, hash: b.result.hash};
    const c = rows.get('block.canonical'); assert.equal(c?.method, 'eth_getBlockByNumber'); assert.deepEqual(c.params, [result.block.number, false]);
    assert(!Object.hasOwn(c, 'error'));
    assert.equal(c.result?.number, result.block.number); assert.equal(c.result?.hash, result.block.hash);
    const row = rows.get(key);
    if (!row || row.error !== undefined || !Object.hasOwn(row, 'result')) return result;
    assert.equal(row.method, 'eth_getCode');
    assert(Array.isArray(row.params) && row.params.length === 2);
    assert.equal(row.params[0], pin.libraryAddress);
    const context = row.params[1];
    assert(context && typeof context === 'object' && !Array.isArray(context));
    assert.deepEqual(Object.keys(context).sort(), ['blockHash', 'requireCanonical']);
    assert.equal(context.blockHash, result.block.hash); assert.equal(context.requireCanonical, true);
    result.proof = verifySignatureCheckerRuntime(artifact, row.result);
    result.status = 'MATCHED_REVIEWED_READ_ONLY_LIBRARY';
  } catch { result.status = 'REJECTED'; result.errorCode = 'LINKED_LIBRARY_SOURCE_OR_OBSERVATION_CONFLICT'; }
  return result;
}

export function loadSignatureCheckerArtifact() {
  return parseJson(readFileSync(resolve(root, 'output/compiled/public-signature-checker.json'), 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, output, mode, extra] = process.argv.slice(2);
  if (!input || !output || extra || mode !== undefined && mode !== '--public-qualification-capture') {
    console.error('Usage: node scripts/outcome-local-evm/public-signature-proof.mjs CAPTURE.json PROOF.json [--public-qualification-capture]'); process.exitCode = 64;
  }
  else try {
    const bytes = readFileSync(resolve(input)); assert(bytes.byteLength <= 4_000_000);
    const raw = parseJson(bytes.toString('utf8'));
    if (mode) assert.equal(raw.schemaVersion, 'aftercheck.public-qualification-observations.v1');
    const result = verifySignatureCheckerCapture(mode ? {...raw, evidenceClass: 'PUBLIC_RPC_OBSERVATION'} : raw, loadSignatureCheckerArtifact());
    result.captureSha256 = sha256(bytes);
    if (mode) result.evidenceClassAssertion = 'EXPLICIT_OPERATOR_CLASSIFICATION_WITH_UNCHANGED_RAW_CAPTURE';
    writeFileSync(resolve(output), JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
    console.log(`${result.status}: linked library comparison; zero network requests.`);
    process.exitCode = result.status === 'MATCHED_REVIEWED_READ_ONLY_LIBRARY' ? 0 : result.status === 'INCOMPLETE' ? 3 : 2;
  } catch { console.error('LINKED_LIBRARY_PROOF_INPUT_OR_BUILD_ERROR'); process.exitCode = 2; }
}
