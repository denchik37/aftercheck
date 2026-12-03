import {address, chainId, hash32, requireRecord} from './values.ts';
import {quantity, type StateObservation, type RpcReader} from './evidence-core.ts';
import {canonicalJson} from './json-codec.ts';
import {detach, exactFields, dataHex, digestBytes, outcomeDigest, timestamp, immutable, type Operation, type Finding} from './outcome-contracts.ts';
import type {QualifiedDeployment} from './outcome-reconcile.ts';

export interface PreflightState {
  schemaVersion: 'aftercheck.preflight-state.v1'; chainId: number; acquiredAt: number;
  block: Record<string, unknown>; canonicalBlockHash: string | null;
  state: StateObservation[]; errors: {stage:string; code:string}[]; digest: string;
}
const word = (value:string) => value.slice(2).padStart(64,'0');
export function preflightStateRequests(operation:Operation, deployment:QualifiedDeployment): Array<{key:string;method:string;prefix:unknown}> {
  const {account,tokenIn} = operation.intent;
  return [
    {key:'sender.code',method:'eth_getCode',prefix:account},
    ...(['router','factory','permit2','tokenIn','tokenOut','pool'] as const).map(key=>({key:`${key}.code`,method:'eth_getCode',prefix:deployment[key]})),
    {key:'token.allowance',method:'eth_call',prefix:{to:tokenIn,data:'0xdd62ed3e'+word(account)+word(deployment.permit2)}},
    {key:'permit2.allowance',method:'eth_call',prefix:{to:deployment.permit2,data:'0x927da105'+word(account)+word(tokenIn)+word(deployment.router)}},
    {key:'token.balance',method:'eth_call',prefix:{to:tokenIn,data:'0x70a08231'+word(account)}}
  ];
}
export async function sealPreflightState(input: Omit<PreflightState,'digest'>): Promise<PreflightState> {
  const snapshot = detach(input);
  return immutable({...snapshot,digest:await outcomeDigest(snapshot)});
}
export async function parsePreflightState(input:unknown): Promise<PreflightState> {
  const p = requireRecord(detach(input),'preflight state');
  exactFields(p,['schemaVersion','chainId','acquiredAt','block','canonicalBlockHash','state','errors','digest']);
  if(p.schemaVersion!=='aftercheck.preflight-state.v1')throw new TypeError('OUTCOME_UNSUPPORTED_STATE_SCHEMA');
  chainId(p.chainId);timestamp(p.acquiredAt);requireRecord(p.block,'state block');
  if(p.canonicalBlockHash!==null)hash32(p.canonicalBlockHash);
  if(!Array.isArray(p.state)||p.state.length>16||!Array.isArray(p.errors)||p.errors.length>16)throw new TypeError('OUTCOME_STATE_LIMIT');
  for(const raw of p.state){const row=requireRecord(raw,'state observation');exactFields(row,['key','method','params'],['result','error']);if(typeof row.key!=='string'||!/^[a-zA-Z0-9.]{1,64}$/.test(row.key)||!['eth_getCode','eth_call'].includes(row.method as string)||!Array.isArray(row.params)||row.params.length!==2||(Object.hasOwn(row,'result')===Object.hasOwn(row,'error')))throw new TypeError('OUTCOME_INVALID_STATE');if(row.result!==undefined)dataHex(row.result);if(row.error!==undefined&&(typeof row.error!=='string'||!/^[A-Z_]{1,64}$/.test(row.error)))throw new TypeError('OUTCOME_INVALID_STATE_ERROR');}
  for(const raw of p.errors){const row=requireRecord(raw,'state error');exactFields(row,['stage','code']);if(typeof row.stage!=='string'||!/^[a-zA-Z0-9.]{1,64}$/.test(row.stage)||typeof row.code!=='string'||!/^[A-Z_]{1,64}$/.test(row.code))throw new TypeError('OUTCOME_INVALID_STATE_ERROR');}
  const {digest,...payload}=p;if(hash32(digest)!==await outcomeDigest(payload))throw new TypeError('OUTCOME_STATE_DIGEST_MISMATCH');
  return immutable(p as unknown as PreflightState);
}
/** Explicit injected read-only transport; never called by offline evaluation. */
export async function collectPreflightState(client:RpcReader, operationInput:Operation, deploymentInput:QualifiedDeployment, now=()=>Math.floor(Date.now()/1000)):Promise<PreflightState>{
  const operation=detach(operationInput),deployment=detach(deploymentInput);
  let calls=0;const call=async(method:string,params:unknown[])=>{if(++calls>16)throw new Error('RPC_BUDGET_EXHAUSTED');return client.call(method,params);};
  if(quantity(await call('eth_chainId',[]))!==BigInt(operation.intent.chainId))throw new Error('OUTCOME_CHAIN_MISMATCH');
  const rawBlock=requireRecord(await call('eth_getBlockByNumber',['latest',false]),'block');
  const block:Record<string,unknown>={hash:hash32(rawBlock.hash),number:rawBlock.number,parentHash:hash32(rawBlock.parentHash),timestamp:rawBlock.timestamp};
  quantity(block.number);quantity(block.timestamp);
  const context={blockHash:hash32(block.hash),requireCanonical:true};
  const state:StateObservation[]=[];
  for(const req of preflightStateRequests(operation,deployment)){
    const row:StateObservation={key:req.key,method:req.method,params:[req.prefix,context]};
    try{row.result=dataHex(await call(req.method,row.params));}catch{row.error='PREFLIGHT_READ_UNAVAILABLE';}
    state.push(row);
  }
  let canonicalBlockHash:string|null=null;const errors:{stage:string;code:string}[]=[];
  try{const b=requireRecord(await call('eth_getBlockByNumber',[block.number,false]),'canonical block');if(quantity(b.number)!==quantity(block.number))throw new Error();canonicalBlockHash=hash32(b.hash);}catch{errors.push({stage:'canonicalBlock',code:'CANONICAL_BLOCK_UNAVAILABLE'});}
  try{if(quantity(await call('eth_chainId',[]))!==BigInt(operation.intent.chainId))throw new Error();}catch{errors.push({stage:'chainAfter',code:'CHAIN_ID_CONFLICT'});}
  return sealPreflightState({schemaVersion:'aftercheck.preflight-state.v1',chainId:operation.intent.chainId,acquiredAt:now(),block,canonicalBlockHash,state,errors});
}

