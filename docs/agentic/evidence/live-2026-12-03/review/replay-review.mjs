// Offline review probes. Synthetic API-shaped inputs below are explicitly test
// inputs, never a genuine quote or account-readiness claim. No network function
// is called and no source, evidence, instruction or timestamp is rewritten.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalJson} from '../../../../../src/json-codec.ts';
import {recordQuote, prepareExecution, registerExecution} from '../../../../../src/outcome-contracts.ts';
import {encodeOutcomeRouter, SEPOLIA_OUTCOME_ROUTER} from '../../../../../src/outcome-router.ts';
import {sealOutcomeEvidence, reconcileExecution, outcomeStateRequests} from '../../../../../src/outcome-reconcile.ts';
import {evaluatePreflight, verifyOutcome} from '../../../../../src/outcome-engine.ts';
import {sealPreflightState, preflightStateRequests} from '../../../../../src/outcome-preflight-state.ts';
import {qualifiedOutcomeDeployment} from '../../../../../src/outcome-deployments.ts';
import {createTestnetOperation} from '../../../../../src/outcome-testnet.ts';
import {tokenBoundaryRequests, PUBLIC_OUTCOME_PROFILE_REVISION, SEPOLIA_USDC, SEPOLIA_WETH,
  SEPOLIA_USDC_IMPLEMENTATION, SEPOLIA_USDC_SIGNATURE_CHECKER, USDC_PROXY_IMPLEMENTATION_SLOT} from '../../../../../src/outcome-token-boundary.ts';
import {payload, deployment, policy, sender, recipient, ar, uint, tokenIn, tokenOut,
  router, factory, permit2, pool, approvalTopic} from '../../../../../test/helpers/outcome-evidence-fixture.mjs';

const directory = dirname(fileURLToPath(import.meta.url)), repository = resolve(directory, '../../../../..');
const declaredPin = '4f599c40955634999b84d8f7b6e813e9a443b607';
const bytes = path => readFile(resolve(directory, path));
const read = async path => JSON.parse(await bytes(path));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const identity = await read('ci-clock-failure.json');
for (const copy of identity.copyManifest) {
  const actual = await bytes(copy.path);
  assert.equal(actual.length, copy.bytes, copy.path);
  assert.equal(sha256(actual), copy.sha256, copy.path);
}

async function replayOriginalClockFailure() {
  const operation = await read('ci-original/operation-before-quote.json');
  const quote = await read('ci-original/quote-before-send.json');
  const prepared = await read('ci-original/prepared-before-send.json');
  const evidence = await read('ci-original/execution-evidence.json');
  const qualification = await read('ci-original/qualification.json');
  const retainedReport = await read('ci-original/outcome.json');
  // The job stopped before exporting its registration file. Derive only the
  // association needed for replay from the original captured transaction hash.
  // This is not a recovered original registration or an execution claim.
  const association = await registerExecution(operation, prepared, evidence.transactionHash, evidence.acquiredAt);
  const report = await verifyOutcome(operation, quote, prepared, association.at(-1), evidence);
  assert.equal(canonicalJson(report), canonicalJson(retainedReport), 'Original complete report must reproduce without edited evidence');
  const financial = await reconcileExecution(evidence, operation.policy, qualification);
  const preparationFloor = Math.max(operation.policy.createdAt, operation.intent.createdAt, quote.acquiredAt, prepared.preparedAt);
  assert.equal(financial.coverage, 'COMPLETE');
  assert.equal(Number(BigInt(evidence.block.timestamp)), preparationFloor - 1);
  assert.deepEqual(report.reasonCodes, ['OUTCOME_EXECUTION_CHRONOLOGY_CONFLICT']);
  return {evidenceClass: 'ORIGINAL_LOCAL_EVM_CI_CAPTURE', originalSource: identity.originalSource,
    originalReportReproducedExactly: true, replayAssociation: 'DERIVED_FROM_CAPTURED_HASH_NOT_AN_ORIGINAL_ARTIFACT',
    coreFinancialCoverage: financial.coverage, finalCoverage: report.coverage, finalVerdict: report.verdict,
    reasonCodes: report.reasonCodes, preparationFloor, includedTimestamp: Number(BigInt(evidence.block.timestamp)),
    originalEvidenceAcquiredAt: evidence.acquiredAt};
}

