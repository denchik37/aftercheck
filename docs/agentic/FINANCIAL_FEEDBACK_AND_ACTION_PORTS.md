# Financial feedback and normalized action ports

This guide describes the additive interfaces implemented in
[`outcome-feedback.ts`](../../src/outcome-feedback.ts) and
[`outcome-action-ports.ts`](../../src/outcome-action-ports.ts). They recompute the
shared financial evaluator, interpret the complete supported prepared action and
expose structured findings for operators and cooperating clients. They do not
implement a shared-capital coordinator or acquire execution authority.

The existing Outcome Package v1, historical reports and retrospective inspector
keep their interfaces. Feedback and normalized-action exports are separate files;
they do not add fields to a v1 preflight or outcome report. The previously documented
[phase 02 parser compatibility exception](LIVE_QUALIFICATION.md) still applies.
Current source-bound validation and release status belong in
[ACCEPTANCE.md](ACCEPTANCE.md) and [READINESS.md](READINESS.md).

## Policy layers

The integration separates these responsibilities:

| Layer | Responsibility | Boundary |
|---|---|---|
| Shared treasury mandate | Operator-defined account/asset/environment lane, shared reserve and permitted strategy constraints | A future mandate/coordinator feature; these ports do not activate a mandate or establish available capital |
| Strategy settings | Triggers, sizing proposals and allocation rules used by a participating client | A strategy cannot widen owner constraints or treat its label as wallet-owner authentication |
| Operation outcome policy | Frozen exact account, assets, recipient, input cap, output minimum, profile, expiry and required evidence conditions | The implemented F1 policy is assessed together with the particular intent, quote, prepared action and observations |

A later approved mandate may deterministically project constraints into a new
operation policy. Such projection must preserve the owner's limits and its own
source/revision association. It cannot weaken a minimum or cap to obtain a favorable
assessment, rewrite an assessed operation, or retroactively authenticate consent.
Changing mandate terms or resizing an operation requires the applicable new policy
and intent revision, fresh acquisition and assessment. Repreparing the same size
must preserve its frozen owner minimum. No mandate field or editor is implicitly
added to the strict existing v1 schemas by this guide.

F3's reserve over a shared balance snapshot and outstanding commitments remains
different from an F1 requirement for a transaction-boundary post-swap reserve.
Missing F1 reserve evidence stays UNKNOWN even if a future coordinator admits a
reservation. See [the operation schemas](SCHEMAS.md) and
[lineage/settlement interfaces](LINEAGE.md).

## SDK entry points

Both functions are exported by [`outcome-agent.ts`](../../src/outcome-agent.ts).
The browser can import the lighter feedback module directly; the separate action
ports import the journal and environment-reference machinery.

```typescript
import {
  operationFeedback, normalizedOutcomeAction, replayOutcomePackage
} from './src/outcome-agent.ts';

// For a package, first validate and replay it; these two functions take records.
const {record} = await replayOutcomePackage(packageInput);

const captured = await operationFeedback(record);
const assessed = await operationFeedback(record, {
  evaluatedAt: evaluationTime, // explicit Unix seconds; no hidden Date.now()
  activeRecord               // optional, validated active record of this operation
});

const ports = await normalizedOutcomeAction(record, {
  environment,              // optional when the supplied journal already provides it
  evaluatedAt: evaluationTime,
  journal
});
```

The exact option types are:

```typescript
interface OperationFeedbackOptions {
  evaluatedAt?: number;
  activeRecord?: unknown;
}
interface OutcomeActionPortOptions {
  environment?: unknown;
  evaluatedAt?: number;
  journal?: unknown;
}
```

Inputs are snapshotted before asynchronous validation. Each record, environment
and journal is validated through the existing strict parsers. Returned objects
are deeply immutable. These are network-free computations over supplied inputs;
an explicit evaluation time does not fetch newer observations or prove the caller's
clock is honest. Invalid input throws instead of becoming a favorable report.

### `OperationFeedback`

The result has `schemaVersion: aftercheck.operation-feedback.v1` and these fields:

| Field | Meaning |
|---|---|
| `references` | Operation/intent revision; policy ID/revision/digest; intent, quote, preparation, state and evidence digests; captured assessment and outcome references |
| `reports` | The unchanged shared `preflight` and `outcome`, recomputed at the record's captured evaluation time |
| `assessment` | The preflight at the requested evaluation time, its reference, time basis, freshness, expiry bounds and active-revision status |
| `preparedAction` | `ESTABLISHED`, `UNAVAILABLE` or `UNSUPPORTED`, a reason code and the shared decoded action when established |
| `comparison` | The four financial values, signed differences, clamped deficits and reviewed protection interpretation described below |
| `checks` | Structured per-check findings with stable codes, source stage and evidence references |
| `preflightReasonCodes` | Deduplicated non-PASS preflight, lifecycle and effective-protection codes |
| `outcomeReasonCodes` | Deduplicated non-PASS outcome and bound-observed-output codes |
| `executionAuthority` | Always `NONE` |
| `digest` | Domain-separated canonical content digest of this additive projection |

The feedback assessment reference commits to both the recomputed preflight and
the exact preflight-state digest. Two state captures that lead to the same decision
still have different assessment identities when their retained observations differ.
Environment-scoped references are added by the separate action ports.

## Four financial values and exact differences

`FinancialComparison` uses `schemaVersion: aftercheck.financial-comparison.v1`.
Every quantity has this structure:

```typescript
interface FeedbackAmount {
  status: 'ESTABLISHED' | 'UNAVAILABLE' | 'UNSUPPORTED' | 'NOT_COMPARABLE';
  amountRaw: string | null;
  token: string;
  reasonCode: FeedbackReasonCode;
  evidenceRef: string | null;
}
```

`amountRaw` is an exact integer string. Only the explicitly named `ownerMinus*`
fields can be negative. Unavailable, unsupported or incomparable quantities remain
`null`; they never become a fabricated zero. Token addresses identify the unit.
Human decimal display requires separately qualified precision and retains the raw
value. The projection supplies no price conversion or USD valuation.

| Comparison field | Established meaning |
|---|---|
| `quotedOutput` | Retained output estimate after coherent quote identities, source and qualified pool/fee checks |
| `ownerMinimum` | The frozen owner's required output in its exact token units |
| `effectiveEncodedMinimum` | Enforceable lower bound for successful execution under the complete registered prepared-call semantics, including admitted hop protection |
| `observedOutput` | Supported, coherent receipt-scoped output of an execution that MATCHES the prepared action and required token/recipient |
| `actualTransactionOutput` | Separately labeled coherent effects of the actual transaction; can exist when prepared binding is MISMATCH |
| `ownerMinusEncoded` | Exact signed `ownerMinimum - effectiveEncodedMinimum` |
| `ownerMinusObserved` | Exact signed `ownerMinimum - observedOutput` |
| `protectionGap` | `max(ownerMinusEncoded, 0)` when both quantities are established |
| `observedShortfall` | `max(ownerMinusObserved, 0)` when matched observed output is established |

A positive protection gap is insufficient encoded protection. It is not a realized
loss. A negative signed difference means the compared value exceeds the owner
minimum; its corresponding gap/shortfall is zero. For example, the unchanged
[accepted local record](../../examples/outcomes/accepted/outcome-record.json) has
owner minimum `990000000000000000` and observed output `996999005991991025`:
`ownerMinusObserved = -6999005991991025`, while `observedShortfall = 0`.

`favorableQuoteProtectionGap` is `true` only when established comparable quantities
show quote >= owner minimum and effective encoded minimum < owner minimum, with
retained quote/preparation correspondence. It is `false` when those known comparisons
do not establish that conjunction, and `null` when the required comparison or
correspondence is unavailable. A quote from another pool or an unsupported action
cannot supply the favorable-quote claim. Other policy violations remain visible
even when this particular comparison is established.

### Effective protection is more than one ABI field

The shared [`effectiveOutcomeOutputProtection`](../../src/outcome-router.ts)
helper returns `version: aftercheck.ur-output-protection.v1`. For the admitted
one-hop action, its exact bigint calculation is:

