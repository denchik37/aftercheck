import {QUALIFIED_OUTCOME_DEPLOYMENTS} from './outcome-deployments.ts';
import {OUTCOME_PROFILE, OUTCOME_ROUTER_VERSION} from './outcome-router.ts';
import {outcomeDigest, immutable, detach} from './outcome-contracts.ts';
import {canonicalJson} from './json-codec.ts';
import {requireRecord} from './values.ts';
import {CONFORMANCE_EVALUATOR, CONFORMANCE_API_ORIGIN, F1_QUALIFICATION_SOURCE, LOCAL_CONFORMANCE_REVISION, type ConformanceBaseline} from './conformance-contracts.ts';

/** New F2 domains leave all existing F1 canonical identities unchanged. */
export const conformanceDigest = (domain: string, value: unknown): Promise<string> => outcomeDigest({domain:`aftercheck.conformance.${domain}.v1`,value});
export function conformanceProfileRevisions(): string[] {
  return QUALIFIED_OUTCOME_DEPLOYMENTS.map(d=>d.profileRevision??LOCAL_CONFORMANCE_REVISION);
}
export async function createConformanceBaseline(profileRevision: string): Promise<ConformanceBaseline> {
  const deployment=QUALIFIED_OUTCOME_DEPLOYMENTS.find(d=>(d.profileRevision??LOCAL_CONFORMANCE_REVISION)===profileRevision);
  if(!deployment)throw new TypeError('CONFORMANCE_UNREVIEWED_PROFILE');
  const isPublic=deployment.environment==='PUBLIC_TESTNET';
  const payload:Omit<ConformanceBaseline,'digest'>={
    schemaVersion:'aftercheck.conformance-baseline.v1',evaluatorVersion:CONFORMANCE_EVALUATOR,
    profileRevision,profileId:OUTCOME_PROFILE,registryDigest:await conformanceDigest('registry',QUALIFIED_OUTCOME_DEPLOYMENTS),entryDigest:await outcomeDigest(deployment),deployment,
    api:{origin:isPublic?CONFORMANCE_API_ORIGIN:null,routerVersion:OUTCOME_ROUTER_VERSION,endpoints:isPublic?['/quote','/check_approval','/swap']:[],modes:isPublic?['QUOTE_ONLY','QUOTE_EMBEDDED','SEPARATE_SWAP_SIMULATED','SEPARATE_SWAP_UNSIGNED_INSPECTION']:['LOCAL_QUOTERV2'],route:'CLASSIC/V3/SINGLE_HOP/EXACT_INPUT'},
    semantics:{decoder:'src/outcome-router.ts#decodeOutcomeRouter',command:'0x00 only; six fields including minHopPriceX36; canonical ABI; one input; no allow-revert',payer:'original EOA sender via Permit2; payerIsUser=true',nativeValue:'0',inputBound:'Complete shared F1 decode: exact positive amountInRaw; no auxiliary debits',outputProtection:'Shared F1 effectiveOutputProtection; overall minimum and checked per-hop price floor remain distinct from owner minimum',metadata:isPublic?'Only exact observed 22-byte 756e69780000 + quote-ID trailer; bind complete bytes; not an upstream permanence guarantee':'No API metadata trailer admitted',receipt:'Shared F1 reconcileExecution, qualified runtime/token scope; receipt quantities are not transaction-boundary account state'},
    qualification:{sourceSha:F1_QUALIFICATION_SOURCE,tests:['test/outcome-router.test.mjs','test/outcome-live-integration.test.mjs','test/outcome-public-boundary.test.mjs','test/outcome-output-protection.test.mjs'],evidence:isPublic?['docs/agentic/LIVE_QUALIFICATION.md',...(deployment.fee===100?['docs/agentic/POOL100_INTEGRATION.md']:[])]:['examples/outcomes/qualification.json'],limitations:[
      'Derived from the release F1 registry. An imported baseline cannot admit a new deployment, token implementation, command or profile.',
      'Qualification source is a historical pinned F1 release candidate, not a fresh runtime or liquidity observation.',
      'Source and provider observations do not constitute a consensus proof or a security audit.',
      'USDC proxy/implementation/library and mutable eligibility must be observed for each public operation; retained pins alone do not prove current continuity.',
      'A compatible monitor observation never authorizes or replaces the fresh F1 checks for another operation.'
    ]}
  };
  return immutable({...payload,digest:await conformanceDigest('baseline',payload)});
}
export async function parseConformanceBaseline(input: unknown): Promise<ConformanceBaseline> {
  const supplied=requireRecord(detach(input),'conformance baseline');
  if(typeof supplied.profileRevision!=='string')throw new TypeError('CONFORMANCE_UNREVIEWED_PROFILE');
  const reviewed=await createConformanceBaseline(supplied.profileRevision);
  if(canonicalJson(supplied)!==canonicalJson(reviewed))throw new TypeError('CONFORMANCE_BASELINE_NOT_RELEASE_REVIEWED');
  return reviewed;
}
