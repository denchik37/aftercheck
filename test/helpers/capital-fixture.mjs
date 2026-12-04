/** Explicitly SYNTHETIC F3 tests, including synthesized quote and RPC responses.
 * Retained local runtime bytes exercise the real reviewed F1 profile. Nothing in
 * this helper is a new EVM execution, provider acquisition or consent record. */
import {capitalLaneIdentity, createCapitalSnapshot, createSharedPolicy} from '../../src/capital-contracts.ts';
import {createOperationJournal, captureOperationRecord, operationReferences} from '../../src/outcome-lineage.ts';
import {createIntent, recordQuote, prepareExecution} from '../../src/outcome-contracts.ts';
import {encodeOutcomeRouter, decodeOutcomeRouter} from '../../src/outcome-router.ts';
import {sealPreflightState} from '../../src/outcome-preflight-state.ts';
import {normalizedOutcomeAction} from '../../src/outcome-action-ports.ts';
import {loadRecord, rewriteRecord} from './outcome-record-fixture.mjs';

export const retained = await loadRecord(), T = retained.evaluatedAt, UNIT = 10n ** 18n;
export const H = byte => '0x' + byte.repeat(32);
export const q = n => '0x' + BigInt(n).toString(16);
export const word = n => '0x' + BigInt(n).toString(16).padStart(64, '0');
export const environment = {schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,
  genesisHash:H('11'),instanceId:'synthetic-capital-independent-review',forkOrigin:null};
export const config = {schemaVersion:'aftercheck.capital-config.v1',coordinationDomain:'capital-independent-review',
  sourceClass:'SYNTHETIC',environment,account:retained.operation.policy.account,inputAsset:retained.operation.policy.tokenIn,maxOutstanding:16};
export const initialBlock = {...structuredClone(retained.preflightState.block),parentHash:H('00'),transactions:[]};
export const tokenCode = retained.preflightState.state.find(row => row.key === 'tokenIn.code').result;
export const reference = await operationReferences(retained, environment);
export const expectation = {environment,account:config.account,inputAsset:config.inputAsset,sourceClass:'SYNTHETIC'};

export function observation(balance=100n*UNIT,block=initialBlock,ancestors=[],observedAt=T) {
  const context={blockHash:block.hash,requireCanonical:true};
  const row=(key,method,params,result)=>({key,method,params,result});
  const genesis={number:'0x0',hash:environment.genesisHash,parentHash:H('00'),timestamp:q(T-100),transactions:[]};
  return {schemaVersion:'aftercheck.capital-balance-observation.v1',sourceClass:'SYNTHETIC',environment,
    account:config.account,inputAsset:config.inputAsset,provider:'SYNTHETIC_TEST_INPUT',observedAt,calls:[
      row('chain','eth_chainId',[],q(31337)),row('genesis','eth_getBlockByNumber',['0x0',false],genesis),
      row('block','eth_getBlockByNumber',['latest',false],block),row('canonical','eth_getBlockByNumber',[block.number,false],structuredClone(block)),
      row('token.code','eth_getCode',[config.inputAsset,context],tokenCode),
      row('token.balance','eth_call',[{to:config.inputAsset,data:'0x70a08231'+config.account.slice(2).padStart(64,'0')},context],word(balance)),
      row('token.decimals','eth_call',[{to:config.inputAsset,data:'0x313ce567'},context],word(18)),
      ...ancestors.map((header,i)=>row('ancestor.'+i,'eth_getBlockByHash',[(i?ancestors[i-1]:block).parentHash,false],header))
    ]};
}

