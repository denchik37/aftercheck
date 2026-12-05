import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCircuitAdvisoryController} from '../src/circuit/advisory-controller.mjs';
import {canonicalJson} from '../src/json-codec.ts';
import {parseOutcomePolicy,outcomeDigest} from '../src/outcome-contracts.ts';
import {normalizeCircuitLink} from '../src/circuit-contracts.ts';
import {createCircuitAdvisoryRequest,parseCircuitAdvisoryResponse,CIRCUIT_ADVISORY_REQUEST_SCHEMA} from '../src/circuit-advisory-contracts.ts';
import {circuitRaw,circuitContext,circuitIds,circuitObservedAt as epoch} from './helpers/circuit-fixture.mjs';

// Controlled trusted-port fixtures only. LIVE flags exercise guards, not an
// actual provider association. The deliberately DIFFERENT process/session UUIDs
// ensure the controller never infers that those namespaces are interchangeable.
const owner='a'.repeat(64),connection='b'.repeat(64),processId='90000000-0000-4000-8000-000000000001';
const experiment='70000000-0000-4000-8000-000000000001',event='80000000-0000-4000-8000-000000000001';
const proposal={kind:'swap',provenance:'AGENT_AUTHORED_INCOMPLETE_INTENT',fromSymbol:'TEST-USDC',toSymbol:'TEST-ETH',amountDecimal:'10.00',
  network:null,tokenIn:null,tokenOut:null,recipient:null,quote:null,preparedAction:null};
function ownerPolicy(){return parseOutcomePolicy({schemaVersion:'aftercheck.outcome-policy.v1',policyId:'synthetic-evidence-request-policy',revision:1,
  provenance:'RECORDED_PROSPECTIVELY_LOCAL',chainId:31337,account:'0x'+'aa'.repeat(20),recipient:'0x'+'bb'.repeat(20),
  tokenIn:'0x'+'11'.repeat(20),tokenOut:'0x'+'22'.repeat(20),maxInputRaw:'500',minOutputRaw:'350',
  profileId:'uniswap-universal-router-2.1.2-v3-single-exact-in',router:'0x'+'99'.repeat(20),quoteMaxAgeSeconds:60,createdAt:epoch-300,expiresAt:epoch+600});}
async function fixture(options={}){
  const state={now:epoch,alive:true,activePolicy:true,connectionId:connection,status:'CONNECTED',observationStatus:'CURRENT',
    raw:circuitRaw(),provenance:'LIVE_PROVIDER_OBSERVATION',bindingProcess:processId,bindingAgent:circuitIds.agent,bindingSession:circuitIds.session,
    bindingOwner:owner,bindingProvenance:'LIVE_PROVIDER_OBSERVATION',bindingDigest:'0x'+'ca'.repeat(32),calls:{policy:0,binding:0,observation:0,commit:0},
    receipts:options.receipts??new Map(),...options.state};
  const policy=ownerPolicy(),policyDigest=await outcomeDigest(policy);
  const ports={enabled:true,now:()=>state.now*1000,
    operatorSessionAlive:id=>state.alive&&id===owner,
    resolvePolicy:async()=>{state.calls.policy++;return {active:state.activePolicy,policy};},
    resolveBinding:async()=>{state.calls.binding++;return {schemaVersion:'aftercheck.circuit-process-session-binding.v1',ownerSessionId:state.bindingOwner,
      provenance:state.bindingProvenance,agentId:state.bindingAgent,processId:state.bindingProcess,sessionId:state.bindingSession,
      observedAt:epoch,evidenceDigest:state.bindingDigest};},
    resolveObservation:async()=>{state.calls.observation++;return {ownerSessionId:owner,connectionId:state.connectionId,status:state.status,
      observationStatus:state.observationStatus,mode:'PAPER_ONLY',snapshot:normalizeCircuitLink(state.raw,{...circuitContext(),provenance:state.provenance})};},
    commitReceipt:async receipt=>{state.calls.commit++;const previous=state.receipts.get(receipt.experimentId);
      if(previous&&previous.receiptDigest!==receipt.receiptDigest)throw new Error('DURABLE_RECEIPT_CONFLICT');
      if(!previous)state.receipts.set(receipt.experimentId,receipt);return {committed:true,receiptDigest:receipt.receiptDigest};},
    ...options.ports};
  const controller=createCircuitAdvisoryController(ports);
  const admission={ownerSessionId:owner,confirmed:true,experimentId:experiment,proposalId:circuitIds.proposal,agentId:circuitIds.agent,
    sessionId:circuitIds.session,processId,policyDigest,proposal,expiresAt:epoch+240};
  return {state,ports,controller,admission,policy,policyDigest};
}
async function request(admission,changes={}){
  return createCircuitAdvisoryRequest({schemaVersion:CIRCUIT_ADVISORY_REQUEST_SCHEMA,experimentId:admission.experimentId,proposalId:admission.proposalId,
    agentId:admission.agentId,processId:admission.processId,eventId:event,policyDigest:admission.policyDigest,proposal:admission.proposal,...changes});
}
function http(token,body){return {method:'POST',path:'/api/circuit/advisory',authorization:'Bearer '+token,origin:null,cookie:null,
  contentType:'application/json',contentEncoding:null,body:canonicalJson(body)};}

