# Outcome Contracts architecture

**Product upgrade dated 3 December 2026.** Outcome Contracts adds a prospective
operation record alongside the existing historical Router02 inspector. An Outcome
Contract is a versioned instruction/evidence record; it is not an onchain contract.

## Runtime boundaries

| Component | Authority and responsibility | Implementation |
|---|---|---|
| Shared evaluator | Parse frozen inputs, inspect quote/calldata, evaluate advisory preflight, reconcile retained observations, recompute packages. No network or execution authority. | `src/outcome-contracts.ts`, `outcome-quote.ts`, `outcome-router.ts`, `outcome-engine.ts`, `outcome-reconcile.ts`, `outcome-package.ts` |
| Local acquisition | Call fixed Trading API endpoints and explicitly configured read-only RPC. Keep credentials in the local process. | `src/outcome-trading-api.ts`, `outcome-agent.ts`, `outcome-preflight-state.ts`, `outcome-collect.ts`; `bin/outcome.mjs` |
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
creates a new quote revision and clears the previous preparation, assessment and
execution association. Browser edit/import sequence counters prevent old
asynchronous completions from replacing newer state; invalid input clears current
results and disables their export.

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
| Universal Router 2.1.2 on Sepolia | Official candidate address recorded; live pair, API-generated route and runtime qualification remain outstanding. A documented address alone cannot produce supported financial PASS. |
| UniswapX, V4, multi-hop/split paths, native wrap/unwrap, subplans, additional commands, allow-revert, embedded permits, contract/delegated accounts | Unsupported by the new profile. |

The trusted runtime registry comes from reviewed evaluator source. An imported
package cannot add a deployment or qualify its own token behavior. The controlled
source/runtime comparisons and independent expected amounts are documented in
[LOCAL_EVM.md](LOCAL_EVM.md).

## Acquisition and reconciliation

The Trading client fixes its HTTPS origin and allows `/quote`, `/check_approval`
and `/swap`, pins `x-universal-router-version: 2.1.2`, limits request/response sizes
and timeouts, records attempted requests, and performs no automatic retries.
The CLI allows at most three API requests per quote acquisition; the reusable
client's configurable lifetime limit cannot exceed 25. Approval responses and
unsigned transaction preparation are evidence, not execution instructions.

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

Implementation references: [contracts/bindings](../../src/outcome-contracts.ts),
[advisory and outcome evaluation](../../src/outcome-engine.ts),
[runtime registry](../../src/outcome-deployments.ts),
[collection](../../src/outcome-collect.ts),
[portable replay](../../src/outcome-package.ts),
[developer interface](../../src/outcome-agent.ts), and
[browser workspace](../../src/outcome-workspace.ts).
