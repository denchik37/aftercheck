# Outcome Contracts continuation

**Checkpoint: 3 December 2026, completed live qualification and verified engineering candidate.** Continue only in `denchik37/aftercheck`. Inspect actual main,
PR #47, active Outcome Contracts/qualification branches and their remote heads
before changing source. Use [READINESS.md](READINESS.md),
[ACCEPTANCE.md](ACCEPTANCE.md) and [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md)
for exact source identities and actual results. The final functional source is `4f599c40955634999b84d8f7b6e813e9a443b607`; its complete
Verify CI and independent clean local acceptance passed. Evidence publication is
tracked by the current PR head. No merge or deployment was performed.

The controlled lifecycle remains implemented. Genuine Trading API responses and
public RPC observations are now retained, with an explicit public v2 profile,
reviewed complete calldata semantics, local journal/settlement interfaces and
prospective input generation. The historical inspector and CRE remain separate.
This is the December product upgrade, not a reopened event submission. Keep public
material limited to Aftercheck and its permitted technical sources.

## Existing credential and remaining acquisition budget

The existing GitHub Actions secret has already supported authorized live
acquisition. A new API key is not the next missing input. Continue through that
reviewed workflow or an already configured local client; do not put credentials
in browser fields, source, artifacts or messages.

Phase 04 [run 47206741362](https://github.com/denchik37/aftercheck/actions/runs/47206741362)
completed at source `6c9246c1e20b3dc45c61b72f04702fbcef003c50`, tree
`e78c30de4b18515702417fede7b82429f4298708`. Its actual three HTTP-200 API responses
and twenty-five successful public RPC reads bring confirmed cumulative use to
**11 API / 75 public RPC requests**, including the earlier one-request credential
check. **14 API / 75 public RPC requests remain** within the existing ceilings.
Failed, timed-out or interrupted reserved attempts consume budget; restarting a
process or changing directories does not renew authorization.

Public CLI acquisition/collection uses `AFTERCHECK_REQUEST_GRANT_FILE` and
`AFTERCHECK_REQUEST_LEDGER_FILE` alongside the existing configured API/RPC
environment. Every subsequent grant must account for prior usage. The current
phase allocation does not also authorize uncounted retries or post-execution
collection. Refer to the live report for the latest confirmed budget checkpoint.

Plan at least **56 public RPC requests** for one complete future owner operation:
25 for fresh public preflight plus 31 for one post-execution collection. That leaves
19 requests from the current remaining 75, before additional checks or retries.
An extra full finality/reconciliation collection would need another 31 requests;
it cannot be assumed to fit that headroom. It requires an explicit budget plan,
including whether the first collection should wait for the intended finality
observation. Do not start automatic polling or silently exceed the cumulative
limit. A fresh quote acquisition also needs its own API allocation, up to three
requests under the normal CLI path.

The current `.github/qualification/active.json` is the **spent phase 04 feasibility
plan**. It must not be rerun. A separate owner-plan mode is published and verified at `4f599c40955634999b84d8f7b6e813e9a443b607`, but has not run
with actual owner inputs. It reuses `createTestnetOperation` and the normal simulated
acquisition adapter, saving `operation-before-acquisition.json` before the first
request. It uses the existing one-shot branch, request ledger, secret-isolation
and publication-review gates; it does not authenticate consent or authorize
execution.

Prefer that existing configured GitHub Actions secret for the eventual reviewed
owner run. Before putting a completed plan in this public repository, the owner
must accept public disclosure of the selected account, recipient, policy and
retained capture. An already configured local client remains an alternative;
obtaining or sharing a new key is not the default continuation.

The future `.github/qualification/active.json` shape is:

| Field | Future owner-plan value |
|---|---|
| `schemaVersion` | `aftercheck.live-owner-plan.v1` |
| `branch` | A new, reviewed, unused `qualification/f1-sepolia-*` branch matching the actual pushed branch |
| `phase`, `grant.grant` | New reviewed identifiers; never reuse phase 04 or its grant |
| `grant.assignment` | `f1-live-2026-12-03` |
| `grant.ceiling` | `{"TRADING_API":25,"PUBLIC_RPC":150}` |
| `grant.previouslyConsumed` | `{"TRADING_API":11,"PUBLIC_RPC":75}` as of the phase 04 ledger; update if any later authorized attempts occur |
| `grant.allocated` | At most `{"TRADING_API":3,"PUBLIC_RPC":25}` for this acquisition |
| `priorEvidence` | The phase 04 run/evidence reference |
| `purpose` | A truthful description of the owner-supplied read-only preparation |
| `preparationMode`, `rpcScope` | `SIMULATED`, `PREFLIGHT_V2` |
| `ownerParameters` | Completed `aftercheck.testnet-parameters.v1` object with the explicit owner inputs below |

[TESTNET_PREPARATION.md](TESTNET_PREPARATION.md) includes copyable incomplete
parameter and plan skeletons. Completing their placeholders, reviewing the plan
and arranging its budget are required before any push that triggers acquisition.

## Actual phase 04 result

The complete 602-byte action, quote metadata, public runtimes, USDC implementation
and linked library, and captured 6/18 token precision passed their relevant
checks. **Preflight was DENY**: the returned deadline `1796335032` exceeded the
frozen expiry `1796335031` even though `/swap` was asked for `1796335026`.
Five seconds of requested headroom did not remedy the observed custom-deadline
behavior. Inspect the actual returned deadline for every fresh owner operation;
its explicit validity window may still prevent qualification. Do not extend an
existing frozen policy or edit calldata to remove the violation.

The phase 04 record also retains unsigned inspection without simulation, zero
observed token/Permit2 allowance amounts and UNKNOWN stronger approval provenance.
No transaction was registered or executed and its outcome remains UNKNOWN. See
the [retained summary](evidence/live-2026-12-03/phase-04/summary.json) and
[feedback follow-up](../../FEEDBACK.md) for precise observations.

## Next indispensable owner inputs

The flagship prospective operation still needs an explicitly selected,
externally controlled disposable Sepolia account and the owner's actual financial
instruction. The feasibility address and one-raw-unit example minimum are not
those inputs.

Supply the following fields in `owner-parameters.json`, using
`schemaVersion: aftercheck.testnet-parameters.v1`:

| Input | Required owner decision |
|---|---|
| `account`, `recipient` | Actual disposable external payer and intended recipient addresses. No private key or seed phrase is needed. |
| `amountInRaw`, `maxInputRaw`, `minOutputRaw` | Separate proposed USDC input, owner input cap and owner-required WETH output floor, all exact raw integer strings. The minimum must be chosen before this operation obtains its quote. |
| `quoteMaxAgeSeconds`, `validForSeconds` | Explicit freshness and validity durations, each from 1 to 3600 seconds. The generator assigns fresh creation/expiry timestamps. |
| `operationId`, `policyId`, `agentId` | New logical identifiers; the agent ID is a supplied label, not authentication. |
| Optional policy fields | Preserve any explicitly required reserve, actual-gas ceiling or stronger allowance provenance; do not add or discard these merely to obtain a favorable verdict. |

The implemented no-network generator produces strict-schema policy, proposal,
operation and empty record files:

```bash
npm run outcome -- create-testnet owner-parameters.json output/prospective
```

PowerShell uses `npm.cmd` with the same arguments. See
[TESTNET_PREPARATION.md](TESTNET_PREPARATION.md) for all field definitions and
prerequisites. The output directory must be new or empty. No owner-filled parameter
file or generated owner-approved policy/proposal exists at this checkpoint because
those decisions have not been supplied. The tested generator is available; an
earlier probe cannot substitute for the missing owner instruction.

For a local workflow, retain the frozen operation in the [journal](LINEAGE.md)
before acquisition. The CI path instead saves `operation-before-acquisition.json`
first; it does not initialize a local journal. Import its complete result into a
new journal as `RECORD_IMPORTED` at the actual import time, preserving the original
operation artifact and recording no invented prior handoff events. Before any
external handoff, persist the exact current assessment/action in that journal.
Acquire only under an available authorized grant. Inspect
the actual account balance, both allowance layers, runtime/implementation identity
and current token eligibility. Unsigned `inspect-quote` can retain construction
but uses `simulateTransaction: false` and cannot produce advisory ALLOW. Continue
through normal simulated acquisition after separately authorized prerequisites
are resolved. An expired feasibility action is not ready-to-submit owner calldata.

## External execution remains a separate authority boundary

The external account needs disposable test USDC and sufficient Sepolia ETH for
any owner-authorized approvals and swap gas. Token allowance to Permit2 and
Permit2 allowance to the exact Universal Router must cover the selected action.
An API-suggested approval is neither an observed approval nor a recommendation
to grant an unlimited allowance.

Public approvals, spending signatures and transaction submission require their
separate explicit authorization and remain with the external wallet/executor.
Aftercheck does not acquire the wallet key, sign, broadcast or recover funds.
Persist a successful journal handoff record before contacting that executor.
Missing hashes, response timeouts and quote expiry retain unresolved exposure;
they do not authorize silent re-preparation of the same attempt.

After an authorized execution, register the actual hash, collect independent
observations with a sufficient accounted read-only budget, bind the exact action,
export and independently replay. Keep intent, binding, execution, support,
coverage, finality and policy verdict separate. Financial PASS and receipt success
never instruct release of shared capital or prove that a later balance snapshot
incorporates the debit.

## Remaining execution and release work

Engineering acceptance is complete at `4f599c40955634999b84d8f7b6e813e9a443b607`. The
[successful CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405) and independent clean run cover 602 tests, actual
clock regression, four controlled swaps, four fresh package replays and 59 browser
checks/eight downloaded-package replays. The original Anvil chronology and browser
harness failures are preserved with their verified repairs. No broad development
restart is needed before the actual owner operation.

1. Obtain the actual external account, original owner policy and acceptable public
   disclosure. Complete a new owner plan and a fresh unused cumulative grant.
2. Arrange only separately authorized external token/Permit2 prerequisites. Run
   the reviewed normal simulated acquisition. Check the returned deadline and
   every actual finding; no old feasibility action is executable owner evidence.
3. Persist handoff, externally execute only the separately authorized exact action,
   retain submission uncertainty and register its actual hash. Collect once with
   the planned 31 reads, then replay. Do not silently retry or assume finality.
4. Review PR #47 and obtain any separately required merge/deployment approval.
   After an authorized deployment, verify actual served source bytes, both browser
   journeys, mobile behavior and actual downloaded-package CLI replay. G4–G6/F2/F3
   remain future work; no monitor or capital coordinator is implied by these ports.

## Continuation prompt

> Continue only in denchik37/aftercheck from the actual current PR #47 head; inspect
> main, branches, CI and source before editing. The F1 engineering candidate at
> 4f599c40955634999b84d8f7b6e813e9a443b607 passed 602 tests, complete CI, actual controlled
> execution and local browser/replay acceptance. Retain all original live phase 01–04
> captures and failures. Confirm cumulative use 11 API/75 RPC, leaving 14 API/75 RPC;
> do not rerun the spent phase 04 plan or request a new credential. Obtain only the
> actual disposable Sepolia account/recipient, original raw input/cap/minimum,
> freshness/validity and acceptable public disclosure. Use the published owner-plan
> mode with the existing secret and a new reviewed single-use grant. Preserve the
> frozen original operation before quote acquisition; journal a later CI import at
> its actual import time. Check actual returned deadlines because headroom did not
> remedy the observed API mismatch. Public approvals and swap execution remain
> separately authorized external actions. After exact execution, collect within
> budget, bind, export and independently replay. Do not convert a feasibility probe
> or local test into prospective public evidence. Keep merge/deployment separate and
> leave F2 monitoring/F3 shared-capital coordination as subsequent work.
