import test from 'node:test';
import assert from 'node:assert/strict';
import {candidate,predictedRuntime,predictCandidateRuntime,candidateRequests,verifyCandidateCapture,collectCandidate} from '../scripts/outcome-pool-delta.mjs';
import {readFile} from 'node:fs/promises';
import {parseJson,canonicalJson} from '../src/json-codec.ts';
const block={hash:'0x'+'ab'.repeat(32),number:'0x1234',parentHash:'0x'+'cd'.repeat(32),timestamp:'0x123456'};
const word=v=>'0x'+BigInt(v).toString(16).padStart(64,'0');
const base='docs/agentic/evidence/live-2026-12-03/phase-01/public-observations.json';
async function fixture(){
 const p=await predictCandidateRuntime(),old=JSON.parse(await readFile(base,'utf8'));
 const factory=old.observations.find(r=>r.key==='factory.code').result;
 const values=[factory,'0x'+p.expected.toString('hex'),word(candidate.pool),word(candidate.factory),word(candidate.token0),word(candidate.token1),word(100),word(1),word(p.maximumLiquidityPerTick)];
 return {schemaVersion:'aftercheck.pool-delta-observations.v1',candidate,block,observations:[
 {key:'chain.before',method:'eth_chainId',params:[],result:'0xaa36a7'},
 {key:'block.before',method:'eth_getBlockByNumber',params:['latest',false],result:block},
 ...candidateRequests(block).map((r,i)=>({...r,result:values[i]})),
 {key:'block.after',method:'eth_getBlockByNumber',params:[block.number,false],result:block},
 {key:'chain.after',method:'eth_chainId',params:[],result:'0xaa36a7'}]};
}
test('candidate prediction reproduces the reviewed full-program and masked-artifact identities',async()=>{
 const p=await predictCandidateRuntime();assert.equal(p.predictedRuntime,predictedRuntime);assert.equal(p.substitutions,27);assert.equal(p.maximumLiquidityPerTick,'191757530477355301479181766273477');
});
test('synthetic candidate fixture exercises exact 13-call proof; no live claim',async()=>{
 const c=await fixture();assert.equal(c.observations.length,13);
 const p=await verifyCandidateCapture(c);assert.equal(p.observedRuntimeSha256,predictedRuntime);
 assert.deepEqual(await verifyCandidateCapture(parseJson(JSON.stringify(c))),p);
 let i=0;const actual=await collectCandidate({call:async(method,params)=>{const r=c.observations[i++];assert.equal(method,r.method);assert.deepEqual(params,r.params);return r.result;}},async()=>{});
 assert.equal(i,13);assert.deepEqual(actual,c);
});
test('candidate proof rejects wrong runtime byte, old fee, pool identity, selector, reorg and missing observation',async()=>{
 const edits=[
 c=>{c.observations[3].result='0x00'+c.observations[3].result.slice(4);},
 c=>{c.observations.find(r=>r.key==='pool.fee').result=word(500);},
 c=>{c.observations.find(r=>r.key==='factory.pool').result=word(candidate.factory);},
 c=>{c.observations[3].params[1].requireCanonical=false;},
 c=>{c.observations.at(-2).result={...block,hash:'0x'+'ef'.repeat(32)};},
 c=>{c.observations.pop();}
 ];
 for(const edit of edits){const c=structuredClone(await fixture());edit(c);await assert.rejects(verifyCandidateCapture(c));}
});
test('wrong chain and unavailable reads stop without retry and retain explicit failure',async()=>{
 let i=0;await assert.rejects(collectCandidate({call:async()=>{i++;return '0x1';}},async()=>{}));assert.equal(i,1);
 let retained; i=0;await assert.rejects(collectCandidate({call:async()=>{i++;if(i===1)return '0xaa36a7';throw new Error('upstream private body');}},async c=>{retained=structuredClone(c);}),/POOL_DELTA_READ_UNAVAILABLE/);
 assert.equal(i,2);assert.equal(retained.observations[1].error,'POOL_DELTA_READ_UNAVAILABLE');assert.ok(!JSON.stringify(retained).includes('upstream'));
});

test('Retained actual public contract-only capture replays and all job-backup digests agree',async()=>{
 const root='docs/agentic/evidence/pool100-2026-12-04';
 const {createHash}=await import('node:crypto');
 const hashes=JSON.parse(await readFile(root+'/sha256.json','utf8'));
 for(const [name,wanted]of Object.entries(hashes))assert.equal('0x'+createHash('sha256').update(await readFile(root+'/'+name)).digest('hex'),wanted);
 const capture=parseJson(await readFile(root+'/capture.json','utf8'));
 const saved=parseJson(await readFile(root+'/proof.json','utf8'));
 assert.equal(canonicalJson(await verifyCandidateCapture(capture)),canonicalJson(saved));
 const l=parseJson(await readFile(root+'/request-ledger.json','utf8'));assert.equal(l.attempts.length,13);assert.ok(l.attempts.every(a=>a.resource==='PUBLIC_RPC'&&a.status==='RESPONDED'&&a.httpStatus===200));
});
