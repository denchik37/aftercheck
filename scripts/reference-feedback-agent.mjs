#!/usr/bin/env node
// An actual deterministic feedback consumer. Every response is a waiting state;
// acquiring a quote, revising a proposal and executing remain separate actions.
import {readJsonFile} from '../src/io.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {parseOutcomeRecord,replayOutcomePackage} from '../src/outcome-package.ts';
import {operationFeedback} from '../src/outcome-feedback.ts';
import {writeFeedbackDirectory} from '../src/output.ts';

try{
  const args=process.argv.slice(2);
  if(args.length!==2)throw new Error('REFERENCE_FEEDBACK_INVALID_ARGUMENTS');
  const input=await readJsonFile(args[0]);
  const record=input?.schemaVersion==='aftercheck.outcome-package.v1'?(await replayOutcomePackage(input)).record:await parseOutcomeRecord(input);
  const feedback=await operationFeedback(record);
  const codes=new Set(feedback.preflightReasonCodes);
  let state,reason;
  if(record.registrations.length||record.executionEvidence){
    state='WAIT_FOR_EXISTING_ATTEMPT_RECONCILIATION';reason='An existing attempt or observation must retain its association; no automatic refresh or retry is proposed.';
  }else if(codes.has('PROTECTION_GAP')){
    state='WAIT_FOR_PROTECTED_PROPOSAL';reason='The effective encoded output floor is below the immutable owner minimum. A separate proposal must preserve the owner requirement.';
  }else if(codes.has('QUOTE_BELOW_OWNER')||codes.has('QUOTE_STALE')||codes.has('OPERATION_EXPIRED')){
    state='WAIT_FOR_FRESH_PROPOSAL';reason='The retained quote cannot support this proposal. Fresh acquisition or a separately authorized revision is required.';
  }else if(codes.has('APPROVAL_PREREQUISITE')){
    state='WAIT_FOR_EXTERNAL_APPROVAL';reason='A required approval is an external prerequisite and needs separate owner authorization.';
  }else if(codes.has('UNSUPPORTED_SEMANTICS')||codes.has('PROFILE_UNQUALIFIED')||codes.has('UNSUPPORTED_PROTECTION')){
    state='WAIT_FOR_SUPPORTED_ACTION';reason='The proposed action is outside established supported semantics.';
  }else if(feedback.assessment.preflight.decision!=='ALLOW_ADVISORY'){
    state='WAIT_FOR_REQUIRED_EVIDENCE';reason='The complete preflight has not established a favorable result; retained findings must be resolved.';
  }else{
    state='WAIT_FOR_CURRENT_ASSESSMENT';reason='This feedback uses captured time. A current supported action and assessment are prerequisites for any future coordinator or external handoff.';
  }
  const response={schemaVersion:'aftercheck.reference-feedback-response.v1',agent:'deterministic-feedback-example',
    operationId:record.operation.intent.operationId,intentDigest:record.operation.intentDigest,policyDigest:record.operation.policyDigest,
    quoteDigest:record.quote?.digest??null,preparedDigest:record.prepared?.digest??null,feedbackDigest:feedback.digest,
    action:'WAIT',state,reason,consumedReasonCodes:feedback.preflightReasonCodes,
    ownerPolicyChanged:false,preparedActionChanged:false,acquisitionRequests:0,publicRpcRequests:0,executionAuthority:'NONE'};
  const json=value=>canonicalJson(value)+'\n';
  await writeFeedbackDirectory(args[1],{'outcome-record.json':json(record),'operation-feedback.json':json(feedback),'reference-response.json':json(response),
    'README.txt':'Deterministic reference consumer of recomputed structured feedback.\nThe saved record and owner policy are unchanged.\nThis example chooses WAIT and makes no network request, reservation, approval, signature or submission.\nAn existing attempt is never cleared for a refresh.\n'});
  console.log(`${response.action}: ${response.state}; executionAuthority=NONE`);
}catch(error){
  const raw=error instanceof Error?error.message:'';
  console.error(`Reference feedback stopped: ${/^[A-Z][A-Z0-9_]{0,80}$/.test(raw)?raw:'REFERENCE_FEEDBACK_INVALID_INPUT'}`);
  process.exitCode=1;
}
