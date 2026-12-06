import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {createGatewayComponents, GATEWAY_SOURCE} from './runtime.mjs';
import {captureGatewayPreparation} from './capture.mjs';

const require = createRequire(import.meta.url);
const sdkConfig = require(join(dirname(require.resolve('@uniswap/universal-router-sdk')), 'utils/constants.js'));
const configuration = {endpoint: 'https://example.invalid/', environment: {kind: 'LOCAL_EVM', chainId: 31337},
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', quoter: '0x5fc8d32690cc91d4c39d9d3abcbd16989f875707',
  qualification: {router: '0xdc64a140aa3e981100a9beca4e685f962f0cf6c9', factory: '0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0',
    tokenIn: '0x5fbdb2315678afecb367f032d93f642f64180aa3', tokenOut: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512', fee: 3000}};
const timestamp = Math.floor(Date.now()/1000);
const operation = {intent: {chainId: 31337, account: configuration.account, recipient: configuration.account,
  tokenIn: configuration.qualification.tokenIn, tokenOut: configuration.qualification.tokenOut,
  amountInRaw: '400000000000000000000000', createdAt: timestamp, expiresAt: timestamp+300},
  policy: {chainId: 31337, router: configuration.qualification.router, createdAt: timestamp, expiresAt: timestamp+300}};

test('all executed Gateway modules retain the upstream bytes and license', async()=>{
  for (const [file, pin] of Object.entries(GATEWAY_SOURCE.files)) {
    const bytes = await readFile(new URL('./upstream/' + file, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256, file);
  }
});

test('actual upstream cache isolates connector identities and local SDK configuration is restored', async()=>{
  const before = sdkConfig.CHAIN_CONFIGS[31337];
  const components = await createGatewayComponents(configuration, ()=>{});
  try {
    assert.equal(components.UniversalRouterService.name, 'UniversalRouterService');
    assert.equal(components.routerEncodingVersion, '2.1.1');
    assert.equal(sdkConfig.CHAIN_CONFIGS[31337].routerConfigs['2.1.1'].address, configuration.qualification.router);
    components.quoteCache.set('connector-boundary-fixture','uniswap',{fixture:true});
    assert.deepEqual(components.quoteCache.get('connector-boundary-fixture','uniswap'),{fixture:true});
    assert.equal(components.quoteCache.get('connector-boundary-fixture','pancakeswap'),null);
    components.quoteCache.delete('connector-boundary-fixture');
    assert.equal(components.quoteCache.get('connector-boundary-fixture','uniswap'),null);
  } finally {components.close();}
  assert.equal(sdkConfig.CHAIN_CONFIGS[31337], before);
});

test('public endpoints, embedded credentials and query strings are rejected before any RPC', async()=>{
  for (const endpoint of ['https://example.invalid/', 'http://user:password@127.0.0.1:8545/', 'http://127.0.0.1:8545/?token=fixture',
    'http://localhost:8545/', 'http://127.0.0.1:8545/foreign']) {
    await assert.rejects(captureGatewayPreparation({...configuration, endpoint}, operation), /GATEWAY_LOOPBACK_ONLY/);
  }
  // A rejected startup does not leave the singleton capture scope locked.
  await assert.rejects(captureGatewayPreparation(configuration, operation), /GATEWAY_LOOPBACK_ONLY/);
});

test('nonintegral producer slippage never invokes the native constructor or RPC', async()=>{
  for (const slippageBps of [-1, 0.1, '50', NaN, 10001])
    await assert.rejects(captureGatewayPreparation(configuration, operation, {slippageBps}), /GATEWAY_SLIPPAGE_BPS/);
});
