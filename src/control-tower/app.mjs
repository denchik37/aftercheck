/** Operator application: authoring + thin F1/F2/F3 projections, never signing. */
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve, join} from 'node:path';
import {canonicalJson, parseJson} from '../json-codec.ts';
import {exactFields, identifier} from '../outcome-contracts.ts';
import {requireRecord} from '../values.ts';
import {capitalCapacity, capitalRevision} from '../capital-contracts.ts';
import {projectOperationJournal} from '../outcome-lineage.ts';
import {operationFeedback} from '../outcome-feedback.ts';
import {createConformanceBaseline} from '../conformance-baseline.ts';
import {observeOutcome} from '../conformance-observation.ts';
import {exportConformancePackage} from '../conformance-package.ts';
import {compatibilityView} from '../conformance-presentation.ts';
import {parseGatewayPreparation, GATEWAY_QUOTE_SCHEMA} from '../gateway-preparation.ts';
import {TowerAuthoringStore, TOWER_ACTORS} from './authoring.ts';
import {openTowerRuntime} from './runtime.mjs';
import {towerSamples} from './samples.mjs';
import {createStateReader} from './state.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const now = () => Math.floor(Date.now()/1000);
const SAFE_COMMAND_FIELDS = Object.freeze({SAVE_DRAFT:['expectedAuthoringRevision','draft'],REVIEW_DRAFT:['expectedAuthoringRevision'],
  ACTIVATE_MANDATE:['reviewId'],REGISTER_OPERATIONS:[],RUN_AGENT:['actorId','protectionMode'],RUN_AGENTS:[],REPREPARE_AGENT:['actorId'],
  HANDOFF:['actorId'],OBSERVE:['actorId'],RECONCILE:['actorId'],REFRESH_SNAPSHOT:[],PAUSE:[],RESUME:[],CANCEL_UNUSED:['reservationId']});
