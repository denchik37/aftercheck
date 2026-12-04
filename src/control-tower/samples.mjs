/** Fixed reviewed examples. Imports cannot select files or acquire network data. */
import {readFile} from 'node:fs/promises';
import {parseJson} from '../json-codec.ts';
import {createConformanceBaseline} from '../conformance-baseline.ts';
import {observeOutcome} from '../conformance-observation.ts';
import {exportConformancePackage, replayConformance} from '../conformance-package.ts';
import {replayOutcomePackage} from '../outcome-package.ts';
import {recordQuote, prepareExecution} from '../outcome-contracts.ts';
import {decodeOutcomeRouter, encodeOutcomeRouter} from '../outcome-router.ts';

const catalog = [
  {id:'protection-gap',kind:'operation',title:'Favorable quote, insufficient protection',provenance:'RETAINED_CONTROLLED_EVM',description:'Original separately executed local adverse experiment. Matching successful execution violated the stricter owner minimum; the denied action was executed only through an isolated test override.'},
  {id:'protected-positive',kind:'operation',title:'Protected positive control',provenance:'RETAINED_CONTROLLED_EVM',description:'The separate original positive control with adequate encoded protection and supported observed output.'},
  {id:'compatible',kind:'conformance',title:'Compatible controlled observation',provenance:'RETAINED_CONTROLLED_EVM',description:'A released local operation inspected at its retained evaluation time. It grants no current admission.'},
  {id:'stale',kind:'conformance',title:'Stale observation',provenance:'RETAINED_CONTROLLED_EVM',description:'The same retained local observation evaluated after its freshness window. Its original financial report is unchanged.'},
  {id:'unsupported',kind:'conformance',title:'Unsupported command flag',provenance:'SYNTHETIC_FIXTURE',description:'Deliberately altered prepared command. The actual shared decoder rejects unsupported semantics.'},
  {id:'incompatible',kind:'conformance',title:'Changed exact input',provenance:'SYNTHETIC_FIXTURE',description:'Deliberately altered prepared input differs by one raw unit from the frozen intent. It is an integration mismatch, not a new execution.'},
  {id:'prerequisite',kind:'conformance',title:'Preparation prerequisite unresolved',provenance:'SYNTHETIC_FIXTURE',description:'A labeled synthetic quote-only prerequisite case. It does not expose or reproduce the private live CF-02 capture.'},
  {id:'unavailable',kind:'conformance',title:'Acquisition unavailable',provenance:'SYNTHETIC_FIXTURE',description:'A deliberately unavailable authentication response remains UNKNOWN rather than compatible.'}
];
const cache=new Map();
const read=async path=>parseJson(await readFile(new URL(path,import.meta.url),'utf8'));
async function load(id){
  const entry=catalog.find(e=>e.id===id);if(!entry)throw new Error('TOWER_SAMPLE_NOT_FOUND');
  if(cache.has(id))return cache.get(id);
  let p;
  if(entry.kind==='operation'){
    p=await read(id==='protection-gap'?'../../web/evidence/outcome-protection-gap.json':'../../web/evidence/outcome-protected-positive.json');
    await replayOutcomePackage(p);
  }else{
    const original=await read('../../examples/outcomes/accepted/outcome-package.json');
    let input=original, provenance='CONTROLLED_EVM',evaluatedAt=Math.max(original.record.evaluatedAt,original.record.executionEvidence?.acquiredAt??0),options={};
    const baseline=await createConformanceBaseline('local-uniswap-2.1.2-v1');
    if(id==='stale')evaluatedAt+=3601;
    if(['unsupported','incompatible'].includes(id)){
      input=structuredClone(original.record);input.registrations=[];input.executionEvidence=null;provenance='SYNTHETIC_FIXTURE';
      let transaction={...input.prepared.transaction};
      if(id==='unsupported')transaction.data=transaction.data.slice(0,266)+'80'+transaction.data.slice(268);
      else {const action=decodeOutcomeRouter(transaction.data,transaction.from).action;
        transaction.data=encodeOutcomeRouter({...action,recipient:action.recipientEncoded,amountInRaw:(BigInt(action.amountInRaw)-1n).toString()});}
      const response=JSON.parse(input.quote.responseText);response.transaction={...response.transaction,...transaction};
      input.quote=await recordQuote(input.operation,{revision:input.quote.revision,acquiredAt:input.quote.acquiredAt,source:input.quote.source,
        requestText:input.quote.requestText,responseText:JSON.stringify(response)});
      input.prepared=await prepareExecution(input.operation,input.quote,transaction,input.prepared.preparedAt);
    }
    if(['prerequisite','unavailable'].includes(id)){
      input={...structuredClone(original.record),prepared:null,preflightState:null,registrations:[],executionEvidence:null};
      provenance='SYNTHETIC_FIXTURE';
      if(id==='unavailable') {input.quote=null;options={attempts:[{attempt:1,endpoint:'/quote',startedAt:input.evaluatedAt,finishedAt:input.evaluatedAt,status:'FAILED',httpStatus:401,error:'TRADING_API_AUTHENTICATION_ERROR'}]};}
    }
    p=await exportConformancePackage(baseline,await observeOutcome(input,{id:'tower-sample-'+id,provenance,evaluatedAt,maxAgeSeconds:300,...options}));
    await replayConformance(p);
  }
  const result={...entry,package:p};cache.set(id,result);return result;
}
export const towerSamples={catalog,load};
