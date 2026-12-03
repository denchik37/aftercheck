/** Operation selection for the reviewed, single-use read-only Actions runner.
 * Owner plans reuse the strict public-testnet generator. Neither plan type
 * authenticates consent or authorizes external execution. */
import {createIntent} from '../src/outcome-contracts.ts';
import {createTestnetOperation, TESTNET_OPERATION_CANDIDATE} from '../src/outcome-testnet.ts';
import {SEPOLIA_CANDIDATE} from '../src/outcome-deployments.ts';

/** This runner's committed inputs and Actions artifacts are public-repository
 * material. A privacy label is not an encryption or private delivery mechanism. */
export function assertPublicQualificationDisclosure(plan) {
  if(plan.schemaVersion==='aftercheck.live-owner-plan.v1'&&plan.disclosure!=='PUBLIC_APPROVED')
    throw new Error('OWNER_QUALIFICATION_PUBLIC_DISCLOSURE_REQUIRED');
}

export async function qualificationOperation(plan, startedAt) {
  assertPublicQualificationDisclosure(plan);
  if (plan.schemaVersion === 'aftercheck.live-owner-plan.v1') {
    if (plan.preparationMode !== 'SIMULATED' || plan.rpcScope !== 'PREFLIGHT_V2') throw new Error('OWNER_QUALIFICATION_REQUIRES_SIMULATED_PREFLIGHT');
    const prepared = await createTestnetOperation(plan.ownerParameters, startedAt);
    return {operation: prepared.operation, feasibilityOnly: false, fallbackPool: TESTNET_OPERATION_CANDIDATE.pool, fallbackFee: TESTNET_OPERATION_CANDIDATE.fee};
  }
  if (plan.schemaVersion !== 'aftercheck.live-qualification-plan.v1') throw new Error('QUALIFICATION_PLAN_SCHEMA');
  const policy={schemaVersion:'aftercheck.outcome-policy.v1',policyId:'sepolia-feasibility-'+plan.phase,revision:1,provenance:'RECORDED_PROSPECTIVELY_LOCAL',chainId:11155111,account:plan.account,recipient:plan.account,tokenIn:plan.tokenIn,tokenOut:plan.tokenOut,maxInputRaw:plan.amountInRaw,minOutputRaw:plan.illustrativeMinOutputRaw,profileId:'uniswap-universal-router-2.1.2-v3-single-exact-in',router:SEPOLIA_CANDIDATE.router,quoteMaxAgeSeconds:60,createdAt:startedAt,expiresAt:startedAt+1800,approvalRequirement:'EXISTING_PERMIT2_ALLOWANCE'};
  const proposal={schemaVersion:'aftercheck.agent-intent.v1',operationId:'sepolia-feasibility-'+plan.phase,revision:1,agentId:'aftercheck-qualification',decisionOrigin:'human_mediated',chainId:11155111,account:plan.account,recipient:plan.account,tokenIn:plan.tokenIn,tokenOut:plan.tokenOut,amountInRaw:plan.amountInRaw,createdAt:startedAt,expiresAt:startedAt+1800,purpose:'Read-only feasibility with a public documentation address; illustrative policy, no owner wallet or authority to execute.'};
  return {operation: await createIntent(policy,proposal), feasibilityOnly: true, fallbackPool: plan.fallbackPool, fallbackFee: plan.fallbackFee};
}
