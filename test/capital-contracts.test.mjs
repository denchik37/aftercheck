import test from 'node:test';
import assert from 'node:assert/strict';
import {capitalCapacity,capitalLaneIdentity,createSharedPolicy,parseSharedPolicy,parseCapitalConfig,parseCapitalCommand} from '../src/capital-contracts.ts';
const hash='0x'+'11'.repeat(32),account='0x'+'12'.repeat(20),asset='0x'+'34'.repeat(20);
const config={schemaVersion:'aftercheck.capital-config.v1',coordinationDomain:'contract-test',sourceClass:'SYNTHETIC',
  environment:{schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,genesisHash:hash,instanceId:'synthetic-contract-test',forkOrigin:null},account,inputAsset:asset,maxOutstanding:16};
test('capital conservation uses exact integer strings and preserves deficit independently of display precision',()=>{
  assert.deepEqual(capitalCapacity('100','40',[{requestedDebitRaw:'40',state:'HELD_UNHANDED'}]),{
    balanceRaw:'100',reserveFloorRaw:'40',outstandingRaw:'40',signedCapacityRaw:'20',advisoryAvailableRaw:'20',deficitRaw:'0',conservativeDoubleCountingPossible:false});
  const after=capitalCapacity('60','40',[{requestedDebitRaw:'40',state:'CLOSED_SETTLED'}]);
  assert.equal(after.advisoryAvailableRaw,'20');
  const uncertain=capitalCapacity('75','40',[{requestedDebitRaw:'40',state:'SUBMISSION_UNCERTAIN'}]);
  assert.equal(uncertain.signedCapacityRaw,'-5');assert.equal(uncertain.deficitRaw,'5');assert.equal(uncertain.conservativeDoubleCountingPossible,true);
  for(const amount of ['01','1e18','-1',1,((1n<<256n)).toString()])assert.throws(()=>capitalCapacity(amount,'0',[]));
});
test('lane identity binds domain, environment, chain, account and asset without policy/agent partitions',async()=>{
  const a=await capitalLaneIdentity(config),again=await capitalLaneIdentity(structuredClone(config));assert.equal(a.laneId,again.laneId);
  for(const change of [{coordinationDomain:'different-domain'},{account:asset},{inputAsset:account},
    {environment:{...config.environment,instanceId:'synthetic-other-instance'}},{environment:{...config.environment,chainId:31338}}])
    assert.notEqual((await capitalLaneIdentity({...config,...change})).laneId,a.laneId);
  assert.throws(()=>parseCapitalConfig({...config,agentId:'partition'}));
  assert.throws(()=>parseCapitalConfig({...config,sourceClass:'LOCAL_EVM'}),/NAMESPACE/);
});
test('shared policy is sealed, immutable and bounded; actor identities cannot widen through duplicate entries',async()=>{
  const lane=await capitalLaneIdentity(config),p=await createSharedPolicy({schemaVersion:'aftercheck.shared-capital-policy.v1',laneId:lane.laneId,
    revision:1,ownerActorId:'operator',profileRef:hash,reserveFloorRaw:'40',maxSnapshotAgeSeconds:300,
    permittedActors:[{actorId:'clock',maxDebitRaw:'40',strategy:'CLOCK'}],createdAt:100,finalityRule:'SYNTHETIC'});
  assert.equal((await parseSharedPolicy(p)).id,p.id);assert(Object.isFrozen(p.permittedActors));
  await assert.rejects(parseSharedPolicy({...p,reserveFloorRaw:'0'}),/DIGEST/);
  const {id,...payload}=p;await assert.rejects(createSharedPolicy({...payload,permittedActors:[...payload.permittedActors,...payload.permittedActors]}),/DUPLICATE_ACTOR/);
  await assert.rejects(createSharedPolicy({...payload,maxSnapshotAgeSeconds:0}),/LIMITS/);
});
test('mutation schemas reject supplied debit, claimed ALLOW, alternate lane and unsafe revisions',()=>{
  const valid={kind:'ASSESS_AND_HOLD',operationId:'op-1',expectedJournalHead:hash,idempotencyKey:'request-1',expectedLaneRevision:1};
  assert.deepEqual({...parseCapitalCommand(valid)},valid);
  for(const extra of [{holdRaw:'1'},{decision:'ALLOW_ADVISORY'},{laneId:hash},{now:100}])assert.throws(()=>parseCapitalCommand({...valid,...extra}));
  assert.throws(()=>parseCapitalCommand({...valid,expectedLaneRevision:Number.MAX_SAFE_INTEGER}));
});