export function parseTowerCommand(input) {
  const c=requireRecord(input,'tower command');
  if(typeof c.kind!=='string'||!Object.hasOwn(SAFE_COMMAND_FIELDS,c.kind))throw new Error('TOWER_COMMAND_UNSUPPORTED');
  exactFields(c,['kind','idempotencyKey','expectedLaneRevision',...SAFE_COMMAND_FIELDS[c.kind]]);
  if(typeof c.idempotencyKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(c.idempotencyKey))throw new Error('TOWER_IDEMPOTENCY_KEY');
  capitalRevision(c.expectedLaneRevision);
  if('expectedAuthoringRevision'in c)capitalRevision(c.expectedAuthoringRevision);
  if('actorId'in c&&!TOWER_ACTORS.includes(c.actorId))throw new Error('TOWER_AGENT_UNSUPPORTED');
  if('protectionMode'in c&&!['OWNER_FLOOR','PROTECTION_GAP'].includes(c.protectionMode))throw new Error('TOWER_PREPARATION_MODE');
  if('reviewId'in c&&!(typeof c.reviewId==='string'&&/^0x[0-9a-f]{64}$/.test(c.reviewId)))throw new Error('TOWER_REVIEW_REQUIRED');
  if('reservationId'in c&&!(typeof c.reservationId==='string'&&/^0x[0-9a-f]{64}$/.test(c.reservationId)))throw new Error('TOWER_COMMITMENT_REQUIRED');
  return parseJson(canonicalJson(c),64_000);
}
function safeError(error) {return /^(TOWER|CAPITAL|OUTCOME)_[A-Z0-9_]{1,100}$/.test(error?.message) ? error.message : 'TOWER_COMMAND_REJECTED';}
function preparationSource(record) {
  try {
    const body=parseJson(record.quote?.responseText??'null',64_000);
    if(body?.schemaVersion!==GATEWAY_QUOTE_SCHEMA)return null;
    const prepared=parseGatewayPreparation(body.externalPreparation);
    return {classification:'PRODUCER_RECORDED_PROVENANCE',source:prepared.source,
      captureId:prepared.captureId,digest:prepared.digest,capturedAt:prepared.capturedAt,
      transaction:prepared.transaction,authenticityEstablishedByDigest:false,
      executionAuthority:'SEPARATE_EXTERNAL_EXECUTOR'};
  } catch {return null;}
}
export async function replayInSeparateProcess(kind,input) {
  if(!['operation','capital','conformance'].includes(kind))throw new Error('TOWER_PACKAGE_KIND');
  const text=typeof input==='string'?input:canonicalJson(input);parseJson(text,8_000_000);
  return new Promise((resolve_,reject)=>{
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission',`--allow-fs-read=${root}`,
      join(root,'scripts/control-tower/replay.mjs'),kind,'-'],{cwd:root,stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH}});
    const output=[];let outputBytes=0,errors='',failure=null;
    const stop=reason=>{failure=new Error(reason);child.kill('SIGTERM');};
    const deadline=setTimeout(()=>stop('TOWER_REPLAY_TIMEOUT'),60_000);
    child.stdout.on('data',data=>{outputBytes+=data.length;if(outputBytes>8_000_000)stop('TOWER_REPLAY_SIZE');else output.push(data);});
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',data=>{if(errors.length+data.length>2048)stop('TOWER_REPLAY_REJECTED');else errors+=data;});
    child.once('error',()=>{clearTimeout(deadline);reject(new Error('TOWER_REPLAY_UNAVAILABLE'));});
    child.once('close',code=>{clearTimeout(deadline);if(failure)return reject(failure);
      if(code!==0)return reject(new Error(/^[A-Z][A-Z0-9_]+\s*$/.test(errors)?errors.trim():'TOWER_REPLAY_REJECTED'));
      try{resolve_(parseJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(output))));}catch{reject(new Error('TOWER_REPLAY_INVALID_OUTPUT'));}});
    child.stdin.on('error',()=>{});child.stdin.end(text);
  });
}
export async function createTowerApp(sessionDirectory) {
  const runtime=await openTowerRuntime(sessionDirectory), initial=await runtime.readState(), c=runtime.context;
  if(c.candidateSnapshot.facts.tokenDecimals!==18)throw new Error('TOWER_ASSET_PRECISION_UNQUALIFIED');
  const asset={environmentId:initial.lane.environmentId,chainId:c.environment.chainId,address:c.inputAsset,decimals:c.candidateSnapshot.facts.tokenDecimals};
  const authoring=new TowerAuthoringStore(join(resolve(sessionDirectory),'authoring'),asset);
  const instance=randomBytes(16).toString('hex'),baseline=await createConformanceBaseline('local-uniswap-2.1.2-v1');
  let busy=false;
  const conformanceCache=new Map(),historyCache=new Map();
  async function conformance(operation) {
    const key=operation.journalHead;
    if(conformanceCache.has(key))return conformanceCache.get(key);
    const projected=await projectOperationJournal(operation.journal),record=projected.active.record;
    if(!record.prepared)return null;
    // Each new journal head gets a deterministic comparison context that includes
    // its actual registration/observation. Preserve F1's original preflight time;
    // a later receipt must never be attributed to that earlier assessment.
    const comparedAt=Math.max(record.evaluatedAt,record.executionEvidence?.acquiredAt??0,...record.registrations.map(r=>r.registeredAt));
    const observation=await observeOutcome(record,{id:'tower-'+operation.actorId+'-'+record.quote.revision,provenance:'CONTROLLED_EVM',
      evaluatedAt:comparedAt,maxAgeSeconds:600});
    const p=await exportConformancePackage(baseline,observation);conformanceCache.set(key,p);return p;
  }
  async function buildState() {
    const raw=await runtime.state(), {capitalState,view,evaluatedAt}=raw, authored=authoring.view(capitalState);
    const active=view.mandate;
    const operations=await Promise.all(raw.operations.map(async o=>{
      const unique=new Map();for(const snapshot of o.journal.snapshots)if(snapshot.record.prepared)unique.set(snapshot.record.prepared.digest,snapshot);
      const history=await Promise.all([...unique.values()].map(async snapshot=>{
        if(!historyCache.has(snapshot.digest))historyCache.set(snapshot.digest,await operationFeedback(snapshot.record));
        return {snapshotDigest:snapshot.digest,quoteRevision:snapshot.record.quote?.revision??null,
          evaluatedAt:snapshot.record.evaluatedAt,currentPrepared:snapshot.record.prepared.digest===o.feedback.references.preparedDigest,
          feedback:historyCache.get(snapshot.digest),preparationSource:preparationSource(snapshot.record)};
      }));
      return {operationId:o.operationId,actorId:o.actorId,journalHead:o.journalHead,feedback:o.feedback,
        reservation:o.hold,provenance:'CURRENT_LOCAL_SESSION',history,
        preparationSource:preparationSource((await projectOperationJournal(o.journal)).active.record)};
    }));
    const agents=raw.agents.map(a=>({actorId:a.actorId,strategy:a.actorId.toUpperCase(),amountInRaw:a.requestedInputRaw,ownerMinimumRaw:a.ownerMinimumRaw,
      trigger:a.latestResult?.result?.strategy??a.latestResult?.result?.trigger??null,result:a.latestResult?.result??null,resultContext:a.latestResult?{startedAt:a.latestResult.startedAt,completedAt:a.latestResult.completedAt,
        startedLaneRevision:a.latestResult.startedLaneRevision,completedLaneRevision:a.latestResult.completedLaneRevision}:null,
      operationId:a.operationId,integration:a.integration??null,enabled:!!active?.permittedActors.some(p=>p.actorId===a.actorId)}));
    const compatibility=[];
    for(const o of raw.operations){const p=await conformance(o);if(p)compatibility.push({id:p.digest,operationId:o.operationId,title:o.actorId[0].toUpperCase()+o.actorId.slice(1)+' integration observation',
      provenance:'CONTROLLED_EVM',view:compatibilityView(p.report),report:p.report,
      currentTime:evaluatedAt,currentFreshness:p.report.freshness.observedAt===null||p.report.freshness.observedAt>evaluatedAt?'UNKNOWN':
        evaluatedAt-p.report.freshness.observedAt>p.report.freshness.maxAgeSeconds?'STALE':'WITHIN_RECORDED_WINDOW'});}
    const capitalEvents=raw.events.map(e=>({id:e.digest,sequence:e.sequence,source:'CAPITAL',kind:e.command.kind,occurredAt:e.commitObservedAt,
      actorId:e.context.actorId,operationId:e.result.operationId,revision:e.result.revision,reasonCode:e.result.reasonCode,decision:e.result.decision,
      detail:{references:e.result.references,capacityBefore:e.result.capacityBefore,capacityAfter:e.result.capacityAfter,reservationId:e.result.reservationId,
        reservationState:e.result.reservationState,idempotentReplay:e.result.idempotentReplay}}));
    const applicationEvents=authored.activity.map(e=>({...e,source:'APPLICATION',actorId:'operator',operationId:null,revision:null,reasonCode:e.kind,decision:null}));
    const toolEvents=(raw.toolActivity??[]).map((e,index)=>({id:e.id,sequence:index,source:'AGENT_TOOL_INVOCATION',kind:e.tool,
      occurredAt:e.completedAt,actorId:e.actorId,operationId:e.operationId,revision:e.completionRevision,
      reasonCode:e.reasonCode,decision:e.preflightDecision,detail:e}));
    const activity=[...capitalEvents,...applicationEvents,...toolEvents].sort((a,b)=>a.occurredAt-b.occurredAt||a.source.localeCompare(b.source)||a.sequence-b.sequence);
    const proposals=raw.operations.filter(o=>o.feedback.references.quoteDigest!==null);
    const proposedDemandRaw=proposals.reduce((sum,o)=>sum+BigInt(c.ownerChoices.amountsRaw[o.actorId]),0n).toString();
    const initialCapacityRaw=active?capitalCapacity(c.initialBalanceRaw,active.reserveFloorRaw,[]).advisoryAvailableRaw:null;
    const activeDraft=authored.history.find(h=>h.status==='ACTIVE')?.review.draft??null;
    const {activity:_,...authoringView}=authored;
    return {schemaVersion:'aftercheck.control-tower-state.v1',sessionId:runtime.sessionId,serverInstanceId:instance,revision:view.revision,
      stateSequence:view.revision+authored.revision,authoringRevision:authored.revision,evaluatedAt,
      identity:{environmentId:asset.environmentId,environment:c.environment,chainId:c.environment.chainId,account:c.account,
        inputAsset:{address:c.inputAsset,symbol:c.inputSymbol,decimals:c.decimals},outputAsset:{address:c.outputAsset,symbol:c.outputSymbol,decimals:c.decimals},
        source:'LOCAL_EVM',sourceLabel:c.sourceLabel},
      capital:view,initialSnapshot:{accepted:false,...c.candidateSnapshot.facts},
      authoring:{...authoringView,activeDraft,visibleBasis:activeDraft?'ACTIVE_MANDATE':'UNACTIVATED_DRAFT_PREVIEW',
        summary:{...(activeDraft?.summary??authored.summary),proposedDemandRaw,initialCapacityRaw}},
      agents,operations,activity,compatibility,evidenceSamples:towerSamples.catalog,
      executionAuthorized:false,publicAcquisitionRequests:0,ownerChoices:c.ownerChoices};
  }
  const stateReader=createStateReader(buildState),state=stateReader.read;
  async function command(input){
    const command=parseTowerCommand(input),{kind,idempotencyKey:key,expectedLaneRevision:revision}=command;
    if(busy)throw new Error('TOWER_COMMAND_BUSY');
    const lease=authoring.beginRequest(key,command);
    if(!lease.fresh)return {decision:'UNAVAILABLE',reasonCode:lease.status==='COMPLETED'?'IDEMPOTENT_RESULT_HISTORICAL_ONLY':'REQUEST_UNCERTAIN_RECONCILE_STATE',
      historicalResult:lease.historicalResult,current:{revision:(await runtime.readState()).revision},executionAuthorized:false};
    busy=true;
    try{
      const current=await runtime.readState();
      if(current.revision!==revision)throw new Error('TOWER_STALE_LANE_REVISION');
      let result;
      if(kind==='SAVE_DRAFT'){const draft=authoring.saveDraft(command.draft,command.expectedAuthoringRevision,now());result={decision:'ACCEPTED',reasonCode:'DRAFT_SAVED',draftId:draft.id};}
      else if(kind==='REVIEW_DRAFT'){const review=await authoring.review(current,c.profileRef,command.expectedAuthoringRevision,now());result={decision:'ACCEPTED',reasonCode:'MANDATE_REVIEWED',reviewId:review.id};}
      else if(kind==='ACTIVATE_MANDATE'){
        const activation=authoring.prepareActivation(command.reviewId,current,now());
        result=await runtime.activatePolicy(activation.review.policy,revision,key+'-activate');
        authoring.finishActivation(activation.id,result.reasonCode,now());
        if(result.decision==='ACCEPTED'){
          const snapshot=await runtime.refreshSnapshot((await runtime.readState()).revision,key+'-snapshot');
          result={...result,initialSnapshot:snapshot,reasonCode:snapshot.decision==='ACCEPTED'?'MANDATE_ACTIVE_SNAPSHOT_ACCEPTED':'MANDATE_ACTIVE_SNAPSHOT_UNAVAILABLE'};
        }
      }else if(kind==='REGISTER_OPERATIONS')result=await runtime.registerOperations(revision,key);
      else if(kind==='RUN_AGENT'||kind==='REPREPARE_AGENT'){
        authoring.recordActivity('CLIENT_EVALUATION_STARTED',command.actorId,{actorId:command.actorId,expectedLaneRevision:revision},now());
        result=kind==='RUN_AGENT'?await runtime.runAgent(command.actorId,revision,key,{protectionMode:command.protectionMode}):await runtime.refreshAgent(command.actorId,revision,key);
        authoring.recordActivity('CLIENT_EVALUATION_RETURNED',command.actorId,{actorId:command.actorId,result},now());
      }else if(kind==='RUN_AGENTS'){
        const results=[];
        const permitted=current.policies.find(p=>p.id===current.lane.activePolicyId)?.permittedActors.map(a=>a.actorId)??[];
        for(const actorId of TOWER_ACTORS.filter(a=>permitted.includes(a))){
          const data=await runtime.readState();
          authoring.recordActivity('CLIENT_EVALUATION_STARTED',actorId,{actorId,expectedLaneRevision:data.revision},now());
          const result=await runtime.runAgent(actorId,data.revision,key+'-'+actorId,{protectionMode:'OWNER_FLOOR'});results.push(result);
          authoring.recordActivity('CLIENT_EVALUATION_RETURNED',actorId,{actorId,result},now());
        }
        result={decision:'COMPLETED',reasonCode:'REFERENCE_CLIENTS_EVALUATED',results,executionAuthorized:false};
      }else if(kind==='HANDOFF')result=await runtime.handoff(command.actorId,revision,key);
      else if(kind==='OBSERVE')result=await runtime.observe(command.actorId,revision,key);
      else if(kind==='RECONCILE')result=await runtime.reconcile(revision,key,{actorId:command.actorId});
      else if(kind==='REFRESH_SNAPSHOT')result=await runtime.refreshSnapshot(revision,key);
      else result=await runtime.execute(kind,revision,key,kind==='CANCEL_UNUSED'?{reservationId:command.reservationId}:{});
      result={...result,executionAuthorized:false};authoring.finishRequest(key,result);return {result};
    }catch(error){const result={decision:'UNAVAILABLE',reasonCode:safeError(error),executionAuthorized:false};authoring.finishRequest(key,result);throw new Error(result.reasonCode);}
    finally{
      // A command may have committed even if a later acknowledgement failed.
      // Post-command reads must not reuse a projection started before it.
      stateReader.invalidate();busy=false;
    }
  }
  async function exportPackage(kind,operationId){
    if(kind==='capital')return {filename:'capital-package.json',package:await runtime.exportCapital()};
    if(kind==='operation'){const files=await runtime.exportOperation(operationId);return {filename:'outcome-package.json',text:files['outcome-package.json']};}
    if(kind==='conformance'){
      const s=await runtime.state(),operation=s.operations.find(o=>o.operationId===operationId);if(!operation)throw new Error('TOWER_OPERATION_NOT_FOUND');
      const p=await conformance(operation);if(!p)throw new Error('TOWER_CONFORMANCE_UNAVAILABLE');return {filename:'conformance-package.json',package:p};
    }
    if(kind==='sample'){const sample=await towerSamples.load(operationId);return {filename:sample.kind+'-'+operationId+'.json',package:sample.package};}
    throw new Error('TOWER_PACKAGE_KIND');
  }
  async function sample(id){const sample=await towerSamples.load(id),replayed=await replayInSeparateProcess(sample.kind,sample.package);
    return sample.kind==='operation'?{...replayed.result,kind:sample.kind,package:sample.package}:{...replayed.result,kind:sample.kind};}
  return {state,command,exportPackage,sample,replay:replayInSeparateProcess,close:()=>authoring.close()};
}
