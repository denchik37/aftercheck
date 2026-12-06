import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, mkdir, writeFile, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {Client, ClientError, rawUnits} from '../sdks/typescript/index.mjs';
import {parseToolRequest, TOOLS} from '../src/agent-tools/contract.mjs';
import {parseToolResponse} from '../src/agent-tools/response.mjs';

const root = resolve(import.meta.dirname, '..');
const schema = JSON.parse(await readFile(join(root, 'src/agent-tools/schemas.json'), 'utf8'));
const node = process.execPath;
function localRuntimeAvailable() {
  try {createRequire(join(root,'scripts/outcome-local-evm/package.json')).resolve('ethers');return true;}
  catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;return false;}
}
function assertMissingRuntimeDependency(configFile) {
  // Root-only Verify intentionally does not install the optional EVM runtime.
  // Establish this exact startup failure before expecting a sanitized SDK error.
  const run=spawnSync(node,['--disable-warning=ExperimentalWarning','--experimental-strip-types',
    join(root,'bin/control-tower-agent.mjs'),'--config',configFile],{
    input:JSON.stringify({schemaVersion:schema.requestSchema,tool:'get_capacity',arguments:{}})+'\n',
    encoding:'utf8',timeout:10000,maxBuffer:64000,env:{LANG:'C.UTF-8',LC_ALL:'C.UTF-8'}});
  assert.equal(run.error,undefined);
  assert.equal(run.status,1);
  assert.equal(run.stdout,'');
  assert.match(run.stderr,/ERR_MODULE_NOT_FOUND/);
  assert.match(run.stderr,/Cannot find package 'ethers'/);
}
const response = {schemaVersion:'aftercheck.agent-tool-response.v1', interfaceVersion:'1', tool:'get_capacity', status:'CURRENT',
  actorId:'clock', operationId:'op-clock', laneId:'0x'+'11'.repeat(32), laneRevision:1, journalHead:'0x'+'22'.repeat(32),
  environment:{schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,genesisHash:'0x'+'33'.repeat(32),instanceId:'test',forkOrigin:null},
  evaluatedAt:100,executionAuthorized:false,data:{capacity:{balanceRaw:'1000000000000000000000000'}}};

test('OA-03 canonical schema retains exactly seven v1 tool argument sets', () => {
  assert.deepEqual(Object.keys(schema.tools), TOOLS);
  for (const tool of TOOLS) {
    const args = ['propose_swap','assess_and_reserve'].includes(tool)
      ? {idempotencyKey:'fixed-1',expectedLaneRevision:1,expectedJournalHead:'0x'+'11'.repeat(32),...(tool==='propose_swap'?{preparation:'DEFAULT'}:{})} : {};
    assert.deepEqual(Object.keys(args).sort(), schema.tools[tool].inputSchema.required.toSorted());
    assert.equal(parseToolRequest({schemaVersion:schema.requestSchema,tool,arguments:args}).tool,tool);
    assert.throws(()=>parseToolRequest({schemaVersion:schema.requestSchema,tool,arguments:{...args,actorId:'operator'}}));
    assert.equal(schema.tools[tool].inputSchema.additionalProperties,false);
  }
});