export async function assessPreflightState(input:unknown,operation:Operation,deployment:QualifiedDeployment,evaluatedAt:number,deadline:bigint):Promise<{conflict:boolean;checks:Finding[]}>{
  const findings:Finding[]=[];
  const unknown=(id:string,reason:string)=>findings.push({id,result:'UNKNOWN',reason});
  if(input===null||input===undefined){unknown('state','No pre-execution code, balance or Permit2 allowance observations are available.');return{conflict:false,checks:findings};}
  const s=await parsePreflightState(input);
  try{
    if(s.chainId!==operation.intent.chainId||s.errors.some(e=>e.code==='CHAIN_ID_CONFLICT'))throw new Error('STATE_CHAIN_CONFLICT');
    const blockHash=hash32(s.block.hash);quantity(s.block.number);const bt=quantity(s.block.timestamp);
    if(bt>BigInt(s.acquiredAt)||s.acquiredAt>evaluatedAt||s.acquiredAt<operation.intent.createdAt)throw new Error('STATE_TIME_CONFLICT');
    if(s.canonicalBlockHash!==null&&s.canonicalBlockHash!==blockHash)throw new Error('STATE_REORG_CONFLICT');
    if(s.canonicalBlockHash===null||s.errors.length){unknown('state','Canonical pre-execution state capture is incomplete.');return{conflict:false,checks:findings};}
    if(evaluatedAt-s.acquiredAt>operation.policy.quoteMaxAgeSeconds||BigInt(evaluatedAt)-bt>BigInt(operation.policy.quoteMaxAgeSeconds)){unknown('stateFreshness','Pre-execution state is older than the policy freshness limit.');return{conflict:false,checks:findings};}
    const expected=preflightStateRequests(operation,deployment);const rows=new Map<string,StateObservation>();
    for(const row of s.state){if(rows.has(row.key)||!expected.some(e=>e.key===row.key))throw new Error('STATE_IDENTITY_CONFLICT');rows.set(row.key,row);}
    const get=(key:string):string|null=>{
      const e=expected.find(r=>r.key===key)!,r=rows.get(key);if(!r)return null;
      if(r.method!==e.method||canonicalJson(r.params).toLowerCase()!==canonicalJson([e.prefix,{blockHash,requireCanonical:true}]).toLowerCase())throw new Error('STATE_REQUEST_CONFLICT');
      return r.result===undefined?null:dataHex(r.result);
    };
    const sender=get('sender.code');
    if(sender===null)unknown('senderCode','EOA code observation is missing.');else if(sender!=='0x')findings.push({id:'senderCode',result:'VIOLATION',reason:'Contract or delegated-code account is outside the direct EOA profile.'});else findings.push({id:'senderCode',result:'PASS',reason:'Sender has empty code in the captured pre-execution block.'});
    for(const key of ['router','factory','permit2','tokenIn','tokenOut','pool'] as const){
      const code=get(`${key}.code`);if(code===null){unknown(`${key}Runtime`,'Required pinned runtime observation is unavailable.');continue;}
      const hash=await digestBytes(Uint8Array.from(code.slice(2).match(/../g)??[],h=>parseInt(h,16)));
      if(hash!==deployment.runtimeHashes[key])throw new Error('STATE_RUNTIME_CONFLICT');
      findings.push({id:`${key}Runtime`,result:'PASS',reason:'Runtime matches the independently pinned execution profile.'});
    }
    const allowance=get('token.allowance'), permit=get('permit2.allowance'),balance=get('token.balance'),amount=BigInt(operation.intent.amountInRaw);
    for(const [key,value]of [['token.allowance',allowance],['token.balance',balance]] as const)if(value!==null&&value.length!==66)throw new Error('STATE_ABI_CONFLICT');
    if(allowance===null||permit===null)unknown('allowance','Token or Permit2 allowance could not be established. External approval may be required.');
    else{
      if(permit.length!==194)throw new Error('STATE_ABI_CONFLICT');
      const pa=BigInt('0x'+permit.slice(2,66)),expiration=BigInt('0x'+permit.slice(66,130)),nonce=BigInt('0x'+permit.slice(130,194));
      if(pa>=1n<<160n||expiration>=1n<<48n||nonce>=1n<<48n)throw new Error('STATE_ABI_CONFLICT');
      const okay=BigInt(allowance)>=amount&&pa>=amount&&expiration>=deadline;
      findings.push({id:'allowance',result:okay?'PASS':'UNKNOWN',reason:okay?'Existing token and Permit2 allowances cover the input and encoded deadline at the captured block; later changes remain possible.':'Existing allowances do not establish this complete action. External approval or permit preparation is required.'});
    }
    if(balance===null)unknown('inputBalance','Input balance observation is unavailable.');else findings.push({id:'inputBalance',result:BigInt(balance)>=amount?'PASS':'VIOLATION',reason:'Captured input balance compared with proposed input; future balance is not guaranteed.',required:amount.toString(),observed:BigInt(balance).toString()});
    return{conflict:false,checks:findings};
  }catch{return{conflict:true,checks:[{id:'stateIntegrity',result:'UNKNOWN',reason:'Pre-execution observations have conflicting identity, encoding, runtime, or chronology.'}]};}
}
