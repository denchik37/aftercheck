// Explicit disposable operator demonstration. No optional agent runtime or MCP
// dependency is imported. The independent public CLI performs all agent reads.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, mkdir, writeFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve, join} from 'node:path';
import {createHash} from 'node:crypto';
import {setupTowerSession} from '../control-tower/setup.mjs';
import {openTowerRuntime} from '../../src/control-tower/runtime.mjs';
import {activateDemo} from '../agent-skill/demo.mjs';
import {bindTowerAgent} from '../agent-skill/bind.mjs';
import {invokeAgentTool} from '../agent-skill/consumer.mjs';
import {parseToolResponse} from '../../src/agent-tools/response.mjs';

const root=resolve(import.meta.dirname,'../..');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const output=process.argv.length===4&&process.argv[2]==='--output'?resolve(process.argv[3]):null;
if(!output)throw new Error('FIRST_READ_USAGE');
const startedAt=new Date().toISOString(),started=performance.now();
await mkdir(output,{mode:0o700});
const temporary=await mkdtemp(join(tmpdir(),'aftercheck-first-read-'));
let setup;
try {
  setup=await setupTowerSession(join(temporary,'session'));
  const runtime=await openTowerRuntime(setup.directory);
  await activateDemo(runtime,'first-read');
  const binding=await bindTowerAgent({sessionDirectory:setup.directory,actorId:'clock'});
  const setupCompletedMs=Math.round(performance.now()-started),transcript=[];
  let firstResponseMs=null;
  for(const tool of ['get_capabilities','get_mandate','get_capacity','get_operation_status']) {
    const request={schemaVersion:'aftercheck.agent-tool-request.v1',tool,arguments:{}};
    const invoked=performance.now();
    const invocation=await invokeAgentTool(binding.configFile,request);
    const response=parseToolResponse(invocation.response,tool);
    assert.equal(response.status,'CURRENT');assert.equal(response.executionAuthorized,false);
    assert.equal(response.actorId,'clock');assert.equal(response.environment.kind,'LOCAL_EVM');
    if(tool==='get_capabilities'){
      assert.equal(response.data.extensions.nativeGatewayPreparation.broadcastProvidedByThisTool,false);
      assert.equal(Object.hasOwn(response.data.extensions.nativeGatewayPreparation,'nativeGatewayBroadcastQualified'),false);
    }
    if(firstResponseMs===null)firstResponseMs=Math.round(performance.now()-started);
    transcript.push({request,response,processId:invocation.processId,exitCode:invocation.exitCode,
      elapsedMs:Math.round(performance.now()-invoked)});
  }
  assert.equal(new Set(transcript.map(row=>row.response.operationId)).size,1);
  const state=await runtime.state();assert.equal(state.view.capacity.outstandingRaw,'0');
  const report={schemaVersion:'aftercheck.developer-first-read.v1',status:'PASS',startedAt,
    source:{commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
      workingTreeDirty:!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),
      runnerSha256:sha256(await readFile(new URL(import.meta.url)))},
    runtime:{node:process.version,platform:process.platform},
    timing:{setupCompletedMs,firstResponseMs,totalMs:Math.round(performance.now()-started),dependencyInstallTimeIncluded:false},
    explicitOperatorActions:['CREATE_DISPOSABLE_LOOPBACK_EVM','ACTIVATE_ILLUSTRATIVE_MANDATE','ACCEPT_LOCAL_SNAPSHOT','REGISTER_FIXED_OPERATIONS','ISSUE_CLOCK_BINDING'],
    agentReadCount:transcript.length,optionalAgentRuntimes:[],swapExecuted:false,reservationCreated:false,
    operatorSetupUsedDisposableTestApprovals:true,publicRpcRequests:0,publicTradingApiRequests:0,
    privateSessionExported:false,transcript};
  await writeFile(join(output,'first-read.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
  process.stdout.write(JSON.stringify({status:report.status,firstResponseMs,readCount:transcript.length,
    swapExecuted:false,reservationCreated:false,evidenceFile:join(output,'first-read.json')})+'\n');
} catch(error) {
  const code=/^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message??'')?error.message:'FIRST_READ_FAILED';
  await writeFile(join(output,'failure.json'),JSON.stringify({status:'FAIL',reasonCode:code,startedAt,
    elapsedMs:Math.round(performance.now()-started),privateSessionExported:false})+'\n',{mode:0o600,flag:'wx'});
  process.stderr.write(code+'\n');process.exitCode=1;
} finally {await setup?.close();await rm(temporary,{recursive:true,force:true});}
