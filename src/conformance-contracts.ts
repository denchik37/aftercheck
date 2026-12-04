/** Additive F2 contracts. F1 remains the only financial interpreter. */
import type {OutcomeRecord} from './outcome-package.ts';
import type {PreflightAssessment} from './outcome-contracts.ts';
import type {AgentOutcomeReport} from './outcome-engine.ts';
import type {QualifiedDeployment} from './outcome-reconcile.ts';
import type {TradingAttempt} from './outcome-trading-api.ts';
import type {decodeOutcomeRouter} from './outcome-router.ts';

export const CONFORMANCE_EVALUATOR = 'aftercheck-conformance/1.0.0';
export const F1_QUALIFICATION_SOURCE = 'd59a3534a26c7711f9750ccdf9f4084af2316f10';
export const LOCAL_CONFORMANCE_REVISION = 'local-uniswap-2.1.2-v1';
export const CONFORMANCE_API_ORIGIN = 'https://trade-api.gateway.uniswap.org/v1';
export const MAX_CONFORMANCE_BYTES = 8_000_000;
export type ObservationProvenance = 'RETAINED_TRADING_API' | 'FRESH_TRADING_API' | 'CONTROLLED_EVM' | 'SYNTHETIC_FIXTURE';
export type TransportStatus = 'OK' | 'AUTH_ERROR' | 'FORBIDDEN' | 'RATE_LIMITED' | 'TIMEOUT' | 'UNAVAILABLE' | 'INVALID_RESPONSE' | 'NOT_OBSERVED';
export type AcquisitionStatus = 'PREPARED_ACTION_OBSERVED' | 'QUOTE_OBSERVED' | 'NO_ROUTE' | 'PREPARATION_REQUIRED' | 'APPROVAL_REQUIRED' | 'SIMULATION_REJECTED' | 'BUILD_OR_SIMULATION_REJECTED' | 'INVALID_RESPONSE' | 'UNAVAILABLE';
export type SemanticStatus = 'COMPATIBLE' | 'INCOMPATIBLE' | 'UNSUPPORTED' | 'UNKNOWN';
export interface ConformanceBaseline {
  schemaVersion: 'aftercheck.conformance-baseline.v1'; evaluatorVersion: typeof CONFORMANCE_EVALUATOR;
  profileRevision: string; profileId: string; registryDigest: string; entryDigest: string;
  deployment: QualifiedDeployment;
  api: {origin: string | null; routerVersion: string; endpoints: string[]; modes: string[]; route: string};
  semantics: {decoder: string; command: string; payer: string; nativeValue: string; inputBound: string; outputProtection: string; metadata: string; receipt: string};
  qualification: {sourceSha: string; tests: string[]; evidence: string[]; limitations: string[]};
  digest: string;
}
export interface ApiContext {
  origin: typeof CONFORMANCE_API_ORIGIN; requestedRouterVersion: string;
  provenance: 'F1_VERSION_RECORD' | 'TRANSPORT_CAPTURE';
}
/** A safe projection, never an arbitrary provider error/detail body. */
export interface RemoteDiagnostic {
  attempt: number; endpoint: '/quote' | '/check_approval' | '/swap'; httpStatus: number;
  code: 'NoRouteFoundError' | 'UnsupportedChainError' | 'UnsupportedTokenError' | 'UpstreamTimeoutError' | 'QuoteAmountTooLowError' | 'UniswapXNotSupportedOnChainError' | 'ResourceNotFound';
}
export interface ObserveOptions {
  id: string; provenance: ObservationProvenance; evaluatedAt: number; maxAgeSeconds: number;
  sourceSha?: string | null; attempts?: readonly TradingAttempt[]; errors?: readonly string[];
  apiContext?: ApiContext | null; remoteDiagnostics?: readonly RemoteDiagnostic[];
  supersededBy?: string | null;
}
export interface ConformanceObservation {
  schemaVersion: 'aftercheck.conformance-observation.v1'; id: string; provenance: ObservationProvenance;
  sourceSha: string | null; sourceType: 'OUTCOME_PACKAGE' | 'OUTCOME_RECORD'; sourceDigest: string;
  /** Original F1 package or record; no rewritten policy or synthetic historical timeline. */
  input: unknown; evaluatedAt: number; maxAgeSeconds: number;
  attempts: TradingAttempt[]; errors: string[]; apiContext: ApiContext | null;
  remoteDiagnostics: RemoteDiagnostic[]; supersededBy: string | null; digest: string;
}
export interface ConformanceFinding {
  code: string; invariant: string; scope: 'TRANSPORT' | 'ACQUISITION' | 'SEMANTIC' | 'POLICY' | 'FRESHNESS' | 'COMPARISON' | 'OUTCOME';
  severity: 'INFO' | 'WARNING' | 'ERROR'; expected: string | null; actual: string | null;
  evidenceRefs: string[]; message: string; action: string;
  requalificationRequired: boolean; freshOperationVerificationRequired: boolean;
}
export interface ConformanceReport {
  schemaVersion: 'aftercheck.conformance-report.v1'; evaluatorVersion: typeof CONFORMANCE_EVALUATOR;
  baselineDigest: string; observationDigest: string; previousObservationDigest: string | null;
  baselineProfileRevision: string; observedProfileRevision: string | null;
  transport: {status: TransportStatus; attempts: number; basis: 'ATTEMPT_RECORDS' | 'RETAINED_RESPONSE' | 'NO_TRANSPORT'};
  acquisition: {status: AcquisitionStatus; mode: 'SEPARATE_SWAP' | 'QUOTE_EMBEDDED' | 'QUOTE_ONLY' | 'NOT_OBSERVED'; simulationRequested: boolean | null};
  semantic: {status: SemanticStatus; decoder: ReturnType<typeof decodeOutcomeRouter> | null; checks: PreflightAssessment['checks']};
  comparison: {status: 'UNCHANGED' | 'EXPECTED_VARIATION' | 'OBSERVED_CHANGE' | 'NOT_COMPARABLE'; basis: 'RELEASE_INVARIANTS' | 'PREVIOUS_OBSERVATION'; changedFields: string[]};
  freshness: {status: 'FRESH' | 'STALE' | 'UNKNOWN' | 'SUPERSEDED'; observedAt: number | null; evaluatedAt: number; maxAgeSeconds: number; ageSeconds: number | null; historical: boolean};
  evidenceScope: {chainId: number; environment: string; provenance: ObservationProvenance; sourceSha: string | null; sourceDigest: string; endpoints: string[]; coverage: 'COMPLETE_FOR_PROFILE' | 'PARTIAL' | 'CONFLICTED'; runtimeObservation: 'CAPTURED' | 'MISSING'; runtimeBlockHash: string | null; requestCount: number | null};
  f1: {preflight: PreflightAssessment; outcome: AgentOutcomeReport; outcomeAcquiredAt: number | null; interpretation: 'UNCHANGED_CAPTURED_CONTEXT'};
  findings: ConformanceFinding[]; limitations: string[]; executionAuthority: 'NONE'; currentOperationAdmission: 'NEVER_FROM_MONITOR'; digest: string;
}
export interface ConformancePackage {
  schemaVersion: 'aftercheck.conformance-package.v1'; evaluatorVersion: typeof CONFORMANCE_EVALUATOR;
  baseline: ConformanceBaseline; observation: ConformanceObservation; previousObservation: ConformanceObservation | null;
  report: ConformanceReport;
  manifest: {schemaVersion: 'aftercheck.conformance-manifest.v1'; hashAlgorithm: 'SHA256_DOMAIN_CANONICAL_JSON'; artifacts: Record<string,string>};
  digest: string;
}
export interface ObservedRecord {observation: ConformanceObservation; record: OutcomeRecord;}
