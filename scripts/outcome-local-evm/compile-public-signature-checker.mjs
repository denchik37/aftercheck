/** Offline compiler reproduction, isolated from the verification runtime. */
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, resolve, basename} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import solc from 'solc-0.6.12';
import {PUBLIC_SIGNATURE_SOURCE as pin} from './public-signature-source.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const sha256 = value => '0x' + createHash('sha256').update(value).digest('hex');

export function compilePublicSignatureChecker(inputBytes = readFileSync(resolve(root, pin.file))) {
  assert.equal(sha256(inputBytes), pin.standardInputSha256, 'Reviewed public source input');
  assert.equal(solc.version(), pin.compiler, 'Reviewed Solidity compiler');
  const input = JSON.parse(inputBytes.toString('utf8')), settings = input.settings;
  // Independent existing source manifest pins every source content. Only the
  // original author's absolute build-directory prefix was removed from names.
  const manifest = JSON.parse(readFileSync(resolve(root, '../../docs/evidence/sepolia-token-semantics.json'), 'utf8'));
  const reference = manifest.sources.find(source => source.name === 'usdcImplementation');
  assert.equal('0x' + reference.responseSha256, pin.implementationResponseSha256);
  const sourceHashes = {}, sourceLicenses = {};
  assert.equal(Object.keys(input.sources).length, reference.sourceFiles.length);
  for (const [name, source] of Object.entries(input.sources)) {
    assert(!name.startsWith('/') && !name.includes('..'), 'Public relative source-unit name');
    const recorded = reference.sourceFiles.find(source => source.name === basename(name));
    sourceHashes[name] = sha256(source.content);
    assert.equal(sourceHashes[name], '0x' + recorded?.sha256, 'Authenticated implementation source content');
    sourceLicenses[name] = /SPDX-License-Identifier:\s*([^\r\n]+)/.exec(source.content)?.[1]?.trim();
    assert(['Apache-2.0', 'MIT'].includes(sourceLicenses[name]), 'Original source license retained');
  }
  input.settings = {...settings, outputSelection: {'*': {'': ['ast'], '*': ['evm.deployedBytecode.object', 'evm.deployedBytecode.linkReferences']}}};
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  assert.equal((output.errors ?? []).filter(e => e.severity === 'error').length, 0, 'SignatureChecker compilation');
  const artifact = output.contracts?.[pin.compilationUnit]?.[pin.contract];
  assert(artifact?.evm?.deployedBytecode?.object, 'Compiled library runtime');
  assert.equal(sha256(Buffer.from(artifact.evm.deployedBytecode.object, 'hex')), pin.compiledRuntimeSha256);
  assert.deepEqual(artifact.evm.deployedBytecode.linkReferences, {}, 'Library has no further linked dependency');
  return {label: 'Circle USDC linked SignatureChecker', compiler: solc.version(), settings,
    inputSha256: sha256(JSON.stringify(input)), sourceStandardInputSha256: pin.standardInputSha256,
    source: pin, sourceHashes, sourceLicenses, ...artifact};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    assert.equal(process.argv.length, 2);
    const artifact = compilePublicSignatureChecker();
    mkdirSync(resolve(root, 'output/compiled'), {recursive: true});
    writeFileSync(resolve(root, 'output/compiled/public-signature-checker.json'), JSON.stringify(artifact, null, 2) + '\n');
    console.log('Reproduced linked SignatureChecker from authenticated source; zero network requests.');
  } catch { console.error('PUBLIC_SIGNATURE_SOURCE_OR_COMPILER_MISMATCH'); process.exitCode = 2; }
}
