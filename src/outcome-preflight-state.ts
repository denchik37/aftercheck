import {address, chainId, hash32, requireRecord} from './values.ts';
import {quantity, type StateObservation, type RpcReader} from './evidence-core.ts';
import {canonicalJson} from './json-codec.ts';
import {detach, exactFields, dataHex, digestBytes, outcomeDigest, timestamp, immutable, type Operation, type Finding} from './outcome-contracts.ts';
import type {QualifiedDeployment} from './outcome-reconcile.ts';
import {proxyPreflightRequests, proxyAddressResult, runtimeMatches, PUBLIC_OUTCOME_PROFILE_REVISION, type TokenBoundaryDeployment} from './outcome-token-boundary.ts';

export interface PreflightState {
  schemaVersion: 'aftercheck.preflight-state.v1' | 'aftercheck.preflight-state.v2'; chainId: number; acquiredAt: number;
  block: Record<string, unknown>; canonicalBlockHash: string | null;
  state: StateObservation[]; errors: {stage:string; code:string}[]; digest: string;
  profileRevision?: string;
}
const word = (value:string) => value.slice(2).padStart(64,'0');
interface PreflightStateRequest {key:string;method:string;prefix:unknown;extraParams?:unknown[];}
const requestParams = (r:PreflightStateRequest, blockHash:string) => [r.prefix,...(r.extraParams??[]),{blockHash,requireCanonical:true}];
export function preflightStateRequests(operation:Operation, deployment:QualifiedDeployment): PreflightStateRequest[] {
  const {account,tokenIn} = operation.intent;
  return [
    {key:'sender.code',method:'eth_getCode',prefix:account},
    ...(['router','factory','permit2','tokenIn','tokenOut','pool'] as const).map(key=>({key:`${key}.code`,method:'eth_getCode',prefix:deployment[key]})),
    {key:'token.allowance',method:'eth_call',prefix:{to:tokenIn,data:'0xdd62ed3e'+word(account)+word(deployment.permit2)}},
    {key:'permit2.allowance',method:'eth_call',prefix:{to:deployment.permit2,data:'0x927da105'+word(account)+word(tokenIn)+word(deployment.router)}},
    {key:'token.balance',method:'eth_call',prefix:{to:tokenIn,data:'0x70a08231'+word(account)}},
    ...(deployment.tokenInProxy ? proxyPreflightRequests(deployment as TokenBoundaryDeployment,account).map(r=>({key:r.key,method:r.method,prefix:r.params[0],...(r.params.length>1?{extraParams:r.params.slice(1)}:{})})) : [])
  ];
}
export async function sealPreflightState(input: Omit<PreflightState,'digest'>): Promise<PreflightState> {
  const snapshot = detach(input);
  return immutable({...snapshot,digest:await outcomeDigest(snapshot)});
}
export async function parsePreflightState(input:unknown): Promise<PreflightState> {
  const p = requireRecord(detach(input),'preflight state');
  const v2=p.schemaVersion==='aftercheck.preflight-state.v2';
  exactFields(p,['schemaVersion','chainId','acquiredAt','block','canonicalBlockHash','state','errors','digest',...(v2?['profileRevision']:[])]);
  if((!v2&&p.schemaVersion!=='aftercheck.preflight-state.v1')||(v2&&p.chainId!==11155111))throw new TypeError('OUTCOME_UNSUPPORTED_STATE_SCHEMA');
  if(v2&&p.profileRevision!==PUBLIC_OUTCOME_PROFILE_REVISION)throw new TypeError('OUTCOME_UNSUPPORTED_PUBLIC_PROFILE_REVISION');
  chainId(p.chainId);timestamp(p.acquiredAt);requireRecord(p.block,'state block');
  if(p.canonicalBlockHash!==null)hash32(p.canonicalBlockHash);
  if(!Array.isArray(p.state)||p.state.length>(v2?26:16)||!Array.isArray(p.errors)||p.errors.length>(v2?26:16))throw new TypeError('OUTCOME_STATE_LIMIT');
  for(const raw of p.state){const row=requireRecord(raw,'state observation');exactFields(row,['key','method','params'],['result','error']);if(typeof row.key!=='string'||!/^[a-zA-Z0-9.]{1,64}$/.test(row.key)||!(v2?['eth_getCode','eth_call','eth_getStorageAt']:['eth_getCode','eth_call']).includes(row.method as string)||!Array.isArray(row.params)||row.params.length!==(row.method==='eth_getStorageAt'?3:2)||(Object.hasOwn(row,'result')===Object.hasOwn(row,'error')))throw new TypeError('OUTCOME_INVALID_STATE');if(row.result!==undefined)dataHex(row.result);if(row.error!==undefined&&(typeof row.error!=='string'||!/^[A-Z_]{1,64}$/.test(row.error)))throw new TypeError('OUTCOME_INVALID_STATE_ERROR');}
  for(const raw of p.errors){const row=requireRecord(raw,'state error');exactFields(row,['stage','code']);if(typeof row.stage!=='string'||!/^[a-zA-Z0-9.]{1,64}$/.test(row.stage)||typeof row.code!=='string'||!/^[A-Z_]{1,64}$/.test(row.code))throw new TypeError('OUTCOME_INVALID_STATE_ERROR');}
  const {digest,...payload}=p;if(hash32(digest)!==await outcomeDigest(payload))throw new TypeError('OUTCOME_STATE_DIGEST_MISMATCH');
  return immutable(p as unknown as PreflightState);
}
/** Explicit injected read-only transport; never called by offline evaluation. */
export async function collectPreflightState(client:RpcReader, operationInput:Operation, deploymentInput:QualifiedDeployment, now=()=>Math.floor(Date.now()/1000)):Promise<PreflightState>{
  const operation=detach(operationInput),deployment=detach(deploymentInput);
  const publicV2=deployment.environment==='PUBLIC_TESTNET'&&deployment.tokenInProxy!==undefined;
  let calls=0;const call=async(method:string,params:unknown[])=>{if(++calls>(publicV2?26:16))throw new Error('RPC_BUDGET_EXHAUSTED');return client.call(method,params);};
  if(quantity(await call('eth_chainId',[]))!==BigInt(operation.intent.chainId))throw new Error('OUTCOME_CHAIN_MISMATCH');
  const rawBlock=requireRecord(await call('eth_getBlockByNumber',['latest',false]),'block');
  const block:Record<string,unknown>={hash:hash32(rawBlock.hash),number:rawBlock.number,parentHash:hash32(rawBlock.parentHash),timestamp:rawBlock.timestamp};
  quantity(block.number);quantity(block.timestamp);
  const state:StateObservation[]=[];
  for(const req of preflightStateRequests(operation,deployment)){
    const row:StateObservation={key:req.key,method:req.method,params:requestParams(req,hash32(block.hash))};
    try{row.result=dataHex(await call(req.method,row.params));}catch{row.error='PREFLIGHT_READ_UNAVAILABLE';}
    state.push(row);
  }
  let canonicalBlockHash:string|null=null;const errors:{stage:string;code:string}[]=[];
  try{const b=requireRecord(await call('eth_getBlockByNumber',[block.number,false]),'canonical block');if(quantity(b.number)!==quantity(block.number))throw new Error();canonicalBlockHash=hash32(b.hash);}catch{errors.push({stage:'canonicalBlock',code:'CANONICAL_BLOCK_UNAVAILABLE'});}
  try{if(quantity(await call('eth_chainId',[]))!==BigInt(operation.intent.chainId))throw new Error();}catch{errors.push({stage:'chainAfter',code:'CHAIN_ID_CONFLICT'});}
  return sealPreflightState({schemaVersion:publicV2?'aftercheck.preflight-state.v2':'aftercheck.preflight-state.v1',chainId:operation.intent.chainId,acquiredAt:now(),block,canonicalBlockHash,state,errors,...(publicV2?{profileRevision:deployment.profileRevision}:{})});
}

