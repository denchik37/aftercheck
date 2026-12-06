// Independent SDK trust-boundary review: hostile responses arrive through an
// actual subprocess. The fixture CLI has no financial store or executor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, symlink, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {Client} from '../sdks/typescript/index.mjs';
import {parseToolResponse} from '../src/agent-tools/response.mjs';

const root = resolve(import.meta.dirname, '..');
const env = {schemaVersion:'aftercheck.environment.v1',kind:'LOCAL_EVM',chainId:31337,
  genesisHash:'0x'+'33'.repeat(32),instanceId:'test-instance',forkOrigin:null};
const response = {schemaVersion:'aftercheck.agent-tool-response.v1',interfaceVersion:'1',tool:'assess_and_reserve',status:'CURRENT',
  actorId:'clock',operationId:'op-clock',laneId:'0x'+'11'.repeat(32),laneRevision:1,journalHead:'0x'+'22'.repeat(32),
  environment:env,evaluatedAt:100,executionAuthorized:false,data:{result:{decision:'DENIED',reasonCode:'TEST_DENIAL'}}};
const args = {idempotencyKey:'reviewed-request',expectedLaneRevision:1,expectedJournalHead:'0x'+'22'.repeat(32)};
const partial = {schemaVersion:response.schemaVersion,interfaceVersion:'1',tool:'assess_and_reserve',status:'UNAVAILABLE',
  laneId:response.laneId,environment:env,executionAuthorized:false,reasonCode:'AGENT_COMMIT_UNCERTAIN'};
const historical = nested => ({...response,status:'HISTORICAL_ONLY',data:{historicalResponse:nested,current:{},automaticRetryAllowed:false}});

test('OA-18 partial identity and conflicting historical environment cannot cross the response boundary', () => {
  assert.throws(() => parseToolResponse(partial,'assess_and_reserve'), /AGENT_CLIENT_RESPONSE_CONTRACT/);
  for (const patch of [{instanceId:'different-local-evm'},{genesisHash:'0x'+'44'.repeat(32)}]) {
    assert.throws(() => parseToolResponse(historical({...response,environment:{...env,...patch}}),'assess_and_reserve'),
      /AGENT_CLIENT_RESPONSE_CONTRACT/);
  }
  assert.equal(parseToolResponse(historical(response),'assess_and_reserve').status,'HISTORICAL_ONLY');
});

test('OA-18 both SDKs sanitize malformed response identity and preserve mutation uncertainty',
  {skip:process.platform!=='linux'}, async () => {
  const temp=await mkdtemp(join(tmpdir(),'aftercheck-identity-review-'));
  try {
    await mkdir(join(temp,'bin'));await symlink(join(root,'src'),join(temp,'src'),'dir');
    const cli=join(temp,'bin/control-tower-agent.mjs');
    for (const value of [partial,historical({...response,environment:{...env,instanceId:'different-local-evm'}})]) {
      await writeFile(cli,'process.stdout.write('+JSON.stringify(JSON.stringify(value)+'\n')+');\n');
      const client=new Client({aftercheckRoot:temp,configFile:join(temp,'private-binding'),timeoutMs:5000});
      await assert.rejects(client.assess_and_reserve(args),e=>e.code==='AGENT_CLIENT_INVALID_RESPONSE'&&
        e.mutationMayHaveCommitted===true&&e.automaticRetryAllowed===false&&!e.message.includes(temp));
      const script = `from aftercheck_client import Client,ClientError\nimport sys\nc=Client(aftercheck_root=sys.argv[1],config_file=sys.argv[1]+'/private-binding',node_executable=sys.argv[2])\ntry:\n c.assess_and_reserve(idempotency_key='reviewed-request',expected_lane_revision=1,expected_journal_head='0x'+'22'*32)\n raise AssertionError('malformed response accepted')\nexcept ClientError as error:\n assert error.code=='AGENT_CLIENT_INVALID_RESPONSE'\n assert error.mutation_may_have_committed and not error.automatic_retry_allowed\n assert sys.argv[1] not in str(error)\nprint('PYTHON_IDENTITY_BOUNDARY_VERIFIED')`;
      const run=spawnSync('python3',['-c',script,temp,process.execPath],{encoding:'utf8',timeout:15000,
        env:{PATH:process.env.PATH,PYTHONPATH:join(root,'sdks/python/src'),LANG:'C.UTF-8'}});
      assert.equal(run.status,0,run.stderr);assert.equal(run.stdout.trim(),'PYTHON_IDENTITY_BOUNDARY_VERIFIED');
    }
  }finally{await rm(temp,{recursive:true,force:true});}
});

test('OA-09 persistent client rejects a changed authenticated actor across separate CLI processes',
  {skip:process.platform!=='linux'}, async () => {
  const temp=await mkdtemp(join(tmpdir(),'aftercheck-scope-review-'));
  try {
    await mkdir(join(temp,'bin'));await symlink(join(root,'src'),join(temp,'src'),'dir');
    const cli=join(temp,'bin/control-tower-agent.mjs');
    const emit=value=>writeFile(cli,'process.stdout.write('+JSON.stringify(JSON.stringify(value)+'\n')+');\n');
    const client=new Client({aftercheckRoot:temp,configFile:join(temp,'private-binding'),timeoutMs:5000});
    await emit({...response,tool:'get_capacity'});assert.equal((await client.get_capacity()).actorId,'clock');
    await emit({...response,actorId:'echo',operationId:'op-echo'});
    await assert.rejects(client.assess_and_reserve(args),e=>e.code==='AGENT_CLIENT_IDENTITY_CONFLICT'&&e.mutationMayHaveCommitted===true);
  }finally{await rm(temp,{recursive:true,force:true});}
});