test('Unconfigured controller is disabled and never invokes an admission port or exposes an endpoint',async()=>{
  const controller=createCircuitAdvisoryController();
  assert.deepEqual(controller.status(),{enabled:false,mounted:false,grants:0,pending:0,uncertain:0,executionAuthority:'NONE',providerCalls:0});
  await assert.rejects(controller.admit({}),/DISABLED/);
  assert.equal((await controller.handle({})).status,404);
  assert.throws(()=>createCircuitAdvisoryController({enabled:true}),/TRUSTED_PORTS_REQUIRED/);
});

test('Independent mapped identities, actual policy lookup and fresh wallet-free evidence admit one scoped WAIT response',async()=>{
  const f=await fixture(),capability=await f.controller.admit(f.admission),req=await request(f.admission);
  assert.notEqual(f.admission.processId,f.admission.sessionId);assert.match(capability.token,/^[A-Za-z0-9_-]{43}$/);
  const result=await f.controller.handle(http(capability.token,req));assert.equal(result.status,200,result.body);
  const receipt=await parseCircuitAdvisoryResponse(result.body,req,epoch);
  assert.equal(receipt.action,'WAIT');assert.equal(receipt.financialProjection.policyVerdict,'UNKNOWN');
  assert.equal(receipt.financialProjection.fourValues.ownerMinimum.reasonCode,'NO_BOUND_OWNER_POLICY');
  assert.equal(receipt.reservation,null);assert.equal(receipt.executionAuthorized,false);
  assert.equal(f.state.calls.commit,1);assert.equal(f.controller.status().mounted,false);assert.equal(f.controller.status().providerCalls,0);
  const stored=[...f.state.receipts.values()][0];
  assert.equal(stored.admittedSessionId,circuitIds.session);assert.equal(stored.request.processId,processId);
  assert.equal(stored.delivery,'RESPONSE_COMPUTED_NOT_CONSUMPTION_PROOF');
  const text=canonicalJson(stored);for(const secret of [capability.token,owner,connection])assert.ok(!text.includes(secret));
  assert.equal(Object.keys(result.headers).some(k=>k.toLowerCase().startsWith('access-control')),false);
  f.controller.close();
});

test('Confirmation, active registered policy and live operator identity are mandatory before issuance',async()=>{
  for(const mutate of [f=>{f.admission.confirmed=false;},f=>{f.state.activePolicy=false;},f=>{f.state.alive=false;},
    f=>{f.admission.policyDigest='0x'+'dd'.repeat(32);},f=>{f.admission.ownerSessionId='c'.repeat(64);},
    f=>{f.admission.expiresAt=epoch+301;},f=>{f.admission.expiresAt=epoch;}]){
    const f=await fixture();mutate(f);await assert.rejects(f.controller.admit(f.admission));assert.equal(f.state.calls.commit,0);f.controller.close();
  }
});

test('Body-supplied identity assertions cannot replace the independent provider binding resolver',async()=>{
  for(const mutate of [f=>{f.state.bindingProcess=circuitIds.session;},f=>{f.state.bindingAgent=experiment;},f=>{f.state.bindingSession=processId;},
    f=>{f.state.bindingOwner='c'.repeat(64);},f=>{f.state.bindingProvenance='SYNTHETIC_FIXTURE';},
    f=>{f.admission.bindingVerified=true;},f=>{f.admission.evidenceDigest='0x'+'aa'.repeat(32);}]){
    const f=await fixture();mutate(f);await assert.rejects(f.controller.admit(f.admission));f.controller.close();
  }
});

