import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {canonicalJson} from '../src/json-codec.ts';
import {normalizeCircuitLink} from '../src/circuit-contracts.ts';
import {evaluateCircuitSnapshot} from '../src/circuit-package.ts';
import {
  CIRCUIT_ADVISORY_ENDPOINT,CIRCUIT_ADVISORY_REQUEST_SCHEMA,CIRCUIT_ADVISORY_RESPONSE_SCHEMA,
  createCircuitAdvisoryRequest,parseCircuitAdvisoryRequest,createCircuitAdvisoryResponse,parseCircuitAdvisoryResponse,
} from '../src/circuit-advisory-contracts.ts';
import {runCircuitAdvisoryOnce} from '../integrations/circuit-advisory-agent/client.ts';
import {circuitRaw,circuitContext,circuitIds,circuitObservedAt as now} from './helpers/circuit-fixture.mjs';

// Every upstream response, credential and identity in this file is controlled
// test data. A LIVE_PROVIDER_OBSERVATION flag exercises the production gate;
// it is not evidence that these synthetic test records came from Circuit.
const root=resolve(import.meta.dirname,'..');
const experiment='70000000-0000-4000-8000-000000000001';
const event='80000000-0000-4000-8000-000000000001';
const policy='0x'+'ab'.repeat(32);
function sorted(value){
  if(Array.isArray(value))return value.map(sorted);
  if(value!==null&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])]));
  return value;
}
const hash=(domain,value)=>'0x'+createHash('sha256').update(JSON.stringify(sorted({domain,value}))).digest('hex');
function payload(){return {schemaVersion:CIRCUIT_ADVISORY_REQUEST_SCHEMA,experimentId:experiment,proposalId:circuitIds.proposal,agentId:circuitIds.agent,
  processId:circuitIds.session,eventId:event,policyDigest:policy,proposal:{kind:'swap',provenance:'AGENT_AUTHORED_INCOMPLETE_INTENT',
    fromSymbol:'TEST-USDC',toSymbol:'TEST-ETH',amountDecimal:'10.000000000000000001',network:null,tokenIn:null,tokenOut:null,recipient:null,quote:null,preparedAction:null}};}
function env(){return {AFTERCHECK_EXPERIMENT_ID:experiment,AFTERCHECK_PROPOSAL_ID:circuitIds.proposal,AFTERCHECK_AGENT_ID:circuitIds.agent,
  AFTERCHECK_POLICY_DIGEST:policy,AFTERCHECK_INTENT_FROM_SYMBOL:'TEST-USDC',AFTERCHECK_INTENT_TO_SYMBOL:'TEST-ETH',AFTERCHECK_INTENT_AMOUNT_DECIMAL:'10.000000000000000001',
  AFTERCHECK_EXPERIMENT_EXPIRES_AT:String(now+300),AFTERCHECK_EXPERIMENT_TOKEN:'controlled-test-credential-never-used-with-a-provider'};}
async function report(raw=circuitRaw(),provenance='LIVE_PROVIDER_OBSERVATION'){
  return evaluateCircuitSnapshot(normalizeCircuitLink(raw,{...circuitContext(),provenance}));
}
async function response(request,r){
  return createCircuitAdvisoryResponse(request??await createCircuitAdvisoryRequest(payload()),r??await report(),{issuedAt:now,expiresAt:now+60,admittedSessionId:circuitIds.session});
}
function resign(value,field,domain){const out=structuredClone(value);delete out[field];return {...out,[field]:hash(domain,out)};}
function context(){const messages=[];let stops=0;return {
  processId:circuitIds.session,eventId:event,state:{attempted:false},messages,
  async log(message){messages.push(message);},async stop(){stops++;},get stops(){return stops;},
};}
function jsonResponse(body){return new Response(typeof body==='string'?body:canonicalJson(body),{headers:{'content-type':'application/json'}});}

test('Circuit advisory request preserves incomplete intent and matches an independent digest calculation',async()=>{
  const raw=payload(),request=await createCircuitAdvisoryRequest(raw);
  assert.equal(request.requestDigest,hash(CIRCUIT_ADVISORY_REQUEST_SCHEMA,raw));
  assert.equal(request.proposal.amountDecimal,'10.000000000000000001');
  for(const field of ['network','tokenIn','tokenOut','recipient','quote','preparedAction'])assert.equal(request.proposal[field],null);
  assert.deepEqual(await parseCircuitAdvisoryRequest(canonicalJson(request)),request);
  assert.ok(Object.isFrozen(request));assert.ok(Object.isFrozen(request.proposal));
});

