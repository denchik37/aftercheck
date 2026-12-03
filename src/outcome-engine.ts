import {canonicalJson} from './json-codec.ts';
import {hash32, address, requireRecord} from './values.ts';
import {quantity} from './evidence-core.ts';
import {decodeOutcomeRouter} from './outcome-router.ts';
import {qualifiedOutcomeDeployment} from './outcome-deployments.ts';
import {assessPreflightState,parsePreflightState} from './outcome-preflight-state.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {inspectQuote, validateQuotePrivacy,validatePreparedAcquisition,preparationSimulationRequested} from './outcome-quote.ts';
import {
  parseOperation, parseQuoteEvidence, parsePreparedExecution, parseExecutionReference, checkArtifactBinding,
  timestamp, detach, immutable, dataHex, OUTCOME_EVALUATOR,
  type PreflightAssessment, type Finding, type AdvisoryDecision, type Operation, type PreparedExecution
} from './outcome-contracts.ts';
import {parseOutcomeEvidence, reconcileExecution, type OutcomeEvidence} from './outcome-reconcile.ts';

const PREFLIGHT_LIMITATIONS = [
  'Advisory only. Aftercheck has no execution authority and cannot prevent an external application from sending a denied action.',
  'The quote is an estimate. A successful simulation and current allowances do not guarantee later execution or financial safety.',
  'Policy and intent timestamps are locally recorded claims. Labels are not authenticated agent identities or independently witnessed consent.',
  'Replay uses the captured evaluation time. It does not refresh quote validity, allowances, chain state, or finality.'
];

