# Preparing an owner-controlled Sepolia operation

`create-testnet` freezes actual policy and proposal files using the existing F1
schemas. It performs no network request and does not create an account, obtain a
quote, sign an approval or send a transaction. The recorded candidate is the
observed Sepolia USDC-to-WETH V3 route at fee `500` with Universal Router `2.1.2`.
Candidate identity is not a claim that the current operation has qualified.
The actual source/runtime qualification, acquired API command forms, failures and
current per-action limits are recorded in [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md).

## Explicit owner parameters

Create `owner-parameters.json` with the following fields. Account and recipient
must be the actual explicitly selected external test addresses; there is no
default account and the earlier read-only probe account is not an owner wallet.
Choose the owner minimum before acquiring this operation's quote.

| Field | Required value |
|---|---|
| `schemaVersion` | `aftercheck.testnet-parameters.v1` |
| `operationId`, `policyId`, `agentId` | Explicit local identifiers; agent label is not authenticated identity |
| `account` | Externally controlled disposable Sepolia EOA |
| `recipient` | Explicit intended output recipient |
| `amountInRaw` | Positive exact proposed test-USDC input as a canonical integer string |
| `maxInputRaw` | Separate owner maximum as a canonical integer string |
| `minOutputRaw` | Explicit owner-required WETH output floor as a canonical integer string; never inferred from a feasibility quote |
| `quoteMaxAgeSeconds` | Explicit integer from 1 to 3600; choose a current operating freshness requirement |
| `validForSeconds` | Explicit integer from 1 to 3600; creation time is assigned at generation and expiry is creation plus this value |
| `purpose` | Optional explanatory text |
| `reserveFloorRaw` | Optional required reserve; transaction-boundary evidence is needed to establish it |
| `maxGasCostWei` | Optional actual gas-cost ceiling; estimates do not establish it before execution |
| `approvalRequirement` | Optional `EXISTING_PERMIT2_ALLOWANCE` policy requirement for transaction-boundary provenance; omitted by default |

This is a copyable **incomplete skeleton**, not a valid owner instruction or a
ready-to-run file. Replace every `null` with an explicit owner value before using
it. Identifiers, addresses and raw amounts are strings; the two durations are
integers. The generator rejects the incomplete skeleton rather than substituting
an account or financial policy.

```json
{
  "schemaVersion": "aftercheck.testnet-parameters.v1",
  "operationId": null,
  "policyId": null,
  "agentId": null,
  "account": null,
  "recipient": null,
  "amountInRaw": null,
  "maxInputRaw": null,
  "minOutputRaw": null,
  "quoteMaxAgeSeconds": null,
  "validForSeconds": null
}
```

All financial integers stay exact strings. A proposal exceeding the supplied
owner maximum remains a denied proposal; the generator does not raise the cap or
clamp the amount. The selected input cannot exceed the supported Permit2 uint160
payment bound. No user-supplied network/router/token override is accepted by this
narrow generator. The general `create` command remains available for other
explicitly supported inputs.

The optional `approvalRequirement` is separate from the ordinary preflight
allowance observations. Leaving it absent does not bypass those checks. Including
it can make the final outcome UNKNOWN unless the stronger transaction-boundary
allowance-provenance condition is established. Reserve and actual gas conditions
likewise remain visible when their evidence is unavailable.

## Generate before acquisition

```bash
npm run outcome -- create-testnet owner-parameters.json output/prospective
```

PowerShell:

```powershell
npm.cmd run outcome -- create-testnet owner-parameters.json output/prospective
```

Generation writes `policy.json`, `proposal.json`, their immutable `operation.json`,
an empty `outcome-record.json`, the supplied parameters, candidate identities and
operator notes. It records local prospective instructions; timestamps do not
prove chronology to an independent party.
The output directory must be new or empty, so generation cannot overwrite an
earlier frozen instruction set. Use new logical operation identifiers for a new
operation and retain any previous attempt in its existing journal.

## Use the existing configured workflow