test('Stale, synthetic, stopped, errored, missing-wallet and real-wallet observations cannot admit the experiment',async()=>{
  for(const mutate of [f=>{f.state.now=epoch+61;},f=>{f.state.provenance='SYNTHETIC_FIXTURE';},f=>{f.state.raw.sessions[0].status='stopped';},
    f=>{f.state.raw.sessions[0].error='provider fault';},f=>{delete f.state.raw.sessions[0].walletId;},f=>{f.state.raw.sessions[0].walletId=7;},
    f=>{f.state.raw.wallets=[{id:7}];},f=>{f.state.status='DISCONNECTED';},f=>{f.state.observationStatus='STALE';},
    f=>{f.state.raw.permitExpiresAt='2026-12-05T08:01:00Z';}]){
    const f=await fixture();mutate(f);await assert.rejects(f.controller.admit(f.admission));assert.equal(f.state.calls.commit,0);f.controller.close();
  }
});

test('The bearer surface rejects browser authority, alternate paths, malformed input and unrelated credentials',async()=>{
  for(const mutate of [r=>{r.origin='https://attacker.invalid';},r=>{r.cookie='tower-session=not-agent-authority';},r=>{r.method='GET';},
    r=>{r.path+='/elsewhere';},r=>{r.path+='?token=forbidden';},r=>{r.authorization='Bearer '+'x'.repeat(43);},
    r=>{r.contentEncoding='gzip';},r=>{r.contentType='text/plain';},r=>{r.body='{broken';},r=>{r.body='x'.repeat(8193);},
    r=>{r.body=r.body.replace('"agentId":','"agentId":"duplicate","agentId":');}]){
    const f=await fixture(),cap=await f.controller.admit(f.admission),req=await request(f.admission),input=http(cap.token,req);mutate(input);
    const result=await f.controller.handle(input);assert.notEqual(result.status,200);assert.equal(f.state.calls.commit,0);
    assert.ok(!result.body.includes(cap.token));f.controller.close();
  }
});

test('A validly hashed request cannot change the confirmed proposal, policy, process or agent scope',async()=>{
  for(const changes of [{proposalId:experiment},{processId:circuitIds.session},{agentId:experiment},{policyDigest:'0x'+'dd'.repeat(32)},
    {proposal:{...proposal,amountDecimal:'99'}}]){
    const f=await fixture(),cap=await f.controller.admit(f.admission),req=await request(f.admission,changes);
    const result=await f.controller.handle(http(cap.token,req));assert.notEqual(result.status,200);assert.equal(f.state.calls.commit,0);f.controller.close();
  }
});

test('Identical replay returns original bytes without another receipt, while a changed event cannot renew the decision',async()=>{
  const f=await fixture(),cap=await f.controller.admit(f.admission),req=await request(f.admission),input=http(cap.token,req);
  const first=await f.controller.handle(input);assert.equal(first.status,200);
  f.state.now=epoch+10;const repeated=await f.controller.handle(input);assert.equal(repeated.status,200);assert.equal(repeated.body,first.body);assert.equal(f.state.calls.commit,1);
  const changed=await request(f.admission,{eventId:experiment});assert.equal((await f.controller.handle(http(cap.token,changed))).status,409);
  assert.equal(f.state.calls.commit,1);
  f.state.now=epoch+60;assert.equal((await f.controller.handle(input)).status,410);assert.equal(f.state.calls.commit,1);f.controller.close();
});

test('Concurrent calls cannot compute or persist a second decision while the receipt is pending',async()=>{
  let release,entered;const pending=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
  const f=await fixture({ports:{commitReceipt:async receipt=>{entered();await pending;return {committed:true,receiptDigest:receipt.receiptDigest};}}});
  const cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
  const first=f.controller.handle(input);await started;
  assert.equal((await f.controller.handle(input)).status,409);assert.equal(f.controller.status().uncertain,1);
  release();assert.equal((await first).status,200);f.controller.close();
});

