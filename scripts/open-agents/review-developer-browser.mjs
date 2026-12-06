// Publication boundary for the retained-reference browser job. This validates
// exactly six possible public outputs; it does not infer financial acceptance.
import {constants} from 'node:fs';
import {lstat, realpath, readdir, open, mkdir, mkdtemp, writeFile, rename, rm} from 'node:fs/promises';
import {resolve, join, dirname, basename} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {parseJson, canonicalJson} from '../../src/json-codec.ts';

export const DEVELOPER_BROWSER_FILES=Object.freeze(['developer-browser.json','developers-desktop.png',
  'developers-protection-gap.png','developers-mobile-390.png','developers-mobile-320.png','downloaded-retained-response.json']);
const root=resolve(import.meta.dirname,'../..');
const fail=()=>{throw new Error('DEVELOPER_BROWSER_PUBLICATION_REJECTED');};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sensitiveKey=/^(?:credential(?:File|Path|s)?|storeDirectory|receiptsDirectory|privateKey|secretKey|mnemonic|seedPhrase|accessToken|refreshToken|clientSecret|client_secret|apiKey|api_key|authorization|password|walletSecret)$/i;
const sensitiveText=/(?:\/(?:workspace|home|tmp|Users)\/|[A-Z]:\\Users\\|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk-proj-)[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._~+\/-]{12,}|https?:\/\/[^\s/@:]+:[^\s/@]+@)/;
function inspectJson(value,depth=0){
  if(depth>64)fail();
  if(typeof value==='string'){if(sensitiveText.test(value))fail();return;}
  if(Array.isArray(value)){for(const item of value)inspectJson(item,depth+1);return;}
  if(value&&typeof value==='object')for(const [key,item]of Object.entries(value)){
    if(sensitiveKey.test(key)||sensitiveText.test(key))fail();inspectJson(item,depth+1);
  }
}
const crcTable=Uint32Array.from({length:256},(_,index)=>{let value=index;
  for(let bit=0;bit<8;bit++)value=(value&1)?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
const crc32=bytes=>{let value=0xffffffff;for(const byte of bytes)value=crcTable[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;};

/** Chromium screenshots contain only IHDR/IDAT/IEND. Reject text/profile chunks,
 * arbitrary trailing payloads, malformed checksums and decompression bombs. */
export function inspectDeveloperPng(bytes,name){
  if(!DEVELOPER_BROWSER_FILES.includes(name)||!name.endsWith('.png'))fail();
  if(!Buffer.isBuffer(bytes)||bytes.length>8_000_000||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))fail();
  let offset=8,header=null,ended=false,dataStarted=false;const compressed=[];
  while(offset<bytes.length){
    if(offset+12>bytes.length)fail();
    const length=bytes.readUInt32BE(offset),end=offset+12+length;
    if(end>bytes.length||length>8_000_000)fail();
    const kind=bytes.toString('ascii',offset+4,offset+8),payload=bytes.subarray(offset+8,offset+8+length);
    if(crc32(bytes.subarray(offset+4,offset+8+length))!==bytes.readUInt32BE(offset+8+length))fail();
    if(kind==='IHDR'){
      if(header||offset!==8||length!==13)fail();
      const width=payload.readUInt32BE(0),height=payload.readUInt32BE(4),color=payload[9];
      const expectedWidth=name==='developers-mobile-390.png'?390:name==='developers-mobile-320.png'?320:1440;
      if(width!==expectedWidth||height<844||height>16_000||width*height>12_000_000||payload[8]!==8||![2,6].includes(color)||payload[10]!==0||payload[11]!==0||payload[12]!==0)fail();
      if(!name.startsWith('developers-mobile-')&&height!==1080)fail();
      header={width,height,channels:color===2?3:4};
    }else if(kind==='IDAT'){
      if(!header||ended||!length)fail();dataStarted=true;compressed.push(payload);
    }else if(kind==='IEND'){
      if(!header||!dataStarted||length!==0||end!==bytes.length)fail();ended=true;
    }else fail();
    offset=end;
  }
  if(!header||!ended)fail();
  const stride=1+header.width*header.channels,expected=header.height*stride,input=Buffer.concat(compressed);
  let inflated;try{inflated=inflateSync(input,{info:true,maxOutputLength:expected});}catch{fail();}
  if(inflated.buffer.length!==expected||inflated.engine.bytesWritten!==input.length)fail();
  for(let row=0;row<header.height;row++)if(inflated.buffer[row*stride]>4)fail();
  return {width:header.width,height:header.height};
}
function sourceIdentity(){const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  return {sha:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),dirty:git('status','--porcelain','--untracked-files=normal')!==''};}

export async function reviewDeveloperBrowser(input,destination){
  const source=resolve(input),target=resolve(destination),identity=sourceIdentity();
  if(source===target||target.startsWith(source+'/'))fail();
  let names=[];
  try{const info=await lstat(source);if(!info.isDirectory()||info.isSymbolicLink()||await realpath(source)!==source)fail();names=(await readdir(source)).sort();}
  catch(error){if(error.code!=='ENOENT')throw error;}
  if(names.some(name=>!DEVELOPER_BROWSER_FILES.includes(name))||names.length&&!names.includes('developer-browser.json'))fail();
  const contents=new Map(),files=[];let total=0;
  for(const name of names){
    const handle=await open(join(source,name),constants.O_RDONLY|constants.O_NOFOLLOW);let bytes;
    try{const info=await handle.stat();if(!info.isFile()||info.nlink!==1||info.size>8_000_000)fail();
      bytes=await handle.readFile();if(bytes.length!==info.size)fail();}finally{await handle.close();}
    total+=bytes.length;if(total>20_000_000)fail();
    if(name.endsWith('.json')){const value=parseJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes),2_000_000);inspectJson(value);contents.set(name,{bytes,value});}
    else {inspectDeveloperPng(bytes,name);contents.set(name,{bytes});}
    files.push({file:name,bytes:bytes.length,sha256:digest(bytes)});
  }
  const report=contents.get('developer-browser.json')?.value;
  if(report){
    const allowed=['schemaVersion','status','sourceRevision','workingTreeDirty','startedAt','playwrightVersion','financialToolsInvoked',
      'financialStateInjection','referenceClass','errorExercise','checks','screenshots','pageErrors','externalRequests','financialApiRequests',
      'browserVersion','failureClass','failureStage','failureCode'];
    if(Object.keys(report).some(key=>!allowed.includes(key))||report.schemaVersion!=='aftercheck.developer-browser.v1'||!['PASS','FAIL'].includes(report.status)||
      report.sourceRevision!==identity.sha||report.workingTreeDirty!==identity.dirty||report.financialToolsInvoked!==false||report.financialStateInjection!==false||
      report.referenceClass!=='ORIGINAL_RETAINED_F7_VALUES'||report.errorExercise!=='ONE_EXPLICIT_HTTP_503_FOR_REFERENCE_ASSET'||
      !Array.isArray(report.checks)||report.checks.length>200||!Array.isArray(report.screenshots)||report.screenshots.length>4)fail();
    for(const check of report.checks)if(!check||Object.keys(check).join()!=='name'||typeof check.name!=='string'||!/^[A-Za-z0-9_.:/-]{1,160}$/.test(check.name))fail();
    for(const key of ['pageErrors','externalRequests','financialApiRequests'])if(!Number.isSafeInteger(report[key])||report[key]<0)fail();
    if(report.status==='PASS'&&(names.length!==6||report.screenshots.length!==4||report.checks.length<50||report.pageErrors||report.externalRequests||report.financialApiRequests))fail();
    const screenshots=new Set();
    for(const shot of report.screenshots){if(!shot||Object.keys(shot).sort().join()!=='file,sha256'||screenshots.has(shot.file)||
      !DEVELOPER_BROWSER_FILES.includes(shot.file)||!shot.file.endsWith('.png')||!contents.has(shot.file)||digest(contents.get(shot.file).bytes)!==shot.sha256)fail();screenshots.add(shot.file);}
    if(names.some(name=>name.endsWith('.png')&&!screenshots.has(name)))fail();
  }
  if(contents.has('downloaded-retained-response.json')){
    const handle=await open(join(root,'web/developer-reference.json'),constants.O_RDONLY|constants.O_NOFOLLOW);
    let expected;try{expected=parseJson(await handle.readFile('utf8'),2_000_000).cases.insufficientCapital.response;}finally{await handle.close();}
    if(canonicalJson(contents.get('downloaded-retained-response.json').value)!==canonicalJson(expected))fail();
  }
  await mkdir(dirname(target),{recursive:true});
  if(await realpath(dirname(target))!==dirname(target))fail();
  const temporary=await mkdtemp(join(dirname(target),'.'+basename(target)+'-review-'));
  try{
    for(const [name,{bytes}]of contents)await writeFile(join(temporary,name),bytes,{mode:0o600,flag:'wx'});
    try{await lstat(target);fail();}catch(error){if(error.code!=='ENOENT')throw error;}
    await rename(temporary,target);
  }catch(error){await rm(temporary,{recursive:true,force:true});throw error;}
  return {schemaVersion:'aftercheck.developer-browser-publication.v1',status:!names.length?'NO_EVIDENCE_AVAILABLE':names.length===6?'REVIEWED_COMPLETE':'REVIEWED_PARTIAL',
    meaning:'Allowlisted public reference content and image structure checked; browser and financial acceptance are separate.',source:identity,files,totalBytes:total};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{if(process.argv.length!==4)fail();console.log(JSON.stringify(await reviewDeveloperBrowser(process.argv[2],process.argv[3])));}
  catch{console.error('DEVELOPER_BROWSER_PUBLICATION_REJECTED');process.exitCode=1;}
}