```text
hopMinimum = ceil(minHopPriceX36 × originalEncodedInput / 10^36)
effectiveMinimum = max(amountOutMinimum, hopMinimum)
```

An empty hop array has no hop lower bound. An explicitly present zero floor is
different: the router still performs checked `output × 10^36` arithmetic. With a
nonempty array, the output cannot exceed `floor((2^256 - 1) / 10^36)`. The router's
signed output-delta handling also bounds successful output. An impossible minimum
returns `UNSUPPORTED` with `effectiveMinimumRaw: null`.

The helper retains `amountOutMinimumRaw`, `minHopPriceX36`, `hopMinimumRaw`,
`effectiveMinimumRaw`, `maximumOutputRaw` and `reasonCode`. An unsupported
`hopMinimumRaw` is a mathematical diagnostic that may exceed uint256; it is not an
achievable EVM quantity. A null `maximumOutputRaw` means the hop-multiplication
check is absent, not unlimited pool output. These bounds do not establish liquidity.

An established encoded floor is conditional on the registered source semantics.
It does not prove that current deployed code, allowances or state are acceptable.
Those remain separate preflight findings. The comparison's declared scope is
`REGISTERED_CALL_SEMANTICS_AND_COHERENT_RETAINED_EFFECTS`.

The original v1 preflight intentionally retains its ABI-minimum comparison. If a
hop floor supplies stronger effective protection while the ABI field remains below
the owner minimum, feedback reports `ENCODED_FIELD_BELOW_OWNER`; it does not
silently replace the original DENY with ALLOW. Impossible arithmetic, unsupported
commands and partial decoding never produce a favorable effective-floor claim.

### Binding and observation provenance

`observedOutput` requires successful, supported, non-conflicted effects and exact
prepared binding. With MISMATCH, the intended operation's observed output and
shortfall stay null even if the actual transaction has independently interpretable
effects. `actualTransactionOutput` preserves that separate quantity with its actual
token and evidence reference. A partial report caused by an independent missing
reserve condition may still expose established output; the overall verdict remains
UNKNOWN when the required reserve is unproved.

Conflicting shared execution evidence suppresses both intended and standalone
actual output. Missing receipts, unsupported token behavior and pending/reverted
execution do not establish a completed output. Hashes establish content consistency;
local timestamps, supplied agent labels and recorded provenance do not authenticate
owner consent or independently witness pre-execution chronology.

## Time basis, freshness and supersession

`FeedbackAssessment` contains the following context:

| Field | Interpretation |
|---|---|
| `timeBasis` | `CAPTURED` by default; `EXPLICIT` when the caller supplied `evaluatedAt` |
| `recordedEvaluatedAt`, `evaluatedAt` | Original record time and selected evaluation time, separately retained |
| `preflight`, `assessmentRef` | Recomputed preflight and exact observation-bearing reference at the selected time |
| `revisionStatus` | `NOT_CHECKED` without an active record; otherwise `ACTIVE` or `SUPERSEDED` after validated artifact comparison |
| `freshness` | `CURRENT_AT_EVALUATION`, `STALE`, `EXPIRED`, `CONFLICTED` or `UNAVAILABLE` |
| `operationExpiresAt` | Earlier of frozen policy and intent expirations |
| `quoteFreshUntil`, `stateFreshUntil` | Inclusive raw Unix-second bounds, or null; state freshness considers both captured block time and acquisition time |
| `encodedDeadline` | Exact supported decoded deadline, or null |
| `validThrough` | Earliest complete bound above, or null; an upper time bound does not establish a favorable assessment |

Explicit-time evaluation may deny today's use while `reports.preflight` still
reproduces a historical ALLOW and `reports.outcome` still reproduces an observed
PASS. Nothing is refreshed on the network. Directly known stale/future times remain
visible even when the evaluator returns early for unsupported quote semantics.

An active record must belong to the same logical operation. A changed policy,
intent, quote, preparation, state, registration history, execution observation or
evaluation context marks a differing requested record `SUPERSEDED` relative to the
supplied active record. The caller or validated journal supplies that active
designation; it is not an independent chronology witness. Historical findings
remain intact while their reuse as current cooperative eligibility is blocked.