test('Receipt failure or false acknowledgement consumes the capability without disclosing the upstream error',async()=>{
  for(const commitReceipt of [async()=>{throw new Error('PRIVATE-UPSTREAM-DETAIL');},async()=>{throw new Error('CIRCUIT_ADVISORY_PRIVATE_UPSTREAM_DETAIL');},
    async()=>({committed:false,receiptDigest:'0x'+'aa'.repeat(32)})]){
    const f=await fixture({ports:{commitReceipt}}),cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
    const first=await f.controller.handle(input);assert.equal(first.status,503);assert.ok(!first.body.includes('PRIVATE-UPSTREAM-DETAIL'));assert.ok(!first.body.includes('PRIVATE_UPSTREAM_DETAIL'));assert.ok(!first.body.includes(cap.token));
    assert.equal(f.controller.status().uncertain,1);assert.equal((await f.controller.handle(input)).status,409);f.controller.close();
  }
});

test('Connection loss, policy revocation and changed provider binding revoke cached authority permanently',async()=>{
  for(const mutation of [f=>{f.state.alive=false;},f=>{f.state.status='DISCONNECTED';},f=>{f.state.connectionId='d'.repeat(64);},
    f=>{f.state.activePolicy=false;},f=>{f.state.bindingDigest='0x'+'dd'.repeat(32);}]){
    const f=await fixture(),cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
    assert.equal((await f.controller.handle(input)).status,200);mutation(f);assert.notEqual((await f.controller.handle(input)).status,200);
    Object.assign(f.state,{alive:true,status:'CONNECTED',connectionId:connection,activePolicy:true,bindingDigest:'0x'+'ca'.repeat(32)});
    assert.notEqual((await f.controller.handle(input)).status,200);assert.equal(f.state.calls.commit,1);f.controller.close();
  }
});

test('Disconnect during durable commit cannot deliver the already computed response',async()=>{
  let release,entered;const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
  const f=await fixture({ports:{commitReceipt:async receipt=>{entered();await gate;return {committed:true,receiptDigest:receipt.receiptDigest};}}});
  const cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission)),running=f.controller.handle(input);
  await started;f.state.status='DISCONNECTED';release();const result=await running;assert.notEqual(result.status,200);assert.ok(!result.body.includes('financialProjection'));
  f.state.status='CONNECTED';assert.notEqual((await f.controller.handle(input)).status,200);f.controller.close();
});

test('Liveness is a required synchronous boolean, never a truthy value, Promise or thenable',async()=>{
  for(const port of [()=>Promise.resolve(true),()=>Promise.reject(new Error('PRIVATE_LIVENESS_ERROR')),()=>({then(){throw new Error('must not invoke');}}),()=>1,()=>undefined]){
    const f=await fixture({ports:{operatorSessionAlive:port}});
    await assert.rejects(f.controller.admit(f.admission),/SYNCHRONOUS_LIVENESS_REQUIRED/);assert.equal(f.state.calls.commit,0);f.controller.close();
  }
});

test('Revoke or close during a delayed final liveness result cannot return a committed response',async()=>{
  // After commit the old implementation checked liveness at the beginning/end
  // of facts(), then awaited a final liveness result before setting READY.
  // Exercise that exact third check and the outer response-return boundary.
  for(const finalCheck of [3,4])for(const action of ['revoke','close']){
    let committed=false,checks=0,resolveLiveness,notify;
    const waiting=new Promise(resolve=>{notify=resolve;});
    const f=await fixture({ports:{operatorSessionAlive:id=>{
      if(committed&&++checks===finalCheck){
        const deferred=new Promise(resolve=>{resolveLiveness=resolve;});notify();return deferred;
      }
      return id===owner;
    },commitReceipt:async receipt=>{committed=true;return {committed:true,receiptDigest:receipt.receiptDigest};}}});
    const cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission)),running=f.controller.handle(input);
    await Promise.race([waiting,running]);assert.equal(typeof resolveLiveness,'function','final liveness boundary must be reached');
    if(action==='revoke')f.controller.revoke(owner,experiment);else f.controller.close();
    resolveLiveness(true);
    const result=await running;assert.notEqual(result.status,200);assert.ok(!result.body.includes('financialProjection'));
    assert.notEqual((await f.controller.handle(input)).status,200);f.controller.close();
  }
});