The existing GitHub Actions secret is the preferred acquisition path; there is no
need to obtain, paste into the browser or publish a new key. The current active
plan is the **spent phase 04 feasibility plan** and must not be rerun.

Published source `4f599c40955634999b84d8f7b6e813e9a443b607` introduced the owner-plan selector in
[`qualification-operation.mjs`](../../scripts/qualification-operation.mjs).
It reuses the strict `createTestnetOperation` generator, saves the original
`operation-before-acquisition.json`, then calls the same normal simulated
acquisition adapter used by the CLI. That selector passed its original offline
checks and complete CI. Source `605f66881a5943be3421cd05993d93fed57492e8`
adds explicit disclosure enforcement: owner mode requires `SIMULATED`,
`PREFLIGHT_V2` and `disclosure: PUBLIC_APPROVED` for this public-repository path.
The disclosure gate also runs before credential injection. Missing or
`PRIVATE_PENDING_REVIEW` decisions are refused; this is not a private artifact
transport. It retains the existing one-shot branch, cumulative ledger,
secret-isolation and publication-review gates. The new guard passed clean-source
local checks; its separate exact-source CI status is recorded in
[ACCEPTANCE.md](ACCEPTANCE.md). Owner mode has not been run for an actual owner account.
Its local prospective timestamps and labels do not authenticate consent.

Before a completed plan is placed in this **public repository**, the selected
account, recipient, policy values and captured evidence must be acceptable for
public disclosure. Review the final source and complete the plan on a new,
unused `qualification/f1-sepolia-*` branch. A push changing the active plan on
that branch can trigger real bounded acquisition, so do not publish a draft or
reuse the old branch/grant.

The following complete-shape plan is deliberately **incomplete and not runnable**.
Replace every `null` and `REPLACE_...` field, including every value inside
`ownerParameters`. `branch` must equal the actual new reviewed branch. Use a new
phase/grant ID, retain the original ceilings, and confirm cumulative usage before
assigning the grant. The 11 API / 84 RPC prior counts below include phase 04 plus nine subsequently
authorized private prerequisite reads. Those private observations are not public
fixtures. Include every later attempt before assigning a future grant.

```json
{
  "schemaVersion": "aftercheck.live-owner-plan.v1",
  "disclosure": null,
  "branch": "qualification/f1-sepolia-REPLACE_WITH_UNUSED_SUFFIX",
  "phase": "REPLACE_WITH_NEW_PHASE",
  "grant": {
    "assignment": "f1-live-2026-12-03",
    "grant": "REPLACE_WITH_NEW_GRANT_ID",
    "ceiling": {"TRADING_API": 25, "PUBLIC_RPC": 150},
    "previouslyConsumed": {"TRADING_API": 11, "PUBLIC_RPC": 84},
    "allocated": {"TRADING_API": 3, "PUBLIC_RPC": 25}
  },
  "priorEvidence": "https://github.com/denchik37/aftercheck/actions/runs/47206741362",
  "purpose": "Owner-supplied read-only Sepolia preparation; no execution authority.",
  "preparationMode": "SIMULATED",
  "rpcScope": "PREFLIGHT_V2",
  "ownerParameters": {
    "schemaVersion": "aftercheck.testnet-parameters.v1",
    "operationId": null,
    "policyId": null,
    "agentId": null,
    "account": null,
    "recipient": null,
    "amountInRaw": null,
    "maxInputRaw": null,
    "minOutputRaw": null,
    "quoteMaxAgeSeconds": null,
    "validForSeconds": null
  }
}
```

Set `disclosure` to `PUBLIC_APPROVED` only after the owner has actually approved
public account/policy/capture disclosure. A private choice means this public
workflow must remain unrun. GitHub artifacts in a public repository are readable
by signed-in repository readers, not only the owner; see
[GitHub artifact access](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts).
The local-client alternative below requires the existing credential already
configured in that private environment. Do not copy a secret out through public
logs/artifacts or request a new credential to bypass the boundary.

