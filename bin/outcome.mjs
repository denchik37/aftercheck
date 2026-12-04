#!/usr/bin/env node
import {resolve} from 'node:path';
import {readJsonFile} from '../src/io.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {writeOutcomeDirectory,writeTestnetTemplateDirectory,writeFeedbackDirectory} from '../src/output.ts';
import {createIntent,parseOperation,registerExecution} from '../src/outcome-contracts.ts';
import {parseOutcomeRecord,evaluateRecord,replayOutcomePackage,outcomePackageFiles} from '../src/outcome-package.ts';

const usage=`Aftercheck Outcome Contracts — read-only developer workflow

create   <policy.json> <proposal.json> <output-directory>
create-testnet <owner-parameters.json> <output-directory>
quote    <operation-or-record.json> <output-directory>
inspect-quote <operation-or-record.json> <output-directory>
preflight <outcome-record.json> <output-directory>
register <outcome-record.json> <tx-hash> <output-directory> [--replace <previous-hash>]
collect  <outcome-record.json> <output-directory>
export   <outcome-record.json> <output-directory>
replay   <outcome-package.json> <output-directory>
feedback <record-or-package.json> <output-directory> [--environment <environment.json>]

Quote/inspect-quote require AFTERCHECK_UNISWAP_API_KEY; optional preflight reads and collect
use AFTERCHECK_RPC_URL. Credentials remain in the local process. No signing,
approvals or transaction submission exists in this CLI.
Each quote call makes at most three API requests with no automatic retries.
Public quote/collect calls require AFTERCHECK_REQUEST_GRANT_FILE (grant JSON)
and AFTERCHECK_REQUEST_LEDGER_FILE (durable cumulative ledger for that grant).
Reuse the same ledger across processes; new grants must account for prior use.
Inspect-quote retains unsigned API construction without simulation and cannot
establish advisory ALLOW. It does not sign approvals or alter the owner policy.
Final outcome exit: 0 PASS, 2 VIOLATION, 3 UNKNOWN/incomplete, 1 invalid input.
Preflight/quote exit: 0 ALLOW_ADVISORY, 2 DENY, 3 unavailable/unsupported.
Replay and feedback recompute at the captured time without network access.
Feedback exports additive machine-readable findings; no owner requirement is
changed and no action is prepared, reserved or submitted. An explicit environment
enables the normalized coordination view; absent identity remains unavailable.`;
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
    if(command==='feedback'){
      if(args.length!==3&&args.length!==5)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      if(args.length===5&&args[3]!=='--environment')throw new Error('OUTCOME_INVALID_ARGUMENTS');
      const input=await read(args[1]);
      record=input?.schemaVersion==='aftercheck.outcome-package.v1'?(await replayOutcomePackage(input)).record:await parseOutcomeRecord(input);
      const {operationFeedback}=await import('../src/outcome-feedback.ts');
      const {normalizedOutcomeAction}=await import('../src/outcome-action-ports.ts');
      const feedback=await operationFeedback(record);
      const normalized=await normalizedOutcomeAction(record,args.length===5?{environment:await read(args[4])}:{});
      await writeFeedbackDirectory(resolve(args[2]),{
        'outcome-record.json':json(record),'operation-feedback.json':json(feedback),'normalized-action.json':json(normalized),
        'README.txt':[
          'Aftercheck structured agent feedback','',
          'The record is unchanged. Feedback and normalized action are additive projections from the shared evaluator.',
          'Assessment uses the captured evaluation time. It does not refresh quote, state, allowance or finality observations.',
          'Read the complete per-check findings and explicit unavailable values; a recorded advisory allow is not current execution permission.',
          'Missing explicit environment identity prevents a coordination-ready normalized action. No instance identity is invented.',
          'Required future ordering: supported prepared action -> favorable current preflight -> atomic shared reservation -> durable external handoff.',
          'No reservation coordinator, wallet, signature, approval or broadcast is supplied by this export.',
          'Replay the separate unchanged Outcome Package to verify the original v1 reports.',''
        ].join('\n')
      });
      console.log(`Saved captured operation feedback; preflight=${feedback.assessment.preflight.decision}; executionAuthority=NONE.`);
      process.exitCode=0;
    }else if(command==='create-testnet'){
      if(args.length!==3)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      const {createTestnetOperation}=await import('../src/outcome-testnet.ts');
      const prepared=await createTestnetOperation(await read(args[1]),now());
      await writeTestnetTemplateDirectory(resolve(args[2]),{
        'owner-parameters.json':json(prepared.parameters),'policy.json':json(prepared.policy),'proposal.json':json(prepared.proposal),
        'operation.json':json(prepared.operation),'outcome-record.json':json(prepared.record),'candidate-profile.json':json(prepared.candidate),
        'README.txt':[
          'Aftercheck prospective Sepolia operation inputs','',
          'Owner account, recipient, exact amounts, minimum, freshness and validity came from explicit supplied parameters.',
          'Policy and intent were frozen locally before quote acquisition. Their timestamps are local claims, not independently witnessed consent.',
          'No quote was acquired, action prepared, approval signed, transaction submitted or funds moved.',
          'Candidate: Sepolia test USDC to WETH, one registered V3 pool, Universal Router 2.1.2. The actual quote selects an explicit profile revision; current per-action qualification is still required.',
          'Use a separate disposable externally controlled test account with Sepolia ETH for gas and the selected test USDC amount.',
          'Existing external ERC-20 allowance to Permit2 and Permit2 allowance to this router must cover the amount and deadline. Aftercheck never creates approvals.',
          'Do not reuse an old feasibility quote or expired prepared calldata. Acquire a fresh quote for this frozen owner account and policy.',
          'Unsigned inspection: npm run outcome -- inspect-quote outcome-record.json output/inspected',
          'Normal simulated acquisition: npm run outcome -- quote outcome-record.json output/quoted',
          'Unsigned inspection never establishes advisory ALLOW. API-generated prerequisites remain external actions requiring separate authorization.',
          'Inspect actual encoded output protection against the explicit owner minimum; never lower owner policy just to obtain PASS.',
          'A required reserve, actual gas ceiling or transaction-boundary allowance-provenance condition may remain UNKNOWN when evidence is unavailable.',
          'approvalRequirement is omitted unless explicitly requested; ordinary preflight allowance checks remain part of the supported profile.',
          'Record durable operation lineage before an external handoff; see docs/agentic/LINEAGE.md.',
          'PowerShell uses npm.cmd in place of npm. These files contain no key, signature or permission to broadcast.',''
        ].join('\n')
      });
      console.log(`Created locally frozen owner policy and agent proposal for Sepolia; operation=${prepared.operation.intent.operationId}; expiry=${prepared.operation.intent.expiresAt}.`);
      console.log('Quote/preparation/execution are not established. No execution authority.');
      process.exitCode=0;
    }else if(command==='create'){
      if(args.length!==4)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      const operation=await createIntent(await read(args[1]),await read(args[2]));out=args[3];record=await recordFrom(operation);
    }else if(['quote','inspect-quote','preflight','collect','export','replay'].includes(command)){
      if(args.length!==3)throw new Error('OUTCOME_INVALID_ARGUMENTS');out=args[2];
      const input=await read(args[1]);
      record=command==='replay'?(await replayOutcomePackage(input)).record:await recordFrom(input);
      if(command==='quote'||command==='inspect-quote'){
        if(record.registrations.length||record.executionEvidence)throw new Error('OUTCOME_EXECUTION_REFRESH_FORBIDDEN');
        const key=process.env.AFTERCHECK_UNISWAP_API_KEY;if(!key)throw new Error('AFTERCHECK_UNISWAP_API_KEY_REQUIRED');
        const {requestBudgetFromEnvironment}=await import('../src/outcome-request-budget.ts');
        const budget=await requestBudgetFromEnvironment();
        const {createTradingClient,getQuote}=await import('../src/outcome-agent.ts');
        const client=createTradingClient({apiKey:key,maxRequests:3,fetchImpl:budget.fetch('TRADING_API'),agentInfo:{decision_origin:record.operation.intent.decisionOrigin==='autonomous'?'autonomous':'human_mediated',integration_name:'Aftercheck',version:'1.0.0'}});
        const rpc=process.env.AFTERCHECK_RPC_URL?new(await import('../src/rpc.ts')).RpcClient(process.env.AFTERCHECK_RPC_URL,{fetchImpl:budget.fetch('PUBLIC_RPC')}):undefined;
        try{const acquired=await getQuote(record.operation,client,{previousQuote:record.quote??undefined,previousRecord:record,rpc,preparationMode:command==='inspect-quote'?'UNSIGNED_INSPECTION':'SIMULATED'});record=acquired.record;acquisitionLog={tradingAttempts:acquired.attempts,errors:acquired.errors};}
        catch(error){
          const code=error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:'OUTCOME_ACQUISITION_FAILED';
          // Failed refresh never republishes a prior successful assessment as current.
          record={operation:record.operation,quote:null,prepared:null,preflightState:null,evaluatedAt:now(),registrations:[],executionEvidence:null};
          acquisitionLog={tradingAttempts:client.attempts,errors:[code]};
        }
        acquisitionLog.requestBudget=await budget.snapshot();
      }
      if(command==='preflight')record={...record,evaluatedAt:now()};
      if(command==='collect'){
        const endpoint=process.env.AFTERCHECK_RPC_URL;if(!endpoint)throw new Error('AFTERCHECK_RPC_URL_REQUIRED');
        const {RpcClient}=await import('../src/rpc.ts'),{collectAgentOutcome}=await import('../src/outcome-agent.ts');
        const loopback=['127.0.0.1','[::1]','localhost'].includes(new URL(endpoint).hostname);
        const budget=loopback?null:await(await import('../src/outcome-request-budget.ts')).requestBudgetFromEnvironment();
        record=await collectAgentOutcome(record,new RpcClient(endpoint,budget?{fetchImpl:budget.fetch('PUBLIC_RPC')}:{}));
        if(budget)acquisitionLog={tradingAttempts:[],errors:[],requestBudget:await budget.snapshot()};
      }
    }else if(command==='register'){
      if(args.length!==4&&args.length!==6)throw new Error('OUTCOME_INVALID_ARGUMENTS');
      if(args.length===6&&args[4]!=='--replace')throw new Error('OUTCOME_INVALID_ARGUMENTS');
      record=await recordFrom(await read(args[1]));out=args[3];
      record={...record,registrations:await registerExecution(record.operation,record.prepared,args[2],now(),record.registrations,args[5]??null),executionEvidence:null};
    }else throw new Error('OUTCOME_INVALID_COMMAND');
    if(command!=='create-testnet'&&command!=='feedback'){
    const files=await outcomePackageFiles(record);files['outcome-record.json']=json(record);if(acquisitionLog)files['acquisition-log.json']=json(acquisitionLog);
    await writeOutcomeDirectory(resolve(out),files);
    const {preflight,outcome}=await evaluateRecord(record);
    console.log(`preflight=${preflight.decision}; binding=${outcome.binding}; execution=${outcome.execution}; support=${outcome.support}; evidence=${outcome.coverage}; outcome=${outcome.verdict}; separateActualPolicy=${outcome.actualPolicyVerdict}`);
    console.log('Saved complete portable operation and recomputed reports. No execution authority.');
    if(acquisitionLog)console.log(`Trading API attempts: ${acquisitionLog.tradingAttempts.length}; acquisition errors: ${acquisitionLog.errors.join(',')||'none'}`);
    process.exitCode=['quote','inspect-quote','preflight'].includes(command)?preflight.decision==='ALLOW_ADVISORY'?0:preflight.decision==='DENY'?2:3:command==='create'||command==='register'?0:outcome.verdict==='PASS'?0:outcome.verdict==='VIOLATION'?2:3;
    }
  }
}catch(error){
  const raw=error instanceof Error?error.message:'';const code=/^[A-Z][A-Z0-9_]{0,80}$/.test(raw)?raw:'OUTCOME_INVALID_INPUT';
  console.error(`Outcome workflow stopped: ${code}`);console.error('No new complete output was published. Existing output belongs to an earlier run.');process.exitCode=1;
}
