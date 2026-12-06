// Explicit synthetic publication-boundary adversaries. Generated black PNGs and
// failed-browser reports are fixtures, not browser or financial qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, readdir, access, rm, symlink, link} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {inspectDeveloperPng, reviewDeveloperBrowser} from '../scripts/open-agents/review-developer-browser.mjs';
import {GUIDE_PUBLICATION, renderDownloadedGuide} from '../scripts/build-developer-reference.mjs';

const root=resolve(import.meta.dirname,'..');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const crc=bytes=>{let result=0xffffffff;for(const byte of bytes){result^=byte;
  for(let bit=0;bit<8;bit++)result=(result>>>1)^((result&1)?0xedb88320:0);}return (result^0xffffffff)>>>0;};
function chunk(kind,payload){const name=Buffer.from(kind),length=Buffer.alloc(4),sum=Buffer.alloc(4);
  length.writeUInt32BE(payload.length);sum.writeUInt32BE(crc(Buffer.concat([name,payload])));return Buffer.concat([length,name,payload,sum]);}
function png({width=1440,height=1080,filter=0,text=false,compressedTail=false}={}){
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  const raw=Buffer.alloc(height*(1+width*3));raw[0]=filter;
  const data=Buffer.concat([deflateSync(raw),...(compressedTail?[deflateSync(Buffer.from('hidden payload'))]:[])]);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    ...(text?[chunk('tEXt',Buffer.from('Comment\0Unreviewed text'))]:[]),chunk('IDAT',data),chunk('IEND',Buffer.alloc(0))]);
}
const validPng=png();
function failedReport(screenshots=[]){const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  return {schemaVersion:'aftercheck.developer-browser.v1',status:'FAIL',sourceRevision:git('rev-parse','HEAD'),
    workingTreeDirty:git('status','--porcelain','--untracked-files=normal')!=='',startedAt:'2026-12-06T00:00:00.000Z',playwrightVersion:'1.62.0',
    financialToolsInvoked:false,financialStateInjection:false,referenceClass:'ORIGINAL_RETAINED_F7_VALUES',
    errorExercise:'ONE_EXPLICIT_HTTP_503_FOR_REFERENCE_ASSET',checks:[],screenshots,pageErrors:0,externalRequests:0,financialApiRequests:0,
    failureClass:'AssertionError',failureStage:'synthetic_boundary_fixture',failureCode:'BROWSER_ASSERTION_FAILED'};}
async function fixture(t){const base=await mkdtemp(join(tmpdir(),'aftercheck-developer-publication-'));t.after(()=>rm(base,{recursive:true,force:true}));
  const input=join(base,'input'),output=join(base,'reviewed');await mkdir(input);return {base,input,output};}
async function report(input,value=failedReport()){await writeFile(join(input,'developer-browser.json'),JSON.stringify(value)+'\n');}

test('downloaded guides resolve sibling, source, directory, evidence and image links from the source document',()=>{
  const source='docs/open-agents/GATEWAY.md',base='https://github.com/denchik37/aftercheck';
  const input='[Guide](DEMO.md#native-gateway-main-demonstration)\n'+
    '[`Schema`](../../src/agent-tools/schemas.json?plain=1)\n'+
    '[Directory](../../examples/condor)\n'+
    '[Archive](<evidence/f71-2026-12-06/local-originals.tar.xz> "Originals")\n'+
    '![Desktop](evidence/f71-2026-12-06/developers-desktop.png)\n'+
    '[evidence]: evidence/f71-2026-12-06/local-originals-manifest.json "Manifest"\n';
  const result=renderDownloadedGuide(source,input);
  assert.equal(result.relocatedLinks,6);
  assert.ok(result.text.includes('[Guide]('+base+'/blob/main/docs/open-agents/DEMO.md#native-gateway-main-demonstration)'));
  assert.ok(result.text.includes('[`Schema`]('+base+'/blob/main/src/agent-tools/schemas.json?plain=1)'));
  assert.ok(result.text.includes('[Directory]('+base+'/tree/main/examples/condor)'));
  assert.ok(result.text.includes('[Archive](<'+base+'/blob/main/docs/open-agents/evidence/f71-2026-12-06/local-originals.tar.xz> "Originals")'));
  assert.ok(result.text.includes('![Desktop](https://raw.githubusercontent.com/denchik37/aftercheck/main/docs/open-agents/evidence/f71-2026-12-06/developers-desktop.png)'));
  assert.ok(result.text.includes('[evidence]: '+base+'/blob/main/docs/open-agents/evidence/f71-2026-12-06/local-originals-manifest.json "Manifest"'));
  assert.throws(()=>renderDownloadedGuide(source,'[Outside](../../../private.md)'),/DEVELOPER_GUIDE_LINK_PATH/);
});

