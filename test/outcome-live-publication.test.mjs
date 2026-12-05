import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root = resolve(import.meta.dirname, '..');
const flags = ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'];
const read = async path => JSON.parse(await readFile(path, 'utf8'));

// Every upstream response below is explicitly synthetic. The test process blocks
// ordinary Node networking before replacing fetch with this fixed fake transport.
async function fixture(mode = 'quote') {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-publication-test-'));
  const out = join(dir, 'capture');
  const mock = join(dir, 'fake-transport.mjs');
  const plan = await read(join(root, '.github/qualification/active.json'));
  const sample = await read(join(root, 'examples/outcomes/accepted/outcome-record.json'));
  await writeFile(mock, `
import ${JSON.stringify(pathToFileURL(join(root, 'scripts/offline-guard.mjs')).href)};
const plan = ${JSON.stringify(plan)};
const sample = ${JSON.stringify(sample.prepared.transaction)};
const mode = ${JSON.stringify(mode)};
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'content-type':'application/json'}});
globalThis.fetch = async (input, init) => {
  const url = String(input), body = JSON.parse(init.body);
  if (url === 'https://trade-api.gateway.uniswap.org/v1/quote') {
    if (mode === 'auth-failure') return json({error: 'SYNTHETIC_PRIVATE_ERROR_MUST_NOT_BE_RETAINED'}, 401);
    const output = '1000000000000000';
    return json({requestId:'synthetic-fixture-only', routing:'CLASSIC', permitData:{domain:{name:'Permit2'},types:{},values:{}}, quote:{
      tradeType:'EXACT_INPUT', chainId:11155111, swapper:body.swapper,
      input:{token:body.tokenIn,amount:body.amount}, output:{token:body.tokenOut,amount:output,recipient:body.recipient},
      route:[[{type:'v3-pool',address:plan.fallbackPool,tokenIn:{address:body.tokenIn,chainId:11155111,decimals:'6'},tokenOut:{address:body.tokenOut,chainId:11155111,decimals:'18'},fee:String(plan.fallbackFee),amountIn:body.amount,amountOut:output}]],
      aggregatedOutputs:[{token:body.tokenOut,amount:output,recipient:body.recipient,bps:10000}], priceImpact:0.12, slippage:0.5
    }});
  }
  if (url === 'https://trade-api.gateway.uniswap.org/v1/check_approval') return json({requestId:'synthetic-fixture-only',approval:null,cancel:null});
  if (url === 'https://trade-api.gateway.uniswap.org/v1/swap') return json({requestId:'synthetic-fixture-only',swap:{...sample,chainId:11155111,from:plan.account,to:'0x7e4f6c5e954da5c61b3423d81e2277431ac043f3'}});
  if (url !== 'https://ethereum-sepolia-rpc.publicnode.com') throw Error('SYNTHETIC_TRANSPORT_UNEXPECTED_URL');
  let result;
  if (body.method === 'eth_chainId') result = '0xaa36a7';
  else if (body.method === 'eth_getBlockByNumber') {
    const genesis = body.params[0] === '0x0';
    result = {hash:'0x'+(genesis?'c':'a').repeat(64), number:genesis?'0x0':'0x10', parentHash:'0x'+'b'.repeat(64), timestamp:'0x'+(genesis?0:Math.floor(Date.now()/1000)-10).toString(16), transactions:[]};
  } else if (body.method === 'eth_getCode') result = '0x60006000';
  else if (body.method === 'eth_getBalance') result = '0x0';
  else if (body.method === 'eth_getLogs') result = [];
  else if (body.method === 'eth_call' || body.method === 'eth_getStorageAt') result = '0x'+'0'.repeat(64);
  else throw Error('SYNTHETIC_TRANSPORT_UNEXPECTED_METHOD');
  return json({jsonrpc:'2.0',id:body.id,result});
};
`);
  const result = spawnSync(process.execPath, [...flags, '--import', mock, 'scripts/qualify-outcome-live.mjs', out], {
    cwd: root, encoding: 'utf8', timeout: 45_000,
    env: {...process.env, GITHUB_REF_NAME:plan.branch, GITHUB_RUN_ATTEMPT:'1',
      AFTERCHECK_UNISWAP_API_KEY:'synthetic-fixture-only-credential', AFTERCHECK_RPC_URL:'https://ethereum-sepolia-rpc.publicnode.com'}
  });
  try {assert.equal(result.status, 0, result.stdout + result.stderr);} catch (error) {await rm(dir,{recursive:true,force:true});throw error;}
  return {dir, out, plan, result};
}
function review(out) {
  return spawnSync(process.execPath, [...flags, '--import', './scripts/offline-guard.mjs', 'scripts/review-live-evidence.mjs', out], {
    cwd:root, encoding:'utf8', timeout:30_000,
    env:{...process.env, AFTERCHECK_UNISWAP_API_KEY:''}
  });
}
async function usingFixture(run, mode) {
  const f = await fixture(mode);
  try {await run(f);} finally {await rm(f.dir,{recursive:true,force:true});}
}