## Structured checks and reason-code reference

Each `FeedbackCheck` contains `phase`, `checkId`, `result`, `reasonCode`, `message`,
`required`, `observed` and `evidenceRefs`. `result` remains `PASS`, `VIOLATION` or
`UNKNOWN`. Required/observed strings can identify addresses, times or other check
values as well as financial raw integers; use the check's scope rather than assuming
every string is a token amount.

`PREFLIGHT` checks use the selected assessment time. `OUTCOME` checks retain the
observed transaction's report. `COMPARISON` contains effective protection and bound
observed-output findings. `LIFECYCLE` exposes supersession. Consumers should use
stable codes and stages for decisions, with `message` as explanation. An unrelated
unknown finding does not erase a known denial; the shared evaluator retains its
aggregation rules.

These are all current `FeedbackReasonCode` values:

| Code | Meaning |
|---|---|
| `CHECK_PASSED` | The shared evaluator established this individual check |
| `AMOUNT_ESTABLISHED` | The scoped amount or prepared interpretation is established |
| `OWNER_REQUIREMENT` | Value comes from the immutable owner policy |
| `SIGNED_OWNER_DIFFERENCE` | Exact signed owner-minus-compared-value difference |
| `PROTECTION_GAP` | Effective encoded floor is below the owner minimum |
| `NO_PROTECTION_GAP` | Established effective floor meets or exceeds the owner minimum |
| `ENCODED_FIELD_BELOW_OWNER` | Legacy ABI-minimum check denies despite stronger established effective protection |
| `QUOTE_BELOW_OWNER` | Retained quote estimate is below the owner minimum |
| `QUOTE_BELOW_ENCODED_FLOOR` | Quote cannot meet an encoded minimum or hop-price requirement |
| `OBSERVED_OUTPUT_SHORTFALL` | Established output is below the owner minimum; inspect phase and binding scope |
| `NO_OBSERVED_SHORTFALL` | Established matched output meets or exceeds the owner minimum |
| `QUOTE_STALE` | Retained quote exceeds the permitted age at evaluation |
| `STATE_STALE` | Required preflight state exceeds the permitted age |
| `EXECUTION_QUOTE_STALE` | Quote age at observed execution violates the frozen freshness requirement |
| `ASSESSMENT_SUPERSEDED` | A different validated active record exists for this operation |
| `OPERATION_EXPIRED` | Evaluation is outside the frozen operation validity window |
| `PREPARED_DEADLINE_VIOLATION` | Encoded deadline fails the unexpired/owner-expiry requirement |
| `UNSUPPORTED_SEMANTICS` | Required quote, action, source or execution interpretation is unsupported |
| `UNSUPPORTED_PROTECTION` | Effective protection arithmetic or its required interpretation is unsupported |
| `PROFILE_UNQUALIFIED` | The required deployment/profile is not selected from the reviewed registry |
| `MISSING_QUOTE` | Original quote is unavailable |
| `MISSING_PREPARATION` | Exact prepared action is unavailable |
| `MISSING_EXECUTION_EVIDENCE` | No retained execution observation establishes output |
| `MISSING_REQUIRED_EVIDENCE` | A required finding lacks adequate evidence; missing quote provenance is not labeled stale |
| `APPROVAL_PREREQUISITE` | Token/Permit2 allowance or an external permit prerequisite remains unresolved |
| `APPROVAL_PROVENANCE_UNAVAILABLE` | Stronger required transaction-boundary allowance provenance is unestablished |
| `SIMULATION_REQUIRED` | The retained API action was constructed with simulation disabled |
| `PREPARATION_SOURCE_UNAVAILABLE` | Required retained API preparation correspondence is missing |
| `POLICY_VIOLATION` | Another definite individual policy/preflight requirement failed; inspect `checkId` and raw values |
| `EVIDENCE_CONFLICT` | Identity, chronology, encoding, metadata or observation integrity conflicts |
| `IDENTITY_NOT_COMPARABLE` | Quantities cannot be compared as the same required account/asset/recipient/route/action |
| `EXECUTION_BINDING_MISMATCH` | Actual transaction differs from the frozen prepared action |
| `EXECUTION_BINDING_UNAVAILABLE` | Coherent actual effects cannot be bound as the intended operation's output |
| `EXECUTION_NOT_SUCCEEDED` | Successful execution needed for a completed output is unestablished |

