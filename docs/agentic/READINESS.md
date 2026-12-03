# Outcome Contracts readiness — live qualification continuation

**3 December 2026.** Genuine Trading API acquisition and the narrow Sepolia
execution profile are now demonstrated by retained read-only observations.
The controlled lifecycle remains verified. A matching owner-authorized public
swap and a deployed Outcome Contracts application have not been established.
The [earlier controlled readiness record](READINESS_CONTROLLED_2026-12-03.md)
is preserved verbatim as a historical checkpoint; its zero-live ledger and
credential instructions are superseded by this continuation.

## Repository and source identities

The sole repository is `denchik37/aftercheck`. Main remains
`0f837b3188ac9c888cb38f50939cf351653753dc`. The continuation descends from PR #47's
previous verified head `a2369e6a920eeb6f7df298499f00ea4cc0689f96`.
No merge, public transaction, approval or deployment was performed.

The live public-profile capture uses exact public source
[`6c9246c1e20b3dc45c61b72f04702fbcef003c50`](https://github.com/denchik37/aftercheck/commit/6c9246c1e20b3dc45c61b72f04702fbcef003c50),
tree `e78c30de4b18515702417fede7b82429f4298708`, on
`qualification/f1-sepolia-04`. Earlier acquisition commits and original artifact
identities remain in the [archive index](evidence/live-2026-12-03/archive-index.json).
Publication through Git Data changes commit metadata; identical source trees are
checked separately. Original capture/test identities are never relabeled.

The final functional correction is [4f599c40955634999b84d8f7b6e813e9a443b607](https://github.com/denchik37/aftercheck/commit/4f599c40955634999b84d8f7b6e813e9a443b607),
tree `002c1c7fbe811949e298b8e7201bcc01d942ed57`, on `verification/f1-live-final` and in the
continuation of `feat/outcome-contracts` / [PR #47](https://github.com/denchik37/aftercheck/pull/47).
Its [Verify CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405) completed **SUCCESS** in all three jobs:
Node/regression, browser, and isolated EVM. The final evidence/documentation commit
is a descendant of this functional pin; it does not change application behavior.
[Source-publication mappings](evidence/live-2026-12-03/source-publication.json)
retain exact local/public tree correspondence.

## Actual live qualification

The existing `UNISWAP_API_KEY` GitHub Actions secret was used only by the reviewed
acquisition step, mapped to `AFTERCHECK_UNISWAP_API_KEY`. The fixed endpoint was
Ethereum Sepolia PublicNode. The single-use workflow rejects repeated grants
before injecting credentials, records requests before dispatch, and performs
publication review and offline replay separately without that secret.

| Observation | Actual result |
|---|---|
| Genuine quote | Four retained Sepolia quote responses; CLASSIC USDC → WETH, one V3 pool, fee 500 |
| Prepared action | Exact `/swap` response: one `0x00` command, 602 complete bytes including the retained quote-ID trailer, zero native value, wallet payer |
| Public identities | Router 2.1.2, factory, Permit2, pool, USDC proxy/implementation/linked library and WETH runtimes pinned; current block-bound transfer eligibility and precision checked |
| Latest public preflight | **DENY**: deadline exceeds the original instruction. Simulation disabled and approvals unresolved remain independently UNKNOWN |
| Public execution | None; no owner-controlled prospective transaction or receipt is represented |
| Independent replay | Original phase 04 package reproduces DENY / unavailable binding / unknown execution and outcome with networking disabled |

Latest quote output is `21125897313699` raw WETH; encoded minimum is
`21020267827130`, for `1000000` raw test USDC. The one-raw-unit policy minimum
belongs to a deliberately illustrative feasibility probe, not an owner policy.
The requested deadline was `1796335026`, the encoded deadline `1796335032`, and
the frozen expiry `1796335031`. Five seconds of request headroom did **not** make
the API honor that boundary. The original policy and action are unchanged.

The public documentation address is a read-only input. Ownership, external
execution authority, financial consent and independent chronology are not inferred
from its use. See [the complete live record](LIVE_QUALIFICATION.md).

## Cumulative resource accounting

| Resource | Confirmed consumed | Authorized ceiling | Remaining |
|---|---:|---:|---:|
| Trading API | 11 | 25 | 14 |
| Public RPC | 75 | 150 | 75 |
| Public transactions / approvals | 0 | Not authorized | None authorized |
| Additional provider expenditure | 0 | 0 | 0 |

This includes the earlier one-request credential check and every retained phase,
including the phase 03 RPC error. Failed attempts are not refunded.
The [machine-readable accounting](evidence/live-2026-12-03/request-accounting.json)
is reconciled against all original ledgers. A future complete preflight plus one
public outcome collection needs 25 + 31 = 56 RPC requests, leaving 19 of the
current allowance. Another complete 31-read recapture would need a new budget
decision; a rerun does not reset the authorization.

## Source-bound verification

A fresh detached checkout at `6c9246c1` passed **599/599** Node tests, TypeScript,
reproducible browser assets, historical/controlled/CRE demos, 14 source-proof tests,
actual public runtime comparison (24/24), linked-library comparison, four actual
local EVM swaps and the separate full-calldata metadata experiment. The historical
browser passed 46 checks and 18 real exported-package replays.

The final clean checkout at `4f599c40` passed **602/602** Node tests with zero
failures/skips, fresh installs and source compilation, one actual clock-skew
regression, four actual swaps, and **59 Outcome browser checks / eight complete
browser-download CLI replays**. Four new complete packages assembled from those
actual swaps separately reproduced all original reports and independent raw
expectations, with exits 0/2/3/3. All 548 tracked files stayed byte-identical.
The [original QA summary](evidence/live-2026-12-03/verification-4f599c4/qa-summary.json),
[actual verification log](evidence/live-2026-12-03/verification-4f599c4/verify.txt),
[fresh package replay record](evidence/live-2026-12-03/verification-4f599c4/fresh-package-replay-summary.json)
and [browser evidence](BROWSER_ACCEPTANCE.md) retain those exact source identities.

Two real harness failures remain preserved: phase 03 CI correctly caught a one-second
Anvil/host chronology disagreement; the phase 04 Outcome browser harness incorrectly
required its expected visible refusal alert to be hidden. Both were corrected and
reproduced successfully at the final pin. The verifier's financial/chronology checks
were unchanged. The earlier failed runs are not relabeled as passing runs.

## Release levels and remaining gates

| Level | Status | Scope |
|---|---|---|
| 1 — Engineering foundation | Achieved in the implemented controlled and source-qualified public scope | Exact policy/intent, quote, whole action, advisory checks, profile/debit identity, durable attempt journal and replay |
| 2 — Complete controlled lifecycle | Achieved; final corrected source verified | Actual disposable execution, exact binding, independent effects, violations/unknowns and offline replay |
| 3 — Prospective public-testnet demonstration | **Not achieved** | Actual owner account and original policy, compatible fresh action, separately authorized external approvals/execution, public observations and complete replay package remain necessary |
| 4 — Hosted interactive experience | **Not achieved** | No new deployment or public-origin acceptance |

F2 can consume the versioned registry and existing complete decoder. F3 can
consume environment/account/asset references, profile-qualified executable debit,
assessment/attempt identities and conservative settlement facts. Full monitoring
and shared-capital coordination are not implemented. See [LINEAGE.md](LINEAGE.md)
and [NEXT_FEATURES.md](NEXT_FEATURES.md).

## Next owner input and release work

Supply a disposable Sepolia EOA and recipient, exact input/cap/minimum, and explicit
freshness/validity. The [preparation guide](TESTNET_PREPARATION.md) provides the
strict generator and reviewed one-shot owner-plan path using the existing secret.
No seed, private key or new API credential is required. An owner-approved policy
and executable owner transaction cannot be manufactured from missing inputs.

After fresh read-only evaluation, approve only the precise external prerequisites
and action you choose to perform. Preserve handoff uncertainty and register the
actual hash. Separate main merge and deployment authorization still apply.
[CONTINUATION.md](CONTINUATION.md) identifies only the remaining work.
