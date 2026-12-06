// V2 evidence-bound presentation guards retained for the F6 native workspace.
// The former scene controller is superseded; these guards still require real recomputed facts.
import {countsAgainstCapacity} from './demo-assets/capital-contracts.js';

export const STORY_SCENES = [
  ['payday','Your mandate',5,'Begin the treasury scenario →'],
  ['requests','Three agents',5,'Check Clock’s transaction →'],
  ['protection','The hidden gap',7,'Follow the fresh preparation →'],
  ['fresh','Same instructions',9,'Review the competing requests →'],
  ['allocation','Shared capital',11,'Inspect the separate experiment →'],
  ['adverse','Success ≠ policy',13,'Return to Clock’s outcome →'],
  ['outcome','Clock delivers',15,'Reconcile the treasury →'],
  ['ready','Payday ready',16,'Verify the evidence →'],
  ['verify','Verify it',16,'Explore the platform →']
];
// Fictional business context, explicitly separate from the exported shared policy.
export const STORY_OBLIGATIONS = Object.freeze([
  {label:'Payroll',raw:'250000000000000000000000'},
  {label:'Suppliers',raw:'100000000000000000000000'},
  {label:'Operating buffer',raw:'50000000000000000000000'}
]);
const sum = values => values.reduce((n,value)=>n+BigInt(value),0n);
const established = value => value?.status==='ESTABLISHED' ? value.amountRaw : null;

/** Display arithmetic only; all admission, hold lifecycle and verdicts are shared-engine outputs. */
export function storyFacts(display) {
  if(display?.historicalOnly!==true || display.executionAuthorized!==false || display.createsReservation!==false || display.currentCapacityEstablished!==false || !display.capital?.capacity)throw new Error('STORY_EVIDENCE_UNAVAILABLE');
  if(display.capital.status!=='ACTIVE' || display.capital.snapshot?.freshness!=='CURRENT' || !display.initialSnapshot ||
    display.identity?.source!=='LOCAL_EVM' || display.identity.inputAsset?.decimals!==18 || display.identity.outputAsset?.decimals!==18)throw new Error('STORY_CONTEXT_UNAVAILABLE');
  const c=display.capital.capacity, balance=BigInt(c.balanceRaw), held=BigInt(c.outstandingRaw);
  const commitments=display.capital.commitments.filter(r=>countsAgainstCapacity(r.state));
  if(balance<=0n || sum(commitments.map(r=>r.requestedDebitRaw))!==held || BigInt(c.deficitRaw)!==0n ||
    balance!==held+BigInt(c.reserveFloorRaw)+BigInt(c.advisoryAvailableRaw))throw new Error('STORY_ALLOCATION_UNAVAILABLE');
  const demand=sum(display.agents.map(a=>a.amountInRaw)),initial=BigInt(display.initialSnapshot.balanceRaw);
  const obligations=sum(STORY_OBLIGATIONS.map(x=>x.raw));
  return {balance:c.balanceRaw,reserve:c.reserveFloorRaw,held:c.outstandingRaw,available:c.advisoryAvailableRaw,
    uncommitted:(balance-held).toString(),commitments,demand:demand.toString(),initial:initial.toString(),
    initialCapacity:display.summary.initialCapacityRaw,hypotheticalRemaining:(initial-demand).toString(),
    hypotheticalReserveShortfall:(BigInt(c.reserveFloorRaw)-(initial-demand)).toString(),
    obligations:obligations.toString(),obligationsCovered:balance-held>=obligations,
    reserveMatchesScenario:BigInt(c.reserveFloorRaw)===obligations};
}

/** Qualify narrative assertions against already recomputed outputs. This does
 * not evaluate transactions or admit capital; unknown cases stay in Explore. */