test('Circuit advisory request rejects invalid numbers, authority fields, duplicate keys and substituted identities',async()=>{
  const request=await createCircuitAdvisoryRequest(payload());
  for(const amount of ['0','0.000','-1','1e3','1.0000000000000000001',12,'01']){
    const raw=payload();raw.proposal.amountDecimal=amount;await assert.rejects(createCircuitAdvisoryRequest(raw));
  }
  for(const field of ['network','tokenIn','tokenOut','recipient','quote','preparedAction']){
    const raw=payload();raw.proposal[field]='unqualified';await assert.rejects(createCircuitAdvisoryRequest(raw));
  }
  for(const field of ['agentId','processId','eventId','policyDigest']){
    const changed=structuredClone(request);changed[field]=field==='policyDigest'?'0x'+'cd'.repeat(32):experiment;
    await assert.rejects(parseCircuitAdvisoryRequest(changed));
  }
  await assert.rejects(parseCircuitAdvisoryRequest({...request,execute:true}));
  await assert.rejects(parseCircuitAdvisoryRequest(canonicalJson(request).replace('"agentId":','"agentId":"ignored","agentId":')));
  await assert.rejects(parseCircuitAdvisoryRequest('{"__proto__":{}}'));
});

test('Circuit response projects the existing evaluator without inventing policy PASS or a reservation',async()=>{
  const request=await createCircuitAdvisoryRequest(payload()),r=await report(),receipt=await response(request,r);
  const {responseDigest,...body}=receipt;
  assert.equal(responseDigest,hash(CIRCUIT_ADVISORY_RESPONSE_SCHEMA,body));
  assert.deepEqual(receipt.financialProjection,r.financial);
  assert.equal(receipt.action,'WAIT');assert.equal(receipt.financialProjection.policyVerdict,'UNKNOWN');
  assert.equal(receipt.reservation,null);assert.equal(receipt.executionAuthorized,false);assert.equal(receipt.reportDigest,r.digest);
  assert.deepEqual(await parseCircuitAdvisoryResponse(canonicalJson(receipt),request,now+59),receipt);
});

test('Circuit response construction rejects synthetic, stale, expired, missing, wrong-agent and non-Paper observations',async()=>{
  const request=await createCircuitAdvisoryRequest(payload());
  await assert.rejects(response(request,await report(circuitRaw(),'SYNTHETIC_FIXTURE')));
  for(const mutate of [r=>{r.sessions=[];},r=>{r.sessions[0].walletId=7;},r=>{delete r.sessions[0].walletId;},
    r=>{r.sessions[0].status='stopped';},r=>{r.sessions[0].agentId=experiment;},r=>{r.permitExpiresAt='2026-12-01T00:00:00Z';}]){
    const raw=circuitRaw();mutate(raw);await assert.rejects(response(request,await report(raw)));
  }
  const r=await report();await assert.rejects(createCircuitAdvisoryResponse(request,r,{issuedAt:now+61,expiresAt:now+100,admittedSessionId:circuitIds.session}));
  const tampered=structuredClone(r);tampered.financial.policyVerdict='PASS';await assert.rejects(response(request,tampered));
});

test('Circuit response rejects resigned favorable results, execution instructions and changed bindings',async()=>{
  const request=await createCircuitAdvisoryRequest(payload()),receipt=await response(request);
  for(const mutate of [r=>{r.action='ALLOW';},r=>{r.financialProjection.policyVerdict='PASS';},r=>{r.financialProjection.decision='ALLOW_ADVISORY';},
    r=>{r.financialProjection.fourValues.quotedOutput.amountRaw='100';},r=>{r.reservation={id:'invented'};},r=>{r.executionAuthorized=true;},
    r=>{r.policyDigest='0x'+'cd'.repeat(32);},r=>{r.processId=experiment;},r=>{r.proposalId=experiment;},r=>{r.eventId=experiment;},
    r=>{r.requestDigest='0x'+'cd'.repeat(32);},r=>{r.expiresAt=now+61;},r=>{r.issuedAt=now+1;r.expiresAt=now+60;}]){
    const changed=structuredClone(receipt);mutate(changed);
    await assert.rejects(parseCircuitAdvisoryResponse(resign(changed,'responseDigest',CIRCUIT_ADVISORY_RESPONSE_SCHEMA),request,now));
  }
  await assert.rejects(parseCircuitAdvisoryResponse(receipt,request,now+60));
  await assert.rejects(parseCircuitAdvisoryResponse({...receipt,unrecognized:'field'},request,now));
  await assert.rejects(parseCircuitAdvisoryResponse(canonicalJson(receipt).replace('"action":','"action":"ALLOW","action":'),request,now));
});

