// Independent transport process. The barrier controls start time, never results.
import {Client} from '../../sdks/typescript/index.mjs';
import {connectControlTowerMcp} from '../../integrations/mcp/client.mjs';
import {parseJson} from '../../src/json-codec.ts';
const [kind,configFile,prefix]=process.argv.slice(2);
const stale=new Set(['STALE_LANE_REVISION','STALE_OPERATION_REVISION','STALE_REVISION','CAPITAL_STALE_REVISION','EXPECTED_LANE_REVISION_MISMATCH']);
let mcp;
try{
  if(!['MCP','TYPESCRIPT'].includes(kind)||!configFile||!/^[a-z0-9_-]{1,30}$/.test(prefix))throw new Error('OPEN_AGENTS_RACE_USAGE');
  const sdk=new Client({aftercheckRoot:new URL('../..',import.meta.url).pathname,configFile});
  if(kind==='MCP')mcp=await connectControlTowerMcp(configFile,{era:'modern'});
  const call=(tool,args={})=>mcp?mcp.call(tool,args):sdk.call(tool,args);
  const before=await call('get_operation_status');
  process.stdout.write(JSON.stringify({type:'PREPARED',processId:process.pid,actorId:before.actorId,operationId:before.operationId,
    laneId:before.laneId,transport:kind})+'\n');
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('OPEN_AGENTS_RACE_BARRIER_TIMEOUT')),30000);let input='';
    process.stdin.on('data',chunk=>{input+=chunk;if(Buffer.byteLength(input)>256){clearTimeout(timer);reject(new Error('OPEN_AGENTS_RACE_BARRIER'));}
      if(input.includes('\n')){process.stdin.pause();clearTimeout(timer);try{const v=parseJson(input,256);if(v.type!=='HOLD'||Object.keys(v).length!==1)throw new Error();resolve();}catch{reject(new Error('OPEN_AGENTS_RACE_BARRIER'));}}});
  });
  const transcript=[];let response,lastRequest;
  for(let i=0;i<5;i++){
    const current=await call('get_operation_status');
    if(current.status!=='CURRENT')break;
    lastRequest={schemaVersion:'aftercheck.agent-tool-request.v1',tool:'assess_and_reserve',arguments:{idempotencyKey:prefix+'-'+i,
      expectedLaneRevision:current.laneRevision,expectedJournalHead:current.journalHead}};
    const startedAtMs=Date.now();response=await call(lastRequest.tool,lastRequest.arguments);
    transcript.push({request:lastRequest,response,startedAtMs,completedAtMs:Date.now()});
    const reason=response.reasonCode??response.data?.result?.reasonCode;
    if(!['CURRENT','UNAVAILABLE'].includes(response.status)||!stale.has(reason))break;
  }
  process.stdout.write(JSON.stringify({processId:process.pid,transport:kind,transcript,response,lastRequest,automaticUncertainRetry:false})+'\n');
}catch{process.stderr.write('OPEN_AGENTS_RACE_CLIENT_FAILED\n');process.exitCode=1;}
finally{await mcp?.close();process.stdin.destroy();}
