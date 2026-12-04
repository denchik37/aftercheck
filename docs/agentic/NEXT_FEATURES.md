# Next features: the Control Tower direction

## Integrated implementation — 4 December 2026

F1, F2, F3 and F4 are integrated on main. Control Tower is the working local
operator application over the existing Aftercheck interfaces. Use the
[integrated release record](../releases/INTEGRATED_RELEASE_2026-12-04.md) and
[Control Tower guide](../control-tower/README.md) for current acceptance, source
identity, remaining gates and demonstration instructions.

The roadmap below records the earlier feature-planning and F3 handoff context.
Its statements that F4 is planned are historical, not the current delivery state.
No hosting, public prospective execution or broader support is implied.

## Historical roadmap before integrated release

Feature 1 supplies operation-specific checks, portable records and a bounded local
lifecycle journal. The approved next implementation order is **F1 → F3 → F4**:

| Step | Scope | Dependency and current boundary |
|---|---|---|
| F1: Outcome-bound swaps | Freeze intent/policy, qualify the exact action, give financial feedback, bind external execution and replay supported outcomes | Pinned F1 candidate `d59a353` supplies the qualified identity, debit, attempt and settlement interfaces used by F3; F1 public/deployment claims retain their separately recorded scope. |
| F3: Shared capital reservations | Cooperatively coordinate one shared capital lane using persistent atomic admission and safe settlement accounting | Implemented on the dedicated feature candidate; [source-bound acceptance, gates and evidence](../capital/ACCEPTANCE_2026-12-04.md), [F4 integration handoff](../capital/F4_HANDOFF.md). Merge and deployment are separate. |
| F4: Control Tower | A thin operator experience for mandate, obligations, agents, activity, operations and evidence | Follows functioning F1/F3 mechanisms; consumes their results instead of adding another financial engine. It remains planned. |

Essential per-action conformance remains inside F1. **F2 monitoring is a separate
track**, reusing the same profile/decoder once interfaces stabilize; continuous
probes and alerts are not a prerequisite for the scoped F1 → F3 → F4 path and are
not currently running.

Control Tower is the approved operator-facing product direction built on
Aftercheck. The **Tomorrow Is Payday** local demonstration uses a fictional treasury:
1,000,000 illustrative units, a 400,000 required uncommitted reserve and 600,000
initial strategy capacity. Three reference strategies propose 400,000, 350,000
and 200,000 units against that common lane. The F3 candidate implements these
relationships with actual disposable local assets and independent processes;
they do not describe owner balances, customer liabilities or monetary savings.
The actual event ordering determines which requests fit. The shared reserve is a coordinator accounting condition and does
not replace an F1 transaction-boundary reserve proof.

The stronger local F1 demonstration, its separate positive control and preserved
earlier violation are documented in [F1_PROTECTION_GAP.md](F1_PROTECTION_GAP.md).
The additive [financial feedback and action ports](FINANCIAL_FEEDBACK_AND_ACTION_PORTS.md)
expose exact comparison values, constructive WAIT responses and conservative
admission/settlement inputs. Those F1 records do not by themselves establish F3 or
F4 delivery. The [Capital Coordinator record](../capital/README.md) governs actual
F3 support and its narrower implementation choices; the conceptual extension
discussion below is preserved as design context. F4 remains planned.

## Implemented F1 extension ports