The protection helper additionally reports `OUTPUT_MINIMUM_EXCEEDS_SIGNED_DELTA`
or `HOP_PROTECTION_ARITHMETIC_INFEASIBLE`; a supported helper result has a null
reason. These diagnostics accompany, rather than replace, the feedback codes.

## Normalized action and journal-facing facts

`normalizedOutcomeAction` returns `schemaVersion: aftercheck.outcome-action-ports.v1`.
It reuses the established [operation references and maximum-debit derivation](LINEAGE.md).
Without an explicit environment or a valid journal providing one, `environment`,
`references` and `action` are null and normalization is `UNAVAILABLE`. It never invents
a local instance or public genesis observation to make a browser import usable.

When `status` is `ESTABLISHED`, `NormalizedExactInputAction` supplies:

| Group | Fields |
|---|---|
| Environment and operation | `environmentId`, `chainId`, `operationId`, `intentRevision`, `intentDigest`, `policyRef` |
| Paying account and assets | `account`, `accountKey`, `recipient`, `tokenIn`, `inputAssetKey`, `tokenOut`, `outputAssetKey` |
| Financial action | `amountInRaw`, `effectiveEncodedMinimumRaw`, `maxExecutableDebitRaw`, `deadline` |
| Immutable interpretation | `router`, `profileRef`, `quoteRef`, `preparedRef` |

The maximum debit comes from the complete qualified prepared action, not the owner
cap or the agent's requested amount. It is conditional on the registered runtime
semantics and does not establish gas cost, current allowance, available balance or
spending authority. Profile references retain the registry-entry digest and selected
version; old v1/null-state public records do not silently select public v2.

The enclosing port object also contains `feedback`, `references`, `assessmentRef`,
`lifecycle`, `settlement`, `admission`, `reasonCodes` and its own `digest`. Its new
assessment reference binds environment, profile, exact feedback/assessment and
journal context without replacing the historical lineage assessment reference.
Supplying conflicting explicit and journal environments is an error.

`lifecycle` exposes source (`JOURNAL` or `RECORD_ONLY`), journal head/state,
`activeReferences`, attempt identity, candidate hashes, recorded handoff,
submission-uncertainty flag, replacement ambiguity, observation invalidation and
exposure. A false recorded uncertainty flag is not proof of terminal execution.
Without appropriate local history, handoff/exposure remains `NOT_ESTABLISHED`.
An existing record attached as `RECORD_IMPORTED` does not fabricate earlier intent
or handoff chronology. Requested historical references and the journal's active
references remain separate when the record is superseded.

`settlement` is null without a journal; otherwise it contains the existing active
journal settlement facts. These can retain a historical PASS in `feedback.reports`
while current observation invalidation changes settlement coverage/verdict to
conflicted/UNKNOWN and removes usable debit facts. A matched financial violation
can still expose actual input consumption. Replacement ambiguity remains unresolved.

### Eligibility is not a reservation

`admission.status` is one of:

| Status | Meaning |
|---|---|
| `READY_FOR_COORDINATOR_CHECKS` | Explicit-time, current supported action and favorable preflight, active prospective local journal history, and no existing attempt or invalidation passed this port's prerequisites |
| `BLOCKED` | A known denial, supersession, observation invalidation or existing execution attempt prevents another admission |
| `UNAVAILABLE` | Required environment, history, current evaluation or other eligibility evidence is missing/unsupported |

`READY_FOR_COORDINATOR_CHECKS` leaves actor authorization, shared mandate, lane,
accepted balance snapshot, other holds, capacity and atomic persistence to a future
coordinator. The port performs none of those checks or mutations. Every response
retains `fundsReserved: false`, `executionAuthority: NONE`,
`balanceSnapshotIncorporation: NOT_ESTABLISHED` and `releaseInstruction: NONE`.

All port-specific admission/availability codes are:

| Code | Meaning |
|---|---|
| `ENVIRONMENT_REQUIRED` | No explicit valid environment or journal-provided identity |
| `CURRENT_EVALUATION_TIME_REQUIRED` | Captured replay time cannot establish current admission |
| `ATTEMPT_HISTORY_UNAVAILABLE` | No validated journal supplies attempt history |
| `EARLIER_HANDOFF_NOT_ESTABLISHED` | An imported record cannot establish an unused prospective local lifecycle |
| `EVALUATION_PRECEDES_JOURNAL_HEAD` | Selected evaluation predates the durable latest event |
| `ASSESSMENT_SUPERSEDED` | Requested record differs from the journal's active record |
| `OBSERVATION_INVALIDATED` | Journal records invalidation of the current observation |
| `REPLACEMENT_AMBIGUITY` | Multiple candidate transaction hashes remain unresolved |
| `EXISTING_EXECUTION_ATTEMPT` | An existing attempt, registration or evidence blocks another admission |
| `SUBMISSION_UNCERTAIN` | Possible external submission is explicitly retained |
| `PREFLIGHT_NOT_ALLOW_ADVISORY` | Current shared preflight is not ALLOW_ADVISORY; its detailed feedback codes are retained |
| `ASSESSMENT_NOT_CURRENT` | Freshness is not CURRENT_AT_EVALUATION |

Normalization can also carry feedback codes and these existing debit codes:

| Debit code | Meaning |
|---|---|
| `OUTCOME_DEBIT_PREPARATION_UNAVAILABLE` | No prepared action |
| `OUTCOME_DEBIT_DEPLOYMENT_UNQUALIFIED` | Required deployment/environment/profile is unqualified |
| `OUTCOME_DEBIT_NATIVE_VALUE_UNSUPPORTED` | Nonzero native value is outside this asset-debit profile |
| `OUTCOME_DEBIT_COMMANDS_UNSUPPORTED` | The complete command stream cannot establish the bound |
| `OUTCOME_DEBIT_ASSET_OR_PAYER_UNSUPPORTED` | Asset, route, fee or payer does not match qualified debit semantics |
| `OUTCOME_DEBIT_SINGLE_EXACT_INPUT_NO_AUXILIARY_DEBITS` | Established exact-input bound, retained under `references.debit` |

Validation errors are distinct from those result codes. Examples include
`OUTCOME_FEEDBACK_ACTIVE_OPERATION_MISMATCH`, `OUTCOME_PORT_JOURNAL_OPERATION_MISMATCH`
and `OUTCOME_PORT_ENVIRONMENT_CONFLICT`; the underlying strict parsers can reject
other malformed or inconsistent inputs before a projection exists.

## CLI export and actual waiting reference client

The [`feedback` command](../../bin/outcome.mjs) accepts a strict record or an
unchanged v1 package. A package is independently replayed before deriving feedback.
From the repository root:

```bash
npm run outcome -- feedback examples/outcomes/accepted/outcome-package.json output/feedback-accepted
npm run outcome -- feedback outcome-record.json output/feedback-scoped --environment environment.json
```

PowerShell uses `npm.cmd` with the same arguments. `environment.json` must contain
the actual explicit environment described in [LINEAGE.md](LINEAGE.md); do not copy
a synthetic test-instance identity into actual evidence.

The command writes `outcome-record.json`, `operation-feedback.json`,
`normalized-action.json` and `README.txt` into its separate managed output set.
Use a fresh destination to preserve earlier exports; unrelated files or symlinks
cause refusal. It needs no API credential or RPC provider. The CLI currently uses
captured time and does not accept a journal/current-time option: `--environment`
can establish normalized identities, but cannot make the export currently eligible
for admission. **Exit 0 means the export succeeded, including for DENY or UNKNOWN;
exit 1 means invalid input or an export failure.** Inspect the structured decisions.

The executable [`reference-feedback-agent.mjs`](../../scripts/reference-feedback-agent.mjs)
actually recomputes and consumes the structured feedback:

```bash
node --import ./scripts/offline-guard.mjs --experimental-strip-types scripts/reference-feedback-agent.mjs examples/outcomes/accepted/outcome-record.json output/reference-feedback
```