test('OA-18 strict response boundary rejects duplicate, imprecise, wrong identity and favorable malformed envelopes', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseToolResponse(response,'get_capacity'))), response);
  for (const patch of [{executionAuthorized:true},{interfaceVersion:'2'},{evaluatedAt:1.5},{laneRevision:2**53},
    {laneId:'other'}, {tool:'get_evidence'}, {environment:{...response.environment,chainId:1}}, {data:null}]) {
    assert.throws(()=>parseToolResponse({...response,...patch},'get_capacity'));
  }
  assert.throws(()=>parseToolResponse(JSON.stringify(response).replace('"interfaceVersion":"1"','"interfaceVersion":"1","interfaceVersion":"1"'),'get_capacity'));
  assert.throws(()=>parseToolResponse({...response,status:'HISTORICAL_ONLY',data:{historicalResponse:{...response,status:'HISTORICAL_ONLY'},automaticRetryAllowed:false}},'get_capacity'));
  assert.throws(()=>parseToolResponse({...response,laneRevision:Number.MAX_SAFE_INTEGER},'get_capacity'));
  assert.throws(()=>parseToolResponse({...response,status:'UNAVAILABLE',data:'invalid'},'get_capacity'));
  const partial={...response,status:'UNAVAILABLE'};delete partial.actorId;
  assert.throws(()=>parseToolResponse(partial,'get_capacity'));
  assert.equal(parseToolResponse({schemaVersion:schema.responseSchema,interfaceVersion:'1',tool:null,status:'REJECTED',reasonCode:'AGENT_UNAUTHORIZED',executionAuthorized:false},'get_capacity').status,'REJECTED');
  assert.equal(rawUnits('1000000000000000000000000'), 1000000n*10n**18n);
  for (const amount of [1,1.1,'01','1e3','1.0','-1',(1n<<256n).toString()]) assert.throws(()=>rawUnits(amount),ClientError);
});

test('OA-18 SDK process boundary sanitizes failures, bounds output/time and preserves mutation uncertainty',
  {skip:process.platform!=='linux'}, async () => {
  const temp=await mkdtemp(join(tmpdir(),'aftercheck-sdk-fault-'));
  try {
    await mkdir(join(temp,'bin'));
    await symlink(join(root,'src'),join(temp,'src'),'dir');
    const cli=join(temp,'bin/control-tower-agent.mjs');
    const client = timeoutMs=>new Client({aftercheckRoot:temp,configFile:join(temp,'private-binding'),nodeExecutable:node,timeoutMs});
    const mutation={idempotencyKey:'lost-1',expectedLaneRevision:1,expectedJournalHead:'0x'+'11'.repeat(32)};
    await writeFile(cli,"process.stderr.write('SECRET_SENTINEL_NOT_FOR_LOGS'); setInterval(()=>{},1000);");
    const c=client(100);
    assert(!JSON.stringify(c).includes(temp));
    await assert.rejects(c.assess_and_reserve(mutation),e=>e.code==='AGENT_CLIENT_TIMEOUT'&&e.mutationMayHaveCommitted===true&&!e.message.includes('SECRET'));
    await assert.rejects(client(100).get_capacity(),e=>e.code==='AGENT_CLIENT_TIMEOUT'&&e.mutationMayHaveCommitted===false);
    await writeFile(cli,"process.stdout.write('x'.repeat(8000001));");
    await assert.rejects(client(5000).assess_and_reserve(mutation),e=>e.code==='AGENT_CLIENT_OUTPUT_LIMIT'&&e.mutationMayHaveCommitted);
    await writeFile(cli,"process.stdout.write('not-json SECRET_SENTINEL');");
    await assert.rejects(client(5000).assess_and_reserve(mutation),e=>e.code==='AGENT_CLIENT_INVALID_RESPONSE'&&e.automaticRetryAllowed===false);
    const missing=new Client({aftercheckRoot:root,configFile:join(temp,'missing')});
    if(localRuntimeAvailable()){
      const rejected=await missing.get_capacity();assert.equal(rejected.status,'REJECTED');
    }else{
      assertMissingRuntimeDependency(join(temp,'missing'));
      await assert.rejects(missing.get_capacity(),e=>e instanceof ClientError&&e.code==='AGENT_CLIENT_INVALID_RESPONSE'&&
        e.mutationMayHaveCommitted===false&&e.automaticRetryAllowed===false);
    }
    await assert.rejects(missing.call('get_capacity',{configFile:'/tmp/other'}),e=>e.code==='AGENT_CLIENT_INVALID_REQUEST');
    await assert.rejects(missing.call('assess_and_reserve',{...mutation,expectedLaneRevision:1.5}),e=>e.code==='AGENT_CLIENT_INVALID_REQUEST');
  } finally {await rm(temp,{recursive:true,force:true});}
});

