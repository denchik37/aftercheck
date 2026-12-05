/** Owner-supplied testnet instructions only. No acquisition, wallet or signing. */
import {address, positiveAmount, rawAmount, requireRecord} from './values.ts';
import {createIntent, detach, exactFields, identifier, immutable, timestamp, type Operation, type OutcomePolicy} from './outcome-contracts.ts';
import {parseOutcomeRecord, type OutcomeRecord} from './outcome-package.ts';
import {OUTCOME_PROFILE, OUTCOME_MAX_INPUT, SEPOLIA_OUTCOME_ROUTER} from './outcome-router.ts';

export const TESTNET_OPERATION_CANDIDATE = Object.freeze({
  schemaVersion: 'aftercheck.testnet-candidate.v1', chainId: 11155111,
  router: SEPOLIA_OUTCOME_ROUTER, routerVersion: '2.1.2', profileId: OUTCOME_PROFILE,
  tokenIn: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
  tokenOut: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14',
  pool: '0x3289680dd4d6c10bb19b899729cda5eef58aeff1', fee: 500,
  status: 'OBSERVED_ROUTE_CANDIDATE_REQUIRES_CURRENT_PER_ACTION_QUALIFICATION'
});

export interface TestnetOperationParameters {
  schemaVersion: 'aftercheck.testnet-parameters.v1';
  operationId: string; policyId: string; agentId: string;
  account: string; recipient: string;
  amountInRaw: string; maxInputRaw: string; minOutputRaw: string;
  quoteMaxAgeSeconds: number; validForSeconds: number;
  purpose?: string; reserveFloorRaw?: string; maxGasCostWei?: string;
  approvalRequirement?: 'EXISTING_PERMIT2_ALLOWANCE';
}
export interface TestnetOperationPreparation {
  parameters: TestnetOperationParameters;
  operation: Operation;
  policy: OutcomePolicy;
  proposal: Omit<Operation['intent'], 'policyId' | 'policyDigest'>;
  record: OutcomeRecord;
  candidate: typeof TESTNET_OPERATION_CANDIDATE;
}

export async function createTestnetOperation(input: unknown, createdAtInput: number): Promise<TestnetOperationPreparation> {
  const p = requireRecord(detach(input), 'testnet owner parameters');
  exactFields(p, ['schemaVersion', 'operationId', 'policyId', 'agentId', 'account', 'recipient', 'amountInRaw', 'maxInputRaw', 'minOutputRaw', 'quoteMaxAgeSeconds', 'validForSeconds'],
    ['purpose', 'reserveFloorRaw', 'maxGasCostWei', 'approvalRequirement']);
  if (p.schemaVersion !== 'aftercheck.testnet-parameters.v1') throw new TypeError('OUTCOME_TESTNET_PARAMETERS_SCHEMA');
  const amountInRaw = positiveAmount(p.amountInRaw).toString();
  if (BigInt(amountInRaw) > OUTCOME_MAX_INPUT) throw new RangeError('OUTCOME_TESTNET_INPUT_EXCEEDS_PROFILE');
  const validity = timestamp(p.validForSeconds), freshness = timestamp(p.quoteMaxAgeSeconds);
  if (validity < 1 || validity > 3600 || freshness < 1 || freshness > 3600) throw new TypeError('OUTCOME_TESTNET_VALIDITY_RANGE');
  const createdAt = timestamp(createdAtInput), expiresAt = timestamp(createdAt + validity), candidate = TESTNET_OPERATION_CANDIDATE;
  const parameters = {...p, operationId: identifier(p.operationId), policyId: identifier(p.policyId), agentId: identifier(p.agentId),
    account: address(p.account), recipient: address(p.recipient), amountInRaw,
    maxInputRaw: positiveAmount(p.maxInputRaw).toString(), minOutputRaw: rawAmount(p.minOutputRaw).toString(),
    quoteMaxAgeSeconds: freshness, validForSeconds: validity} as unknown as TestnetOperationParameters;
  const policy = {schemaVersion: 'aftercheck.outcome-policy.v1', policyId: parameters.policyId, revision: 1,
    provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId: candidate.chainId, account: parameters.account, recipient: parameters.recipient,
    tokenIn: candidate.tokenIn, tokenOut: candidate.tokenOut, maxInputRaw: parameters.maxInputRaw, minOutputRaw: parameters.minOutputRaw,
    profileId: OUTCOME_PROFILE, router: candidate.router, quoteMaxAgeSeconds: freshness, createdAt, expiresAt,
    ...(p.reserveFloorRaw === undefined ? {} : {reserveFloorRaw: p.reserveFloorRaw}),
    ...(p.maxGasCostWei === undefined ? {} : {maxGasCostWei: p.maxGasCostWei}),
    ...(p.approvalRequirement === undefined ? {} : {approvalRequirement: p.approvalRequirement})};
  const proposal = {schemaVersion: 'aftercheck.agent-intent.v1', operationId: parameters.operationId, revision: 1,
    agentId: parameters.agentId, decisionOrigin: 'human_mediated', chainId: candidate.chainId,
    account: parameters.account, recipient: parameters.recipient, tokenIn: candidate.tokenIn, tokenOut: candidate.tokenOut,
    amountInRaw, createdAt, expiresAt, ...(p.purpose === undefined ? {} : {purpose: p.purpose})};
  const operation = await createIntent(policy, proposal);
  const {policyId, policyDigest, ...validatedProposal} = operation.intent;
  const record = await parseOutcomeRecord({operation, quote: null, prepared: null, preflightState: null, evaluatedAt: createdAt, registrations: [], executionEvidence: null});
  return immutable({parameters, operation, policy: operation.policy, proposal: validatedProposal, record, candidate});
}