| Checkpoint | Concrete interface and invariant | Implementation |
|---|---|---|
| E1: operation and policy | Logical operation ID, immutable intent revision, separate owner policy ID/revision/digest and proposal digest. Material changes require explicit revisions and preserved snapshots. | `outcome-contracts.ts`; `operationReferences`, `captureOperationRecord` in `outcome-lineage.ts` |
| E2: environment/account/asset | Environment, genesis, local/fork instance and fork-origin context; distinct account and ERC-20 asset digest domains. Coincident chain IDs and addresses cannot merge different contexts. | `parseOutcomeEnvironment`, `environmentIdentity`, `accountReference`, `assetReference` |
| E3: profile/assessment | Source-reviewed profile and router version, interpreter/evaluator identity, selected full registry-entry digest and immutable assessment/outcome references. Public v2 requires the exact source-owned profile revision; legacy v1/null-state public records retain their earlier interpretation. | `operationReferences`; `outcome-deployments.ts`, `outcome-router.ts`, `outcome-token-boundary.ts` |
| E4: executable debit | `maxExecutableDebitRaw` derives from the complete admitted action and registered runtime semantics. Owner cap, agent request and observed debit remain separate. Unsupported or incomplete semantics return no bound. | `maximumExecutableDebit`, using the shared `decodeOutcomeRouter` |
| E5: attempt/lifecycle | Immutable snapshots and hash-linked local events, one attempt, current-head comparison, idempotency, external handoff, uncertainty, registrations, pending/observed outcome and invalidation. An imported record does not acquire invented chronology. | `createOperationJournal`, `captureOperationRecord`, `recordExternalHandoff`, `recordSubmissionUncertain`, `invalidateOperationObservation`; `outcome-journal-file.ts` |
| E6: refresh/staleness | Pre-attempt revisions preserve earlier snapshots. Possible handoff freezes the action even without a hash. Registered CLI/browser records refuse quote refresh; stale asynchronous responses cannot replace newer state. | Journal transitions; `outcome-agent.ts`, `bin/outcome.mjs`, `outcome-workspace.ts` |
| E7: settlement facts | Binding, observed execution/debit/gas, completeness, finality, current invalidation and unresolved exposure. Always no release instruction; never infer incorporation in a later balance snapshot. | `settlementFacingFacts`; `assertUniqueTransactionAssociations` scans only the supplied coordination domain |

The detailed contracts, bounded file storage, replay semantics and operator commands
are in [LINEAGE.md](LINEAGE.md). The prospective owner-account workflow is in
[TESTNET_PREPARATION.md](TESTNET_PREPARATION.md). Actual live acquisition and profile
qualification evidence, including limitations, are in
[LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md).

## Feature 2: separate integration-conformance monitoring

The existing surface includes:

- The versioned profile ID, explicit router version `2.1.2`, and trusted deployment
  registry with chain/contract/token/pool identities and runtime hashes.
- Strict quote inspection, exact prepared-calldata decoding, per-hop fields,
  approval prerequisites and retained request/response source evidence.
- Structured transport errors/attempt records, protocol reason codes, and
  operation-specific compatibility findings.
- A dated official source register and distinct documented candidates, actual
  API/RPC observations, source-matched runtime profiles, local executions and
  synthetic tests.
- The exact public profile revision and selected registry-entry digest, with a
  separate interpreter identity for the public API metadata extension. F2 reuses
  this decoder and compatibility output instead of creating another financial
  interpreter.

A later conformance service can run explicitly budgeted public probes against
these interfaces and compare observed API contracts, generated routes, runtime
identities and supported calldata semantics with a pinned accepted baseline.
Persist request/response provenance and make schema/version changes reviewable.
An observation that changes compatibility should block new use of the affected
profile until review while retaining the historical profile revision and evidence.
Previously recorded assessments must not be rewritten. Successful HTTP alone is
insufficient, and an API's default route may still contain unsupported commands.

Do not silently expand the command allowlist, update router/SDK versions, treat
synthetic fixtures as live probes, or keep granting advisory ALLOW after a decoder
loses a version-specific field. Probe schedules, alerts, dependency-drift detection
and upgrade recommendations belong to that later feature. No scheduled monitoring
is currently running or claimed.

## Earlier F1 planning notes for Feature 3

The following conceptual extension notes are retained from F1. The delivered
F3 contract, exact state names, actual tests and narrower supported scope are
defined by the current Capital Coordinator records linked above.

The E1–E7 ports expose the identities, complete prepared debit bound and observed
facts needed by a future cooperative coordinator. Financial values remain exact
raw-unit strings. A current balance observation, owner maximum, agent proposal,
prepared bound, observed debit and reservation are different accounting values.