function artificialPublicFixture() {
  const code = '0x6001600055', hash = '0x' + sha256(Buffer.from(code.slice(2), 'hex'));
  const d = deployment({chainId: 11155111, environment: 'PUBLIC_TESTNET', router: SEPOLIA_OUTCOME_ROUTER,
    profileRevision: PUBLIC_OUTCOME_PROFILE_REVISION, tokenIn: SEPOLIA_USDC, tokenOut: SEPOLIA_WETH, fee: 500,
    factory: '0x0227628f3f023bb0b980b67d528571c95c6dac1c', permit2: '0x000000000022d473030f116ddee9f6b43ac78ba3',
    pool: '0x3289680dd4d6c10bb19b899729cda5eef58aeff1', tokenInProxy: {
      schemaVersion: 'aftercheck.usdc-proxy-profile.v1', implementation: SEPOLIA_USDC_IMPLEMENTATION,
      implementationSlot: USDC_PROXY_IMPLEMENTATION_SLOT, implementationRuntimeHash: hash,
      signatureChecker: SEPOLIA_USDC_SIGNATURE_CHECKER, signatureCheckerRuntimeHash: hash}});
  const substitutions = [[tokenIn,d.tokenIn],[tokenOut,d.tokenOut],[router,d.router],[factory,d.factory],[permit2,d.permit2],[pool,d.pool]];
  const replace = value => typeof value === 'string'
    ? substitutions.reduce((s,[from,to]) => s.replaceAll(from.slice(2),to.slice(2)),value)
    : Array.isArray(value) ? value.map(replace) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([k,v]) => [k,replace(v)])) : value;
  const e = replace(payload());
  e.schemaVersion = 'aftercheck.execution-evidence.v2'; e.profileRevision = PUBLIC_OUTCOME_PROFILE_REVISION;
  e.chainId = 11155111; e.rpcChainId = '0xaa36a7'; e.transaction.chainId = '0xaa36a7';
  e.transaction.input = encodeOutcomeRouter({tokenIn:d.tokenIn,tokenOut:d.tokenOut,recipient,fee:500,
    amountInRaw:'500',amountOutMinimumRaw:'300',deadline:'2000000100',minHopPriceX36:null});
  const values = {'factory.pool':ar(d.pool),'pool.factory':ar(d.factory),'pool.token0':ar(d.tokenIn),
    'pool.token1':ar(d.tokenOut),'pool.fee':'0x'+uint(500)};
  e.state = outcomeStateRequests(d,sender).map(r => ({...r,params:[...r.params,{blockHash:e.block.hash,requireCanonical:true}],
    result:r.key==='sender.code'?'0x':r.key.endsWith('.code')?code:values[r.key]}));
  const parent = {hash:e.block.parentHash,number:'0x7f',parentHash:'0x'+'e'.repeat(64),timestamp:'0x773593f4'};
  e.tokenBoundary = {schemaVersion:'aftercheck.token-boundary.v1',observations:tokenBoundaryRequests(d,e.block).map(r => ({...r,
    result:r.key==='parent.header'?parent:r.key==='included.upgrades'?[]:r.key.endsWith('.code')?code:ar(d.tokenInProxy.implementation)}))};
  return {e,d,p:policy({chainId:11155111,tokenIn:d.tokenIn,tokenOut:d.tokenOut})};
}

