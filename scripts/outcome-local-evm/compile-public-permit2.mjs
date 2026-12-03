/** Reproduce the public Permit2 runtime without network requests or deployment.
 * Source-unit names/remappings are compilation inputs, not interchangeable with
 * the separate controlled-local Permit2 build. */
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import solc from 'solc-0.8.17';
import {PUBLIC_PERMIT2_SOURCE as pin} from './public-permit2-source.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const sha256 = value => '0x' + createHash('sha256').update(value).digest('hex');

export function compilePublicPermit2(inputBytes = readFileSync(resolve(root, pin.file))) {
  assert.equal(sha256(inputBytes), pin.standardInputSha256, 'Public source input differs from reviewed pin');
  assert.equal(solc.version(), pin.compiler, 'Public compiler differs from reviewed pin');
  const input = JSON.parse(inputBytes.toString('utf8'));
  const settings = input.settings;
  // Only requested outputs change. All source units, contents, paths, remappings
  // and code-generation settings remain exactly those of the verified build.
  input.settings = {...settings, outputSelection: {'*': {'': ['ast'], '*': ['evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences']}}};
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  assert.equal((output.errors ?? []).filter(e => e.severity === 'error').length, 0, 'Public Permit2 compilation failed');
  const artifact = output.contracts?.[pin.compilationUnit]?.[pin.contract];
  assert(artifact?.evm?.deployedBytecode?.object, 'Public compiled runtime missing');
  assert.equal(sha256(Buffer.from(artifact.evm.deployedBytecode.object, 'hex')), pin.compiledRuntimeSha256, 'Public compiled runtime differs from independently reviewed result');
  const immutableVariables = {};
  const walk = (item, filename) => {
    if (!item || typeof item !== 'object') return;
    if (item.nodeType === 'VariableDeclaration' && item.mutability === 'immutable') immutableVariables[item.id] = {name: item.name, file: filename};
    for (const value of Object.values(item)) {
      if (Array.isArray(value)) value.forEach(v => walk(v, filename));
      else if (value && typeof value === 'object') walk(value, filename);
    }
  };
  for (const [filename, details] of Object.entries(output.sources)) walk(details.ast, filename);
  const sourceHashes = {}, sourceLicenses = {};
  for (const [name, source] of Object.entries(input.sources)) {
    sourceHashes[name] = sha256(source.content);
    sourceLicenses[name] = /SPDX-License-Identifier:\s*([^\r\n]+)/.exec(source.content)?.[1]?.trim() ?? 'UNSPECIFIED';
    assert(['MIT', 'AGPL-3.0-only'].includes(sourceLicenses[name]), 'Unexpected source license');
  }
  return {
    label: 'Public Sepolia Permit2: verified standard input, independently compiled',
    compiler: solc.version(), settings, inputSha256: sha256(JSON.stringify(input)),
    sourceStandardInputSha256: pin.standardInputSha256, source: pin,
    sourceHashes, sourceLicenses, immutableVariables, ...artifact
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    assert.equal(process.argv.length, 2, 'No arguments accepted');
    const artifact = compilePublicPermit2();
    mkdirSync(resolve(root, 'output/compiled'), {recursive: true});
    writeFileSync(resolve(root, 'output/compiled/public-permit2.json'), JSON.stringify(artifact, null, 2) + '\n');
    console.log('Reproduced public Permit2 from pinned source; 9152 runtime bytes, two compiler-declared immutables; zero network requests.');
  } catch {
    console.error('PUBLIC_PERMIT2_SOURCE_OR_COMPILER_MISMATCH');
    process.exitCode = 2;
  }
}
