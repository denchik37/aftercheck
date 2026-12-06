export type Tool = 'get_capabilities' | 'get_mandate' | 'get_capacity' | 'propose_swap' |
  'assess_and_reserve' | 'get_operation_status' | 'get_evidence';
export type ReadTool = Exclude<Tool, 'propose_swap' | 'assess_and_reserve'>;
export type Json = null | boolean | number | string | Json[] | {[key: string]: Json};
export type RawUnits = string;
export type Hash = `0x${string}`;
export interface MutationArguments {
  idempotencyKey: string;
  expectedLaneRevision: number;
  expectedJournalHead: Hash;
}
export type ProposalArguments = MutationArguments & (
  {preparation: 'DEFAULT' | 'OWNER_FLOOR'} |
  {preparation: 'NATIVE_GATEWAY_V1'; externalPreparation: GatewayPreparation});
/** Producer provenance remains untrusted; the assigned server independently
 * checks the actual bytes and profile. Query capabilities before this variant. */
export interface GatewayPreparation {
  schemaVersion: 'aftercheck.gateway-preparation.v1'; captureId: string;
  source: {kind: 'HUMMINGBOT_GATEWAY_COMPONENT'; version: '2.18.0'; commit: string;
    component: 'UniversalRouterService.getQuote'; routerSdkVersion: '5.10.0'; routerSdkCommandVersion: '2.1.1'};
  operationId: string; policyDigest: Hash; intentDigest: Hash;
  environment: LocalEnvironment; capturedAt: number;
  quote: {block: {hash: Hash; number: string; timestamp: string};
    tokenIn: {address: string; decimals: 18}; tokenOut: {address: string; decimals: 18};
    amountInRaw: RawUnits; amountOutRaw: RawUnits; pool: string; fee: number; slippageBps: number; deadline: string};
  transaction: {chainId: 31337; from: string; to: string; value: RawUnits; data: string}; digest: Hash;
}
export interface LocalEnvironment {kind: 'LOCAL_EVM'; chainId: 31337; genesisHash: Hash; instanceId: string; [key: string]: Json}
export interface Capacity {
  balanceRaw: RawUnits; reserveFloorRaw: RawUnits; outstandingRaw: RawUnits;
  signedCapacityRaw: RawUnits; advisoryAvailableRaw: RawUnits; deficitRaw: RawUnits;
  [key: string]: Json;
}
export interface FinancialResult {
  decision: 'ACCEPTED' | 'DENIED' | 'UNAVAILABLE'; reasonCode: string;
  reservationId: string | null; requestedDebitRaw: RawUnits | null;
  capacityBefore: Capacity | null; capacityAfter: Capacity | null;
  [key: string]: Json;
}
export interface FinancialFeedback {
  preflightReasonCodes: string[];
  assessment: {preflight: {decision: 'ALLOW_ADVISORY' | 'DENY' | 'UNKNOWN' | 'UNSUPPORTED' | 'AWAITING_REQUIRED_INPUT'; [key: string]: Json}; [key: string]: Json};
  [key: string]: Json;
}
export interface ToolData {result?: FinancialResult; feedback?: FinancialFeedback; capacity?: Capacity; [key: string]: Json | undefined}
export interface CurrentResponse {
  schemaVersion: 'aftercheck.agent-tool-response.v1'; interfaceVersion: '1'; tool: Tool;
  status: 'CURRENT'; actorId: string; operationId: string; laneId: Hash;
  laneRevision: number; journalHead: Hash; environment: LocalEnvironment; evaluatedAt: number;
  executionAuthorized: false; data: ToolData; reasonCode?: string;
}
export interface HistoricalResponse extends Omit<CurrentResponse, 'status' | 'data'> {
  status: 'HISTORICAL_ONLY';
  data: {historicalResponse: Exclude<ToolResponse, HistoricalResponse>; current: {[key: string]: Json}; automaticRetryAllowed: false};
}
export interface UnavailableResponse extends Partial<Omit<CurrentResponse, 'status' | 'data' | 'tool'>> {
  schemaVersion: 'aftercheck.agent-tool-response.v1'; interfaceVersion: '1'; tool: Tool | null;
  status: 'UNAVAILABLE' | 'REJECTED'; reasonCode: string; causeCode?: string;
  executionAuthorized: false; data?: ToolData | null;
}
export type ToolResponse = CurrentResponse | HistoricalResponse | UnavailableResponse;
export interface ClientOptions {aftercheckRoot: string; configFile: string; nodeExecutable?: string; timeoutMs?: number}
export class ClientError extends Error {
  code: string; mutationMayHaveCommitted: boolean; automaticRetryAllowed: false; nextActions: string[];
  constructor(code: string, mutationMayHaveCommitted?: boolean);
}
export class Client {
  constructor(options: ClientOptions);
  call(tool: ReadTool, args?: Record<string, never>): Promise<ToolResponse>;
  call(tool: 'propose_swap', args: ProposalArguments): Promise<ToolResponse>;
  call(tool: 'assess_and_reserve', args: MutationArguments): Promise<ToolResponse>;
  get_capabilities(): Promise<ToolResponse>;
  get_mandate(): Promise<ToolResponse>;
  get_capacity(): Promise<ToolResponse>;
  get_operation_status(): Promise<ToolResponse>;
  get_evidence(): Promise<ToolResponse>;
  propose_swap(args: ProposalArguments): Promise<ToolResponse>;
  assess_and_reserve(args: MutationArguments): Promise<ToolResponse>;
}
/** Strict canonical uint256 string to bigint; rejects numbers, signs and decimals. */
export function rawUnits(value: unknown): bigint;
