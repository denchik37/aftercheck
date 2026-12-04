/** Public-contract-only delta qualification. No owner account, quote, key, signer or execution.
 * The previous fee-500 program is source-qualified; derive a candidate program by
 * exact named immutable relocation, and independently compare actual fee-100 bytes.
 * This proof does not activate a registry revision or qualify any prepared action.
 */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseJson,canonicalJson} from '../src/json-codec.ts';
import {RequestBudget} from '../src/outcome-request-budget.ts';
import {RpcClient} from '../src/rpc.ts';

const repo=resolve(fileURLToPath(new URL('../',import.meta.url)));
const base='docs/agentic/evidence/live-2026-12-03';
const endpoint='https://ethereum-sepolia-rpc.publicnode.com';
const oldPool='0x3289680dd4d6c10bb19b899729cda5eef58aeff1';
export const candidate=Object.freeze({
 chainId:11155111,factory:'0x0227628f3f023bb0b980b67d528571c95c6dac1c',
 token0:'0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',token1:'0xfff9976782d46cc05630d1f6ebab18b2324d6b14',
 pool:'0xfeed501c2b21d315f04946f85fc6416b640240b5',fee:100,tickSpacing:1
});
const capturePin='0x0ea580b779a44ffe738d63a881ddd05cf8a1be68e37d0123c7cfadcd0ee1c95e';
const oldRuntime='0x599dcec0f812863fc9160404704f8d9d789431d62eb7e561fe22cdf48fbc376e';
const factoryRuntime='0xf4e0ac5ddb8b0ed6b47df04645557d13af2a8b7a1bc9583acd08b0788440928b';
const maskedArtifact='0x3ef71385c2a22b945bead7904f24b25db877de9db51d1401f2f9daea07ea5c0c';
export const predictedRuntime='0x2c67ad87d2d58a4544fd8e65ab80b0edc4ac86beb4507c9af7c730297e5fd671';
const hash=b=>'0x'+createHash('sha256').update(b).digest('hex');
const bytes=s=>{assert.equal(typeof s,'string');assert.match(s,/^0x(?:[0-9a-f]{2})+$/);return Buffer.from(s.slice(2),'hex');};
const word=n=>BigInt(n).toString(16).padStart(64,'0');
const abi=n=>'0x'+word(n);
const maxLiq=s=>((1n<<128n)-1n)/(2n*(887272n/BigInt(s))+1n);
const groups=[
 [[3311,6603,6658,10565],500,100],[[3072,10493,19402,19452],10,1],
 [[8174,19295,19350],maxLiq(10),maxLiq(1)],[[11259],oldPool,candidate.pool],
 [[2258,4853,6740,7822,9150,15650],candidate.token0,candidate.token0],
 [[4551,6789,7924,9284,10529,15979],candidate.token1,candidate.token1],
 [[8315,8829,10457],candidate.factory,candidate.factory]
];
export async function predictCandidateRuntime(){
 const original=await readFile(join(repo,base,'phase-01/public-observations.json'));
 assert.equal(hash(original),capturePin);
 const proof=parseJson(await readFile(join(repo,base,'proofs/public-runtime-qualified.json'),'utf8'));
 assert.equal(proof.status,'MATCHED_REVIEWED_RUNTIME_SOURCES');assert.equal(proof.captureSha256,capturePin);
 assert.equal(proof.proofs.pool.runtimeSha256,oldRuntime);assert.equal(proof.proofs.pool.artifactRuntimeSha256,maskedArtifact);
 assert.equal(proof.route.pool,oldPool);assert.equal(proof.route.fee,500);
 const capture=parseJson(original.toString('utf8'));
 const row=capture.observations.filter(r=>r.key==='pool.code');
 assert.equal(row.length,1);assert.equal(row[0].method,'eth_getCode');assert.equal(row[0].params[0],oldPool);
 const old=bytes(row[0].result);assert.equal(hash(old),oldRuntime);
 const masked=Buffer.from(old),expected=Buffer.from(old),seen=new Set(),subs=new Map(proof.proofs.pool.substitutions.map(s=>[s.start,s]));
 assert.equal(subs.size,27);
 for(const [offsets,from,to]of groups)for(const off of offsets){
  assert.ok(!seen.has(off));seen.add(off);assert.equal(old[off-1],0x7f);
  assert.equal(old.subarray(off,off+32).toString('hex'),word(from));
  assert.equal(canonicalJson(subs.get(off)),canonicalJson({start:off,length:32,value:abi(from)}));
  masked.fill(0,off,off+32);Buffer.from(word(to),'hex').copy(expected,off);
 }
 assert.equal(seen.size,subs.size);assert.equal(hash(masked),maskedArtifact);assert.equal(hash(expected),predictedRuntime);
 return {expected,oldRuntime,maskedArtifact,predictedRuntime,maximumLiquidityPerTick:maxLiq(1).toString(),substitutions:seen.size};
}
const header=x=>{
 assert.ok(x&&typeof x==='object');const h={hash:x.hash,number:x.number,parentHash:x.parentHash,timestamp:x.timestamp};
 for(const k of ['hash','parentHash'])assert.match(h[k],/^0x[0-9a-f]{64}$/);
 for(const k of ['number','timestamp'])assert.match(h[k],/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/);
 return h;
};
export function candidateRequests(block){
 const selector={blockHash:header(block).hash,requireCanonical:true};
 const code=(key,to)=>({key,method:'eth_getCode',params:[to,selector]});
 const call=(key,to,data)=>({key,method:'eth_call',params:[{to,data},selector]});
 return [code('factory.code',candidate.factory),code('pool.code',candidate.pool),
 call('factory.pool',candidate.factory,'0x1698ee82'+word(candidate.token0)+word(candidate.token1)+word(candidate.fee)),
 ...Object.entries({factory:'0xc45a0155',token0:'0x0dfe1681',token1:'0xd21220a7',fee:'0xddca3f43',tickSpacing:'0xd0c93a7c',maxLiquidityPerTick:'0x70cf754a'}).map(([k,data])=>call('pool.'+k,candidate.pool,data))];
}
export async function verifyCandidateCapture(capture){
 assert.equal(capture.schemaVersion,'aftercheck.pool-delta-observations.v1');assert.equal(canonicalJson(capture.candidate),canonicalJson(candidate));
 const b=header(capture.block),r=capture.observations;assert.equal(r.length,13);
 const want=[{key:'chain.before',method:'eth_chainId',params:[]},{key:'block.before',method:'eth_getBlockByNumber',params:['latest',false]},...candidateRequests(b),
 {key:'block.after',method:'eth_getBlockByNumber',params:[b.number,false]},{key:'chain.after',method:'eth_chainId',params:[]}];
 assert.equal(want.length,r.length);
 const rows=new Map();
 for(let i=0;i<want.length;i++){const {result,...request}=r[i];assert.equal(canonicalJson(request),canonicalJson(want[i]));assert.ok(result!==undefined);rows.set(request.key,result);}
 assert.equal(rows.get('chain.before'),'0xaa36a7');assert.equal(rows.get('chain.after'),'0xaa36a7');
 assert.deepEqual(header(rows.get('block.before')),b);assert.deepEqual(header(rows.get('block.after')),b);
 const p=await predictCandidateRuntime();
 assert.equal(hash(bytes(rows.get('factory.code'))),factoryRuntime);
 const actual=bytes(rows.get('pool.code'));assert.deepEqual(actual,p.expected);
 for(const [key,value]of [['factory.pool',candidate.pool],['pool.factory',candidate.factory],['pool.token0',candidate.token0],['pool.token1',candidate.token1],['pool.fee',candidate.fee],['pool.tickSpacing',candidate.tickSpacing],['pool.maxLiquidityPerTick',maxLiq(1)]])assert.equal(rows.get(key),abi(value));
 return {schemaVersion:'aftercheck.pool-delta-proof.v1',status:'MATCHED_CANDIDATE_PROGRAM_AND_IDENTITY',candidate,block:b,observedRuntimeSha256:hash(actual),expectedRuntimeSha256:p.predictedRuntime,priorSourceQualifiedRuntimeSha256:p.oldRuntime,maskedArtifactSha256:p.maskedArtifact,maximumLiquidityPerTick:p.maximumLiquidityPerTick,substitutions:p.substitutions,
 limitations:['Provider-observed public contract state; not a consensus proof.','Exact delta from the prior reviewed V3 artifact and named immutable offsets; no new compiler source build.','The candidate address was independently computed using the fixed factory and published pool init-code hash; factory.getPool and metadata must agree.','No registry activation, wallet/quote evaluation, liquidity, execution or financial-policy claim. Fresh full per-action qualification is still mandatory.']};
}
export async function collectCandidate(rpc,retain){
 const capture={schemaVersion:'aftercheck.pool-delta-observations.v1',candidate,block:null,observations:[]};
 const observe=async req=>{
  let row;
  try{
   const raw=await rpc.call(req.method,req.params);
   const result=req.method==='eth_getBlockByNumber'?header(raw):req.method==='eth_chainId'?(assert.match(raw,/^0x[0-9a-f]{1,16}$/),raw):(bytes(raw),raw);
   row={...req,result};
  }catch(e){row={...req,error:'POOL_DELTA_READ_UNAVAILABLE'};capture.observations.push(row);await retain(capture);throw new Error(row.error);}
  capture.observations.push(row);await retain(capture);return row.result;
 };
 assert.equal(await observe({key:'chain.before',method:'eth_chainId',params:[]}),'0xaa36a7');
 capture.block=await observe({key:'block.before',method:'eth_getBlockByNumber',params:['latest',false]});
 for(const req of candidateRequests(capture.block))await observe(req);
 await observe({key:'block.after',method:'eth_getBlockByNumber',params:[capture.block.number,false]});
 await observe({key:'chain.after',method:'eth_chainId',params:[]});
 return capture;
}
const isMain=process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url;
if(isMain){
 const mode=process.argv[2];if(mode==='replay'){
  const capture=parseJson(await readFile(process.argv[3],'utf8'));console.log(canonicalJson(await verifyCandidateCapture(capture)));
 }else{
  assert.equal(mode,'collect');assert.equal(process.env.GITHUB_REF_NAME,'qualification/f1-pool100-02');assert.equal(process.env.GITHUB_RUN_ATTEMPT,'1');assert.equal(process.env.POOL_DELTA_ONE_SHOT,'reviewed');
  await predictCandidateRuntime(); // Zero dispatch if the historical proof or prediction disagrees.
  const source=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();assert.equal(source,process.env.GITHUB_SHA);
  const output=join(repo,'output/pool100-qualification');await mkdir(output,{recursive:false});
  const grant={assignment:'f1-live-2026-12-03',grant:'public-pool100-delta-02',ceiling:{TRADING_API:25,PUBLIC_RPC:200},previouslyConsumed:{TRADING_API:14,PUBLIC_RPC:118},allocated:{TRADING_API:0,PUBLIC_RPC:13}};
  const save=async(name,value)=>{const p=join(output,name);await writeFile(p+'.next',canonicalJson(value)+'\n',{flag:'wx',mode:0o600});await rename(p+'.next',p);};
  await save('source.json',{source,grant,runId:process.env.GITHUB_RUN_ID,executionAuthority:'NONE'});
  const budget=new RequestBudget(join(output,'request-ledger.json'),grant);await budget.snapshot();
  try{
   const capture=await collectCandidate(new RpcClient(endpoint,{fetchImpl:budget.fetch('PUBLIC_RPC')}),c=>save('capture.json',c));
   const proof=await verifyCandidateCapture(capture);await save('proof.json',proof);
   console.log(proof.status);
  }catch(e){await save('failure.json',{status:'INCOMPLETE_OR_CONFLICTED',code:e?.message==='POOL_DELTA_READ_UNAVAILABLE'?e.message:'POOL_DELTA_PROOF_FAILED'});process.exitCode=1;}
  finally{
   // Public-only, bounded text backup of exact artifact bytes for review. No wallet or credentials.
   for(const name of ['source.json','request-ledger.json','capture.json','proof.json','failure.json']){
    try{const b=await readFile(join(output,name));assert.ok(b.length<300000);const s=b.toString('base64');for(let i=0;i<s.length;i+=1000)console.log('POOL_DELTA_FILE '+name+' '+(i/1000)+' '+s.slice(i,i+1000));console.log('POOL_DELTA_SHA '+name+' '+hash(b));}catch(e){if(e.code!=='ENOENT')throw e;}
   }
  }
 }
}