async function probeExtraApproval() {
  const {e,d,p} = artificialPublicFixture();
  const control = await reconcileExecution(await sealOutcomeEvidence(e),p,d);
  assert.equal(control.coverage,'COMPLETE');
  e.receipt.logs[1].logIndex = '0x19'; e.receipt.logs[2].logIndex = '0x1a';
  e.receipt.logs.splice(1,0,{...e.receipt.logs[1],logIndex:'0x18',address:d.tokenIn,
    topics:[approvalTopic,ar(sender),ar(d.permit2)],data:'0x'+uint(999)});
  const result = await reconcileExecution(await sealOutcomeEvidence(e),p,d);
  assert.equal(result.support,'UNSUPPORTED'); assert.equal(result.effects,null);
  assert(result.reasonCodes.includes('UNSUPPORTED_PUBLIC_TOKEN_EVENT'));
  return {evidenceClass:'SYNTHETIC_OFFLINE_REVIEW_PROBE',controlCoverage:control.coverage,
    support:result.support,coverage:result.coverage,effects:result.effects,reasonCodes:result.reasonCodes};
}

async function probeMissingPreparationSource() {
  // Fixed times, balances, permissions and block identities are artificial.
  // Retained public runtime bytes supply the source pins only. This snapshot
  // was never observed at these invented test identities or timestamps.
  const createdAt = 2000000000, quoteId = '12345678-1234-1234-1234-123456789abc';
  const {operation} = await createTestnetOperation({schemaVersion:'aftercheck.testnet-parameters.v1',
    operationId:'synthetic-review-probe',policyId:'synthetic-review-policy',agentId:'synthetic-review-agent',
    account:sender,recipient:sender,amountInRaw:'500',maxInputRaw:'500',minOutputRaw:'300',quoteMaxAgeSeconds:60,validForSeconds:300},createdAt);
  const d = qualifiedOutcomeDeployment(11155111,SEPOLIA_OUTCOME_ROUTER,'PUBLIC_V2',PUBLIC_OUTCOME_PROFILE_REVISION);
  assert(d);
  const request = {type:'EXACT_INPUT',tokenInChainId:11155111,tokenOutChainId:11155111,tokenIn:d.tokenIn,
    tokenOut:d.tokenOut,swapper:sender,recipient:sender,amount:'500',protocols:['V3']};
  const response = {requestId:'synthetic-review',routing:'CLASSIC',permitData:null,quote:{quoteId,
    tradeType:'EXACT_INPUT',chainId:11155111,swapper:sender,input:{token:d.tokenIn,amount:'500'},
    output:{token:d.tokenOut,amount:'350',recipient:sender},route:[[{type:'v3-pool',address:d.pool,
      tokenIn:{address:d.tokenIn,chainId:11155111,decimals:'6'},tokenOut:{address:d.tokenOut,chainId:11155111,decimals:'18'},
      fee:'500',amountIn:'500',amountOut:'350'}]],aggregatedOutputs:[{token:d.tokenOut,amount:'350',recipient:sender,bps:10000}],txFailureReasons:[]}};
  // This enum exercises the API interpreter branch using explicitly synthetic
  // inputs; the probe exports no genuine-quote or ready-to-send package.
  const quote = await recordQuote(operation,{revision:1,acquiredAt:createdAt+1,source:'UNISWAP_TRADING_API',
    requestText:JSON.stringify(request),responseText:JSON.stringify(response)});
  const deadline = createdAt+290;
  const tx = {chainId:11155111,from:sender,to:d.router,value:'0',data:encodeOutcomeRouter({tokenIn:d.tokenIn,
    tokenOut:d.tokenOut,recipient:sender,fee:500,amountInRaw:'500',amountOutMinimumRaw:'300',deadline:String(deadline),minHopPriceX36:null})
    +'756e69780000'+quoteId.replaceAll('-','')};
  const acquisition = {endpoint:'/swap',requestText:JSON.stringify({quote:response.quote,deadline,
    simulateTransaction:true,refreshGasPrice:false,swapSource:'WALLET'}),responseText:JSON.stringify({requestId:'synthetic-swap',swap:{...tx,value:'0x00'}})};
  const withSource = await prepareExecution(operation,quote,tx,createdAt+2,acquisition);
  const withoutSource = await prepareExecution(operation,quote,tx,createdAt+2);
  const phase1 = await read('../phase-01/public-observations.json'), phase2 = await read('../phase-02/public-observations.json');
  const captured = Object.fromEntries(phase1.observations.map(r => [r.key,r.result]));
  const library = phase2.observations.find(r => r.key==='tokenSignatureChecker.code').result;
  const values = {'token.allowance':'0x'+uint(1000000),'permit2.allowance':'0x'+uint(1000000)+uint(createdAt+300)+uint(0),
    'token.balance':'0x'+uint(1000000),'token.proxy.slot':ar(d.tokenInProxy.implementation),
    'token.proxy.implementation':ar(d.tokenInProxy.implementation),'token.proxy.admin':ar(recipient),
    'token.paused':'0x'+uint(0),'token.blacklist.account':'0x'+uint(0),'token.blacklist.permit2':'0x'+uint(0),
    'token.blacklist.pool':'0x'+uint(0),'token.implementation.code':captured['tokenImplementation.code'],'token.signatureChecker.code':library};
  const block = {hash:'0x'+'b'.repeat(64),parentHash:'0x'+'c'.repeat(64),number:'0x100',timestamp:'0x'+(createdAt+3).toString(16)};
  const state = await sealPreflightState({schemaVersion:'aftercheck.preflight-state.v2',profileRevision:PUBLIC_OUTCOME_PROFILE_REVISION,
    chainId:11155111,acquiredAt:createdAt+3,block,canonicalBlockHash:block.hash,errors:[],
    state:preflightStateRequests(operation,d).map(r => ({key:r.key,method:r.method,
      params:[r.prefix,...(r.extraParams??[]),{blockHash:block.hash,requireCanonical:true}],
      result:r.key==='sender.code'?'0x':values[r.key]??captured[r.key]}))});
  const control = await evaluatePreflight(operation,quote,withSource,{evaluatedAt:createdAt+3,state});
  const result = await evaluatePreflight(operation,quote,withoutSource,{evaluatedAt:createdAt+3,state});
  assert.equal(control.decision,'ALLOW_ADVISORY'); assert.equal(result.decision,'AWAITING_REQUIRED_INPUT');
  assert.equal(result.checks.find(c => c.id==='preparationSource')?.result,'UNKNOWN');
  assert.equal(result.checks.find(c => c.id==='quoteMetadata')?.result,'PASS');
  return {evidenceClass:'SYNTHETIC_OFFLINE_REVIEW_PROBE',withAcquisitionDecision:control.decision,
    withoutAcquisitionDecision:result.decision,embeddedTransaction:null,retainedSwapAcquisition:null,
    nonPassChecks:result.checks.filter(c => c.result!=='PASS'),quoteMetadata:result.checks.find(c => c.id==='quoteMetadata')?.result};
}

