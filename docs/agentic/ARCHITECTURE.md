# Outcome Contracts architecture

**Product upgrade dated 3 December 2026.** Outcome Contracts adds a prospective
operation record alongside the existing historical Router02 inspector. An Outcome
Contract is a versioned instruction/evidence record; it is not an onchain contract.

## Runtime boundaries

| Component | Authority and responsibility | Implementation |
|---|---|---|
| Shared evaluator | Parse frozen inputs, inspect quote/calldata, evaluate advisory preflight, reconcile retained observations, recompute packages. No network or execution authority. | `src/outcome-contracts.ts`, `outcome-quote.ts`, `outcome-router.ts`, `outcome-engine.ts`, `outcome-reconcile.ts`, `outcome-package.ts` |
| Local acquisition | Call fixed Trading API endpoints and explicitly configured read-only RPC. Keep credentials in the local process. | `src/outcome-trading-api.ts`, `outcome-agent.ts`, `outcome-preflight-state.ts`, `outcome-collect.ts`; `bin/outcome.mjs` |
| Local operation journal | Retain immutable snapshots, environment-scoped references, attempts, uncertainty and invalidation. Persist append-only changes under an expected-head check. No spending or reservation authority. | `src/outcome-lineage.ts`, `outcome-journal-file.ts`; `bin/outcome-journal.mjs` |
| Browser workspace | Author/freeze instructions; import retained quotes, operations and evidence; inspect stages; register an external hash; recompute/download packages. It does not collect live API/RPC data or connect a wallet. | `web/outcomes.html`, `src/outcome-workspace.ts` |
| External execution application | Decide whether to send, supply required token permissions, sign and broadcast. Aftercheck has no implementation of this authority. | Outside the verifier |
| Controlled test harness | Deploy and transact only on its fresh loopback Anvil chain using disposable assets. Never imported into the verifier/browser graph. | `scripts/outcome-local-evm/` |

`src/outcome-agent.ts` is an importable TypeScript interface for `createIntent`,
`getQuote`, `prepareExecution`, `evaluatePreflight`, `registerExecution`,
`verifyOutcome`, `exportOutcomePackage` and `replayOutcomePackage`. The package is
repository-local; no published SDK service is implied. The deterministic reference
agent in `scripts/reference-outcome-agent.mjs` refuses to proceed on incomplete,
denied or unsupported assessment and has no broadcaster even after advisory ALLOW.

## Record, revisions and stages

The UI presents **Intent → Quote → Preflight → Prepared Action → Execution →
Outcome → Evidence**. These are separately retained artifacts, not equivalent proof
levels. A quote may contain a prepared transaction; preflight remains incomplete
until the exact action and required observations are available. An external hash
registration establishes a reference, not successful execution.

`createIntent` normalizes, hashes, detaches and freezes policy and intent before
acquisition. Every subsequent artifact carries the operation identity and both
digests. Material instruction changes require a new revision. Quote refresh
creates a new quote revision only before an execution association exists. The
current preparation and assessment are superseded; the separate local journal
retains their immutable snapshots. Browser and acquisition guards reject refresh
of registered executions. A rejected quote-only browser import preserves the
original record, registration and evidence. Browser edit/import sequence counters
prevent old asynchronous completions from replacing newer state; other invalid
inputs clear current results and disable their export.

The journal adds the boundary a single current record cannot express: possible
external handoff without a known transaction hash. A recorded handoff, uncertain
submission or registration freezes that attempt's intent, quote and exact action.
Timeout, quote expiry and missing hash do not establish non-execution. Changes use
explicit revisions, a current journal head and an idempotency key. A new observation
or invalidation preserves the earlier evidence. See [LINEAGE.md](LINEAGE.md) for
the lifecycle and persistence contract.

The caller-owned registration history is append-only within an operation, bounded,
and idempotent for a repeated matching registration. A replacement must identify
the previous current hash. The current evidence must match the current reference.
This is not a global transaction registry or shared-capital reservation.

## Qualified execution profile

The new profile is `uniswap-universal-router-2.1.2-v3-single-exact-in`. The strict
decoder accepts canonical `execute(bytes,bytes[],uint256)` containing exactly one
`0x00` command and one six-field V3 exact-input payload. It retains the
version-specific `minHopPriceX36` array, admitting empty or one-element arrays.
One 43-byte path, one pool/fee, positive input, zero native value and
`payerIsUser=true` are required. Recipient is a literal permitted address or the
official `address(1)` sender sentinel. Input is bounded by the Permit2 uint160
payment path. Re-encoding must match the original calldata exactly.

| Path | Current qualification |
|---|---|
| Existing historical Sepolia Router02 `exactInputSingle` | Preserved, separately evaluated by the existing verifier/profile. |
| New Universal Router 2.1.2 on disposable chain 31337 | Qualified for the exact controlled router/factory/Permit2/pool/plain-token runtimes in `outcome-deployments.ts`. |
| Universal Router 2.1.2 on Sepolia | Versioned public qualification requires the reviewed registry entry, exact public profile revision and required v2 observations. [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md) records actual acquired routes, source/runtime comparisons, limitations and current readiness. An address or successful HTTP response alone grants no qualification. |
| UniswapX, V4, multi-hop/split paths, native wrap/unwrap, subplans, additional commands, allow-revert, embedded permits, contract/delegated accounts | Unsupported by the new profile. |

