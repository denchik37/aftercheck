# Outcome Contract data contracts

All schemas are additive. The historical inspector's v1 evidence, policy and
report are unchanged. Source: [`outcome-contracts.ts`](../../src/outcome-contracts.ts).

## Frozen instructions

`aftercheck.outcome-policy.v1` contains `policyId`, integer `revision`, provenance,
chain, account, recipient, input/output token addresses, positive `maxInputRaw`,
`minOutputRaw`, allowed `profileId`/router, `quoteMaxAgeSeconds`, and Unix-second
`createdAt`/`expiresAt`. Optional `reserveFloorRaw`, `maxGasCostWei` and
`approvalRequirement: EXISTING_PERMIT2_ALLOWANCE` are requirements, not hints.
They stay present when the available evidence cannot establish them.

`aftercheck.agent-intent.v1` contains operation ID/revision, agent label, decision
origin (`autonomous`, `human_mediated`, `deterministic_simulator`), chain/account,
recipient, token pair, exact positive `amountInRaw`, times and optional purpose.
`createIntent(policy, proposal)` assigns the policy ID/digest. A caller cannot
inject a different policy binding. The proposal is deliberately allowed to
violate a policy so the evaluator can explain a denial.

`aftercheck.operation.v1` binds both normalized records and their separate
SHA-256 digests. Normalization lowercases addresses and retains canonical
decimal raw amounts. Financial arithmetic uses bigint; unsafe JSON numbers,
negative values, exponent-form amounts and uint256 overflow are invalid.
Unknown fields and schema versions fail closed. JSON input rejects duplicate
or unsafe object keys. Public async entry points detach their inputs before
yielding and return deeply frozen records.

Changes create a different policy/intent digest and a new operation revision.
The original policy is not replaced in an existing evidence package. Revision
numbers and local times do not authenticate consent or independently establish
chronology. `RECORDED_PROSPECTIVELY_LOCAL` and `SUPPLIED_RETROSPECTIVE` are
explicitly distinct, and neither is a principal signature.

## Acquisition and preparation

`aftercheck.quote-evidence.v1` binds operation, policy, intent, quote revision,
acquisition time, source, router version and exact request/response JSON text.
Sources distinguish `UNISWAP_TRADING_API`, `LOCAL_EVM_SIMULATION`, and
`SYNTHETIC_FIXTURE`. Optional approval inspection retains separate exact bodies.
The API parser accepts finite decimal *metadata* such as price-impact estimates;
checked financial amounts must still be canonical raw strings. Raw JSON text
preserves unknown response fields without giving them financial meaning.

`aftercheck.prepared-execution.v1` commits to the quote digest, exact chain,
sender, target, native value, calldata and calldata SHA-256, profile/version,
evaluator identity and preparation time. Optional `/swap` acquisition bodies
must reference the unchanged quote and return the exact prepared transaction.
The supported command cannot carry an embedded permit signature. Credentials
and reusable spending signatures are rejected from retained acquisition data.

Nonce, gas limit, transaction type, fees and signature are outside the
financial-action identity. They may change without changing the action. That
does not make arbitrary transaction types supported: delegated/account-abstraction
execution remains rejected. Actual gas, when required, is separately evaluated
from receipt gas used and effective gas price.

`aftercheck.preflight-state.v1` retains an identified block and canonical recheck,
hash-bound code, input balance, token allowance to Permit2 and Permit2 allowance
to the router. Its digest does not authenticate the RPC provider. Future state
can change after observation, and reserve/actual-gas requirements remain unknown
before execution.

`aftercheck.preflight-state.v2` is an explicit public-profile extension. Its
source-owned `profileRevision` selects one immutable reviewed public entry;
arbitrary versions fail closed. It adds the proxy implementation, linked-library
and eligibility observations required by that profile. A matching current state
snapshot remains advisory: it does not prove which implementation or allowances
will govern a later transaction. The exact structures are in
[`outcome-preflight-state.ts`](../../src/outcome-preflight-state.ts) and
[`outcome-token-boundary.ts`](../../src/outcome-token-boundary.ts).

## Execution and replay

`aftercheck.execution-reference.v1` binds an externally supplied transaction hash
to the operation and prepared digest. Registration is idempotent for the same
association. A replacement must identify the current preceding reference;
duplicate/conflicting associations are rejected within the supplied history.
This is a caller-owned append-only history, not a global reservation database.

`aftercheck.execution-evidence.v1` retains actual transaction, receipt, block,
canonical recheck, optional finality observation, hash-bound state reads and
collection errors. Public-testnet, local-EVM and synthetic environments are
distinct. The evaluator's committed runtime registry controls qualification;
an imported package cannot qualify its own contracts.

`aftercheck.execution-evidence.v2` carries the same exact public `profileRevision`
and the additional retained proxy-token boundary evidence. Hash-bound observations
at block end alone do not prove transaction-boundary implementation identity or
balance attribution. Missing or conflicting boundary observations do not produce
financial PASS. The reviewed public extension and its evidence assumptions are
documented in [PUBLIC_TOKEN_BOUNDARY.md](PUBLIC_TOKEN_BOUNDARY.md).

`aftercheck.preflight.v1` contains per-check findings and one advisory decision:
ALLOW_ADVISORY, DENY, UNKNOWN, UNSUPPORTED or AWAITING_REQUIRED_INPUT.
`aftercheck.agent-outcome.v1` keeps intent provenance, binding, execution,
protocol support, evidence completeness, observation finality and financial
verdict separate. A mismatched transaction may have separately useful actual
policy findings, but the bound operation verdict remains UNKNOWN.

