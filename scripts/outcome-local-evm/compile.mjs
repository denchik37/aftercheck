import {readFileSync, existsSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import solc from 'solc';
import solcPermit from 'solc-0.8.17';

const root = dirname(fileURLToPath(import.meta.url));
const {source, revision} = JSON.parse(readFileSync(resolve(root, 'output/source-location.json'), 'utf8'));
if (revision !== '802fe4c18f47300e0f183e2a42e9146ec2ea9fc3' || execFileSync('git', ['rev-parse', 'HEAD'], {cwd: source, encoding: 'utf8'}).trim() !== revision) throw new Error('Source revision mismatch');
if (execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'contracts', 'lib/permit2', 'lib/solmate', 'lib/v3-periphery', 'lib/v4-periphery'], {cwd: source, encoding: 'utf8'}).trim()) throw new Error('Official source or dependency modified');
const modules = resolve(root, 'node_modules');
const permitRoot = resolve(source, 'lib/permit2');
const manifests = {};
const licenses = {};
const sha256 = value => createHash('sha256').update(value).digest('hex');
const maps = [
  ['@uniswap/v4-periphery/', resolve(source, 'lib/v4-periphery')],
  ['@uniswap/v4-core/', resolve(source, 'lib/v4-periphery/lib/v4-core')],
  ['@uniswap/v3-periphery/', resolve(source, 'lib/v3-periphery')],
  ['@uniswap/v3-core/', resolve(modules, '@uniswap/v3-core')],
  ['@uniswap/v2-core/', resolve(modules, '@uniswap/v2-core')],
  ['@openzeppelin/contracts/', resolve(modules, '@openzeppelin/contracts')],
  ['permit2/', permitRoot],
  ['solmate/', resolve(source, 'lib/solmate')],
  ['solady/', resolve(source, 'lib/v4-periphery/lib/solady')],
  ['openzeppelin-contracts/', resolve(source, 'lib/v4-periphery/lib/v4-core/lib/openzeppelin-contracts')]
];
const importFile = (name, context) => {
  const mapping = maps.find(([prefix]) => name.startsWith(prefix));
  let file = mapping ? resolve(mapping[1], name.slice(mapping[0].length)) : resolve(context, name);
  if (context === permitRoot && name.startsWith('solmate/')) file = resolve(permitRoot, 'lib/solmate', name.slice('solmate/'.length));
  if (!existsSync(file)) return {error: `Pinned import unavailable: ${name}`};
  const contents = readFileSync(file, 'utf8');
  manifests[`${context === permitRoot ? 'permit2' : 'router'}:${name}`] = sha256(contents);
  licenses[`${context === permitRoot ? 'permit2' : 'router'}:${name}`] = /SPDX-License-Identifier:\s*([^\r\n]+)/.exec(contents)?.[1]?.trim() ?? 'See upstream license';
  return {contents};
};
const outputSelection = {'*': {'': ['ast'], '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences']}};
function compile(compiler, label, file, context, settings) {
  const contents = readFileSync(resolve(context, file), 'utf8');
  manifests[`${label}:${file}`] = sha256(contents);
  licenses[`${label}:${file}`] = /SPDX-License-Identifier:\s*([^\r\n]+)/.exec(contents)?.[1]?.trim() ?? 'See upstream license';
  const input = {language: 'Solidity', sources: {[file]: {content: contents}}, settings: {...settings, outputSelection}};
  const output = JSON.parse(compiler.compile(JSON.stringify(input), {import: name => importFile(name, context)}));
  const failures = (output.errors ?? []).filter(e => e.severity === 'error');
  if (failures.length) throw new Error(failures.map(e => e.formattedMessage).join('\n'));
  const immutableVariables = {};
  const walk = (item, filename) => {
    if (!item || typeof item !== 'object') return;
    if (item.nodeType === 'VariableDeclaration' && item.mutability === 'immutable') immutableVariables[item.id] = {name: item.name, file: filename};
    for (const value of Object.values(item)) if (Array.isArray(value)) value.forEach(v => walk(v, filename)); else if (value && typeof value === 'object') walk(value, filename);
  };
  for (const [filename, details] of Object.entries(output.sources)) walk(details.ast, filename);
  return {label, compiler: compiler.version(), settings, inputSha256: sha256(JSON.stringify(input)), contracts: output.contracts, immutableVariables};
}
await mkdir(resolve(root, 'output/compiled'), {recursive: true});
console.log('Compiling official Universal Router 2.1.2 with solc 0.8.26, Cancun, IR, 3000 optimizer runs.');
const router = compile(solc, 'Universal Router 2.1.2', 'contracts/UniversalRouter.sol', source, {optimizer: {enabled: true, runs: 3000}, viaIR: true, evmVersion: 'cancun', metadata: {bytecodeHash: 'none'}});
console.log('Compiling pinned official Permit2 with solc 0.8.17.');
const permit = compile(solcPermit, 'Permit2', 'src/Permit2.sol', permitRoot, {optimizer: {enabled: true, runs: 1000000}, viaIR: true, evmVersion: 'london', metadata: {bytecodeHash: 'none'}});
console.log('Compiling original plain local test assets.');
const assets = compile(solc, 'Aftercheck controlled test assets', 'contracts/ControlledAssets.sol', root, {optimizer: {enabled: true, runs: 200}, evmVersion: 'cancun', metadata: {bytecodeHash: 'none'}});
for (const [file, build, unit, contract] of [
  ['router', router, 'contracts/UniversalRouter.sol', 'UniversalRouter'],
  ['permit2', permit, 'src/Permit2.sol', 'Permit2'],
  ['token', assets, 'contracts/ControlledAssets.sol', 'ControlledToken'],
  ['liquidity', assets, 'contracts/ControlledAssets.sol', 'ControlledLiquidity']
]) {
  const artifact = {label: build.label, compiler: build.compiler, settings: build.settings, inputSha256: build.inputSha256, immutableVariables: build.immutableVariables, ...build.contracts[unit][contract]};
  await writeFile(resolve(root, `output/compiled/${file}.json`), JSON.stringify(artifact, null, 2) + '\n');
}
await writeFile(resolve(root, 'output/compiled/source-hashes.json'), JSON.stringify({routerRevision: revision, sourceHashes: manifests, sourceLicenses: licenses}, null, 2) + '\n');
console.log('Compilation complete. Artifacts remain in ignored output/; verifier has no EVM/compiler dependency.');
