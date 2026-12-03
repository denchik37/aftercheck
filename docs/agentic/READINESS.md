# F1 readiness — output protection and agent feedback

**4 December 2026.** The current F1 continuation adds an actual favorable-quote /
insufficient-protection experiment, a shared four-value comparison, machine-readable
agent feedback and normalized action/settlement ports. Existing reports, public
captures, the four earlier controlled cases and the retrospective inspector remain
preserved. The approved flagship direction is **Control Tower**, with the planned
**Tomorrow Is Payday** story; a multi-agent treasury coordinator and Control Tower
application are subsequent work.

## Exact source and scope

The sole repository is `denchik37/aftercheck`. This continuation started from the
actual open PR #47 head `11b1ff91c321c26e446623629736c8db16620ebd`, after inspecting
main `0f837b3188ac9c888cb38f50939cf351653753dc`, open PR #46 at
`d679597890c8d2e709e857bbb19a8f37046d5b33`, active branches and the final baseline
push/PR CI. PR #46 remains separate; no merge or deployment is included.

Functional source is
[`605f66881a5943be3421cd05993d93fed57492e8`](https://github.com/denchik37/aftercheck/commit/605f66881a5943be3421cd05993d93fed57492e8),
tree `3689d4488bbc1c982b169e5bdf13bd4514b838b1`, published on
`verification/f1-protection-gap`. Its identical local implementation tree was
committed as `9645abd37a4a459f7711445cb597b0281260c437`; publication metadata gives
the public commit a different identity. Development captures retain their original
dirty `11b1ff91` identity rather than being relabeled as this clean pin.

The [previous live readiness record](READINESS_LIVE_2026-12-03.md) is archived
verbatim, including its 602-test checkpoint and historical request accounting.
Current verification evidence is indexed in
[evidence/protection-gap-2026-12-04](evidence/protection-gap-2026-12-04/).

## Actual financial mechanism

The new experiment uses actual isolated chain-31337 executions with plain local
18-decimal assets, the reviewed one-hop fee-3000 profile and genuine local
QuoterV2 calls. It is not a public Trading API execution or a valuation claim.

| Exact raw output quantity | Positive control | Protection-gap case |
|---|---:|---:|
| Genuine quote | 996999005991991025 | 996997017979937173 |
| Owner minimum frozen before quote | 996000000000000000 | 996000000000000000 |
| Effective encoded minimum | 996000000000000000 | 990000000000000000 |
| Actual observed output | 996999005991991025 | 991059641994297716 |
| Advisory / scoped policy outcome | ALLOW_ADVISORY / PASS | DENY / VIOLATION |

A different local account actually moves the pool after the adverse quote. An
explicit isolated harness override then submits the denied transaction unchanged.
The receipt succeeds, exact binding is MATCH, and observed output remains above
the enforced floor while below the original owner requirement. The gap is
`6000000000000000` raw; the observed shortfall is `4940358005702284` raw.
Independent integer expectations, actual balance observations and complete offline
replays agree. The older case whose quote was already below its owner floor is
retained separately. See [F1_PROTECTION_GAP.md](F1_PROTECTION_GAP.md).

## Implemented interfaces

- `effectiveOutcomeOutputProtection` accounts for the complete admitted ABI and
  hop-price protection, checked arithmetic and infeasible bounds. It grants no
  runtime, liquidity or current-state qualification by itself.
- `operationFeedback` exposes quoted/owner/effective/observed amounts, exact signed
  differences and nonnegative deficits, stable per-check codes and evidence refs.
  Mismatched effects remain separate from the intended operation's observed output.
- `normalizedOutcomeAction` combines explicit environment/account/asset identity,
  immutable references, decoded input, qualified debit bound, current assessment,
  durable attempt uncertainty and conservative settlement observations. It reserves
  nothing and always returns no release instruction.
- The browser displays the four values and exports shared feedback. CLI feedback
  export recomputes deterministically without networking. The reference consumer
  actually chooses WAIT_FOR_PROTECTED_PROPOSAL on the genuine prospective adverse
  record while preserving the original policy and calldata.
- Public owner-plan acquisition now requires explicit `PUBLIC_APPROVED` disclosure
  before credential injection. This does not create a private Actions transport.

Detailed contracts and policy-layer distinctions are in
[FINANCIAL_FEEDBACK_AND_ACTION_PORTS.md](FINANCIAL_FEEDBACK_AND_ACTION_PORTS.md).
The required future ordering is supported prepared action → favorable current
preflight → atomic shared reservation → durable external handoff.

## Public operation and request budget

Original genuine public captures from phases 01–04 and their failures are unchanged. Phase 04
still replays as DENY with no observed execution: its returned deadline exceeded
frozen expiry, and requested headroom did not remedy that mismatch. Do not rerun
that spent plan, relax the policy or rewrite its calldata.

| Resource | Confirmed consumed | Ceiling | Remaining |
|---|---:|---:|---:|
| Trading API | 11 | 25 | 14 |
| Public RPC | 84 | 150 | 66 |
| Public approvals / swaps | 0 | Separate authority required | None authorized |

The previous 11/75 total is confirmed against the original ledgers. Nine additional
authorized prerequisite reads are retained privately; account-associated policy,
observations and captures are not public fixtures. The reviewed next acquisition
allocation is unused: at most 3 API / 25 RPC, with prior counts of 11 API / 84 RPC.
A later complete 31-RPC outcome collection would leave 10 RPC after maximum
acquisition; another full collection does not fit. Failed/interrupted dispatches
still consume budget.

Actual owner parameters and the private disclosure decision have been received.
The public repository's existing-secret owner-plan workflow cannot honor private
input/capture handling unchanged, and the existing API credential is not configured
in the private execution runtime. No owner operation was frozen or acquired while
that boundary remains unresolved. External prerequisites and exact public execution
remain separate owner-controlled steps. No new credential is requested.

## Release levels

| Level | Current position |
|---|---|
| Engineering foundation | Existing qualified F1 foundation plus additive financial-feedback/action ports |
| Controlled lifecycle | Actual original four cases plus the stronger protection-gap/positive experiment; source-specific verification recorded below |
| Prospective public lifecycle | Not complete: private acquisition path, current compatible preparation and separately authorized external execution/collection remain |
| Hosted product | Not deployed by this continuation |
| F2 monitoring / F3 coordinator / F4 Control Tower | Planned subsequent work; no completion claim |

Clean-source local verification and complete functional CI have passed, including
the Node, browser and actual local-EVM gates. The original browser cancellation
and successful isolated retry remain recorded in the
[CI evidence](evidence/protection-gap-2026-12-04/ci-605f668/summary.json).
The delivery change increases only that job's time limit from 12 to 20 minutes
after the observed slow dependency installation; all checks remain required.
Final delivery push/PR statuses must be read against their exact head, separately
from this functional-source verification. See [ACCEPTANCE.md](ACCEPTANCE.md) and
[CONTINUATION.md](CONTINUATION.md).
