/** Durable request accounting outside the pure evaluator. Reserve before dispatch;
 * an interrupted attempt remains consumed. Independent runs need disjoint grants. */
import {readFile, writeFile, open, rename, mkdir, lstat} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {parseJson, canonicalJson} from './json-codec.ts';
import {requireRecord} from './values.ts';
export type RequestResource = 'TRADING_API' | 'PUBLIC_RPC';
export interface RequestGrant {
  assignment: string; grant: string;
  ceiling: {TRADING_API: number; PUBLIC_RPC: number};
  previouslyConsumed: {TRADING_API: number; PUBLIC_RPC: number};
  allocated: {TRADING_API: number; PUBLIC_RPC: number};
}
export interface BudgetAttempt {
  sequence: number; resource: RequestResource; operation: string;
  startedAt: string; finishedAt?: string; status: 'RESERVED' | 'RESPONDED' | 'TRANSPORT_FAILED';
  httpStatus?: number;
}
interface Ledger {schemaVersion:'aftercheck.request-budget.v1';grant:RequestGrant;attempts:BudgetAttempt[];}
function checkGrant(value: RequestGrant): void {
  if(!/^[a-zA-Z0-9._-]{1,96}$/.test(value.assignment)||!/^[a-zA-Z0-9._-]{1,96}$/.test(value.grant))throw new Error('BUDGET_INVALID_GRANT');
  for(const key of ['TRADING_API','PUBLIC_RPC'] as const){
    for(const group of ['ceiling','previouslyConsumed','allocated'] as const){const n=value[group][key];if(!Number.isSafeInteger(n)||n<0)throw new Error('BUDGET_INVALID_GRANT');}
    if(value.ceiling[key]>(key==='TRADING_API'?25:150)||value.previouslyConsumed[key]+value.allocated[key]>value.ceiling[key])throw new Error('BUDGET_INVALID_GRANT');
  }
}
/** One local ledger per grant. A held lock fails closed; it is never timed out or removed automatically. */
export class RequestBudget {
  readonly path:string; readonly grant:RequestGrant;
  constructor(path:string,grant:RequestGrant){
    checkGrant(grant);this.path=resolve(path);
    const snapshot=JSON.parse(JSON.stringify(grant)) as RequestGrant;
    for(const key of ['ceiling','previouslyConsumed','allocated'] as const)Object.freeze(snapshot[key]);
    this.grant=Object.freeze(snapshot);Object.freeze(this);
  }
  async #withLedger<T>(change:(ledger:Ledger)=>T):Promise<T>{
    await mkdir(dirname(this.path),{recursive:true});
    let lock;try{lock=await open(this.path+'.lock','wx',0o600);}catch{throw new Error('BUDGET_LEDGER_BUSY');}
    try{
      let ledger:Ledger;
      try{
        const info=await lstat(this.path);if(!info.isFile()||info.isSymbolicLink()||info.size>1_000_000)throw new Error('BUDGET_INVALID_LEDGER');
        const parsed=requireRecord(parseJson(await readFile(this.path,'utf8')),'request ledger');
        if(parsed.schemaVersion!=='aftercheck.request-budget.v1'||canonicalJson(parsed.grant)!==canonicalJson(this.grant)||!Array.isArray(parsed.attempts)||parsed.attempts.length>175)throw new Error('BUDGET_GRANT_CONFLICT');
        ledger=parsed as unknown as Ledger;
        for(let i=0;i<ledger.attempts.length;i++){const a=ledger.attempts[i];if(a.sequence!==i+1||!['TRADING_API','PUBLIC_RPC'].includes(a.resource)||!['RESERVED','RESPONDED','TRANSPORT_FAILED'].includes(a.status))throw new Error('BUDGET_INVALID_LEDGER');}
      }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;ledger={schemaVersion:'aftercheck.request-budget.v1',grant:this.grant,attempts:[]};}
      const result=change(ledger);
      const temp=this.path+'.next';
      const fd=await open(temp,'wx',0o600);try{await fd.writeFile(canonicalJson(ledger)+'\n');await fd.sync();}finally{await fd.close();}
      await rename(temp,this.path);
      return result;
    }finally{await lock.close();await (await import('node:fs/promises')).unlink(this.path+'.lock');}
  }
  async reserve(resource:RequestResource,operation:string):Promise<number>{
    if(!['TRADING_API','PUBLIC_RPC'].includes(resource)||!/^\/?[a-zA-Z0-9_]{1,64}$/.test(operation))throw new Error('BUDGET_INVALID_OPERATION');
    return this.#withLedger(ledger=>{
      const used=ledger.attempts.filter(a=>a.resource===resource).length;
      if(used>=this.grant.allocated[resource]||this.grant.previouslyConsumed[resource]+used>=this.grant.ceiling[resource])throw new Error('REQUEST_BUDGET_EXHAUSTED');
      const sequence=ledger.attempts.length+1;ledger.attempts.push({sequence,resource,operation,startedAt:new Date().toISOString(),status:'RESERVED'});return sequence;
    });
  }
  async finish(sequence:number,status:'RESPONDED'|'TRANSPORT_FAILED',httpStatus?:number):Promise<void>{
    await this.#withLedger(ledger=>{const a=ledger.attempts[sequence-1];if(!a||a.status!=='RESERVED'||(httpStatus!==undefined&&(!Number.isInteger(httpStatus)||httpStatus<100||httpStatus>599)))throw new Error('BUDGET_ATTEMPT_CONFLICT');Object.assign(a,{status,finishedAt:new Date().toISOString(),...(httpStatus===undefined?{}:{httpStatus})});});
  }
  async snapshot():Promise<Ledger>{return this.#withLedger(ledger=>JSON.parse(JSON.stringify(ledger)) as Ledger);}
  /** Fixed endpoints and read-only method gate applies before any quota or network use. */
  fetch(resource:RequestResource,underlying:typeof fetch=fetch):typeof fetch{
    return async(input,init)=>{
      const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
      let operation:string;
      if(init?.method!=='POST'||typeof init.body!=='string')throw new Error('BUDGET_INVALID_TRANSPORT');
      if(resource==='TRADING_API'){
        if(!/^https:\/\/trade-api\.gateway\.uniswap\.org\/v1\/(quote|check_approval|swap)$/.test(url))throw new Error('BUDGET_ENDPOINT_NOT_ALLOWED');
        operation=new URL(url).pathname.slice(3);
      }else{
        if(url!=='https://ethereum-sepolia-rpc.publicnode.com')throw new Error('BUDGET_ENDPOINT_NOT_ALLOWED');
        const body=requireRecord(parseJson(init.body),'RPC request');
        if(typeof body.method!=='string'||!['eth_chainId','eth_getBlockByNumber','eth_getBlockByHash','eth_getCode','eth_call','eth_getStorageAt','eth_getBalance','eth_getLogs','eth_getTransactionByHash','eth_getTransactionReceipt'].includes(body.method))throw new Error('BUDGET_RPC_METHOD_NOT_ALLOWED');
        operation=body.method;
      }
      const sequence=await this.reserve(resource,operation);
      try{const response=await underlying(input,init);await this.finish(sequence,'RESPONDED',response.status);return response;}
      catch{await this.finish(sequence,'TRANSPORT_FAILED');throw new Error('QUALIFICATION_TRANSPORT_FAILED');}
    };
  }
}

/** CLI/reference-agent boundary: all public calls share an explicit durable grant.
 * A new path is not a new allowance; the operator must assign disjoint grants. */
export async function requestBudgetFromEnvironment(env:NodeJS.ProcessEnv=process.env):Promise<RequestBudget>{
  const grantPath=env.AFTERCHECK_REQUEST_GRANT_FILE,ledgerPath=env.AFTERCHECK_REQUEST_LEDGER_FILE;
  if(!grantPath)throw new Error('AFTERCHECK_REQUEST_GRANT_FILE_REQUIRED');
  if(!ledgerPath)throw new Error('AFTERCHECK_REQUEST_LEDGER_FILE_REQUIRED');
  const path=resolve(grantPath),info=await lstat(path);
  if(!info.isFile()||info.isSymbolicLink()||info.size>16_384)throw new Error('BUDGET_INVALID_GRANT_FILE');
  const grant=requireRecord(parseJson(await readFile(path,'utf8')),'request grant') as unknown as RequestGrant;
  const budget=new RequestBudget(ledgerPath,grant);
  await budget.snapshot();
  return budget;
}
