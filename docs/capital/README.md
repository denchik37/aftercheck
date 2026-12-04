# Capital Coordinator

F3 adds one persistent, advisory capital lane for cooperating local agents. It consumes the existing Outcome Contracts profile, journal and maximum executable debit. The retrospective inspector and F1 financial semantics retain their existing formats.

The [source-bound acceptance record](ACCEPTANCE_2026-12-04.md) contains the actual
test/CI results, CR/IN/CT matrix, financial demonstrations, preserved failures and
portable evidence. The [F4 handoff](F4_HANDOFF.md) documents exact APIs and return
variants; the [security boundary](SECURITY.md) records authority, trust and limits.
The dated C1–C3 sections below preserve the earlier incremental checkpoints.

## Run the local demonstration

Use Node 24.22.3 or a compatible Node 24 release. From a clean checkout, install the pinned verifier and isolated execution tooling, then compile the existing reviewed contracts:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/outcome-local-evm --ignore-scripts --no-audit --no-fund
npm run setup --prefix scripts/outcome-local-evm
npm run compile --prefix scripts/outcome-local-evm
npm run demo:capital
```

The setup step retrieves pinned public contract sources; it does not contact a public blockchain or Trading API. Once the tooling is installed, `npm run demo:capital` is the normal one-command demonstration. In Windows PowerShell, invoke `npm.cmd` if that installation's `npm.ps1` is blocked; no execution-policy change is required. Native Windows execution remains separately unverified until explicitly recorded.

The command starts fresh loopback-only Anvil processes, provisions plain 18-decimal test assets and actual Uniswap contracts, and runs Clock, Echo and Tide as separate Node processes. The reserve is 400,000 of an observed 1,000,000-unit treasury. Clock's 400,000 hold leaves 200,000; Echo's 350,000 proposal is refused; Tide's 200,000 fits. An explicit separate execution harness submits Clock's frozen action after durable handoff. Its successful receipt still leaves the hold outstanding. A hash-bound canonical balance observation then incorporates the debit and atomically closes Clock: balance 600,000, remaining hold 200,000, available zero.

A second fresh environment performs the actual simultaneous 100/40/35 race. Either client may win. If Echo wins, its proven unused hold is canceled before a separately identified ordered Clock 40-unit settlement demonstration. That continuation ends at balance 60, reserve 40, no holds and available 20. The race winner is never predetermined.

The output directory contains separate public-reviewable `evidence/` directories and local `private-store`, `private-credentials`, and `private-requests` directories. Do not publish those private directories. CI uploads only explicitly named evidence paths. The evidence includes independent expectations, actual execution records, operator stages, a separate F1 dossier, a coordinator package, and separate-process network-guarded replay results. Plain test units are not dollars or real payroll liabilities.

For subsequent operator inspection, use the displayed scenario directory:

```sh
npm run capital -- view --directory output/capital-EXAMPLE/tomorrow-is-payday
npm run capital -- events --directory output/capital-EXAMPLE/tomorrow-is-payday
npm run capital -- export --directory output/capital-EXAMPLE/tomorrow-is-payday --out historical-capital.json
npm run replay:capital -- historical-capital.json
```

Generic exports report source revision `UNRECORDED` unless the SDK exporter is supplied a verified source revision. The rehearsed demonstration supplies its actual Git revision and source-file digests. The replay script disables network entry points; the demonstration additionally invokes it with Node's read-only filesystem permissions. No replay opens or restores the live coordinator store.

## Interfaces for Control Tower

| Consumer need | Actual interface |
|---|---|
| Treasury, reserve, commitments, available capacity, deficits and attention | `getCapitalView(store.read(token), evaluatedAt)` |
| Mandate activation/pause/revision | `store.execute(token, ACTIVATE_POLICY / PAUSE / RESUME)` |
| Owner-approved frozen operation | `REGISTER_OPERATION` with the initial F1 journal |
| Agent preparation and shared admission | `UPDATE_OPERATION`, then `ASSESS_AND_HOLD` with expected journal head and lane revision |
| External handoff and uncertain response | `HANDOFF`, `MARK_UNCERTAIN`; read the committed journal before any external executor request |
| Observation and safe settlement | `OBSERVE_OPERATION`, then `RECONCILE_SNAPSHOT` with explicit qualifying reservation IDs |
| Ordered actual activity | `store.events(token, {afterSequence, limit})`; the operator CLI provides a compact projection |
| Operation / attempt drilldown | Authoritative `state.operations[].journal`, `state.reservations[]`, and existing F1 projections |
| Historical evidence | `store.exportEvidence(token, {sourceRevision})`, `replayCapitalPackage(package)` |

All mutation requests contain `idempotencyKey` and `expectedLaneRevision`. Revision mismatch returns an unavailable result without silently applying a stale request. The caller rereads and uses a new request key for changed payload. After a lost response, retry the unchanged request/key and inspect the historical result plus current state. Agent clients consume actual structured refusals and wait with the owner minimum unchanged. `RUN AGENTS` can invoke `runCapitalAgent()`/the documented reference processes; it must not imply a wallet execution request. This is a domain handoff, not a completed Control Tower dashboard.

## Checkpoint C1 — identities, observation and exact accounting

Prepared on 2026-12-04 from F1 commit `d59a3534a26c7711f9750ccdf9f4084af2316f10`, tree `159200077c5d36202eddc08cef14301ffd294976`. This is a separate feature branch. Nothing here establishes a merge, hosted deployment or public-chain coordination.

The lane identity includes coordination domain, F1 environment, chain, account and input token. Policy and agent names cannot partition one lane into additional budgets. Shared policy revisions bind an exact F1 profile, authorized actor caps, an uncommitted reserve and snapshot age. The owner approves each frozen individual operation policy separately from the agent's later quote and preparation.

Exact accounting is `balance - shared reserve - outstanding maximum debits`. Negative capacity remains an explicit deficit. Settled input is not subtracted again after adopting the observed post-execution balance. Every authority field remains false; no reservation signs, broadcasts or constrains external spending.

The narrow observation adapter retains actual local RPC request/response context: chain and genesis, canonical block identity, EIP-1898 hash-bound balance, token runtime and decimals, and consecutive parent headers. Its input token must match the existing reviewed local runtime. A synthetic source uses a separate `synthetic-` instance and explicit source label. This release adds no public-chain acquisition mode.

### Persistence decision

Use Node 24's built-in `node:sqlite`; no additional runtime dependency or external service. The development runtime is Node `v24.22.3`, reporting SQLite `3.54.1`. F3 uses `BEGIN IMMEDIATE`, a bounded busy timeout, foreign keys, immutable evidence rows, exact TEXT amounts and JavaScript bigint arithmetic. Never sum token amounts using SQLite INTEGER or REAL. Node's SQLite API is a release candidate in this runtime. Qualification requires actual independent-process contention and restart tests; these are later checkpoints, not implied by C1.

The authoritative F1 journal copy belongs in the same SQLite transaction as the reservation. Exported JSON is a derived copy. This eliminates a cross-file handoff gap: an external executor can be contacted only after the combined durable commit is acknowledged. A lost response requires idempotent recovery and a current state read.

### Qualification sources

Reviewed 2026-12-04:

- [Node v24.22.3 SQLite API](https://nodejs.org/download/release/v24.22.3/docs/api/sqlite.html): synchronous connection, busy timeout, foreign keys and type conversion.
- [SQLite transactions](https://www.sqlite.org/lang_transaction.html): serialized writes and `BEGIN IMMEDIATE` contention.
- [SQLite atomic commit](https://www.sqlite.org/atomiccommit.html): rollback-journal durability and its filesystem assumptions.
- [SQLite copyright](https://www.sqlite.org/copyright.html): the deliverable library is public domain; no new third-party package is vendored here.
- [EIP-1898](https://eips.ethereum.org/EIPS/eip-1898): block-hash state context and provider-observed canonicality.

These are implementation references, not independent evidence that a provider or local filesystem is honest. Tokens and contract behavior still use F1's pinned reviewed runtime.

### C1 checks executed

`node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/capital-contracts.test.mjs test/capital-observer.test.mjs` exercises exact accounting, identities, immutable policy fields, strict input schemas, token/runtime qualification, ancestry, canonical conflicts and source separation. Synthetic tests are identified as such. Actual local execution, persistent coordination, lifecycle and portable replay are separate subsequent checkpoints.

No additional Trading API requests, public RPC calls, public transactions, paid resources or deployment are part of this feature's local qualification.

## Checkpoint C2–C3 — persistent admission, handoff and replay

The pure transition engine, SQLite store and coordinator package now implement the supported lifecycle. `REGISTER_OPERATION` requires an authenticated operator and a frozen initial F1 intent. The owning agent may append preparation under that exact policy and intent. Admission recalculates the complete F1 action and current assessment under the SQLite write lock. Handoff stores the F1 journal event and capital transition in the same commit.

The database uses WAL, full synchronization and serialized `BEGIN IMMEDIATE` writes. An uncertain reply after commit is recovered with the same idempotency key and payload. The response exposes the historical result and current reservation state separately; it never restores current execution authority. Authentication precedes sensitive lookups. The accepted local filesystem boundary requires private directories, database files and credentials; it does not isolate processes that share an operating-system user or prevent an operator from creating an unrelated second store.

Supported matching successful executions retain their whole hold until an accepted canonical snapshot includes the terminal block. A financial VIOLATION can still consume capital. Reverted attempts and ambiguous replacements have no qualified zero-debit resolution and remain disputed. Canonical contradictions and observation invalidation freeze the lane, including invalidation bundled with a later re-observation. A previously closed hold becomes disputed when its closure basis is invalidated. Automatic reconstruction/unfreeze is not implemented.

### Commit-time freshness correction

The first development demonstration exposed a real defect: checking for an unchanged wall-clock second caused larger F1 journal validation to retry indefinitely. The corrected store evaluates once under the database lock. The engine returns the minimum of F1's existing `feedback.assessment.validThrough`, snapshot age bounds and any hold expiry. The store checks this bound immediately before committing; expiration rolls back the whole transaction. Non-admission observations can finish across a second boundary. Transactions remain limited to 30 seconds. Replay independently recomputes the bound and checks the recorded local commit-window sample. This sample is not external chronology evidence.

### Executed persistence and adversarial checks

Actual child processes exercise oversubscription, stale concurrent snapshot/admission requests, busy timeout, lost response after a successful commit, restart after handoff, and exit during an uncommitted SQL write. Financial input/settlement adversarial tests use separately labeled synthetic observations and the existing F1 parser; no fabricated completed transaction is represented as actual execution. Historical replay runs in a separate process with network entry points disabled and no active database access. Fully rehashed inconsistent decisions, references, event order and settlement closures are rejected by recomputation.

The fixed schema and APIs remain bounded: one lane per authoritative store, at most 64 outstanding holds, at most 512 retained events, and the existing strict 8 MB JSON envelope. Hitting a limit fails closed; this MVP does not silently prune unresolved exposure. `getCapitalView()` supplies exact amounts, snapshot provenance, commitments and attention items. `CapitalStore.events()` exposes authenticated, ordered, paginated actual events for an operator interface.

## Integration correction — captured pending observation (4 December 2026)

Release consolidation promotes the narrow pending-observation correction already
exercised on Control Tower source
`05bfd19b9fd94e0f3814cbe4396c7c6e6269de80` into F3 before integration. It consumes
F1's accompanying correction permitting a genuinely pending transaction to gain
its first inclusion without fabricating an invalidation. The earlier dated
checkpoints and their acceptance records remain unchanged.

A captured transaction that is `PENDING`, exactly `MATCH` bound, nonconflicting
and has no receipt retains its entire commitment in `PENDING`. Missing terminal
runtime evidence alone no longer turns that observation into a proved dispute.
Its financial verdict stays `UNKNOWN`, its observed debit remains unavailable,
and cancellation or timeout cannot release the hold. Matching terminal execution
still waits for qualified canonical snapshot incorporation before closure.
Mismatches, conflicts, unknown observations, reverted or unsupported terminal
outcomes, invalidation and replacement ambiguity retain dispute/freeze behavior.
The focused regressions are in `test/capital-adversarial.test.mjs` and the shared
`test/outcome-lineage.test.mjs`.

The package formats and preview evaluator label `aftercheck-capital/1.0.0` remain
unchanged. Retained accepted F3 demonstration histories remain regression inputs;
their original bytes and source identities are preserved. An earlier package
that recorded the incorrect pending-dispute transition must be reproduced with
its original pinned source. The corrected engine must not relabel that result or
silently migrate a frozen live store. Exact source SHA/tree and evidence identity
remain necessary; stable mixed-version store migration is not established.
