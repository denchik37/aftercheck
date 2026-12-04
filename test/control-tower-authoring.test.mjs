import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectTowerDraft, defaultTowerDraft, TowerAuthoringStore} from '../src/control-tower/authoring.ts';
import {capitalLaneIdentity} from '../src/capital-contracts.ts';
import {initializeCapitalStore, CapitalStore} from '../src/capital-store.ts';
import {config, reference, T} from './helpers/capital-fixture.mjs';

const lane = await capitalLaneIdentity(config);
const identity = {environmentId:lane.environmentId,chainId:31337,address:config.inputAsset,decimals:18};
const unit = 10n ** 18n;
test('CT-02 obligation projection uses exact declared test-asset units and independent expected reserve', () => {
  const d = projectTowerDraft(defaultTowerDraft(identity,T),identity,1,T);
  assert.equal(d.summary.obligationsRaw,(350000n*unit).toString());
  assert.equal(d.summary.reserveFloorRaw,(400000n*unit).toString());
  assert.equal(d.maxTradeRaw,(400000n*unit).toString());
  const input = defaultTowerDraft(identity,T);
  input.obligations[0].amountDecimal = '9007199254740993.000000000000000001';
  const large = projectTowerDraft(input,identity,2,T);
  assert.equal(large.obligations[0].amountRaw,'9007199254740993000000000000000001');
  assert.equal(large.summary.reserveFloorRaw,'9007199254890993000000000000000001');
});
test('CT-02 mixed identities, precision, negatives, overflow and invented actors are rejected', () => {
  for (const change of [
    d=>d.asset.chainId=1, d=>d.asset.environmentId='0x'+'aa'.repeat(32),
    d=>d.asset.address='0x'+'aa'.repeat(20), d=>d.asset.decimals=6,
    d=>d.obligations[0].amountDecimal='0.0000000000000000001',
    d=>d.obligations[0].amountDecimal='-1',d=>d.obligations[0].amountDecimal='1e6',
    d=>d.obligations[0].amountDecimal='1,000',d=>d.obligations[0].amountDecimal=1,
    d=>d.obligations[0].amountDecimal=(1n<<256n).toString(),
    d=>d.enabledAgents=['unauthorized'],d=>d.enabledAgents=['clock','clock'],
    d=>d.obligations[1].id=d.obligations[0].id,d=>d.asset.symbol='USD',
    d=>d.obligations[0].sourceLabel='bad\nlabel'
  ]) {const d=defaultTowerDraft(identity,T);change(d);assert.throws(()=>projectTowerDraft(d,identity,1,T));}
  const whole={...identity,decimals:0}, d=defaultTowerDraft(whole,T);
  d.obligations=[{...d.obligations[0],amountDecimal:((1n<<256n)-1n).toString()}];d.bufferDecimal='1';
  assert.throws(()=>projectTowerDraft(d,whole,1,T),'Aggregate overflow rejected separately from each input');
});
test('CT-02/03 durable review-to-policy binding recovers activation committed before application acknowledgement', async t => {
  const dir=await mkdtemp(join(tmpdir(),'tower-authoring-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const initialized=await initializeCapitalStore(join(dir,'capital'),config,[{actorId:'operator',role:'OPERATOR'},{actorId:'clock',role:'AGENT'},{actorId:'echo',role:'AGENT'},{actorId:'tide',role:'AGENT'}]);
  const token=initialized.credentials[0].token;
  const capital=new CapitalStore(join(dir,'capital'),{clock:()=>T});t.after(()=>capital.close());
  let authoring=new TowerAuthoringStore(join(dir,'authoring'),identity,T);
  assert.equal(authoring.view(capital.read(token)).history.length,0);
  const review=await authoring.review(capital.read(token),reference.profile.digest,1,T);
  const activation=authoring.prepareActivation(review.id,capital.read(token),T);
  assert.equal(authoring.view(capital.read(token)).history[0].status,'PENDING');
  const result=await capital.execute(token,{kind:'ACTIVATE_POLICY',policy:review.policy,expectedLaneRevision:0,idempotencyKey:'reviewed-activation'});
  assert.equal(result.decision,'ACCEPTED');
  // Simulate process loss before finishActivation, then reopen the independent record store.
  authoring.close();authoring=new TowerAuthoringStore(join(dir,'authoring'),identity,T);t.after(()=>authoring.close());
  const history=authoring.view(capital.read(token)).history;
  assert.equal(history[0].id,activation.id);assert.equal(history[0].status,'ACTIVE');
  assert.equal(history[0].reasonCode,null,'No fabricated acknowledgement');
  assert.equal(history[0].review.draft.summary.reserveFloorRaw,(400000n*unit).toString());
  const before=authoring.read();
  const edited=structuredClone(before.draft.input);edited.bufferDecimal='60000';
  authoring.saveDraft(edited,before.revision,T);
  assert.equal(authoring.view(capital.read(token)).history[0].policyId,review.policy.id);
  assert.equal(capital.read(token).policies[0].reserveFloorRaw,(400000n*unit).toString(),'Editing never changes active capital policy');
  assert.throws(()=>authoring.prepareActivation(review.id,capital.read(token),T),/REVIEW_REQUIRED/);
  assert.throws(()=>authoring.saveDraft(edited,before.revision,T),/STALE_AUTHORING/);
});
test('CT-03/10 request retry returns a historical result, changed payload conflicts, unfinished requests survive restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'tower-requests-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  let store=new TowerAuthoringStore(dir,identity,T);
  const request={kind:'RUN_AGENT',actorId:'clock',expectedLaneRevision:2,idempotencyKey:'same'};
  assert.equal(store.beginRequest('same',request).fresh,true);
  store.finishRequest('same',{decision:'ACCEPTED',executionAuthorized:false});
  assert.deepEqual(JSON.parse(JSON.stringify(store.beginRequest('same',request))),{fresh:false,status:'COMPLETED',historicalResult:{decision:'ACCEPTED',executionAuthorized:false}});
  assert.throws(()=>store.beginRequest('same',{...request,actorId:'echo'}),/IDEMPOTENCY_CONFLICT/);
  store.beginRequest('uncertain',{...request,idempotencyKey:'uncertain'});store.close();
  store=new TowerAuthoringStore(dir,identity,T);t.after(()=>store.close());
  const retry=store.beginRequest('uncertain',{...request,idempotencyKey:'uncertain'});
  assert.equal(retry.fresh,false);assert.equal(retry.status,'STARTED');assert.equal(retry.historicalResult,null);
});