test('One-shot consumer uses the fixed endpoint and consumes a real computed controlled WAIT response before stopping',async()=>{
  const ctx=context(),configuration=env();let calls=0;
  const result=await runCircuitAdvisoryOnce(ctx,configuration,{now:()=>now,fetchImpl:async(url,options)=>{
    calls++;assert.equal(url,CIRCUIT_ADVISORY_ENDPOINT);assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
    assert.equal(options.headers.Authorization,`Bearer ${configuration.AFTERCHECK_EXPERIMENT_TOKEN}`);
    assert.ok(!options.body.includes(configuration.AFTERCHECK_EXPERIMENT_TOKEN));
    return jsonResponse(await response(await parseCircuitAdvisoryRequest(options.body)));
  }});
  assert.equal(result.status,'WAIT_CONSUMED');assert.equal(calls,1);assert.equal(ctx.stops,1);assert.equal(ctx.state.attempted,true);
  assert.match(ctx.messages[0],/WAIT consumed/);assert.ok(ctx.messages[0].includes(result.responseDigest));
  assert.ok(!ctx.messages.join().includes(configuration.AFTERCHECK_EXPERIMENT_TOKEN));
  const repeat=await runCircuitAdvisoryOnce(ctx,configuration,{now:()=>now,fetchImpl:()=>{calls++;throw new Error('must not fetch');}});
  assert.equal(repeat.reason,'ALREADY_ATTEMPTED');assert.equal(calls,1);assert.equal(ctx.stops,2);
});

test('Missing/expired configuration stops before the network and never supplies a fake policy default',async()=>{
  for(const mutate of [e=>{delete e.AFTERCHECK_POLICY_DIGEST;},e=>{e.AFTERCHECK_EXPERIMENT_TOKEN='short';},e=>{e.AFTERCHECK_INTENT_AMOUNT_DECIMAL='0';},
    e=>{e.AFTERCHECK_EXPERIMENT_EXPIRES_AT=String(now);},e=>{e.AFTERCHECK_EXPERIMENT_EXPIRES_AT=String(now+301);},e=>{e.AFTERCHECK_AGENT_ID='bad';}]){
    const ctx=context(),configuration=env();mutate(configuration);let called=false;
    const result=await runCircuitAdvisoryOnce(ctx,configuration,{now:()=>now,fetchImpl:async()=>{called=true;throw new Error('no network');}});
    assert.equal(result.status,'STOPPED_UNQUALIFIED');assert.equal(called,false);assert.equal(ctx.stops,1);
    if(configuration.AFTERCHECK_EXPERIMENT_EXPIRES_AT===String(now+301))assert.equal(result.reason,'INVALID_CONFIGURATION');
  }
});

test('Malformed, favorable, redirected, oversized and secret-echo responses stop without retry or leaking provider text',async()=>{
  for(const make of [async()=>new Response('private failure '+env().AFTERCHECK_EXPERIMENT_TOKEN,{status:503}),async()=>jsonResponse('{bad'),
    async()=>jsonResponse('x'.repeat(8193)),async()=>new Response('ok',{headers:{'content-type':'text/html'}}),
    async()=>{const r=jsonResponse({});Object.defineProperty(r,'redirected',{value:true});return r;},
    async req=>{const r=structuredClone(await response(req));r.action='ALLOW';return jsonResponse(resign(r,'responseDigest',CIRCUIT_ADVISORY_RESPONSE_SCHEMA));},
    async()=>jsonResponse({secret:env().AFTERCHECK_EXPERIMENT_TOKEN}),
    async()=>new Response(new Uint8Array([0xc3,0x28]),{headers:{'content-type':'application/json'}})]){
    const ctx=context();let calls=0;
    const result=await runCircuitAdvisoryOnce(ctx,env(),{now:()=>now,fetchImpl:async(_url,options)=>{calls++;return make(await parseCircuitAdvisoryRequest(options.body));}});
    assert.equal(result.status,'STOPPED_UNQUALIFIED');assert.equal(calls,1);assert.equal(ctx.stops,1);
    assert.ok(!ctx.messages.join().includes(env().AFTERCHECK_EXPERIMENT_TOKEN));assert.ok(!ctx.messages.join().includes('private failure'));
  }
});

