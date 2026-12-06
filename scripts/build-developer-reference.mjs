// Deterministic reference assembly. Original financial response values are
// selected from a hash-pinned reviewed archive; no favorable results are made.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync, lstatSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const root=resolve(import.meta.dirname,'..');
const checking=process.argv.length===3&&process.argv[2]==='--check';
if(process.argv.length>(checking?3:2))throw new Error('DEVELOPER_REFERENCE_USAGE');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=path=>{const resolved=resolve(root,path),info=lstatSync(resolved);
  if(!info.isFile()||info.isSymbolicLink()||info.size>4_000_000)throw new Error('DEVELOPER_REFERENCE_SOURCE');
  return readFileSync(resolved);};
const archivePath='docs/open-agents/evidence/2026-12-06/local-originals.tar.xz';
const archive=read(archivePath),archiveSha256='529b9e4cb94bd7b431d2bf0255741333e2c03c7ca67938e2d9aa18d46753b537';
assert.equal(digest(archive),archiveSha256,'original F7 archive');
const member=name=>execFileSync('tar',['-xOJf',resolve(root,archivePath),'local-originals/'+name],{maxBuffer:4_000_000,timeout:10_000});
const hummingbotBytes=member('hummingbot-run.json'),condorBytes=member('condor-run.json');
const hummingbot=JSON.parse(hummingbotBytes),condor=JSON.parse(condorBytes);
const schemaBytes=read('src/agent-tools/schemas.json'),schemas=JSON.parse(schemaBytes);
const tools=['get_capabilities','get_mandate','get_capacity','propose_swap','assess_and_reserve','get_operation_status','get_evidence'];
assert.deepEqual(Object.keys(schemas.tools),tools);
function example(transcript,index,tool,consumer,transport,sourceMember) {
  const row=transcript[index];assert.equal(row.request.tool,tool);assert.equal(row.response.tool,tool);
  assert.equal(row.response.executionAuthorized,false);assert.equal(row.response.status,'CURRENT');
  return {consumer,transport,sourceMember,transcriptIndex:index,request:row.request,response:row.response};
}
const indices=[0,1,2,11,14,15,16];
const examples=Object.fromEntries(tools.map((tool,index)=>[tool,example(hummingbot.transcript,indices[index],tool,
  'Hummingbot DEXTrade with adapted local ports','Python CLI binding','local-originals/hummingbot-run.json')]));
const data={schemaVersion:'aftercheck.developer-reference.v1',classification:'RETAINED_LOCAL_EVIDENCE_NO_LIVE_INVOCATION',
  retainedSource:{commit:'7f3415a8bf212e90cedc4dca38956ae4ff65a669',archivePath,archiveSha256,
    members:[{path:'local-originals/hummingbot-run.json',sha256:digest(hummingbotBytes)},
      {path:'local-originals/condor-run.json',sha256:digest(condorBytes)}]},
  schemas,examples,cases:{
    protectionGap:example(hummingbot.transcript,5,'propose_swap','Hummingbot DEXTrade with adapted local ports','Python CLI binding','local-originals/hummingbot-run.json'),
    insufficientCapital:example(condor.cooperation.transcript,5,'assess_and_reserve','Condor deterministic RoutineStore','Local stdio MCP','local-originals/condor-run.json')},
  executionAuthorized:false};
const sources=[archivePath,'src/agent-tools/schemas.json'];
const selected=new Map([
  ['developer-reference.json',Buffer.from(JSON.stringify(data)+'\n')],
  ['developer-schemas.json',schemaBytes],
  ['developer-evidence/f7-originals.tar.xz',archive]
]);
for(const [file,source]of[
  ['quickstart.md','QUICKSTART.md'],['capabilities.md','CAPABILITIES.md'],['demo.md','DEMO.md'],
  ['gateway.md','GATEWAY.md'],['hummingbot.md','HUMMINGBOT.md'],['condor.md','CONDOR.md'],['mcp.md','MCP.md']
]){const path='docs/open-agents/'+source;sources.push(path);selected.set('developer-guides/'+file,read(path));}
const manifest={schemaVersion:'aftercheck.developer-reference-build.v1',generatorSha256:digest(read('scripts/build-developer-reference.mjs')),
  retainedSource:data.retainedSource,financialResponses:'ORIGINAL_RETAINED_VALUES_WITH_SOURCE_MEMBER_AND_INDEX',
  sources:sources.map(path=>({path,sha256:digest(read(path))})),
  assets:[...selected].map(([path,bytes])=>({path,bytes:bytes.length,sha256:digest(bytes)}))};
selected.set('developer-reference-manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
for(const [path,bytes]of selected){const output=resolve(root,'web',path);
  if(checking)assert(readFileSync(output).equals(bytes),'DEVELOPER_REFERENCE_STALE: '+path);
  else {mkdirSync(dirname(output),{recursive:true});writeFileSync(output,bytes);}}
process.stdout.write(JSON.stringify({status:'PASS',check:checking,sourceArchiveSha256:archiveSha256,
  assets:selected.size,totalBytes:[...selected.values()].reduce((sum,bytes)=>sum+bytes.length,0)})+'\n');