/** Deterministic, network-free assessment of a frozen operation at an explicit time. */
export async function evaluatePreflight(operationInput:unknown,quoteInput:unknown|null,preparedInput:unknown|null,options:{evaluatedAt:number;state?:unknown|null}):Promise<PreflightAssessment>{
  const snapshots=detach({operation:operationInput,quote:quoteInput,prepared:preparedInput,state:options.state??null,evaluatedAt:options.evaluatedAt});
  const operation=await parseOperation(snapshots.operation),{policy:p,intent:i}=operation;
  const evaluatedAt=timestamp(snapshots.evaluatedAt);const checks:Finding[]=[];
  let unsupported=false,missing=false,conflict=false;
  let quoteDigest:string|null=null,preparedDigest:string|null=null;
  const check=(id:string,okay:boolean,reason:string,required?:string,observed?:string)=>checks.push({id,result:okay?'PASS':'VIOLATION',reason,...(required!==undefined?{required}:{}),...(observed!==undefined?{observed}:{})});
  const unknown=(id:string,reason:string)=>checks.push({id,result:'UNKNOWN',reason});
  const finish=():PreflightAssessment=>{
    const decision:AdvisoryDecision=conflict?'UNKNOWN':checks.some(c=>c.result==='VIOLATION')?'DENY':unsupported?'UNSUPPORTED':missing?'AWAITING_REQUIRED_INPUT':checks.some(c=>c.result==='UNKNOWN')?'UNKNOWN':'ALLOW_ADVISORY';
    return immutable({schemaVersion:'aftercheck.preflight.v1',evaluatorVersion:OUTCOME_EVALUATOR,operationId:i.operationId,policyDigest:operation.policyDigest,intentDigest:operation.intentDigest,quoteDigest,preparedDigest,evaluatedAt,decision,checks,executionAuthority:'NONE',limitations:PREFLIGHT_LIMITATIONS});
  };
  check('intentChain',i.chainId===p.chainId,'Proposed chain equals the frozen allowed chain.',String(p.chainId),String(i.chainId));
  check('intentAccount',i.account===p.account,'Proposed paying account equals the owner policy.',p.account,i.account);
  check('intentRecipient',i.recipient===p.recipient,'Proposed recipient equals the owner policy.',p.recipient,i.recipient);
  check('intentTokens',i.tokenIn===p.tokenIn&&i.tokenOut===p.tokenOut,'Proposed exact token identities equal the owner policy.');
  check('maxInputRaw',BigInt(i.amountInRaw)<=BigInt(p.maxInputRaw),'Proposed input is bounded by the owner maximum.',p.maxInputRaw,i.amountInRaw);
  check('intentExpiry',i.expiresAt<=p.expiresAt,'Proposal expiration cannot extend the owner instruction.');
  if(evaluatedAt<i.createdAt||evaluatedAt<p.createdAt){unknown('chronology','Evaluation precedes its frozen inputs.');conflict=true;}
  check('operationExpiry',evaluatedAt<=Math.min(i.expiresAt,p.expiresAt),'Evaluation time is within the frozen operation validity window.',String(Math.min(i.expiresAt,p.expiresAt)),String(evaluatedAt));
  if(snapshots.quote===null){missing=true;unknown('quote','No acquired quote has been retained.');return finish();}
  const quote=await parseQuoteEvidence(snapshots.quote,operation);quoteDigest=quote.digest;validateQuotePrivacy(quote);
  const view=inspectQuote(quote);
  if(!view.supported){unsupported=true;unknown('quoteConformance',view.reason??'Unsupported quote.');if(view.reason?.includes('CONFLICT')||view.reason?.includes('MISMATCH'))conflict=true;return finish();}
  check('quoteChain',view.chainId===i.chainId,'Quote chain equals the frozen proposal.');
  check('quoteAccount',view.account===i.account,'Quote swapper equals the frozen paying account.');
  check('quoteRecipient',view.recipient===i.recipient&&view.recipient===p.recipient,'Quote recipient equals the proposal and owner requirement.');
  check('quoteTokens',view.tokenIn===i.tokenIn&&view.tokenOut===i.tokenOut,'Quote tokens equal the frozen proposal.');
  check('quoteInput',view.amountInRaw===i.amountInRaw,'Quote input exactly equals the frozen positive exact input.',i.amountInRaw,view.amountInRaw!);
  check('quoteOutput',BigInt(view.amountOutRaw!)>=BigInt(p.minOutputRaw),'Quoted output estimate compared with the owner minimum; this is not settlement.',p.minOutputRaw,view.amountOutRaw!);
  if(quote.acquiredAt>evaluatedAt){conflict=true;unknown('quoteFreshness','Quote acquisition time is after the evaluation time.');}
  else check('quoteFreshness',evaluatedAt-quote.acquiredAt<=p.quoteMaxAgeSeconds,'Age of retained quote at the captured evaluation time.',String(p.quoteMaxAgeSeconds),String(evaluatedAt-quote.acquiredAt));
  if(quote.source==='SYNTHETIC_FIXTURE'){unsupported=true;unknown('sourceQualification','Synthetic quotes exercise tests; they are not an execution-qualified quote source.');}
  if(quote.source==='LOCAL_EVM_SIMULATION'&&i.chainId!==31337){conflict=true;unknown('environment','Local quote cannot establish a public-chain proposal.');}
  if(quote.source==='UNISWAP_TRADING_API'&&i.chainId===31337){conflict=true;unknown('environment','The Trading API does not quote this disposable local chain.');}
  const stateObject=snapshots.state===null?null:requireRecord(snapshots.state,'preflight state');
  const publicState=stateObject?.schemaVersion==='aftercheck.preflight-state.v2'?await parsePreflightState(stateObject):null;
  const deployment=qualifiedOutcomeDeployment(i.chainId,p.router,publicState?'PUBLIC_V2':undefined,publicState?.profileRevision);
  if(!deployment){unsupported=true;unknown('deployment','This router, pool and token runtime combination has not been qualified in the evaluator registry.');}
  else check('pool',view.pool===deployment.pool&&view.fee===deployment.fee&&view.tokenIn===deployment.tokenIn&&view.tokenOut===deployment.tokenOut,'Quote uses the qualified one-pool, fee-tier and token profile.');
  if(snapshots.prepared===null){missing=true;unknown('preparedAction','Exact prepared calldata is unavailable. A quote-only assessment is incomplete.');return finish();}
  const prepared=await parsePreparedExecution(snapshots.prepared,operation,quote);preparedDigest=prepared.digest;
  if(prepared.preparedAt>evaluatedAt){conflict=true;unknown('preparationChronology','Prepared action was recorded after the evaluation time.');}
  const tx=prepared.transaction;
  check('preparedChain',tx.chainId===p.chainId&&tx.chainId===i.chainId,'Prepared chain matches policy and proposal.');
  check('preparedSender',tx.from===p.account&&tx.from===i.account,'Prepared sender matches the permitted payer.');
  check('preparedTarget',tx.to===p.router,'Exact target matches the allowed version-pinned router.',p.router,tx.to);
  check('nativeValue',tx.value==='0','This ERC-20 profile sends no native value.','0',tx.value);
  const swapAcquired=validatePreparedAcquisition(prepared,quote);
  if(swapAcquired&&preparationSimulationRequested(prepared)===false){missing=true;unknown('preparationSimulation','This exact API action was built for unsigned inspection with simulation disabled. Refresh through the normal simulated workflow after externally resolving prerequisites before any handoff.');}
  if(swapAcquired)check('quotePreparedCorrespondence',true,'Exact /swap response uses the retained quote and matches the prepared financial-action fields.');
  else if(view.transaction!==null)check('quotePreparedCorrespondence',canonicalJson(view.transaction)===canonicalJson(tx),'Prepared financial-action fields equal the retained quote transaction.');
  else if(deployment?.environment==='PUBLIC_TESTNET'){missing=true;unknown('preparationSource','The public prepared action lacks both an exact retained API /swap acquisition and an embedded quote transaction. Local sealing and quote metadata cannot establish API preparation correspondence or simulation.');}
  const decoded=decodeOutcomeRouter(tx.data,tx.from,deployment?.environment==='PUBLIC_TESTNET'?{allowApiMetadata:true}:undefined);
  if(!decoded.supported||!decoded.action){unsupported=true;unknown('routerSemantics',decoded.reason??'Unsupported router calldata.');return finish();}
  if(decoded.apiMetadata){
    const body=requireRecord(parseApiJson(quote.responseText),'quote response'),sourceQuote=requireRecord(body.quote,'source quote');
    if(quote.source!=='UNISWAP_TRADING_API'||typeof sourceQuote.quoteId!=='string'||sourceQuote.quoteId.toLowerCase()!==decoded.apiMetadata.quoteId){conflict=true;unknown('quoteMetadata','The complete API calldata metadata does not match the retained quote identity.');}
    else check('quoteMetadata',true,'The retained 22-byte API metadata trailer matches the original quote ID and remains part of exact prepared-action binding.');
  }
  const a=decoded.action;
  check('preparedTokens',a.tokenIn===p.tokenIn&&a.tokenOut===p.tokenOut&&a.tokenIn===i.tokenIn&&a.tokenOut===i.tokenOut,'Decoded token path matches the owner and proposal.');
  check('preparedInput',a.amountInRaw===i.amountInRaw&&BigInt(a.amountInRaw)<=BigInt(p.maxInputRaw),'Decoded input exactly equals the proposal and respects the cap.',p.maxInputRaw,a.amountInRaw);
  check('preparedRecipient',a.recipient===p.recipient&&a.recipient===i.recipient,'Decoded recipient, including sender-sentinel resolution, equals the required recipient.',p.recipient,a.recipient);
  check('encodedOutputProtection',BigInt(a.amountOutMinimumRaw)>=BigInt(p.minOutputRaw),'The transaction itself must protect the owner minimum; a higher quote is insufficient.',p.minOutputRaw,a.amountOutMinimumRaw);
  check('quotedEncodedMinimum',BigInt(view.amountOutRaw!)>=BigInt(a.amountOutMinimumRaw),'The retained quoted output can satisfy the encoded minimum.',a.amountOutMinimumRaw,view.amountOutRaw!);
  if(a.minHopPriceX36!==null){
    const output=BigInt(view.amountOutRaw!),scale=10n**36n,arithmeticValid=output<=((1n<<256n)-1n)/scale;
    check('quotedHopArithmetic',arithmeticValid,'A nonempty hop-price array uses checked uint256 multiplication in the pinned router.');
    if(arithmeticValid)check('quotedHopPrice',output*scale/BigInt(a.amountInRaw)>=BigInt(a.minHopPriceX36),'The retained raw-unit quote satisfies the encoded per-hop price floor.',a.minHopPriceX36,(output*scale/BigInt(a.amountInRaw)).toString());
  }
  check('deadline',BigInt(a.deadline)>=BigInt(evaluatedAt)&&BigInt(a.deadline)<=BigInt(Math.min(p.expiresAt,i.expiresAt)),'Encoded deadline is unexpired and does not outlive the financial instruction.',String(Math.min(p.expiresAt,i.expiresAt)),a.deadline);
  if(deployment)check('preparedPoolFee',a.fee===deployment.fee&&a.tokenIn===deployment.tokenIn&&a.tokenOut===deployment.tokenOut,'Decoded one-hop route is the qualified pool and fee.');
  if(view.approvalPrerequisite)unknown('externalPermit','The API supplied permit prerequisites. They require separate external resolution; Aftercheck does not sign or submit them.');
  if(deployment){const assessed=await assessPreflightState(snapshots.state,operation,deployment,evaluatedAt,BigInt(a.deadline));checks.push(...assessed.checks);conflict ||= assessed.conflict;}
  if(p.reserveFloorRaw!==undefined)unknown('reserveFloorRaw','A quoted future swap and current balance cannot guarantee the immediately-after-execution reserve. The required reserve is retained.');
  if(p.maxGasCostWei!==undefined)unknown('maxGasCostWei','Actual gas cost is not known before execution. Estimates are not a proved actual-cost bound.');
  if(p.approvalRequirement!==undefined)unknown('approvalRequirement','Transaction-boundary allowance provenance and restrictions are not established by a block snapshot.');
  return finish();
}