test('guide relocation preserves fenced JSON/code, inline examples, escaped links, absolute URLs and local anchors',()=>{
  const input='[External](https://example.test/a?b=1#c) [Local](#section)\n'+
    '`[literal](unavailable.md)` and ``[literal](other.md)``\n'+
    '\\[escaped](unavailable.md)\n'+
    '```json\n{"data":"[original](unavailable.md)","amountRaw":"400000000000000000000000"}\n```\n'+
    '  ~~~~sh\nprintf "[example](unavailable.md)"\n  ~~~~~\n';
  const result=renderDownloadedGuide('docs/open-agents/GATEWAY.md',input);
  assert.equal(result.relocatedLinks,0);
  assert.ok(result.text.endsWith(input),'The original example and absolute-link bytes remain intact');
});

test('published guide manifests distinguish original sources from transformed downloads and preserve every fenced example',async()=>{
  const manifest=JSON.parse(await readFile(join(root,'web/developer-reference-manifest.json'),'utf8'));
  const {guides,...policy}=manifest.guidePublication;
  assert.deepEqual(policy,GUIDE_PUBLICATION);
  assert.equal(guides.length,7);
  const fences=text=>[...text.matchAll(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm)].map(match=>match[0]);
  for(const guide of guides){
    const source=await readFile(join(root,guide.source)),output=await readFile(join(root,'web',guide.output));
    assert.equal(digest(source),manifest.sources.find(row=>row.path===guide.source).sha256);
    assert.equal(digest(output),manifest.assets.find(row=>row.path===guide.output).sha256);
    assert.ok(output.toString().startsWith('> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/'));
    assert.deepEqual(fences(output.toString()),fences(source.toString()),guide.source);
    assert.equal(renderDownloadedGuide(guide.source,source.toString()).text,output.toString());
  }
});

test('developer publication accepts bounded standard PNG and rejects hidden metadata, corrupt or trailing payloads',()=>{
  assert.deepEqual(inspectDeveloperPng(validPng,'developers-desktop.png'),{width:1440,height:1080});
  assert.throws(()=>inspectDeveloperPng(validPng,'unreviewed.png'));
  const corrupt=Buffer.from(validPng);corrupt[50]^=1;
  for(const candidate of [Buffer.from('<html>unreviewed content</html>'),validPng.subarray(0,-1),
    Buffer.concat([validPng,Buffer.from('<html>trailing</html>')]),corrupt,png({text:true}),png({filter:5}),
    png({width:1439}),png({compressedTail:true})])assert.throws(()=>inspectDeveloperPng(candidate,'developers-desktop.png'));
});

test('developer publication retains explicit partial failure evidence atomically without inventing success',async t=>{
  const f=await fixture(t);await writeFile(join(f.input,'developers-desktop.png'),validPng);
  const original=failedReport([{file:'developers-desktop.png',sha256:digest(validPng)}]);await report(f.input,original);
  const result=await reviewDeveloperBrowser(f.input,f.output);
  assert.equal(result.status,'REVIEWED_PARTIAL');assert.deepEqual((await readdir(f.output)).sort(),['developer-browser.json','developers-desktop.png']);
  assert.deepEqual(JSON.parse(await readFile(join(f.output,'developer-browser.json'),'utf8')),original);
  await assert.rejects(()=>reviewDeveloperBrowser(f.input,f.output),'Never overwrite an earlier reviewed result');
});

test('developer publication rejects unknown files, private JSON, false image hashes and false acceptance before copying',async t=>{
  for(const mutation of [
    async f=>writeFile(join(f.input,'arbitrary.html'),'<html>unreviewed</html>'),
    async f=>report(f.input,{...failedReport(),failureStage:'/tmp/private-session/binding.json'}),
    async f=>report(f.input,{...failedReport(),privateKey:'synthetic-secret'}),
    async f=>report(f.input,{...failedReport(),status:'PASS'}),
    async f=>{await writeFile(join(f.input,'developers-desktop.png'),validPng);await report(f.input,failedReport([{file:'developers-desktop.png',sha256:'0'.repeat(64)}]));},
    async f=>writeFile(join(f.input,'developer-browser.json'),'{"schemaVersion":"first","schemaVersion":"second"}'),
  ]){
    const f=await fixture(t);await report(f.input);await mutation(f);
    await assert.rejects(()=>reviewDeveloperBrowser(f.input,f.output));await assert.rejects(()=>access(f.output));
  }
});

test('developer publication rejects file links and substituted retained financial responses',async t=>{
  for(const kind of ['symlink','hardlink','response']){
    const f=await fixture(t);await report(f.input);
    if(kind==='response')await writeFile(join(f.input,'downloaded-retained-response.json'),JSON.stringify({status:'CURRENT',executionAuthorized:false,data:{decision:'ACCEPTED'}}));
    else {
      const source=join(f.base,'source.png');await writeFile(source,validPng);
      await (kind==='symlink'?symlink:link)(source,join(f.input,'developers-desktop.png'));
      await report(f.input,failedReport([{file:'developers-desktop.png',sha256:digest(validPng)}]));
    }
    await assert.rejects(()=>reviewDeveloperBrowser(f.input,f.output));await assert.rejects(()=>access(f.output));
  }
});