export async function fixtureOperation(operationId='independent-clock',actorId='clock',amountRaw=UNIT.toString()) {
  let full=await rewriteRecord(retained,{policy:{policyId:operationId},intent:{operationId,agentId:actorId,
    purpose:'Explicit synthetic financial-coordination fixture; no new execution or quote acquisition.'}});
  let record={...full,registrations:[],executionEvidence:null};
  if(BigInt(amountRaw)!==UNIT){
    const amount=BigInt(amountRaw),minimum=amount*99n/100n,quoted=amount*997n/1000n;
    const {policyId,policyDigest,...proposal}=record.operation.intent;
    const operation=await createIntent({...record.operation.policy,maxInputRaw:amount.toString(),minOutputRaw:minimum.toString()},
      {...proposal,amountInRaw:amount.toString()});
    const action=decodeOutcomeRouter(record.prepared.transaction.data,config.account).action;
    const transaction={...record.prepared.transaction,data:encodeOutcomeRouter({...action,recipient:action.recipientEncoded,
      amountInRaw:amount.toString(),amountOutMinimumRaw:minimum.toString(),minHopPriceX36:null})};
    const request={chainId:31337,swapper:config.account,recipient:operation.policy.recipient,tokenIn:operation.policy.tokenIn,
      tokenOut:operation.policy.tokenOut,amountInRaw:amount.toString()};
    const response={...JSON.parse(record.quote.responseText),amountInRaw:amount.toString(),amountOutRaw:quoted.toString(),transaction};
    response.simulation={...response.simulation,
      data:'0xc6a5026a'+operation.policy.tokenIn.slice(2).padStart(64,'0')+operation.policy.tokenOut.slice(2).padStart(64,'0')+
        word(amount).slice(2)+word(3000).slice(2)+word(0).slice(2),
      result:word(quoted)+response.simulation.result.slice(66)};
    const quote=await recordQuote(operation,{revision:1,acquiredAt:T,source:'LOCAL_EVM_SIMULATION',requestText:JSON.stringify(request),responseText:JSON.stringify(response)});
    const prepared=await prepareExecution(operation,quote,transaction,T);
    const {digest,...state}=structuredClone(record.preflightState);
    state.state.find(row=>row.key==='token.allowance').result=word(1000000n*UNIT);
    const permit=state.state.find(row=>row.key==='permit2.allowance');
    permit.result=word(1000000n*UNIT)+permit.result.slice(66);
    state.state.find(row=>row.key==='token.balance').result=word(1000000n*UNIT);
    record={operation,quote,prepared,preflightState:await sealPreflightState(state),evaluatedAt:T,registrations:[],executionEvidence:null};
    full=null; // No fabricated completed transaction for synthesized quantities.
  }
  const blank={...record,quote:null,prepared:null,preflightState:null};
  const initial=await createOperationJournal(environment,blank,{coordinationDomain:config.coordinationDomain,recordedAt:T,idempotencyKey:'intent'});
  const prepared=await captureOperationRecord(initial,record,{expectedHead:initial.head,recordedAt:T,idempotencyKey:'prepared'});
  const ports=await normalizedOutcomeAction(record,{journal:prepared,evaluatedAt:T});
  if(ports.admission.status!=='READY_FOR_COORDINATOR_CHECKS')throw new Error('CAPITAL_SYNTHETIC_FIXTURE_NOT_READY: '+ports.admission.reasonCodes.join(','));
  return {actorId,full,record,initial,prepared};
}

export async function fixturePolicy(laneId,overrides={}) {
  return createSharedPolicy({schemaVersion:'aftercheck.shared-capital-policy.v1',laneId,revision:1,ownerActorId:'operator',
    profileRef:reference.profile.digest,reserveFloorRaw:(40n*UNIT).toString(),maxSnapshotAgeSeconds:300,
    permittedActors:[{actorId:'clock',maxDebitRaw:(40n*UNIT).toString(),strategy:'CLOCK'},
      {actorId:'echo',maxDebitRaw:(40n*UNIT).toString(),strategy:'ECHO'}],createdAt:T,finalityRule:'SYNTHETIC',...overrides});
}
export async function fixtureSnapshot(laneId,balance=100n*UNIT,previousSnapshotId=null,block=initialBlock,ancestors=[],observedAt=T) {
  return createCapitalSnapshot({schemaVersion:'aftercheck.capital-snapshot.v1',laneId,previousSnapshotId,observation:observation(balance,block,ancestors,observedAt)});
}
export async function fixtureCapital({balanceRaw=(100n*UNIT).toString(),reserveFloorRaw=(40n*UNIT).toString(),
  amounts=[(40n*UNIT).toString(),(35n*UNIT).toString()]}={}) {
  const lane=await capitalLaneIdentity(config),actors=['clock','echo','tide'];
  if(amounts.length<1||amounts.length>3)throw new Error('CAPITAL_FIXTURE_ACTORS');
  const operations=await Promise.all(amounts.map((raw,i)=>fixtureOperation('synthetic-'+actors[i],actors[i],String(raw))));
  const policy=await fixturePolicy(lane.laneId,{reserveFloorRaw,permittedActors:actors.slice(0,amounts.length).map((actorId,i)=>({actorId,
    maxDebitRaw:String(amounts[i]),strategy:['CLOCK','ECHO','TIDE'][i]}))});
  const snapshot=await fixtureSnapshot(lane.laneId,BigInt(balanceRaw));
  return {config,policy,snapshot,operations,journals:operations.map(o=>o.prepared),T,initialBlock};
}
