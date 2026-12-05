import {canonicalJson, parseJson} from './json-codec.ts';
import {hash32, requireRecord} from './values.ts';
import {OUTCOME_PROFILE} from './outcome-router.ts';
import {
  parseOperation, parseQuoteEvidence, parsePreparedExecution, parseExecutionReference, checkArtifactBinding,
  outcomeDigest, exactFields, timestamp, detach, immutable, OUTCOME_EVALUATOR,
  type Operation, type QuoteEvidence, type PreparedExecution, type ExecutionReference, type PreflightAssessment
} from './outcome-contracts.ts';
import {parsePreflightState, type PreflightState} from './outcome-preflight-state.ts';
import {parseOutcomeEvidence, type OutcomeEvidence} from './outcome-reconcile.ts';
import {evaluatePreflight, verifyOutcome, renderOutcomeMarkdown, type AgentOutcomeReport} from './outcome-engine.ts';
import {validateQuotePrivacy} from './outcome-quote.ts';

export interface OutcomeRecord {
  operation: Operation; quote: QuoteEvidence | null; prepared: PreparedExecution | null;
  preflightState: PreflightState | null; evaluatedAt: number; registrations: ExecutionReference[];
  executionEvidence: OutcomeEvidence | null;
}
export interface OutcomePackage {
  schemaVersion:'aftercheck.outcome-package.v1'; evaluatorVersion:typeof OUTCOME_EVALUATOR;
  record:OutcomeRecord; preflight:PreflightAssessment; outcome:AgentOutcomeReport;
  manifest:{schemaVersion:'aftercheck.outcome-manifest.v1';evaluatorVersion:typeof OUTCOME_EVALUATOR;profileId:typeof OUTCOME_PROFILE;hashAlgorithm:'SHA256_CANONICAL_JSON';artifacts:Record<string,string>;limitations:string[]};
  digest:string;
}
export async function parseOutcomeRecord(input:unknown):Promise<OutcomeRecord>{
  const record=requireRecord(detach(input),'outcome record');
  exactFields(record,['operation','quote','prepared','preflightState','evaluatedAt','registrations','executionEvidence']);
  const operation=await parseOperation(record.operation);
  const quote=record.quote===null?null:await parseQuoteEvidence(record.quote,operation);if(quote)validateQuotePrivacy(quote);
  if(record.prepared!==null&&quote===null)throw new TypeError('OUTCOME_PREPARED_REQUIRES_QUOTE');
  const prepared=record.prepared===null?null:await parsePreparedExecution(record.prepared,operation,quote!);
  const preflightState=record.preflightState===null?null:await parsePreflightState(record.preflightState);
  const executionEvidence=record.executionEvidence===null?null:await parseOutcomeEvidence(record.executionEvidence);
  if(!Array.isArray(record.registrations)||record.registrations.length>16)throw new TypeError('OUTCOME_REGISTRATION_LIMIT');
  const registrations=record.registrations.map(parseExecutionReference);
  const seen=new Set<string>();let last:string|null=null;let lastTime=0;
  for(const reference of registrations){
    checkArtifactBinding(reference,operation);
    if(reference.chainId!==operation.intent.chainId||reference.preparedDigest!==(prepared?.digest??null)||seen.has(reference.transactionHash)||reference.replaces!==last||reference.registeredAt<lastTime||reference.registeredAt<operation.intent.createdAt||(prepared&&reference.registeredAt<prepared.preparedAt))throw new TypeError('OUTCOME_REGISTRATION_HISTORY_CONFLICT');
    seen.add(reference.transactionHash);last=reference.transactionHash;lastTime=reference.registeredAt;
  }
  if(executionEvidence&&(last===null||executionEvidence.transactionHash!==last||executionEvidence.chainId!==operation.intent.chainId))throw new TypeError('OUTCOME_CURRENT_EXECUTION_MISMATCH');
  return immutable({operation,quote,prepared,preflightState,evaluatedAt:timestamp(record.evaluatedAt),registrations,executionEvidence});
}
export async function evaluateRecord(input:unknown):Promise<{preflight:PreflightAssessment;outcome:AgentOutcomeReport}>{
  return evaluateParsedRecord(await parseOutcomeRecord(input));
}
// Only this module's complete parser supplies the owned, immutable record.
// Unknown-input exports never accept a caller's assertion that it is validated.
async function evaluateParsedRecord(record:OutcomeRecord):Promise<{preflight:PreflightAssessment;outcome:AgentOutcomeReport}>{
  const preflight=await evaluatePreflight(record.operation,record.quote,record.prepared,{evaluatedAt:record.evaluatedAt,state:record.preflightState});
  const outcome=await verifyOutcome(record.operation,record.quote,record.prepared,record.registrations.at(-1)??null,record.executionEvidence);
  return immutable({preflight,outcome});
}
async function manifestFor(record:OutcomeRecord,preflight:PreflightAssessment,outcome:AgentOutcomeReport):Promise<OutcomePackage['manifest']>{
  const artifacts:Record<string,string>={};
  const values:Record<string,unknown>={operation:record.operation,policy:record.operation.policy,intent:record.operation.intent,quote:record.quote,preparedExecution:record.prepared,preflightState:record.preflightState,registrations:record.registrations,executionEvidence:record.executionEvidence,preflight,outcome,evaluationTime:record.evaluatedAt};
  for(const[name,value]of Object.entries(values))artifacts[name]=await outcomeDigest(value);
  return {schemaVersion:'aftercheck.outcome-manifest.v1',evaluatorVersion:OUTCOME_EVALUATOR,profileId:OUTCOME_PROFILE,hashAlgorithm:'SHA256_CANONICAL_JSON',artifacts,limitations:[
    'Hashes establish consistency, not source authentication, historical consent, or consensus.',
    'All findings are recomputed from retained inputs at the captured evaluation time. Replay performs no freshness refresh.',
    'The registry of supported runtime identities comes from the evaluator source, never from this package.'
  ]};
}
export async function exportOutcomePackage(input:unknown):Promise<OutcomePackage>{
  const record=await parseOutcomeRecord(input),{preflight,outcome}=await evaluateParsedRecord(record);
  const manifest=await manifestFor(record,preflight,outcome);
  const payload:Omit<OutcomePackage,'digest'>={schemaVersion:'aftercheck.outcome-package.v1',evaluatorVersion:OUTCOME_EVALUATOR,record,preflight,outcome,manifest};
  return immutable({...payload,digest:await outcomeDigest(payload)});
}
/** Both hashes and the supplied reports are checked; a forged verdict is never displayed. */
export async function replayOutcomePackage(input:unknown):Promise<{record:OutcomeRecord;preflight:PreflightAssessment;outcome:AgentOutcomeReport}>{
  const p=requireRecord(typeof input==='string'?parseJson(input):detach(input),'outcome package');
  exactFields(p,['schemaVersion','evaluatorVersion','record','preflight','outcome','manifest','digest']);
  if(p.schemaVersion!=='aftercheck.outcome-package.v1'||p.evaluatorVersion!==OUTCOME_EVALUATOR)throw new TypeError('OUTCOME_UNSUPPORTED_PACKAGE_VERSION');
  const {digest,...payload}=p;if(hash32(digest)!==await outcomeDigest(payload))throw new TypeError('OUTCOME_PACKAGE_DIGEST_MISMATCH');
  const recomputed=await exportOutcomePackage(p.record);
  if(canonicalJson(p.manifest)!==canonicalJson(recomputed.manifest))throw new TypeError('OUTCOME_MANIFEST_MISMATCH');
  if(canonicalJson(p.preflight)!==canonicalJson(recomputed.preflight)||canonicalJson(p.outcome)!==canonicalJson(recomputed.outcome))throw new TypeError('OUTCOME_SUPPLIED_REPORT_MISMATCH');
  return immutable({record:recomputed.record,preflight:recomputed.preflight,outcome:recomputed.outcome});
}
export async function outcomePackageFiles(input:unknown):Promise<Record<string,string>>{
  const p=await exportOutcomePackage(input),r=p.record;
  const json=(value:unknown)=>canonicalJson(value)+'\n';
  return {
    'outcome-package.json':json(p),'manifest.json':json(p.manifest),'operation.json':json(r.operation),'intent.json':json(r.operation.intent),'policy.json':json(r.operation.policy),
    'quote.json':json(r.quote),'prepared-execution.json':json(r.prepared),'preflight-state.json':json(r.preflightState),'preflight.json':json(p.preflight),
    'registrations.json':json(r.registrations),'execution-evidence.json':json(r.executionEvidence),'outcome.json':json(p.outcome),'outcome.md':renderOutcomeMarkdown(p.outcome),
    'README.txt':[
      'Aftercheck Outcome Contract package v1','',
      'The self-contained outcome-package.json includes the entire operation and all retained inputs.',
      'The individual files are convenient extracts. The self-contained package is the authoritative replay input.',
      'Use Node.js 24+ and the matching evaluator source. Prepare dependencies before disconnecting networking.',
      'From the Aftercheck checkout: npm run outcome -- replay /path/to/outcome-package.json output/replay',
      'Windows PowerShell: npm.cmd run outcome -- replay C:\\path\\outcome-package.json output/replay',
      'Replay recomputes findings. It rejects supplied reports that differ, even if an attacker updates package hashes.',
      'Exit codes: 0 bound outcome PASS; 2 bound outcome VIOLATION; 3 UNKNOWN/incomplete; 1 invalid input.',
      'Use preflight.json for advisory decisions. No execution is authorized by this package.',
      'Local timestamps do not prove pre-execution chronology to an independent party.',
      'Evidence digests do not authenticate a provider or prove consensus. Finality is an observation with stated provenance.',
      'A LOCAL_EVM simulation quote is not a Trading API response or public-chain execution.',
      'Required reserves remain UNKNOWN when transaction-boundary state is unavailable.',''
    ].join('\n')
  };
}
