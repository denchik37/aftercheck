// Deterministic reference assembly. Original financial response values are
// selected from a hash-pinned reviewed archive; no favorable results are made.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync, lstatSync} from 'node:fs';
import {dirname, resolve, posix} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=resolve(import.meta.dirname,'..');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=path=>{const resolved=resolve(root,path),info=lstatSync(resolved);
  if(!info.isFile()||info.isSymbolicLink()||info.size>4_000_000)throw new Error('DEVELOPER_REFERENCE_SOURCE');
  return readFileSync(resolved);};

export const GUIDE_PUBLICATION=Object.freeze({
  transformation:'REPOSITORY_MARKDOWN_LINKS_V1',repository:'denchik37/aftercheck',ref:'main',
  refMeaning:'CURRENT_DOCUMENTATION_NAVIGATION_NOT_FINANCIAL_EVIDENCE_SOURCE',
  sourceHashes:'sources',outputHashes:'assets',originalGuideBytesPreserved:false,
  codeExamples:'FENCED_AND_INLINE_CODE_PRESERVED',financialJson:'UNCHANGED',
});
const repository='https://github.com/'+GUIDE_PUBLICATION.repository;
function guideUrl(destination,source){
  if(!destination||/^(?:#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(destination))return destination;
  const [,encoded,suffix='']=destination.match(/^([^?#]*)([?#][\s\S]*)?$/);
  const decoded=decodeURIComponent(encoded),path=posix.normalize(!decoded?source:
    decoded.startsWith('/')?decoded.slice(1):posix.join(posix.dirname(source),decoded));
  if(path==='..'||path.startsWith('../')||posix.isAbsolute(path)||/[\\\x00-\x1f]/.test(path))throw new Error('DEVELOPER_GUIDE_LINK_PATH');
  let local=root,info=lstatSync(root);
  for(const part of path==='.'?[]:path.split('/')){
    local=resolve(local,part);info=lstatSync(local);
    if(info.isSymbolicLink())throw new Error('DEVELOPER_GUIDE_LINK_SYMLINK');
  }
  if(!info.isFile()&&!info.isDirectory())throw new Error('DEVELOPER_GUIDE_LINK_TYPE');
  const urlPath=path==='.'?'':path.split('/').map(encodeURIComponent).join('/');
  const base=info.isDirectory()?repository+'/tree/main/':/\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(path)?
    'https://raw.githubusercontent.com/'+GUIDE_PUBLICATION.repository+'/main/':repository+'/blob/main/';
  return base+urlPath+suffix;
}

/** Relocate authored guide links, preserving examples and original evidence.
 * main is an explicit mutable navigation target, never a new evidence pin. */
export function renderDownloadedGuide(source,markdown){
  let fence=null,relocatedLinks=0;
  const relocate=destination=>{const result=guideUrl(destination,source);if(result!==destination)relocatedLinks++;return result;};
  const body=markdown.split(/(?<=\n)/).map(line=>{
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)(?:\r?\n)?$/);
    if(fence){if(marker&&marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence=null;return line;}
    if(marker){fence=marker[1];return line;}
    // Code spans precede link alternatives, so literal Markdown examples stay
    // untouched. Backticks inside a link label remain part of that label.
    const inline=line.replace(/(`+).*?\1|!?\[[^\]\r\n]*\]\((?:<[^>\r\n]*>|[^)\r\n]*)\)/g,(token,code,offset)=>{
      let escapes=0;for(let i=offset-1;i>=0&&line[i]==='\\';i--)escapes++;
      if(code||escapes%2)return token;
      const start=token.indexOf('](')+2,parts=token.slice(start,-1).match(/^([ \t]*)(?:<([^>]*)>|([^\s]+))([\s\S]*)$/);
      if(!parts)return token;
      const [,space,angle,plain,tail]=parts,target=angle??plain,url=relocate(target);
      return token.slice(0,start)+space+(angle===undefined?url:'<'+url+'>')+tail+')';
    });
    // Reference-style destinations also retain their labels and optional title.
    return inline.replace(/^( {0,3}\[[^\]\r\n]+\]:[ \t]*)(?:<([^>\r\n]*)>|([^\s]+))/,
      (_whole,prefix,angle,plain)=>prefix+(angle===undefined?relocate(plain):'<'+relocate(angle)+'>'));
  }).join('');
  const sourceUrl=repository+'/blob/main/'+source.split('/').map(encodeURIComponent).join('/');
  const header='> Downloadable guide adapted from the [repository source]('+sourceUrl+'). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.\n\n';
  return {text:header+body,relocatedLinks};
}

export function buildDeveloperReference({checking=false}={}){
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
const guides=[];
for(const [file,source]of[
  ['quickstart.md','QUICKSTART.md'],['capabilities.md','CAPABILITIES.md'],['demo.md','DEMO.md'],
  ['gateway.md','GATEWAY.md'],['hummingbot.md','HUMMINGBOT.md'],['condor.md','CONDOR.md'],['mcp.md','MCP.md']
]){const path='docs/open-agents/'+source,output='developer-guides/'+file;
  const rendered=renderDownloadedGuide(path,read(path).toString('utf8'));
  sources.push(path);selected.set(output,Buffer.from(rendered.text));guides.push({source:path,output,relocatedLinks:rendered.relocatedLinks});}
const manifest={schemaVersion:'aftercheck.developer-reference-build.v1',generatorSha256:digest(read('scripts/build-developer-reference.mjs')),
  retainedSource:data.retainedSource,financialResponses:'ORIGINAL_RETAINED_VALUES_WITH_SOURCE_MEMBER_AND_INDEX',
  guidePublication:{...GUIDE_PUBLICATION,guides},
  sources:sources.map(path=>({path,sha256:digest(read(path))})),
  assets:[...selected].map(([path,bytes])=>({path,bytes:bytes.length,sha256:digest(bytes)}))};
selected.set('developer-reference-manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
for(const [path,bytes]of selected){const output=resolve(root,'web',path);
  if(checking)assert(readFileSync(output).equals(bytes),'DEVELOPER_REFERENCE_STALE: '+path);
  else {mkdirSync(dirname(output),{recursive:true});writeFileSync(output,bytes);}}
return {status:'PASS',check:checking,sourceArchiveSha256:archiveSha256,
  assets:selected.size,totalBytes:[...selected.values()].reduce((sum,bytes)=>sum+bytes.length,0),
  relocatedGuideLinks:guides.reduce((sum,guide)=>sum+guide.relocatedLinks,0)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const checking=process.argv.length===3&&process.argv[2]==='--check';
  if(process.argv.length>(checking?3:2))throw new Error('DEVELOPER_REFERENCE_USAGE');
  process.stdout.write(JSON.stringify(buildDeveloperReference({checking}))+'\n');
}