export interface AgentOutcomeReport {
  schemaVersion:'aftercheck.agent-outcome.v1'; evaluatorVersion:typeof OUTCOME_EVALUATOR;
  operationId:string; policyDigest:string; intentDigest:string; quoteDigest:string|null; preparedDigest:string|null; evidenceDigest:string|null;
  intentProvenance:Operation['policy']['provenance']; agentIdentity:'SUPPLIED_LABEL'; chronology:'LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED'|'RETROSPECTIVE';
  binding:'MATCH'|'MISMATCH'|'UNAVAILABLE'|'NOT_PREPARED'; bindingDifferences:string[];
  transactionHash:string|null; execution:'SUCCEEDED'|'REVERTED'|'PENDING'|'UNKNOWN'; support:'SUPPORTED'|'UNSUPPORTED'; coverage:'COMPLETE'|'PARTIAL'|'CONFLICTED';
  observationFinality:string; verdict:'PASS'|'VIOLATION'|'UNKNOWN'; actualPolicyVerdict:'PASS'|'VIOLATION'|'UNKNOWN'; checks:Finding[];
  effects:Awaited<ReturnType<typeof reconcileExecution>>['effects']; limitations:string[]; reasonCodes:string[];
}
export function comparePreparedTransaction(prepared:PreparedExecution|null,evidence:OutcomeEvidence):{binding:AgentOutcomeReport['binding'];differences:string[]}{
  if(prepared===null)return{binding:'NOT_PREPARED',differences:[]};
  if(evidence.transaction===null)return{binding:'UNAVAILABLE',differences:[]};
  try{
    const tx=evidence.transaction,p=prepared.transaction;
    const actual={chainId:evidence.chainId,from:address(tx.from),to:address(tx.to),value:quantity(tx.value).toString(),data:dataHex(tx.input)};
    const differences=(Object.keys(p) as Array<keyof typeof p>).filter(key=>p[key]!==actual[key]);
    if(tx.chainId!==undefined&&quantity(tx.chainId)!==BigInt(p.chainId)&&!differences.includes('chainId'))differences.push('chainId');
    return{binding:differences.length?'MISMATCH':'MATCH',differences};
  }catch{return{binding:'UNAVAILABLE',differences:[]};}
}