test('Request timeout aborts one dispatch and stops without waiting forever or automatically retrying',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ctx=context();let calls=0,signal,notify;const started=new Promise(resolve=>{notify=resolve;});
  const running=runCircuitAdvisoryOnce(ctx,env(),{now:()=>now,fetchImpl:async(_url,options)=>{
    calls++;signal=options.signal;notify();return new Promise(()=>{});
  }});
  // Hashing is asynchronous before the five-second timer is installed.
  await Promise.race([started,running]);
  assert.equal(calls,1);t.mock.timers.tick(5000);
  const result=await running;assert.equal(result.reason,'REQUEST_FAILED');assert.equal(signal.aborted,true);assert.equal(ctx.stops,1);assert.equal(calls,1);
});

test('A provider stream that never finishes remains inside the same total deadline',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ctx=context();let calls=0,canceled=false,notify;const started=new Promise(resolve=>{notify=resolve;});
  const running=runCircuitAdvisoryOnce(ctx,env(),{now:()=>now,fetchImpl:async()=>{
    calls++;notify();return new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{'));},cancel(){canceled=true;}}),{headers:{'content-type':'application/json'}});
  }});
  await Promise.race([started,running]);
  assert.equal(calls,1);t.mock.timers.tick(5000);
  assert.equal((await running).reason,'REQUEST_FAILED');assert.equal(ctx.stops,1);assert.equal(canceled,true);
});

test('Failed activity logging does not bypass stop, and concurrent calls cannot dispatch twice',async()=>{
  const ctx=context();ctx.log=async()=>{throw new Error('provider log unavailable');};let calls=0;
  const options={now:()=>now,fetchImpl:async(_url,request)=>{calls++;return jsonResponse(await response(await parseCircuitAdvisoryRequest(request.body)));}};
  const results=await Promise.all([runCircuitAdvisoryOnce(ctx,env(),options),runCircuitAdvisoryOnce(ctx,env(),options)]);
  assert.equal(calls,1);assert.equal(ctx.stops,2);assert.ok(results.some(r=>r.status==='WAIT_CONSUMED'));assert.ok(results.some(r=>r.reason==='ALREADY_ATTEMPTED'));
});

test('Agent source preparation preserves scaffold identity and reuses the exact pure helpers without copying credentials',async()=>{
  await mkdir(join(root,'output'),{recursive:true});const directory=await mkdtemp(join(root,'output','circuit-agent-test-'));
  try{
    for(const [name,text] of Object.entries({'circuit.toml':`agentId = "${circuitIds.agent}"\nname = "Controlled scaffold"\n`,'index.ts':'old source','DESCRIPTION.md':'old description','tsconfig.json':'{}','package.json':'{}','bun.lock':'controlled-lock'}))await writeFile(join(directory,name),text);
    const child=spawnSync(process.execPath,['scripts/prepare-circuit-advisory-agent.mjs','--directory',directory],{cwd:root,encoding:'utf8'});
    assert.equal(child.status,0,child.stderr);const manifest=JSON.parse(await readFile(join(directory,'aftercheck-source-manifest.json'),'utf8'));
    assert.equal(manifest.agentId,circuitIds.agent);assert.equal(manifest.sdkCheckExecuted,false);assert.equal(manifest.uploaded,false);
    assert.equal(await readFile(join(directory,'shared/json-codec.ts'),'utf8'),await readFile(join(root,'src/json-codec.ts'),'utf8'));
    assert.ok(!(await readFile(join(directory,'client.ts'),'utf8')).includes('../../src/'));
    assert.equal(await readFile(join(directory,'bun.lock'),'utf8'),'controlled-lock');
    assert.match(await readFile(join(directory,'circuit.toml'),'utf8'),new RegExp(circuitIds.agent));
    const repeated=spawnSync(process.execPath,['scripts/prepare-circuit-advisory-agent.mjs','--directory',directory],{cwd:root,encoding:'utf8'});
    assert.notEqual(repeated.status,0);
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('Agent preparation refuses private runtime state and symlink destinations',async()=>{
  await mkdir(join(root,'output'),{recursive:true});const directory=await mkdtemp(join(root,'output','circuit-agent-private-'));
  const linked=directory+'-link';
  try{
    await writeFile(join(directory,'.env'),'CONTROLLED_SECRET_DO_NOT_COPY');
    const child=spawnSync(process.execPath,['scripts/prepare-circuit-advisory-agent.mjs','--directory',directory],{cwd:root,encoding:'utf8'});
    assert.notEqual(child.status,0);assert.ok(!child.stderr.includes('CONTROLLED_SECRET_DO_NOT_COPY'));
    await symlink(directory,linked,'dir');
    const rejected=spawnSync(process.execPath,['scripts/prepare-circuit-advisory-agent.mjs','--directory',linked],{cwd:root,encoding:'utf8'});
    assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/Symlink/);
  }finally{await rm(linked,{force:true});await rm(directory,{recursive:true,force:true});}
});