That existing executed sample produces `WAIT_FOR_EXISTING_ATTEMPT_RECONCILIATION`.
The script writes the unchanged record, `operation-feedback.json`,
`reference-response.json` and `README.txt`. Its response schema is
`aftercheck.reference-feedback-response.v1`, with immutable artifact/feedback
references, `consumedReasonCodes`, `action: WAIT`, state and reason. It records
`ownerPolicyChanged: false`, `preparedActionChanged: false`, zero acquisition/public
RPC requests and `executionAuthority: NONE`.

The implemented decision order is explicit:

| First matching condition | Actual response state |
|---|---|
| Existing registration or execution evidence | `WAIT_FOR_EXISTING_ATTEMPT_RECONCILIATION` |
| `PROTECTION_GAP` | `WAIT_FOR_PROTECTED_PROPOSAL` |
| `QUOTE_BELOW_OWNER`, `QUOTE_STALE` or `OPERATION_EXPIRED` | `WAIT_FOR_FRESH_PROPOSAL` |
| `APPROVAL_PREREQUISITE` | `WAIT_FOR_EXTERNAL_APPROVAL` |
| Unsupported semantics, profile or protection | `WAIT_FOR_SUPPORTED_ACTION` |
| Any remaining non-ALLOW advisory | `WAIT_FOR_REQUIRED_EVIDENCE` |
| Captured advisory ALLOW without an existing attempt | `WAIT_FOR_CURRENT_ASSESSMENT` |

This is a deterministic response consumer. Its implemented constructive action is
WAIT with a specific reason. It does not itself fetch a better quote, raise encoded
protection, revise a policy, reserve capital, approve, sign or broadcast. In
particular, it does not turn a captured ALLOW into handoff permission or clear an
existing attempt to make refresh possible. A separate authorized strategy can use
the feedback to prepare a new compatible proposal while preserving owner policy.

## Future F3 ordering and settlement boundary

A cooperating integration must preserve this order:

1. Freeze the owner policy and proposal, acquire a quote, and qualify the complete
   exact prepared action under the selected profile.
2. Obtain current coherent observations and explicitly reevaluate. Resolve the
   environment, active revisions, maximum debit and attempt history through these
   ports; retain all reasons when prerequisites are unavailable.
3. In a future authoritative coordinator, atomically validate actor, shared policy,
   lane/snapshot freshness, every outstanding hold and exact capacity before
   inserting a reservation. Preflight alone does not insert one.
4. Revalidate the held action and assessment, then durably record handoff before
   contacting a separately authorized external executor.
5. Preserve uncertainty through lost responses, missing hashes, expiry and
   replacement candidates. Register and reconcile actual execution without
   silently preparing another executable attempt.
6. Establish matching terminal observation and an accepted canonical balance
   snapshot that incorporates its effect. Adopt the snapshot and close only the
   accounted holds in one atomic coordinator transaction, without subtracting the
   same debit twice. Keep unresolved holds and disputes.

A receipt success, financial PASS, wall-clock expiry or absent transaction hash is
not a release condition. A violating execution may still consume capital. These
ports deliberately leave snapshot incorporation unestablished and emit no release
instruction; they neither implement nor claim the future settlement transaction.

## Focused reproducibility

The production functions use the existing evaluator, registry, strict decoder and
journal. Their targeted tests cover exact raw differences, hop floors/overflow,
unchanged reports, missing/unsupported/mismatched evidence, expiry/supersession,
uncertain attempts and conservative settlement. CLI tests execute the real consumer
with the offline guard and compare unchanged saved records.

```bash
npm run typecheck
node --experimental-strip-types --test test/outcome-feedback.test.mjs test/outcome-action-ports.test.mjs test/outcome-output-protection.test.mjs test/outcome-feedback-cli.test.mjs
```

The additional actual controlled experiment has its own source-bound execution
evidence. Unit mutations are labeled test inputs and do not replace those captures
or establish a new public operation. Retained comparison, actual local execution,
public read-only qualification and a future coordinated public operation remain
separate claims.
