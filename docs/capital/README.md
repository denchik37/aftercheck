# Capital Coordinator

F3 adds one persistent, advisory capital lane for cooperating local agents. It consumes the existing Outcome Contracts profile, journal and maximum executable debit. The retrospective inspector and F1 financial semantics retain their existing formats.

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