test('OA-18 TypeScript mutation deadline remains bounded when descendants retain stdout and stderr',
  {skip:process.platform!=='linux',timeout:15000}, async () => {
    const temp=await mkdtemp(join(tmpdir(),'aftercheck-sdk-descendant-'));
    try {
      await mkdir(join(temp,'bin'));
      await symlink(join(root,'src'),join(temp,'src'),'dir');
      const cli=join(temp,'bin/control-tower-agent.mjs');
      const mutation={idempotencyKey:'descendant-1',expectedLaneRevision:1,expectedJournalHead:'0x'+'11'.repeat(32)};
      // The first descendant shares the CLI's process group. The second starts
      // its own group, so only the bounded pipe-drain fallback can end the wait.
      for (const detached of [false,true]) {
        const pidFile=join(temp,detached?'escaped.pid':'same-group.pid');
        const childScript='process.on("SIGTERM",()=>{}); setTimeout(()=>{},5000);';
        await writeFile(cli,`import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const descendant=spawn(process.execPath,['-e',${JSON.stringify(childScript)}],
  {stdio:['ignore','inherit','inherit'],detached:${detached}});
writeFileSync(${JSON.stringify(pidFile)},String(descendant.pid));
process.stderr.write('SECRET_DESCENDANT_SENTINEL');
setInterval(()=>{},1000);
`);
        try {
          const client=new Client({aftercheckRoot:temp,configFile:join(temp,'private-binding'),nodeExecutable:node,timeoutMs:500});
          const started=performance.now();
          await assert.rejects(client.assess_and_reserve(mutation),error=>
            error instanceof ClientError&&error.code==='AGENT_CLIENT_TIMEOUT'&&
            error.mutationMayHaveCommitted===true&&error.automaticRetryAllowed===false&&
            !error.message.includes('SECRET')&&!error.message.includes(temp));
          const elapsed=performance.now()-started;
          const descendantPid=Number(await readFile(pidFile,'utf8'));
          assert(Number.isSafeInteger(descendantPid)&&descendantPid>0,'fixture must start a real descendant');
          assert(elapsed<2000,'mutation deadline must not wait for a descendant to close inherited pipes');
        } finally {
          // An escaped process deliberately lies outside the SDK's kill group.
          // The fixture owns it and cleans it up even when this regression fails.
          try {const pid=Number(await readFile(pidFile,'utf8'));if(Number.isSafeInteger(pid)&&pid>0)process.kill(pid,'SIGKILL');}
          catch (error) {if(!['ENOENT','ESRCH'].includes(error.code))throw error;}
        }
      }
    } finally {await rm(temp,{recursive:true,force:true});}
  });

test('OA-18 Python timeout terminates its owned descendants after the CLI leader already exited',
  {skip:process.platform!=='linux',timeout:10000}, async () => {
    const temp=await mkdtemp(join(tmpdir(),'aftercheck-python-descendant-'));
    const pidFile=join(temp,'descendant.pid');
    try {
      await mkdir(join(temp,'bin'));
      await symlink(join(root,'src'),join(temp,'src'),'dir');
      const childScript='process.on("SIGTERM",()=>{});setTimeout(()=>{},5000);';
      await writeFile(join(temp,'bin/control-tower-agent.mjs'),`import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const descendant=spawn(process.execPath,['-e',${JSON.stringify(childScript)}],{stdio:['ignore','inherit','inherit']});
writeFileSync(${JSON.stringify(pidFile)},String(descendant.pid));
process.exit(0);
`);
      const script=`from aftercheck_client import Client,ClientError\nimport sys,time\nc=Client(aftercheck_root=sys.argv[1],config_file=sys.argv[1]+'/private-binding',node_executable=sys.argv[2],timeout_seconds=0.5)\nstarted=time.monotonic()\ntry:\n c.assess_and_reserve(idempotency_key='orphan-1',expected_lane_revision=1,expected_journal_head='0x'+'11'*32)\n raise AssertionError('timeout expected')\nexcept ClientError as error:\n assert error.code=='AGENT_CLIENT_TIMEOUT'\n assert error.mutation_may_have_committed and not error.automatic_retry_allowed\n assert sys.argv[1] not in str(error)\nassert time.monotonic()-started<2\nprint('PYTHON_DESCENDANT_TIMEOUT_VERIFIED')`;
      const run=spawnSync('python3',['-c',script,temp,node],{encoding:'utf8',timeout:5000,
        env:{PATH:process.env.PATH,PYTHONPATH:join(root,'sdks/python/src'),LANG:'C.UTF-8'}});
      assert.equal(run.status,0,run.stderr);
      assert.equal(run.stdout.trim(),'PYTHON_DESCENDANT_TIMEOUT_VERIFIED');
      const pid=Number(await readFile(pidFile,'utf8'));
      assert(Number.isSafeInteger(pid)&&pid>0,'fixture must start a real descendant');
      let running=true;
      for(let i=0;i<25&&running;i++){
        try {const stat=await readFile('/proc/'+pid+'/stat','utf8');running=stat.slice(stat.lastIndexOf(')')+2,stat.lastIndexOf(')')+3)!=='Z';}
        catch(error){if(error.code!=='ENOENT')throw error;running=false;}
        if(running)await new Promise(resolve=>setTimeout(resolve,20));
      }
      assert.equal(running,false,'timed-out descendant must no longer execute');
    } finally {
      try {const pid=Number(await readFile(pidFile,'utf8'));if(Number.isSafeInteger(pid)&&pid>0)process.kill(pid,'SIGKILL');}
      catch(error){if(!['ENOENT','ESRCH'].includes(error.code))throw error;}
      await rm(temp,{recursive:true,force:true});
    }
  });