`aftercheck.outcome-package.v1` is one self-contained JSON artifact with the
whole record, manifest, supplied reports and integrity digest. CLI exports also
extract convenient individual JSON/Markdown files. Replay verifies the hashes,
recomputes every supported finding from inputs and rejects supplied reports that
differ even if their package hashes were recomputed. It uses the captured
evaluation time and never refreshes quote validity or chain finality.

The outer Outcome Package remains v1. The inner v2 schemas make the public extension
explicit, so old readers reject an unknown inner version. Current readers preserve
legacy v1/null-state public records as unqualified instead of selecting a newer
public registry entry. Local v1 record/report fields and historical export layouts
remain unchanged. The live phase 02 malformed-quote report is a source-specific
parser-fix exception, documented in [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md);
its original bytes are preserved and current mismatched reports reject.
The public revision and selected complete entry digest are also
retained by the additive profile reference below; an imported package cannot
install a trusted registry entry.

All timestamps are Unix seconds, checked as bounded safe integers. They are
metadata, not financial quantities. Byte strings, arrays, depth and input sizes
are bounded. Package JSON is limited to 8 MB; raw API bodies to 1 MB each.

## Shared references and executable debit

[`outcome-lineage.ts`](../../src/outcome-lineage.ts) adds independently versioned
interfaces without changing the existing operation or package shape:

| Record or field | Retained meaning |
|---|---|
| `aftercheck.environment.v1` | Environment kind, chain ID, genesis hash, required local/fork instance ID and separate fork origin. Public-testnet instance ID is null. |
| `aftercheck.operation-references.v1` | Logical operation ID and intent revision; separate policy ID/revision/digest; intent, quote, prepared, profile, assessment and outcome references; environment-scoped account and asset keys. |
| `aftercheck.profile-reference.v1` | Profile ID, router version, interpreter/evaluator identity, selected full registry-entry digest and registered/unqualified status. A selected public entry also retains its exact `profileRevision`. |
| `debit` within the operation references | `ESTABLISHED`, `UNSUPPORTED` or `UNAVAILABLE`; exact `maxExecutableDebitRaw` only when established; asset, preparation and profile bindings and a reason code. |

Reference digests use separate canonical domains. A local instance or fork never
shares an account/asset identity with another context merely because its addresses
or chain ID coincide. Supplied genesis and instance labels do not independently
authenticate a network or machine.

The executable debit is derived from the entire admitted prepared action, including
target, zero native value, payer, registered assets/fee and command semantics. It
does not copy the policy maximum or the agent's proposed amount. The admitted
single exact-input command has no auxiliary input-asset debit; extra commands or
unqualified token semantics return no bound. Public API metadata is admitted only
under the selected versioned public profile and distinct interpreter identity;
full calldata remains bound. Current code/allowance eligibility, observed debit,
gas and future reserved capital are separate facts.

## Durable local lifecycle

`aftercheck.operation-journal.v1` contains the coordination domain, explicit
environment, logical operation ID, full immutable snapshots, hash-linked events,
current head and integrity digest. Each snapshot contains a strict Outcome Record
and independently recomputed references. `aftercheck.operation-event.v1` binds its
revision, previous digest, idempotency key, kind, recorded time, snapshot, optional
attempt ID and reason code.

The journal is bounded to 64 events, at most 64 unique snapshots, 8,000,000 bytes
and the shared strict JSON limits. Every mutation requires the expected current
head and an idempotency key. Identical retries have one effect; changed key reuse,
stale heads, forged references, missing snapshots and invalid transitions reject.
The separate Node file adapter persists only append-compatible histories under
an exclusive local lock and atomic rename. It provides no global transaction or
balance database.

Local events cover recorded intent, imported records, observed/unavailable quotes,
prepared action, preflight, possible external handoff, submission uncertainty,
registered/pending execution, reconciled outcome and observation invalidation.
Imported historical records do not acquire reconstructed prospective events.
F1 admits one attempt per logical operation. Possible handoff freezes the attempt
even with no transaction hash; expiry cannot reset it. Earlier revisions,
assessments, observations and replacement candidates remain retained.

`settlementFacingFacts` exposes recomputed binding, execution, observed debit/gas,
coverage, finality, current invalidation and unresolved exposure. It always reports
`releaseInstruction: NONE` and `balanceSnapshotIncorporation: NOT_ESTABLISHED`.
Invalidation keeps the historical package but makes current financial facts
unknown/conflicted. A coherently bound policy violation may still have an observed
debit. These facts do not perform reservation settlement.

Journal exports use their own file allowlist: `operation-journal.json`,
`journal-facts.json`, `active-outcome-record.json`, `historical-outcome-package.json`
and explanatory text. They do not alter the legacy export file set. See
[LINEAGE.md](LINEAGE.md) for SDK and CLI contracts, including PowerShell commands.

## Prospective test-account templates

`aftercheck.testnet-parameters.v1` is the input to the no-network `create-testnet`
generator. The owner supplies explicit operation/policy/agent identifiers,
account and recipient, proposed raw input, maximum input, minimum output,
quote-freshness limit and validity duration. The generator assigns the actual
current creation time and produces the existing policy/proposal/operation schemas
plus an empty Outcome Record for the fixed observed route candidate. It refuses
nonempty output directories so earlier frozen instructions are not overwritten.

No wallet address or financial minimum is guessed. Optional
`approvalRequirement: EXISTING_PERMIT2_ALLOWANCE` is included only when explicitly
requested; it imposes stronger outcome provenance than ordinary current-allowance
preflight and can remain UNKNOWN without adequate transaction-boundary evidence.
The candidate template does not assert public readiness or authorize execution.
See [TESTNET_PREPARATION.md](TESTNET_PREPARATION.md) and the actual
[`outcome-testnet.ts`](../../src/outcome-testnet.ts) schema.