export async function assessPreflightState(input:unknown,operation:Operation,deployment:QualifiedDeployment,evaluatedAt:number,deadline:bigint):Promise<{conflict:boolean;checks:Finding[]}>{
  const findings:Finding[]=[];
  const unknown=(id:string,reason:string)=>findings.push({id,result:'UNKNOWN',reason});
  if(input===null||input===undefined){unknown('state','No pre-execution code, balance or Permit2 allowance observations are available.');return{conflict:false,checks:findings};}
  const s=await parsePreflightState(input);
  try{
    if((deployment.tokenInProxy!==undefined)!==(s.schemaVersion==='aftercheck.preflight-state.v2'))throw new Error('STATE_PROFILE_VERSION_CONFLICT');
    if(deployment.tokenInProxy&&s.profileRevision!==deployment.profileRevision)throw new Error('STATE_PROFILE_REVISION_CONFLICT');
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
      const actual=canonicalJson(r.params),wanted=canonicalJson(requestParams(e,blockHash));
      if(r.method!==e.method||(s.schemaVersion==='aftercheck.preflight-state.v2'?actual!==wanted:actual.toLowerCase()!==wanted.toLowerCase()))throw new Error('STATE_REQUEST_CONFLICT');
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
    if(deployment.tokenInProxy){
      const profile=deployment.tokenInProxy;
      const slot=get('token.proxy.slot'),getter=get('token.proxy.implementation'),implementation=get('token.implementation.code'),library=get('token.signatureChecker.code');
      if(slot===null||getter===null||implementation===null||library===null)unknown('tokenImplementation','Current hash-bound USDC implementation and linked signature-checker observations are incomplete.');
      else{
        if(proxyAddressResult(slot)!==profile.implementation||proxyAddressResult(getter)!==profile.implementation
          ||!await runtimeMatches(implementation,profile.implementationRuntimeHash)||!await runtimeMatches(library,profile.signatureCheckerRuntimeHash))throw new Error('STATE_TOKEN_IMPLEMENTATION_CONFLICT');
        findings.push({id:'tokenImplementation',result:'PASS',reason:'The current hash-bound proxy implementation, legacy storage slot, getter and linked signature-checker runtimes match the reviewed source profile.'});
      }
      const admin=get('token.proxy.admin');
      if(admin===null)unknown('tokenProxyCaller','USDC proxy admin observation is unavailable.');
      else findings.push({id:'tokenProxyCaller',result:proxyAddressResult(admin)===deployment.permit2?'VIOLATION':'PASS',reason:'Permit2 must not be the USDC proxy admin because the admin cannot enter the implementation fallback.'});
      const eligibility=['token.paused','token.blacklist.account','token.blacklist.permit2','token.blacklist.pool'].map(key=>({key,value:get(key)}));
      for(const row of eligibility){
        if(row.value===null){unknown(row.key,'Current USDC pause or relevant blacklist observation is unavailable.');continue;}
        if(row.value.length!==66||(BigInt(row.value)!==0n&&BigInt(row.value)!==1n))throw new Error('STATE_TOKEN_BOOLEAN_CONFLICT');
        findings.push({id:row.key,result:BigInt(row.value)===0n?'PASS':'VIOLATION',reason:'Captured USDC transfer eligibility requires unpaused state and unblacklisted account, immediate Permit2 caller and pool; later changes remain possible.'});
      }
      const inputDecimals=get('tokenIn.decimals'),outputDecimals=get('tokenOut.decimals');
      if(inputDecimals===null||outputDecimals===null)unknown('tokenDecimals','Current hash-bound token decimal observations are incomplete; display remains in exact raw units.');
      else{
        if(inputDecimals.length!==66||outputDecimals.length!==66||BigInt(inputDecimals)>255n||BigInt(outputDecimals)>255n)throw new Error('STATE_TOKEN_DECIMALS_ABI_CONFLICT');
        findings.push({id:'tokenDecimals',result:BigInt(inputDecimals)===6n&&BigInt(outputDecimals)===18n?'PASS':'VIOLATION',required:'6/18',observed:`${BigInt(inputDecimals)}/${BigInt(outputDecimals)}`,reason:'Captured USDC and WETH decimals match the reviewed public profile. USDC decimal storage is observed at this block rather than inferred from runtime alone; financial checks continue to use exact raw integers.'});
      }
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
