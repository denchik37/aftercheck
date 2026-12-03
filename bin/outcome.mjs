#!/usr/bin/env node
import {resolve} from 'node:path';
import {readJsonFile} from '../src/io.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {writeOutcomeDirectory} from '../src/output.ts';
import {createIntent,parseOperation,registerExecution} from '../src/outcome-contracts.ts';
import {parseOutcomeRecord,evaluateRecord,replayOutcomePackage,outcomePackageFiles} from '../src/outcome-package.ts';

const usage=`Aftercheck Outcome Contracts — read-only developer workflow

create   <policy.json> <proposal.json> <output-directory>
quote    <operation-or-record.json> <output-directory>
preflight <outcome-record.json> <output-directory>
register <outcome-record.json> <tx-hash> <output-directory> [--replace <previous-hash>]
collect  <outcome-record.json> <output-directory>
export   <outcome-record.json> <output-directory>
replay   <outcome-package.json> <output-directory>

Quote requires AFTERCHECK_UNISWAP_API_KEY; optional preflight reads and collect
use AFTERCHECK_RPC_URL. Credentials remain in the local process. No signing,
approvals or transaction submission exists in this CLI.
Each quote call makes at most three API requests with no automatic retries.
Final outcome exit: 0 PASS, 2 VIOLATION, 3 UNKNOWN/incomplete, 1 invalid input.
Preflight/quote exit: 0 ALLOW_ADVISORY, 2 DENY, 3 unavailable/unsupported.
Replay recomputes findings at the captured time without network access.`;
const now=()=>Math.floor(Date.now()/1000);
const json=value=>canonicalJson(value)+'\n';
const read=path=>readJsonFile(resolve(path));
async function recordFrom(value){
  if(value?.schemaVersion==='aftercheck.operation.v1')return parseOutcomeRecord({operation:await parseOperation(value),quote:null,prepared:null,preflightState:null,evaluatedAt:now(),registrations:[],executionEvidence:null});
  if(value?.schemaVersion==='aftercheck.outcome-package.v1')return(await replayOutcomePackage(value)).record;
  return parseOutcomeRecord(value);
}
try{
  const args=process.argv.slice(2),command=args[0];
  if(args.length===1&&['--help','-h'].includes(command)){console.log(usage);}
  else{
    let record,out,acquisitionLog=null;
    if(command==='create'){
      if(args.length!==4)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      const operation=await createIntent(await read(args[1]),await read(args[2]));out=args[3];record=await recordFrom(operation);
    }else if(['quote','preflight','collect','export','replay'].includes(command)){
      if(args.length!==3)throw new Error('OUTCOME_INVALID_ARGUMENTS');out=args[2];
      const input=await read(args[1]);
      record=command==='replay'?(await replayOutcomePackage(input)).record:await recordFrom(input);
      if(command==='quote'){
        const key=process.env.AFTERCHECK_UNISWAP_API_KEY;if(!key)throw new Error('AFTERCHECK_UNISWAP_API_KEY_REQUIRED');
        const {createTradingClient,getQuote}=await import('../src/outcome-agent.ts');
        const client=createTradingClient({apiKey:key,maxRequests:3,agentInfo:{decision_origin:record.operation.intent.decisionOrigin==='autonomous'?'autonomous':'human_mediated',integration_name:'Aftercheck',version:'1.0.0'}});
        const rpc=process.env.AFTERCHECK_RPC_URL?new(await import('../src/rpc.ts')).RpcClient(process.env.AFTERCHECK_RPC_URL):undefined;
        try{const acquired=await getQuote(record.operation,client,{previousQuote:record.quote??undefined,rpc});record=acquired.record;acquisitionLog={tradingAttempts:acquired.attempts,errors:acquired.errors};}
        catch(error){
          const code=error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'OUTCOME_ACQUISITION_FAILED';
          // Failed refresh never republishes a prior successful assessment as current.
          record={operation:record.operation,quote:null,prepared:null,preflightState:null,evaluatedAt:now(),registrations:[],executionEvidence:null};
          acquisitionLog={tradingAttempts:client.attempts,errors:[code]};
        }
      }
      if(command==='preflight')record={...record,evaluatedAt:now()};
      if(command==='collect'){
        const endpoint=process.env.AFTERCHECK_RPC_URL;if(!endpoint)throw new Error('AFTERCHECK_RPC_URL_REQUIRED');
        const {RpcClient}=await import('../src/rpc.ts'),{collectAgentOutcome}=await import('../src/outcome-agent.ts');
        record=await collectAgentOutcome(record,new RpcClient(endpoint));
      }
    }else if(command==='register'){
      if(args.length!==4&&args.length!==6)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      if(args.length===6&&args[4]!=='--replace')throw new Error('OUTCOME_INVALID_ARGUMENTS');
      record=await recordFrom(await read(args[1]));out=args[3];
      record={...record,registrations:await registerExecution(record.operation,record.prepared,args[2],now(),record.registrations,args[5]??null),executionEvidence:null};
    }else throw new Error('OUTCOME_INVALID_COMMAND');
    const files=await outcomePackageFiles(record);files['outcome-record.json']=json(record);if(acquisitionLog)files['acquisition-log.json']=json(acquisitionLog);
    await writeOutcomeDirectory(resolve(out),files);
    const {preflight,outcome}=await evaluateRecord(record);
    console.log(`preflight=${preflight.decision}; binding=${outcome.binding}; execution=${outcome.execution}; support=${outcome.support}; evidence=${outcome.coverage}; outcome=${outcome.verdict}; separateActualPolicy=${outcome.actualPolicyVerdict}`);
    console.log('Saved complete portable operation and recomputed reports. No execution authority.');
    if(acquisitionLog)console.log(`Trading API attempts: ${acquisitionLog.tradingAttempts.length}; acquisition errors: ${acquisitionLog.errors.join(',')||'none'}`);
    process.exitCode=['quote','preflight'].includes(command)?preflight.decision==='ALLOW_ADVISORY'?0:preflight.decision==='DENY'?2:3:command==='create'||command==='register'?0:outcome.verdict==='PASS'?0:outcome.verdict==='VIOLATION'?2:3;
  }
}catch(error){
  const raw=error instanceof Error?error.message:'';const code=/^[A-Z][A-Z0-9_]{0,80}$/.test(raw)?raw:'OUTCOME_INVALID_INPUT';
  console.error(`Outcome workflow stopped: ${code}`);console.error('No new complete output was published. Existing output belongs to an earlier run.');process.exitCode=1;
}