export async function verifyOutcome(operationInput:unknown,quoteInput:unknown|null,preparedInput:unknown|null,executionReferenceInput:unknown|null,evidenceInput:unknown|null):Promise<AgentOutcomeReport>{
  const snap=detach({operation:operationInput,quote:quoteInput,prepared:preparedInput,reference:executionReferenceInput,evidence:evidenceInput});
  const operation=await parseOperation(snap.operation),{intent,policy}=operation;
  const quote=snap.quote===null?null:await parseQuoteEvidence(snap.quote,operation);if(quote)validateQuotePrivacy(quote);
  if(snap.prepared!==null&&quote===null)throw new TypeError('OUTCOME_PREPARED_REQUIRES_QUOTE');
  const prepared=snap.prepared===null?null:await parsePreparedExecution(snap.prepared,operation,quote!);
  if(prepared)validatePreparedAcquisition(prepared,quote!);
  const reference=snap.reference===null?null:parseExecutionReference(snap.reference);
  if(reference){checkArtifactBinding(reference,operation);if(reference.preparedDigest!==(prepared?.digest??null)||reference.chainId!==intent.chainId||reference.registeredAt<intent.createdAt||(prepared&&reference.registeredAt<prepared.preparedAt))throw new TypeError('OUTCOME_REGISTRATION_BINDING_MISMATCH');}
  const base:AgentOutcomeReport={schemaVersion:'aftercheck.agent-outcome.v1',evaluatorVersion:OUTCOME_EVALUATOR,operationId:intent.operationId,policyDigest:operation.policyDigest,intentDigest:operation.intentDigest,quoteDigest:quote?.digest??null,preparedDigest:prepared?.digest??null,evidenceDigest:null,
    intentProvenance:policy.provenance,agentIdentity:'SUPPLIED_LABEL',chronology:policy.provenance==='RECORDED_PROSPECTIVELY_LOCAL'?'LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED':'RETROSPECTIVE',binding:prepared?'UNAVAILABLE':'NOT_PREPARED',bindingDifferences:[],transactionHash:reference?.transactionHash??null,execution:reference?'PENDING':'UNKNOWN',support:'UNSUPPORTED',coverage:'PARTIAL',observationFinality:'NOT_OBSERVED',verdict:'UNKNOWN',actualPolicyVerdict:'UNKNOWN',checks:[],effects:null,reasonCodes:[],limitations:[
      'RPC and local-EVM observations are not independently verified consensus, a state proof, or evidence-source authentication.',
      'A matching digest establishes integrity, not historical consent. Local timestamps are not external witnesses.',
      'Only chain, sender, target, native value and exact calldata bind the financial action. Nonce, fee fields, gas limit, transaction type and signature are not identity commitments; unsupported execution types are still rejected.',
      'Receipt-emitted quantities are scoped to the pinned plain-token runtimes. Transaction-boundary reserves are not established.',
      'Offline replay recomputes retained observations and does not refresh state or finality.'
    ]};
  if(snap.evidence===null){base.reasonCodes=['OUTCOME_EXECUTION_EVIDENCE_UNAVAILABLE'];return immutable(base);}
  const evidence=await parseOutcomeEvidence(snap.evidence);base.evidenceDigest=evidence.digest;
  if(reference===null)throw new TypeError('OUTCOME_EVIDENCE_REQUIRES_REGISTRATION');
  if(evidence.transactionHash!==reference.transactionHash||evidence.chainId!==reference.chainId)throw new TypeError('OUTCOME_REGISTERED_TRANSACTION_MISMATCH');
  const binding=comparePreparedTransaction(prepared,evidence);base.binding=binding.binding;base.bindingDifferences=binding.differences;
  const result=await reconcileExecution(evidence,policy,qualifiedOutcomeDeployment(evidence.chainId,policy.router,evidence.schemaVersion==='aftercheck.execution-evidence.v2'?'PUBLIC_V2':undefined,evidence.profileRevision));
  if(result.coverage!=='CONFLICTED'&&evidence.block!==null&&['SUCCEEDED','REVERTED'].includes(result.execution)){
    let blockTime:bigint;
    try{blockTime=quantity(evidence.block.timestamp);}catch{blockTime=-1n;}
    const earliest=Math.max(policy.createdAt,intent.createdAt,quote?.acquiredAt??0,prepared?.preparedAt??0);
    if(blockTime<0n||blockTime>BigInt(evidence.acquiredAt)||(policy.provenance==='RECORDED_PROSPECTIVELY_LOCAL'&&blockTime<BigInt(earliest))){
      return immutable({...base,...result,coverage:'CONFLICTED',checks:[],effects:null,actualPolicyVerdict:'UNKNOWN',verdict:'UNKNOWN',reasonCodes:[...result.reasonCodes,'OUTCOME_EXECUTION_CHRONOLOGY_CONFLICT'],limitations:[...base.limitations,...result.limitations,'The included block timestamp conflicts with the claimed pre-execution recording or evidence acquisition. No definite financial outcome is established.']});
    }
    if(result.effects!==null){
      result.checks.push({id:'intentExpiry',result:blockTime<=BigInt(intent.expiresAt)?'PASS':'VIOLATION',reason:'Included block time compared with the frozen proposal expiration.',required:String(intent.expiresAt),observed:blockTime.toString()});
      if(quote)result.checks.push({id:'executionQuoteFreshness',result:blockTime<BigInt(quote.acquiredAt)?'UNKNOWN':blockTime-BigInt(quote.acquiredAt)<=BigInt(policy.quoteMaxAgeSeconds)?'PASS':'VIOLATION',reason:'Quote age at the observed execution time compared with the frozen freshness requirement.',required:String(policy.quoteMaxAgeSeconds),observed:(blockTime-BigInt(quote.acquiredAt)).toString()});
      else result.checks.push({id:'executionQuoteFreshness',result:'UNKNOWN',reason:'The original quote needed for the freshness requirement is unavailable.'});
      if(result.checks.some(c=>c.result==='UNKNOWN'))result.coverage='PARTIAL';
    }
  }
  const coherent=result.execution==='SUCCEEDED'&&result.support==='SUPPORTED'&&result.coverage!=='CONFLICTED'&&result.effects!==null;
  const actualPolicyVerdict:AgentOutcomeReport['verdict']=!coherent?'UNKNOWN':result.checks.some(c=>c.result==='VIOLATION')?'VIOLATION':result.coverage==='PARTIAL'||result.checks.some(c=>c.result==='UNKNOWN')?'UNKNOWN':'PASS';
  const verdict=binding.binding==='MATCH'?actualPolicyVerdict:'UNKNOWN';
  return immutable({...base,...result,actualPolicyVerdict,verdict,limitations:[...base.limitations,...result.limitations,...(binding.binding==='MISMATCH'?['The observed transaction differs from the frozen prepared action. Its separate actual-policy findings are not a verified outcome of the intended action.']:[])]});
}

export function renderOutcomeMarkdown(report:AgentOutcomeReport):string{
  const escape=(v:string)=>v.replace(/[|\r\n]/g,' ');
  return ['# Aftercheck Outcome Contract', '',`Operation: ${report.operationId}`,`Evaluator: ${report.evaluatorVersion}`,
    `Prepared action binding: **${report.binding}**`, `Execution: **${report.execution}**`, `Protocol support: **${report.support}**`, `Evidence: **${report.coverage}**`,
    `Observation finality: **${report.observationFinality}**`, `Bound outcome verdict: **${report.verdict}**`, `Separate actual transaction policy: **${report.actualPolicyVerdict}**`,
    '',`Policy provenance: ${report.intentProvenance}; ${report.chronology}.`,`Policy digest: ${report.policyDigest}`,`Intent digest: ${report.intentDigest}`,`Evidence digest: ${report.evidenceDigest??'unavailable'}`,
    '', '| Check | Finding | Explanation |','|---|---|---|',...report.checks.map(c=>`| ${escape(c.id)} | ${c.result} | ${escape(c.reason)} |`),'','## Limitations','',...report.limitations.map(l=>`- ${l}`),''].join('\n');
}