test('fake acquisition uses actual adapter, consumes its ledger and admits exact exported package filenames', async () => {
  await usingFixture(async ({out,plan}) => {
    const ledger = await read(join(out,'request-ledger.json'));
    const summary = await read(join(out,'summary.json'));
    assert.equal(summary.quoteAcquired,true);
    assert.equal(summary.prepared,plan.preparationMode==='UNSIGNED_INSPECTION');
    assert.notEqual(summary.preflight.decision,'ALLOW_ADVISORY');
    assert.equal(summary.outcome.verdict,'UNKNOWN');
    assert.equal(ledger.attempts.filter(a=>a.resource==='TRADING_API').length,plan.preparationMode==='UNSIGNED_INSPECTION'?3:2);
    assert.ok(ledger.attempts.filter(a=>a.resource==='PUBLIC_RPC').length<=plan.grant.allocated.PUBLIC_RPC);
    assert.ok(ledger.attempts.every(a=>a.status==='RESPONDED'));
    const result = review(out);
    assert.equal(result.status,0,result.stdout+result.stderr);
    const report = await read(join(out,'publication-review.json'));
    for (const name of ['operation.json','registrations.json','outcome-package.json','request-ledger.json']) assert.ok(report.files.some(f=>f.name===name));
  });
});

test('failed fake API request is counted and its private error body never enters published outputs', async () => {
  await usingFixture(async ({out}) => {
    const ledger = await read(join(out,'request-ledger.json'));
    const summary = await read(join(out,'summary.json'));
    assert.equal(summary.quoteAcquired,false);
    assert.equal(ledger.attempts.filter(a=>a.resource==='TRADING_API').length,1);
    assert.equal(ledger.attempts.find(a=>a.resource==='TRADING_API').httpStatus,401);
    assert.ok(!JSON.stringify(summary).includes('SYNTHETIC_PRIVATE_ERROR_MUST_NOT_BE_RETAINED'));
    const result=review(out);assert.equal(result.status,0,result.stdout+result.stderr);
  }, 'auth-failure');
});

test('publication refuses a forged standalone preflight even when the authoritative package is unchanged', async () => {
  await usingFixture(async ({out}) => {
    const p = await read(join(out,'preflight.json'));p.decision='ALLOW_ADVISORY';
    await writeFile(join(out,'preflight.json'),JSON.stringify(p)+'\n');
    const result=review(out);assert.notEqual(result.status,0);assert.match(result.stderr,/PUBLICATION_/);
  });
});

test('publication refuses an unrelated original-operation file and a false cumulative budget summary', async () => {
  await usingFixture(async ({out}) => {
    const original=await readFile(join(out,'operation-before-acquisition.json'),'utf8');
    const op=JSON.parse(original);op.intent.operationId='different-operation';
    await writeFile(join(out,'operation-before-acquisition.json'),JSON.stringify(op)+'\n');
    assert.notEqual(review(out).status,0);
    await writeFile(join(out,'operation-before-acquisition.json'),original);
    const summary=await read(join(out,'summary.json'));summary.budget.used.TRADING_API=0;
    await writeFile(join(out,'summary.json'),JSON.stringify(summary)+'\n');
    const result=review(out);assert.notEqual(result.status,0);assert.match(result.stderr,/PUBLICATION_/);
  });
});

test('publication rejects nested reusable signatures and unreviewed extra files', async () => {
  await usingFixture(async ({out}) => {
    const path=join(out,'api-attempts.json'), original=await readFile(path,'utf8');
    await writeFile(path,JSON.stringify({responseText:JSON.stringify({unknown:{signatures:['0x1234']}})})+'\n');
    const result=review(out);assert.notEqual(result.status,0);assert.match(result.stderr,/SENSITIVE|SECRET/);
    await writeFile(path,original);
    await writeFile(join(out,'unreviewed.txt'),'unexpected');
    assert.notEqual(review(out).status,0);
  });
});

test('publication refuses symlink entries before reading their target', async () => {
  await usingFixture(async ({dir,out}) => {
    const target=join(dir,'private-target.txt');await writeFile(target,'private fixture target');
    await rm(join(out,'api-attempts.json'));await symlink(target,join(out,'api-attempts.json'));
    const result=review(out);assert.notEqual(result.status,0);assert.match(result.stderr,/PUBLICATION_INVALID_FILE/);
  });
});