The trusted runtime registry comes from reviewed evaluator source. An imported
package cannot add a deployment or qualify its own token behavior. The controlled
source/runtime comparisons and independent expected amounts are documented in
[LOCAL_EVM.md](LOCAL_EVM.md).

Legacy v1/null-state public records retain their original unqualified meaning.
Public registry selection requires a preflight-state or execution-evidence v2
record with the exact source-owned immutable `profileRevision`. The shared profile
reference commits to that revision and the full selected registry entry, including
proxy implementation and linked-library identities. Adding an unrelated registry
entry cannot change an existing reference.

The public decoder extension admits only the specifically reviewed API metadata
trailer after the otherwise canonical single-command payload. It has a separate
interpreter identity; the legacy decoder remains strict. Quote metadata must agree
with the retained quote, and the complete unmodified calldata remains part of
prepared and transaction binding. The extension adds no sweep or other command
support. A real API response containing `0x00,0x04` remains outside the admitted
single-command profile.

## Acquisition and reconciliation

The Trading client fixes its HTTPS origin and allows `/quote`, `/check_approval`
and `/swap`, pins `x-universal-router-version: 2.1.2`, limits request/response sizes
and timeouts, records attempted requests, and performs no automatic retries.
Per-acquisition and client lifetime limits bound individual processes; they do not
authorize a fresh cumulative budget when a process restarts. Authorized live runs
use the durable request ledger/grant workflow described in
[LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md), which retains attempted requests
and actual cumulative counts. Approval responses and unsigned transaction
preparation are evidence, not execution instructions. `inspect-quote` requests
unsigned calldata without simulation and cannot produce advisory ALLOW.

Preflight state records hash-bound code, input balance, token allowance to Permit2
and Permit2 allowance to the router. A current snapshot does not guarantee future
state. The outcome collector fetches an independently retrieved transaction,
receipt, block, canonical-block observations, contract metadata/code and finality
observation with a bounded read-only method set. Missing EIP-1898 observations are
retained as errors; there is no latest-state replacement for a historical read.
The block-hash request form follows [EIP-1898](https://eips.ethereum.org/EIPS/eip-1898).

Reconciliation independently checks transaction/receipt/block/log identity,
factory-selected pool, token order, fee, exact runtime hashes, one Swap event and
the input/output Transfer edges and ordering. Input/output arithmetic uses raw
decimal strings and bigint. Actual gas uses retained `gasUsed × effectiveGasPrice`.
Receipt effects cannot establish an immediate post-transaction reserve.

The public proxy-token path also requires reviewed implementation/library identity
and the appropriate transaction-boundary observations. Matching proxy code or
block-end balances alone cannot establish the implementation that governed the
transaction or attribute a balance change. Missing or conflicting boundary evidence
remains incomplete or unsupported; the local plain-token profile is unchanged.

## Shared extension ports

`outcome-lineage.ts` exposes stable operation/policy, environment, account, asset,
profile, prepared-action and assessment references. Local and fork contexts require
instance identifiers even when addresses, chain IDs and genesis bytes coincide.
These are explicit recorded contexts, not authenticated environment attestations.

`maximumExecutableDebit` derives the admitted action's input debit from the complete
decoder and registered runtime semantics. Owner cap, agent request, executable
bound and observed debit are separate values. Extra commands or unqualified
semantics have no established bound. `settlementFacingFacts` exposes observed
binding, debit, gas, completeness, finality and unresolved exposure; its release
instruction is always `NONE`, and balance-snapshot incorporation is never inferred.

The local file journal uses a bounded hash-linked history, exclusive lock,
expected-head check, flushed temporary file and atomic rename. It is not a shared
capital database. F2 can reuse these interpreter/profile references; future F3
requires its own authenticated, atomic cooperative coordinator. The implemented
E1–E7 mapping and remaining responsibilities are in
[NEXT_FEATURES.md](NEXT_FEATURES.md).

## Portability

`aftercheck.outcome-package.v1` is additive to the historical export format.
`outcome-package.json` is the authoritative self-contained replay input; CLI exports
also include individual human-reviewable files. Replayers verify schema, artifact
hashes and bindings, recompute preflight and outcome, and reject supplied reports
that disagree—even if their surrounding hashes were updated.

Browser and Node use the same evaluator modules and native Web Crypto. Replay
uses the captured evaluation time. It does not refresh quote validity, allowances,
canonicality or finality. The current browser is a static workspace; a deployed
credential-bearing API proxy is not part of this implementation.

Journal exports are separate from legacy Outcome Package v1 exports. A retained
historical PASS can coexist with current journal invalidation and unresolved
exposure; replay never presents that historical report as renewed permission.
Prospective test-account templates and the fresh-quote workflow are documented in
[TESTNET_PREPARATION.md](TESTNET_PREPARATION.md).

Implementation references: [contracts/bindings](../../src/outcome-contracts.ts),
[advisory and outcome evaluation](../../src/outcome-engine.ts),
[runtime registry](../../src/outcome-deployments.ts),
[collection](../../src/outcome-collect.ts),
[portable replay](../../src/outcome-package.ts),
[developer interface](../../src/outcome-agent.ts), and
[browser workspace](../../src/outcome-workspace.ts). Additional interface sources:
[lineage](../../src/outcome-lineage.ts), [local persistence](../../src/outcome-journal-file.ts)
and [public token boundary](../../src/outcome-token-boundary.ts).
