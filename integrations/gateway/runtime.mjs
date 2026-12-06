// Execute the retained, byte-pinned Gateway preparation component unchanged.
// Ports only supply local network configuration, bounded logs, and reject the
// execution-only Ethereum service. No route or transaction builder is replaced.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {Script} from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const source = JSON.parse(await readFile(new URL('./source.json', import.meta.url), 'utf8'));
const allowedDependencies = new Set(['@uniswap/router-sdk', '@uniswap/sdk-core', '@uniswap/universal-router-sdk', '@uniswap/v2-sdk',
  '@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json',
  '@uniswap/v3-periphery/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json', '@uniswap/v3-sdk', 'ethers']);

async function loadPinned(name, ports) {
  assert(Object.hasOwn(source.files, name), 'GATEWAY_SOURCE_NOT_PINNED');
  const raw = await readFile(new URL('./upstream/' + name, import.meta.url));
  assert.equal(sha256(raw), source.files[name].sha256, 'GATEWAY_SOURCE_CHANGED');
  const compiled = ts.transpileModule(raw.toString('utf8'), {fileName: name,
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true}}).outputText;
  const scopedRequire = name => {
    if (Object.hasOwn(ports, name)) return ports[name];
    if (allowedDependencies.has(name)) return require(name);
    throw new Error('GATEWAY_UNREVIEWED_COMPONENT_IMPORT');
  };
  const exports = {};
  // Only authenticated retained upstream source enters this trusted loader.
  new Script('(function(require,exports){' + compiled + '\n})', {filename: 'gateway/' + name})
    .runInThisContext()(scopedRequire, exports);
  return exports;
}

export const GATEWAY_SOURCE = Object.freeze(source);

export async function createGatewayComponents(configuration, log) {
  const sdk = require('@uniswap/universal-router-sdk');
  const sdkConfiguration = require(join(dirname(require.resolve('@uniswap/universal-router-sdk')), 'utils/constants.js'));
  const contracts = await loadPinned('uniswap.contracts.ts', {});
  const d = configuration.qualification;
  const network = 'aftercheck-disposable-local';
  // This is a declared local deployment configuration, never a public network
  // claim. SDK 5.10.0's 2.1.1 six-field command ABI is compatible with the narrow
  // V3 exact-input command accepted by the independently qualified 2.1.2 runtime.
  // No SDK or Gateway transaction-construction implementation is changed.
  const oldConfig = sdkConfiguration.CHAIN_CONFIGS[31337];
  sdkConfiguration.CHAIN_CONFIGS[31337] = {weth: d.tokenOut, routerConfigs: {
    [sdk.UniversalRouterVersion.V2_1_1]: {address: d.router, creationBlock: 0}}};
  contracts.contractAddresses[network] = {uniswapV2RouterAddress: '0x0000000000000000000000000000000000000000',
    uniswapV2FactoryAddress: '0x0000000000000000000000000000000000000000',
    uniswapV3SwapRouter02Address: '0x0000000000000000000000000000000000000000',
    uniswapV3NftManagerAddress: '0x0000000000000000000000000000000000000000',
    uniswapV3QuoterV2ContractAddress: configuration.quoter, uniswapV3FactoryAddress: d.factory,
    universalRouterV2Address: d.router};
  const logger = Object.fromEntries(['info', 'debug', 'warn', 'error'].map(level => [level, message => log(level, String(message))]));
  const ports = {'../../chains/ethereum/ethereum': {Ethereum: {getInstance() {throw new Error('GATEWAY_EXECUTION_SERVICE_EXCLUDED');}}},
    '../../services/logger': {logger}, './uniswap.contracts': contracts};
  try {
    const component = await loadPinned('universal-router.ts', ports);
    const cache = await loadPinned('quote-cache.ts', {'./logger': {logger}});
    return {...component, ...cache, network, routerEncodingVersion: sdk.UniversalRouterVersion.V2_1_1,
      close() {if (oldConfig === undefined) delete sdkConfiguration.CHAIN_CONFIGS[31337]; else sdkConfiguration.CHAIN_CONFIGS[31337] = oldConfig;}};
  } catch (error) {
    if (oldConfig === undefined) delete sdkConfiguration.CHAIN_CONFIGS[31337]; else sdkConfiguration.CHAIN_CONFIGS[31337] = oldConfig;
    throw error;
  }
}