test('Synchronous final liveness reentrancy cannot revive revoked response or capability issuance',async()=>{
  for(const action of ['revoke','close']){
    let committed=false,checks=0,f;
    f=await fixture({ports:{operatorSessionAlive:id=>{
      if(committed&&++checks===3){if(action==='revoke')f.controller.revoke(owner,experiment);else f.controller.close();}
      return id===owner;
    },commitReceipt:async receipt=>{committed=true;return {committed:true,receiptDigest:receipt.receiptDigest};}}});
    const cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
    const result=await f.controller.handle(input);assert.notEqual(result.status,200);assert.ok(!result.body.includes('financialProjection'));f.controller.close();
  }
  for(const finalCheck of [3,4])for(const action of ['revoke','close']){
    let checks=0,f;
    f=await fixture({ports:{operatorSessionAlive:id=>{
      if(++checks===finalCheck){if(action==='revoke')f.controller.revoke(owner,experiment);else f.controller.close();}
      return id===owner;
    }}});
    await assert.rejects(f.controller.admit(f.admission));assert.equal(checks,finalCheck);assert.equal(f.state.calls.commit,0);f.controller.close();
  }
});

test('A hanging persistence port is bounded, remains uncertain and cannot later revive the capability',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let release,entered;
  const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
  const f=await fixture({ports:{commitReceipt:async receipt=>{entered();await gate;return {committed:true,receiptDigest:receipt.receiptDigest};}}});
  const cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission)),running=f.controller.handle(input);
  await started;t.mock.timers.tick(4000);const result=await running;assert.equal(result.status,503);assert.match(result.body,/DEADLINE/);assert.equal(f.controller.status().uncertain,1);
  release();await new Promise(resolve=>setImmediate(resolve));assert.equal((await f.controller.handle(input)).status,409);f.controller.close();
});

test('Explicit revoke is owner-scoped; expiry and restart forget capabilities without replaying evidence as authority',async()=>{
  const f=await fixture(),cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
  assert.throws(()=>f.controller.revoke('c'.repeat(64),experiment));f.controller.revoke(owner,experiment);assert.notEqual((await f.controller.handle(input)).status,200);
  await assert.rejects(f.controller.admit(f.admission),/ALREADY_REGISTERED/);f.controller.close();
  const restarted=createCircuitAdvisoryController(f.ports);assert.equal((await restarted.handle(input)).status,401);restarted.close();
  const expired=await fixture(),expiredCap=await expired.controller.admit(expired.admission);expired.state.now=epoch+240;
  assert.equal((await expired.controller.handle(http(expiredCap.token,await request(expired.admission)))).status,410);expired.controller.close();
});

test('A real fsynced receipt survives controller restart and rejects a conflicting renewed response',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'aftercheck-advisory-receipt-')),path=join(directory,'receipt.json');let writes=0;
  const sink=async receipt=>{
    let handle;
    try{
      handle=await open(path,'wx',0o600);await handle.writeFile(canonicalJson(receipt)+'\n');await handle.sync();writes++;
      const parent=await open(directory,'r');try{await parent.sync();}finally{await parent.close();}
    }catch(error){
      if(error.code!=='EEXIST')throw error;
      const old=JSON.parse(await readFile(path,'utf8'));if(old.receiptDigest!==receipt.receiptDigest)throw new Error('DURABLE_RECEIPT_CONFLICT');
    }finally{await handle?.close();}
    return {committed:true,receiptDigest:receipt.receiptDigest};
  };
  try{
    const f=await fixture({ports:{commitReceipt:sink}}),cap=await f.controller.admit(f.admission),input=http(cap.token,await request(f.admission));
    assert.equal((await f.controller.handle(input)).status,200);f.controller.close();
    const stored=await readFile(path,'utf8');assert.ok(!stored.includes(cap.token));assert.ok(!stored.includes(owner));assert.equal(writes,1);
    const next=await fixture({state:{now:epoch+1},ports:{commitReceipt:sink}}),newCap=await next.controller.admit(next.admission);
    assert.equal((await next.controller.handle(http(newCap.token,await request(next.admission)))).status,503);assert.equal(next.controller.status().uncertain,1);
    assert.equal(await readFile(path,'utf8'),stored);assert.equal(writes,1);next.controller.close();
  }finally{await rm(directory,{recursive:true,force:true});}
});