test('OA-06 Python binding validates actual v1 contract, exact quantities and unavailable configuration',
  {skip:process.platform!=='linux'}, () => {
  const available=localRuntimeAvailable();
  if(!available)assertMissingRuntimeDependency('/tmp/aftercheck-definitely-absent-binding');
  const script = `from aftercheck_client import Client,ClientError,raw_units\nfrom aftercheck_client.client import _strict_json,_response\nimport json,sys\nroot,node,runtime_available=sys.argv[1:]\nc=Client(aftercheck_root=root,config_file='/tmp/aftercheck-definitely-absent-binding',node_executable=node)\nassert 'config' not in repr(c)\nif runtime_available=='yes':\n assert c.get_capacity()['status']=='REJECTED'\nelse:\n try: c.get_capacity(); raise AssertionError('missing runtime must fail closed')\n except ClientError as error:\n  assert error.code=='AGENT_CLIENT_INVALID_RESPONSE'\n  assert not error.mutation_may_have_committed and not error.automatic_retry_allowed\nassert raw_units('1000000000000000000000000')==10**24\nfor x in [1,1.2,'01','1e3','-1']:\n try: raw_units(x); raise AssertionError('accepted amount')\n except ClientError: pass\nfor x in [b'{"a":1,"a":2}',b'{"a":1.1}',b'{"a":9007199254740992}',b'{"a":NaN}']:\n try: _strict_json(x,8192); raise AssertionError('accepted JSON')\n except ValueError: pass\nfor args in [{'actorId':'operator'},{'config':'/tmp/other'},{'amountRaw':1.1}]:\n try: c.call('get_capacity',args); raise AssertionError('accepted args')\n except ClientError as e: assert e.code=='AGENT_CLIENT_INVALID_REQUEST'\nprint('PYTHON_BOUNDARY_VERIFIED')`;
  const p=spawnSync('python3',['-c',script,root,node,available?'yes':'no'],{encoding:'utf8',env:{...process.env,PYTHONPATH:join(root,'sdks/python/src')},timeout:15000});
  assert.equal(p.status,0,p.stderr); assert.equal(p.stdout.trim(),'PYTHON_BOUNDARY_VERIFIED');
});

test('OA-18 native Windows rejects unsupported local SDK process isolation before any dispatch',
  {skip:process.platform!=='win32'},()=>{
    assert.throws(()=>new Client({aftercheckRoot:root,configFile:join(root,'unopened-binding')}),
      error=>error.code==='AGENT_CLIENT_UNSUPPORTED_PLATFORM'&&error.mutationMayHaveCommitted===false);
  });