This acquisition grant allocates at most 3 API / 25 RPC requests. It grants no
public transaction or approval authority. With prior use 11/84, a maximum
acquisition plus one separate 31-RPC outcome collection leaves 11 API / 10 RPC;
there is no room for a second complete collection. Keep the actual resulting source SHA,
ledger, unchanged original operation, quote, prepared action, captured state and
reports. A failed or denied acquisition remains part of the evidence.

## Already configured local-client alternative

Live commands require `AFTERCHECK_UNISWAP_API_KEY` and the owner-authorized
`AFTERCHECK_REQUEST_GRANT_FILE`/`AFTERCHECK_REQUEST_LEDGER_FILE` pair. Current
preflight-state collection also requires an explicitly authorized
`AFTERCHECK_RPC_URL`. Set these in the local environment, keep credentials out of
files and command history, and reuse the cumulative ledger across processes.
The grant file contains the standalone `grant` object shown above, not the whole
owner plan or `active.json`. The paths identify that grant and a durable accounting
file; they do not authorize a larger budget. The no-network generator needs none of these variables.

After the actual owner-controlled account has the separately authorized external
prerequisites, acquire a fresh simulated quote through the ordinary command:

```bash
npm run outcome -- quote output/prospective/outcome-record.json output/quoted
```

Normal acquisition may still be unavailable or unsupported if the actual returned
route or whole command stream does not fit the admitted profile. Inspect the
actual decision and its reasons; never interpret HTTP success as execution
readiness. API calls remain subject to the applicable cumulative authorization
budget. These commands do not grant an additional request budget.

`inspect-quote` is an optional additional acquisition, not a mandatory step before
normal acquisition:

```bash
npm run outcome -- inspect-quote output/prospective/outcome-record.json output/inspected
```

It can retain unsigned API-built calldata without simulation while preserving
approval and permit prerequisites. Its missing-simulation finding prevents
advisory ALLOW. It does not rewrite bytes, execute proposed approvals or lower the
owner minimum. A complete inspection with public preflight costs another
allocation of up to 3 API / 25 RPC requests. Do not run both modes without
accounting for both acquisitions.

## Actual deadline limitation and observation budget

The actual phase 04 record was DENY. The `/swap` request specified deadline
`1796335026`, but returned calldata encoded `1796335032`, beyond the frozen
expiry `1796335031`. Requested five-second headroom did **not** solve that observed
behavior. Neither workflow mode nor an HTTP 200 response guarantees the custom
deadline will be honored. A fresh owner's explicit validity window may still
block a returned action. Inspect its actual deadline and preserve the decision;
do not retrofit the policy or alter the returned bytes.

At the confirmed phase 04 checkpoint, 14 API / 75 public RPC requests remain.
One fresh complete owner preflight needs 25 RPC requests and one complete
post-execution observation needs 31: **56 RPC requests**, leaving 19 before
other reads or failures. Adding a separate inspection to that baseline would
need another 25; a later full finality collection would need another 31. Neither
fits the 19-call headroom. Plan the required observations and grants before
running, including when to make the first post-execution collection. See
[CONTINUATION.md](CONTINUATION.md) for the current accounted continuation.

## External account prerequisites

Use only a disposable external test account with the selected test USDC amount
and sufficient Sepolia ETH for its separately authorized approvals and swap gas.
Aftercheck does not need its private key or seed phrase. ERC-20 allowance to
Permit2 and Permit2 allowance to the exact router must cover the proposed input
and the deadline under the supported wallet-funded path. The existence of an
API-generated approval transaction is not evidence that these allowances exist.

Capture the actual fresh operation in the [local journal](LINEAGE.md) before any
external handoff. A failed, expired or unknown advisory result is not a favorable
handoff. External public-testnet approvals and transaction submission still need
separate owner authorization. After execution, register the actual hash, collect
independent observations and replay the outcome; registration alone establishes
none of those financial conclusions.

An old quote, the earlier feasibility probe, a historical third-party transaction
or expired calldata cannot become this prospective operation by changing labels.
Regenerate a new operation with a fresh explicit owner decision when the validity
window is no longer appropriate. Preserve any previous attempt in its journal.
