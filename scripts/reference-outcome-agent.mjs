// Deterministic external agent example. It never signs or broadcasts transactions.
import {readFile} from 'node:fs/promises';
import {parseJson} from '../src/json-codec.ts';
import {createIntent,getQuote,createTradingClient,evaluatePreflight} from '../src/outcome-agent.ts';
import {outcomePackageFiles} from '../src/outcome-package.ts';
import {writeOutcomeDirectory} from '../src/output.ts';

const [policyFile,proposalFile,output='output/reference-agent']=process.argv.slice(2);
if(!policyFile||!proposalFile)throw new Error('Usage: node --experimental-strip-types scripts/reference-outcome-agent.mjs policy.json proposal.json [output]');
const policy=parseJson(await readFile(policyFile,'utf8')),proposal=parseJson(await readFile(proposalFile,'utf8'));
proposal.decisionOrigin='deterministic_simulator';
const operation=await createIntent(policy,proposal);
const key=process.env.AFTERCHECK_UNISWAP_API_KEY;
let record={operation,quote:null,prepared:null,preflightState:null,evaluatedAt:Math.floor(Date.now()/1000),registrations:[],executionEvidence:null};
if(key){const client=createTradingClient({apiKey:key,maxRequests:3,agentInfo:{decision_origin:'human_mediated',integration_name:'Aftercheck deterministic reference',version:'1.0.0'}});record=(await getQuote(operation,client)).record;}
const assessment=await evaluatePreflight(operation,record.quote,record.prepared,{evaluatedAt:record.evaluatedAt,state:record.preflightState});
await writeOutcomeDirectory(output,await outcomePackageFiles(record));
if(assessment.decision!=='ALLOW_ADVISORY')console.log(`REFUSE_TO_PROCEED: ${assessment.decision}. Required evidence or policy compliance is unavailable.`);
else console.log('ALLOW_ADVISORY recorded. An external operator still decides execution; this reference agent has no broadcaster.');
console.log('To inspect external execution, use the register and collect CLI commands against the exported record.');