const sourcePaths = ['src/values.ts','src/json-codec.ts','src/evidence-core.ts','src/outcome-api-json.ts',
  'src/outcome-contracts.ts','src/outcome-router.ts','src/outcome-quote.ts','src/outcome-engine.ts',
  'src/outcome-reconcile.ts','src/outcome-preflight-state.ts','src/outcome-deployments.ts',
  'src/outcome-token-boundary.ts','src/outcome-testnet.ts','test/helpers/outcome-evidence-fixture.mjs'];
const sourceFiles = Object.fromEntries(await Promise.all(sourcePaths.map(async path => [path,sha256(await readFile(resolve(repository,path)))])));
for (const path of sourcePaths) assert.equal(sourceFiles[path],sha256(execFileSync('git',['show',`${declaredPin}:${path}`],{cwd:repository})),path);
const result = {schemaVersion:'aftercheck.offline-review-replay.v1',replayedAt:new Date().toISOString(),
  source:{declaredFunctionalPin:declaredPin,checkedOutHead:execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim(),
    functionalFilesMatchDeclaredPin:true,probeSha256:sha256(await readFile(fileURLToPath(import.meta.url))),sourceFiles},
  originalClockFailure:await replayOriginalClockFailure(),extraApproval:await probeExtraApproval(),
  missingPreparationSource:await probeMissingPreparationSource(),publicApiRequests:0,publicRpcRequests:0,
  historicalBeforeResults:'See prepublication-observations.json; the uncommitted pre-fix tree was not retained and is not recreated here.'};
console.log(JSON.stringify(result,null,2));
