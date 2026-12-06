// Explicit execution-only upstream loader. Never imported by capture-cli, the
// agent tools, SDKs, MCP server, financial verifier, browser or replay.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {Script} from 'node:vm';
import ts from 'typescript';
import {GATEWAY_SOURCE} from './runtime.mjs';
const require = createRequire(import.meta.url);
const sha256 = value => createHash('sha256').update(value).digest('hex');

async function retained(file) {
  const bytes = await readFile(new URL('./upstream/' + file, import.meta.url));
  assert.equal(sha256(bytes), GATEWAY_SOURCE.files[file].sha256, 'GATEWAY_EXECUTION_SOURCE_CHANGED');
  return bytes.toString('utf8');
}
function evaluate(source, ports, file) {
  const compiled = ts.transpileModule(source, {fileName: file,
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true}}).outputText;
  const imports = name => {
    if (Object.hasOwn(ports,name)) return ports[name];
    if (name === 'ethers') return require('ethers');
    throw new Error('GATEWAY_EXECUTION_UNREVIEWED_IMPORT');
  };
  const exports = {};
  new Script('(function(require,exports){'+compiled+'\n})',{filename:'gateway-execution/'+file}).runInThisContext()(imports,exports);
  return exports;
}

export async function loadNativeCachedExecution({ethereum, quoteCache, permit2, log}) {
  assert(/^0x[0-9a-f]{40}$/.test(permit2), 'GATEWAY_EXECUTION_DEPLOYMENT');
  const logger = Object.fromEntries(['info','debug','warn','error'].map(level=>[level,message=>log(level,String(message))]));
  const raw = await retained('executeQuote.ts');
  const original = "const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';";
  assert.equal(raw.split(original).length,2,'GATEWAY_EXECUTION_PATCH_EXACT');
  // The only source edit is this explicitly recorded local deployment constant.
  // The original file remains retained verbatim; route/broadcast logic is intact.
  const patched = raw.replace(original, "const PERMIT2_ADDRESS = '" + permit2 + "';");
  const errors = Object.fromEntries(['badRequest','internalServerError'].map((name)=>[name,message=>Object.assign(new Error(message),{statusCode:name==='badRequest'?400:500})]));
  const execution = evaluate(patched, {
    '../../../chains/ethereum/ethereum': {Ethereum:{getInstance: async network=>{
      if(network!==ethereum.network)throw new Error('GATEWAY_EXECUTOR_NETWORK');return ethereum;}}},
    '../../../chains/ethereum/ethereum-ledger':{EthereumLedger:class{constructor(){throw new Error('GATEWAY_LEDGER_EXCLUDED');}}},
    '../../../chains/ethereum/routes/approve':{MAX_UINT48:281474976710655},
    '../../../services/error-handler':{httpErrors:errors}, '../../../services/logger':{logger},
    '../../../services/quote-cache':{quoteCache}},'executeQuote.ts');
  const ethereumSource = await retained('ethereum.ts');
  const ast = ts.createSourceFile('ethereum.ts',ethereumSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  const cls = ast.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='Ethereum');
  assert(cls,'GATEWAY_ETHEREUM_CLASS');
  const names = ['handleTransactionExecution','handleExecuteQuoteTransactionConfirmation'];
  const methods = names.map(name=>{
    const matches=cls.members.filter(n=>ts.isMethodDeclaration(n)&&n.name?.getText(ast)===name);
    assert.equal(matches.length,1,'GATEWAY_CONFIRMATION_METHOD');return matches[0].getFullText(ast);
  });
  const helperSource = "import {logger} from './logger';\nexport class NativeConfirmation {\n"+methods.join('\n')+'\n}';
  const helpers = evaluate(helperSource,{'./logger':{logger}},'native-confirmation.ts');
  for (const name of names) ethereum[name] = helpers.NativeConfirmation.prototype[name].bind(ethereum);
  return {executeQuote:execution.executeQuote, provenance:{revision:GATEWAY_SOURCE.revision,
    executeQuoteSourceSha256:sha256(raw),executionSourceWithLocalDeploymentSha256:sha256(patched),
    patch:{kind:'LOCAL_PERMIT2_DEPLOYMENT_CONSTANT_ONLY',original:'0x000000000022d473030f116ddee9f6b43ac78ba3',configured:permit2},
    confirmationSourceSha256:sha256(ethereumSource),confirmationMethodSha256:Object.fromEntries(names.map((n,i)=>[n,sha256(methods[i])])),
    routeOrCalldataRebuilt:false,fullHttpGateway:false}};
}
