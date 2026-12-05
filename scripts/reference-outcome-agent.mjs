// Deterministic external agent example. It never signs or broadcasts transactions.
import {readJsonFile} from '../src/io.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {createIntent,getQuote,createTradingClient,registerExecution,collectAgentOutcome} from '../src/outcome-agent.ts';
import {outcomePackageFiles,parseOutcomeRecord,evaluateRecord} from '../src/outcome-package.ts';
import {writeOutcomeDirectory} from '../src/output.ts';

const now=()=>Math.floor(Date.now()/1000);
const safeCode=error=>error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'REFERENCE_ACQUISITION_UNAVAILABLE';
try{
  const args=process.argv.slice(2);let record,output,ledger={tradingAttempts:[],errors:[]};
  if(args[0]==='--observe'){
    if(args.length!==4)throw new Error('REFERENCE_INVALID_ARGUMENTS');
    record=await parseOutcomeRecord(await readJsonFile(args[1]));output=args[3];
    record={...record,registrations:await registerExecution(record.operation,record.prepared,args[2],now(),record.registrations),executionEvidence:null};
    if(process.env.AFTERCHECK_RPC_URL){
      const {RpcClient}=await import('../src/rpc.ts');
      try{
        const loopback=['127.0.0.1','[::1]','localhost'].includes(new URL(process.env.AFTERCHECK_RPC_URL).hostname);
        const budget=loopback?null:await(await import('../src/outcome-request-budget.ts')).requestBudgetFromEnvironment();
        try{record=await collectAgentOutcome(record,new RpcClient(process.env.AFTERCHECK_RPC_URL,budget?{fetchImpl:budget.fetch('PUBLIC_RPC')}:{}));}
        finally{if(budget)ledger.requestBudget=await budget.snapshot();}
      }
      catch(error){ledger.errors.push(safeCode(error));}
    }else ledger.errors.push('AFTERCHECK_RPC_URL_REQUIRED');
  }else{
    if(args.length<2||args.length>3)throw new Error('REFERENCE_INVALID_ARGUMENTS');
    const [policyFile,proposalFile]=args;output=args[2]??'output/reference-agent';
    const policy=await readJsonFile(policyFile),proposal=await readJsonFile(proposalFile);
    const operation=await createIntent(policy,{...proposal,decisionOrigin:'deterministic_simulator'});
    record={operation,quote:null,prepared:null,preflightState:null,evaluatedAt:now(),registrations:[],executionEvidence:null};
    const key=process.env.AFTERCHECK_UNISWAP_API_KEY;
    if(key){
      let client;
      try{
        const budget=await(await import('../src/outcome-request-budget.ts')).requestBudgetFromEnvironment();
        client=createTradingClient({apiKey:key,maxRequests:3,fetchImpl:budget.fetch('TRADING_API'),agentInfo:{decision_origin:'human_mediated',integration_name:'Aftercheck deterministic reference',version:'1.0.0'}});
        const rpc=process.env.AFTERCHECK_RPC_URL?new(await import('../src/rpc.ts')).RpcClient(process.env.AFTERCHECK_RPC_URL,{fetchImpl:budget.fetch('PUBLIC_RPC')}):undefined;
        try{const acquired=await getQuote(operation,client,{rpc});record=acquired.record;ledger.errors.push(...acquired.errors);}
        finally{ledger.requestBudget=await budget.snapshot();}
      }
      catch(error){ledger.errors.push(safeCode(error));}
      ledger.tradingAttempts=client?.attempts??[];
    }else ledger.errors.push('AFTERCHECK_UNISWAP_API_KEY_REQUIRED');
  }
  const files=await outcomePackageFiles(record);
  files['outcome-record.json']=canonicalJson(record)+'\n';
  files['acquisition-log.json']=canonicalJson(ledger)+'\n';
  await writeOutcomeDirectory(output,files);
  const {preflight,outcome}=await evaluateRecord(record);
  if(args[0]==='--observe'){
    console.log(`EXTERNAL_OBSERVATION: binding=${outcome.binding}; execution=${outcome.execution}; outcome=${outcome.verdict}`);
    process.exitCode=outcome.verdict==='PASS'?0:outcome.verdict==='VIOLATION'?2:3;
  }else{
    if(preflight.decision!=='ALLOW_ADVISORY')console.log(`REFUSE_TO_PROCEED: ${preflight.decision}. Required evidence or policy compliance is unavailable.`);
    else console.log('ALLOW_ADVISORY recorded. An external operator still decides execution; this reference agent has no broadcaster.');
    process.exitCode=preflight.decision==='ALLOW_ADVISORY'?0:preflight.decision==='DENY'?2:3;
  }
  console.log(`Trading API attempts: ${ledger.tradingAttempts.length}; errors: ${ledger.errors.join(',')||'none'}`);
}catch(error){console.error(`Reference agent stopped: ${safeCode(error)}`);process.exitCode=1;}
