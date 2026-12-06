import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {countsAgainstCapacity} from '../../src/capital-contracts.ts';
import {boundProcess} from './process-boundary.mjs';
const nodeArgs=['--disable-warning=ExperimentalWarning','--experimental-strip-types'];
const request=(tool,arguments_={})=>({schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:arguments_});

export function participant(root,executable,args,{timeout=150000,maxBytes=32_000_000}={}){
  const child=spawn(executable,args,{cwd:root,shell:false,env:{PATH:process.env.PATH??'',LANG:'C.UTF-8',LC_ALL:'C.UTF-8'},detached:true,stdio:['pipe','pipe','pipe']});
  const boundary=boundProcess(child,{timeout,timeoutCode:'OPEN_AGENTS_RACE_TIMEOUT',startCode:'OPEN_AGENTS_RACE_START'});
  let readyResolve,readyReject,doneResolve,doneReject,ready=false,text='',bytes=0,stderrBytes=0,result;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const prepared=new Promise((r,j)=>{readyResolve=r;readyReject=j;});
  const completed=new Promise((r,j)=>{doneResolve=r;doneReject=j;});
  prepared.catch(()=>{});completed.catch(()=>{});
  child.stdout.on('data',chunk=>{
    if(boundary.failed)return;
    bytes+=chunk.length;if(bytes>maxBytes){boundary.stop('OPEN_AGENTS_RACE_OUTPUT_LIMIT');return;}
    try{text+=decoder.decode(chunk,{stream:true});}catch{boundary.stop('OPEN_AGENTS_RACE_JSON');return;}
    let newline;while((newline=text.indexOf('\n'))>=0){const line=text.slice(0,newline);text=text.slice(newline+1);
      try{const item=JSON.parse(line);if(!ready&&item.type==='PREPARED'){ready=true;readyResolve(item);}else result=item;}
      catch{boundary.stop('OPEN_AGENTS_RACE_JSON');return;}}
  });
  child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes>64000)boundary.stop('OPEN_AGENTS_RACE_DIAGNOSTIC_LIMIT');});
  child.stdin.on('error',()=>{});
  boundary.completion.then(({code,signal,failure})=>{
    try {text+=decoder.decode();if(text.trim())throw new Error();}
    catch {failure??='OPEN_AGENTS_RACE_JSON';}
    if(failure||code!==0||signal||!ready||!result){const e=new Error(failure??'OPEN_AGENTS_RACE_FAILED');readyReject(e);doneReject(e);}
    else doneResolve(result);});
  return {child,prepared,completed,close:()=>boundary.stop('OPEN_AGENTS_RACE_STOPPED')};
}

export async function contention(directory,evidence,{root,newScenario,callTransport,currentArgs,save,replay}){
  const s=await newScenario(directory,'oa-race'),children=[];
  try{
    const h=participant(root,'python3',[join(root,'examples/hummingbot/consumer.py'),'--root',root,'--node',process.execPath,
      '--config',s.bindings.clock.configFile,'--prefix','oa-race-hb','--barrier']);children.push(h);
    const ready=[await h.prepared];
    for(const [actor,kind] of [['echo','MCP'],['tide','TYPESCRIPT']]){
      const current=await callTransport('CLI',s.bindings[actor].configFile,request('get_operation_status'));
      const p=await callTransport(kind,s.bindings[actor].configFile,request('propose_swap',{
        ...currentArgs(current,'oa-race-prepare-'+actor),preparation:'OWNER_FLOOR'}));
      assert.equal(p.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY');
      const worker=participant(root,process.execPath,[...nodeArgs,join(root,'scripts/open-agents/race-client.mjs'),kind,s.bindings[actor].configFile,'oa-race-'+actor]);
      children.push(worker);ready.push(await worker.prepared);
    }
    const before=await s.runtime.state();assert.equal(before.view.capacity.outstandingRaw,'0');
    const releasedAtMs=Date.now();for(const p of children)p.child.stdin.end('{"type":"HOLD"}\n');
    const finished=await Promise.all(children.map(p=>p.completed));
    const state=await s.runtime.state();
    const holds=state.capitalState.reservations.filter(r=>countsAgainstCapacity(r.state));
    const sum=holds.reduce((n,r)=>n+BigInt(r.requestedDebitRaw),0n);
    assert(sum>0n&&sum<=600000n*10n**18n);
    assert.equal(state.view.capacity.outstandingRaw,sum.toString());
    assert.equal(state.view.capacity.advisoryAvailableRaw,(600000n*10n**18n-sum).toString());
    assert.equal(new Set(holds.map(r=>r.operationId)).size,holds.length);
    assert.equal(new Set(ready.map(r=>r.processId)).size,3);
    const results=[finished[0].reservation,finished[1].response,finished[2].response];
    for(const r of results){assert.equal(r.status,'CURRENT');assert(['ACCEPTED','DENIED'].includes(r.data.result.decision));
      if(r.data.result.decision==='DENIED')assert.equal(r.data.result.reasonCode,'INSUFFICIENT_CAPITAL');
      assert.equal(r.laneId,state.view.laneId);}
    const restarted=await openTowerRuntime(s.setup.directory);assert.deepEqual((await restarted.state()).view.capacity,state.view.capacity);
    const index=results.findIndex(r=>r.data.result.decision==='ACCEPTED');
    const actor=['clock','echo','tide'][index];
    const original=index===0?finished[0].reservationRequest:finished[index].lastRequest;
    const duplicate=await callTransport('CLI',s.bindings[actor].configFile,original);assert.equal(duplicate.status,'HISTORICAL_ONLY');
    assert.deepEqual((await restarted.state()).view.capacity,state.view.capacity);
    await save(evidence,'race-capital-package.json',await restarted.exportCapital());
    await save(evidence,'race-participants.json',finished);
    const events=state.events.filter(e=>e.command.kind==='ASSESS_AND_HOLD');
    const summary={status:'VERIFIED_CONTROLLED',source:'SEPARATE_ACTUAL_DISPOSABLE_LOCAL_EVM',environment:state.context.environment,
      laneId:state.view.laneId,participants:ready,releasedAtMs,availableCapacityRaw:'600000000000000000000000',aggregateDemandRaw:'950000000000000000000000',
      acceptedRaw:sum.toString(),acceptedActors:holds.map(r=>r.actorId),capacity:state.view.capacity,restartPreserved:true,
      duplicateAcrossTransport:duplicate.status,winningOrderPrescribed:false,results:results.map(r=>({actorId:r.actorId,result:r.data.result})),
      actualReservationEvents:events.map(e=>({sequence:e.sequence,actorId:e.context.actorId,command:e.command.kind,result:e.result})),
      replay:await replay('capital',join(evidence,'race-capital-package.json'))};
    await save(evidence,'contention.json',summary);return summary;
  }finally{await Promise.all(children.map(p=>p.close()));await s.setup.close();}
}
