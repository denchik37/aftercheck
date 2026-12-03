# Interfaces for the next two features

**Design note, 3 December 2026.** Feature 1 supplies operation-specific checks and
portable records. Continuous conformance monitoring and shared capital reservations
are not implemented. This note identifies interfaces they can consume without
adding infrastructure to the current verifier.

## Feature 2: live integration conformance

The existing surface includes:

- The versioned profile ID, explicit router version `2.1.2`, and trusted deployment
  registry with chain/contract/token/pool identities and runtime hashes.
- Strict quote inspection, exact prepared-calldata decoding, per-hop fields,
  approval prerequisites and retained request/response source evidence.
- Structured transport errors/attempt records, protocol reason codes, and
  operation-specific compatibility findings.
- A dated official source register and a concrete distinction between documented
  candidate deployments, synthetic tests and actually qualified local runtimes.

A later conformance service can run explicitly budgeted public probes against
these interfaces and compare observed API contracts, generated routes, runtime
identities and supported calldata semantics with a pinned accepted baseline.
Persist request/response provenance and make schema/version changes reviewable.
An observation that changes compatibility should invalidate the affected profile
or leave it unqualified until review; successful HTTP alone is insufficient.

Do not silently expand the command allowlist, update router/SDK versions, treat
synthetic fixtures as live probes, or keep granting advisory ALLOW after a decoder
loses a version-specific field. Probe schedules, alerts, dependency-drift detection
and upgrade recommendations belong to that later feature. No scheduled monitoring
is currently running or claimed.

## Feature 3: shared capital reservations

The current records expose the necessary identifiers: operation/revision, agent
label, principal account, chain, input asset, frozen proposed spend, policy cap,
intent/policy digests, quote/prepared identity, execution references/replacements,
and reconciliation status. Financial values remain exact raw-unit strings.

The current caller-owned registration list deduplicates matching registrations
and records explicit replacements. It cannot atomically coordinate two agents,
two processes, separate packages or unrelated wallet activity. A supplied agent
label is not authentication. Advisory ALLOW does not reserve balance.

### Proposed reservation states

| State | Future transition rule |
|---|---|
| Proposed | Immutable operation exists; no shared capital is reserved. |
| Reserved | An authenticated coordinator atomically allocates input capacity for the operation revision/account/asset. |
| Prepared | The exact action is bound to the same reservation; material instruction changes require a new or explicitly amended reservation. |
| Execution uncertain/pending | A transaction may have been sent. Keep capacity reserved while inclusion, replacement or cancellation is unresolved. A timeout is not evidence of non-execution. |
| Reconciled | An independently retrieved included transaction is bound and reconciled; atomically settle actual spend and release only the proven unused amount under the policy. |
| Cancelled/expired | Release only when the coordinator's rules establish that the operation cannot still consume the capacity. Time expiry alone must account for already submitted or replaceable transactions. |
| Mismatch/conflict | Preserve the reservation and escalate; an unrelated successful receipt cannot settle the intended operation. |

The coordinator will need authenticated principal/agent authority, idempotency
keys, atomic updates, account/asset-scoped concurrency control, persisted uncertain
states, replacement lineage and explicit recovery after process crashes. It must
define how external wallet transfers and approvals invalidate available capacity,
how finality/reorgs affect settlement, and when a reservation expires. Token and gas
budgets require separate policies; they cannot be inferred from a single input cap.

A practical future identity key is `(chainId, account, tokenIn, operationId,
intentDigest)`, with a coordinator-issued idempotency key and authenticated actor
context. This is a proposed interface, not a current database key or global
uniqueness guarantee. Feature 1's portable package remains useful as the immutable
reconciliation input, while atomic shared accounting remains the coordinator's
separate responsibility.

Current implementation anchors: [developer interface](../../src/outcome-agent.ts),
[immutable contracts and registration history](../../src/outcome-contracts.ts),
[qualified deployment registry](../../src/outcome-deployments.ts),
[quote conformance](../../src/outcome-quote.ts), and
[portable operation record](../../src/outcome-package.ts).