The current caller-owned registration list deduplicates matching registrations
and records explicit replacements. It cannot atomically coordinate two agents,
two processes, separate packages or unrelated wallet activity. A supplied agent
label is not authentication. The local journal's exclusive file lock protects one
append history; it does not allocate shared capacity. Advisory ALLOW does not
reserve balance or prevent another wallet application from spending.

### Proposed reservation states

| State | Future transition rule |
|---|---|
| Proposed | Immutable operation exists; no shared capital is reserved. |
| Reserved | One authoritative coordinator atomically allocates capacity within the shared environment/account/asset lane, under authenticated actor and operation scope. |
| Prepared | The exact action is bound to the same reservation; material instruction changes require a new or explicitly amended reservation. |
| Execution uncertain/pending | A transaction may have been sent. Keep capacity reserved while inclusion, replacement or cancellation is unresolved. A timeout is not evidence of non-execution. |
| Observed/reconciled | Retain independently bound execution, debit, coverage and finality facts. A matched executed policy violation can consume capital. Receipt success or financial PASS alone cannot release a hold. |
| Incorporated/settled | Under the coordinator's policy, accept a sufficiently canonical/final balance snapshot that incorporates the observed debit; atomically adopt the snapshot and close only the accounted hold. Avoid subtracting the same debit again from the already updated balance. |
| Cancelled/expired | Release only when the coordinator's rules establish that the operation cannot still consume the capacity. Time expiry alone must account for already submitted or replaceable transactions. |
| Mismatch/conflict | Preserve the reservation and escalate; an unrelated successful receipt cannot settle the intended operation. |

The coordinator will need authenticated principal/agent authority, idempotency
keys, atomic updates, account/asset-scoped concurrency control, persisted uncertain
states, replacement lineage and explicit recovery after process crashes. It must
define how external wallet transfers and approvals invalidate available capacity,
how finality/reorgs invalidate settlement observations, and when a reservation can
safely expire. Replacements, missing hashes and uncertain submissions retain
unresolved exposure. Token and gas budgets require separate policies; they cannot
be inferred from a single input cap.

Capacity belongs to a lane such as `(environmentId, accountKey, inputAssetKey)`.
Agent IDs, operation IDs and intent revisions identify claims against that same
capacity; they must not create independent balances. Domain-wide transaction
association and reservation changes require one atomic authority. The F1 helper
only rejects duplicate associations among the journals actually supplied to it.

These are proposed coordination rules, not a current database key or global
uniqueness guarantee. F3 remains advisory and cooperative: the wallet, signer,
token allowances and external executor retain actual spending authority. Feature
1's package and journal provide immutable reconciliation inputs without claiming
that coordination or capital release has occurred.

Current implementation anchors: [developer interface](../../src/outcome-agent.ts),
[immutable contracts and registration history](../../src/outcome-contracts.ts),
[qualified deployment registry](../../src/outcome-deployments.ts),
[quote conformance](../../src/outcome-quote.ts), and
[portable operation record](../../src/outcome-package.ts),
[extension ports](../../src/outcome-lineage.ts), and
[durable local append adapter](../../src/outcome-journal-file.ts).

## Feature 4: planned Control Tower operator experience

After narrow F3 admission and settlement work, integrate an operator workspace
that consumes actual F1/F3 state. Its planned views cover owner mandate
draft/review/activation, obligations and reserve arithmetic, strategy proposals,
real activity events, operation comparisons and portable evidence. Preserve the
retrospective inspector and existing Outcome Contracts workspace.

The three reference strategies target scheduled purchasing, event-driven copying
and deterministic rebalancing. At least two independently runnable clients must
first establish the F3 concurrency and restart properties; a third visible agent
requires a real client and trigger. UI activity must come from those clients and
the coordinator, with retained playback labeled separately. An illustrative
capital figure cannot scale or replace actual execution evidence.

F4 must preserve owner/strategy/operation policy boundaries, immutable revisions,
pause and uncertainty semantics, exact units, supported scope and evidence
provenance. A mandate editor cannot widen policy through UI-only rules, a button
cannot imply signing authority, and a successful receipt cannot close a hold
without the coordinator's accepted snapshot-incorporation step. External adapters
and hosted services need separate qualification and authorization; neither is
required merely to present the approved story.