export function assertStoryScene(display,scene,phase='echo',sample=null) {
  const expected=STORY_SCENES.find(s=>s[0]===scene)?.[2],f=storyFacts(display);
  const require=(ok,code)=>{if(!ok)throw new Error(code);};
  const actor=id=>display.operations.find(o=>o.actorId===id),agent=id=>display.agents.find(a=>a.actorId===id);
  const clock=actor('clock'),echo=actor('echo'),tide=actor('tide');
  const exact=v=>v?.status==='ESTABLISHED'&&typeof v.amountRaw==='string'&&/^(0|[1-9][0-9]*)$/.test(v.amountRaw);
  const comparison=(feedback,observed=false)=>['quotedOutput','ownerMinimum','effectiveEncodedMinimum',...(observed?['observedOutput']:[])].every(k=>exact(feedback?.comparison?.[k]));
  const outcome=(feedback,verdict)=>{const o=feedback?.reports?.outcome;return o?.binding==='MATCH'&&o.execution==='SUCCEEDED'&&o.support==='SUPPORTED'&&o.coverage==='COMPLETE'&&o.verdict===verdict&&comparison(feedback,true);};
  const held=id=>actor(id)?.reservation?.state==='HELD_UNHANDED'&&agent(id)?.result?.decision==='ACCEPTED';
  require(expected!==undefined&&display.sequence===(scene==='allocation'&&phase==='tide'?13:expected),'STORY_CHECKPOINT_MISMATCH');
  require(f.reserveMatchesScenario&&clock&&echo&&tide&&new Set(display.agents.map(a=>a.actorId)).size===3&&display.agents.length===3,'STORY_SCENARIO_UNAVAILABLE');
  if(scene==='payday'||scene==='requests'){
    require(f.held==='0'&&f.balance===f.initial&&display.agents.every(a=>BigInt(a.amountInRaw)<=BigInt(actor(a.actorId).ownerPolicy.maxInputRaw)),'STORY_REQUESTS_UNAVAILABLE');
    require(BigInt(f.demand)>BigInt(f.initialCapacity)&&BigInt(f.hypotheticalRemaining)>=0n&&BigInt(f.hypotheticalReserveShortfall)>0n,'STORY_COUNTERFACTUAL_UNAVAILABLE');
  }
  if(scene==='protection'){
    const b=clock.feedback;
    require(comparison(b)&&b.reports.preflight?.decision==='DENY'&&b.comparison.favorableQuoteProtectionGap===true&&exact(b.comparison.protectionGap)&&
      b.comparison.observedOutput?.amountRaw===null&&b.comparison.observedShortfall?.amountRaw===null&&clock.reservation===null&&agent('clock')?.result?.reasonCode==='F1_PROTECTION_GAP','STORY_PROTECTION_UNAVAILABLE');
  }
  if(scene==='fresh'){
    const b=clock.feedback,a=clock.history.find(h=>!h.currentPrepared)?.feedback;
    require(a&&comparison(a)&&comparison(b)&&a.reports.preflight?.decision==='DENY'&&b.reports.preflight?.decision==='ALLOW_ADVISORY'&&held('clock')&&
      a.references.policyDigest===b.references.policyDigest&&a.comparison.ownerMinimum.amountRaw===b.comparison.ownerMinimum.amountRaw&&
      a.references.quoteDigest!==b.references.quoteDigest&&a.references.preparedDigest!==b.references.preparedDigest&&
      exact(b.comparison.protectionGap)&&b.comparison.protectionGap.amountRaw==='0','STORY_POLICY_LINEAGE_UNAVAILABLE');
  }
  if(scene==='allocation'||scene==='adverse'){
    const r=agent('echo')?.result;
    require(held('clock')&&r?.decision==='DENIED'&&r.reasonCode==='INSUFFICIENT_CAPITAL'&&echo.reservation===null&&
      BigInt(r.requestedDebitRaw)>BigInt(r.capacityBefore.advisoryAvailableRaw),'STORY_COORDINATION_UNAVAILABLE');
    if(scene==='adverse'||phase==='tide')require(held('tide'),'STORY_TIDE_UNAVAILABLE');
    else require(phase==='echo'&&tide.reservation===null&&agent('tide')?.result===null,'STORY_TIDE_SEQUENCE_UNAVAILABLE');
  }
  if(scene==='adverse'){
    const b=sample?.result?.feedback;
    require(sample?.status==='REPRODUCED'&&sample.kind==='operation'&&sample.historicalOnly===true&&sample.executionAuthorized===false&&sample.createsReservation===false&&sample.currentCapacityEstablished===false&&
      b?.references.operationId!==clock.operationId&&b?.reports.preflight?.decision==='DENY'&&outcome(b,'VIOLATION')&&b.comparison.favorableQuoteProtectionGap===true&&
      exact(b.comparison.observedShortfall)&&BigInt(b.comparison.observedShortfall.amountRaw)>0n&&
      BigInt(b.comparison.observedOutput.amountRaw)>=BigInt(b.comparison.effectiveEncodedMinimum.amountRaw)&&
      b.reports.outcome.observationFinality==='LOCAL_EVM_NO_CONSENSUS_FINALITY','STORY_EXPERIMENT_UNAVAILABLE');
  }
  if(scene==='outcome'||scene==='ready'||scene==='verify'){
    require(outcome(clock.feedback,'PASS')&&clock.feedback.reports.preflight?.decision==='ALLOW_ADVISORY','STORY_OUTCOME_UNAVAILABLE');
    require(held('tide'),'STORY_TIDE_UNAVAILABLE');
    if(scene==='outcome')require(clock.reservation?.state==='SETTLED_AWAITING_SNAPSHOT'&&clock.reservation.closedSnapshotId===null&&f.commitments.some(r=>r.id===clock.reservation.id),'STORY_RECEIPT_HOLD_UNAVAILABLE');
    else require(f.obligationsCovered&&clock.reservation?.state==='CLOSED_SETTLED'&&clock.reservation.closedSnapshotId===display.capital.snapshot.id&&
      f.commitments.length===1&&f.commitments[0].actorId==='tide'&&f.available==='0','STORY_SETTLEMENT_UNAVAILABLE');
  }
  return f;
}

export function assertWorkspaceCheckpoint(display) {
  const scenes={5:['payday'],7:['protection'],9:['fresh'],11:['allocation','echo'],13:['allocation','tide'],15:['outcome'],16:['ready']};
  const item=scenes[display?.sequence];
  if(item)return assertStoryScene(display,...item);
  if(display?.sequence!==14)throw new Error('STORY_CHECKPOINT_MISMATCH');
  const f=storyFacts(display),clock=display.operations.find(o=>o.actorId==='clock'),tide=display.operations.find(o=>o.actorId==='tide'),echo=display.agents.find(a=>a.actorId==='echo');
  if(clock?.reservation?.state!=='HANDOFF_STARTED'||tide?.reservation?.state!=='HELD_UNHANDED'||echo?.result?.reasonCode!=='INSUFFICIENT_CAPITAL'||f.available!=='0'||f.commitments.length!==2)throw new Error('STORY_HANDOFF_UNAVAILABLE');
  return f;
}
