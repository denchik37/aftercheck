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

## Generate, inspect and retain

```bash
npm run outcome -- create-testnet owner-parameters.json output/prospective
npm run outcome -- inspect-quote output/prospective/outcome-record.json output/inspected
```

PowerShell:

```powershell
npm.cmd run outcome -- create-testnet owner-parameters.json output/prospective
npm.cmd run outcome -- inspect-quote output/prospective/outcome-record.json output/inspected
```

Generation writes `policy.json`, `proposal.json`, their immutable `operation.json`,
an empty `outcome-record.json`, the supplied parameters, candidate identities and
operator notes. It records local prospective instructions; timestamps do not
prove chronology to an independent party.
The output directory must be new or empty, so generation cannot overwrite an
earlier frozen instruction set. Use new logical operation identifiers for a new
operation and retain any previous attempt in its existing journal.

The separate `inspect-quote` command uses the configured local Trading API key and
can retain an unsigned API-built transaction without simulation. It keeps all
approval and permit prerequisites. Its explicit missing-simulation finding means
it cannot establish advisory ALLOW. It does not rewrite returned calldata,
execute API-proposed approvals or lower the owner minimum.

Live commands require `AFTERCHECK_UNISWAP_API_KEY` and the owner-authorized
`AFTERCHECK_REQUEST_GRANT_FILE`/`AFTERCHECK_REQUEST_LEDGER_FILE` pair. Current
preflight-state collection also requires an explicitly authorized
`AFTERCHECK_RPC_URL`. Set these in the local environment, keep credentials out of
files and command history, and reuse the cumulative ledger across processes.
The paths identify a grant and durable accounting file; they do not authorize a
larger budget. The no-network generator needs none of these variables.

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
