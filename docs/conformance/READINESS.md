# F2 readiness — 4 December 2026

**Historical pre-probe checkpoint.** The [subsequent acceptance amendment](ACCEPTANCE_AMENDMENT_2026-12-04.md)
supersedes only the fresh-probe blocker and request accounting below. It records
CF-02 `VERIFIED_LIVE_SCOPED` with `APPROVAL_REQUIRED`, semantic `UNKNOWN`,
comparison `NOT_COMPARABLE` and `PARTIAL` evidence. Earlier verification remains
bound to its actual source; no private capture is published or rerun here.

**F2 engineering is a local, additive conformance capability. Full G4 acceptance
is blocked on a newly authorized genuine on-demand probe. No F2 deployment is
claimed.** The current owner request authorizes implementation, local tests and
engineering CI, but no new Trading API/RPC dispatch, merge or deployment.

## Source boundary

| Item | Exact identity |
| --- | --- |
| Repository | `denchik37/aftercheck` |
| Verified main at start | `0f837b3188ac9c888cb38f50939cf351653753dc` |
| F1 parent, PR #47 | `d59a3534a26c7711f9750ccdf9f4084af2316f10` |
| F1 tree | `159200077c5d36202eddc08cef14301ffd294976` |
| F2 branch | `feat/integration-conformance-monitor` |
| PR base | `feat/outcome-contracts`; [stacked draft PR #49](https://github.com/denchik37/aftercheck/pull/49) |
| Separate workstream | PR #46 remains untouched |

The inherited source and successful Verify runs `47310547935` and `47310557758`
were authenticated before editing. The first complete local verification source was
`000b661b6b3f8f0b1abaef57af404a580a601c89`, tree
`744d6b288f348c7b5da9746bd57116aa02de1244`. Subsequent changes before initial publication
only sanitized and completed documentation/evidence. The initial functional source is
`e8086fffd9fe7fdfe30bf07625597e7c9b0ae878`, tree
`f8ed729edcc3c908f532e1199115ced4ca53e1d5`.

Authenticated Git Data publication recreates commit metadata. The complete file
trees and modes are checked against local snapshots; the original local source
pins above are not relabeled as GitHub SHAs. The stacked PR records the resulting
public head, tree, source mapping and final exact-head push/PR CI. An earlier
unpublished documentation snapshot is excluded from publication. The later CF-07
test extension and Markdown presentation correction are recorded separately below.
F1, financial interpretation, comparison semantics and browser assets are unchanged.

## Current engineering verification

The first clean-source `npm run verify` passed **722/722** tests, **zero
failures/skips**, on Node **v24.22.3**, including TypeScript and deterministic
existing browser assets. A final CF-07 traceability check added direct positive
assertions for no-route, quote simulation rejection and ambiguous swap construction,
plus exact transport statuses. It changed only a test, not runtime behavior.
Clean source `f96de7dc4b1ee3b18cf0927bf137ca6ae8fc54fa`, tree
`97b1d42fb9ddd19c828e05c92342e4683159efb5`, then passed **723/723** with zero
failures/skips. A final export review then found active Markdown image syntax in
an otherwise valid synthetic upstream request ID. The presentation helper now
escapes Markdown controls while preserving original JSON/report values. Its
end-to-end regression and clean full verification at local source
`7bc64ccd9a34a6be6e3e09d83e0da6480462c5ce`, tree
`e7e17fed27720ae2f91c726b247ab0c3a7f66e61`, passed **724/724**, zero failures/skips.
The final suite contains **71 F2 tests plus 653 inherited tests**.
Earlier 712-test development verification preceded the independent regressions.

The clean local Compatibility browser run at `000b661b` passed **five states and five actual
download/replay cases**, desktop and mobile, with **zero external requests and
zero page errors** in Chromium **158.0.8127.0**. Its summary records the clean
source above. Desktop/mobile screenshots were visually inspected. The demo also
checks fixed independent expected statuses before publishing its summary.
Original browser assets remain **319,363 / 320,000 bytes** and no runtime or
development dependencies changed. [Machine-readable local record](evidence/local-verification.json).

## Published implementation CI

Published implementation head **`9d8951d42c910ea9adcb6e1a2e47ddfb55a6673c`**, tree
**`1fb8ebc7be4429e66dbeeec7608daf59083821e6`**, completed every required Verify job:

| Run | Actual source | Result |
| --- | --- | --- |
| [Push Verify 47331125381](https://github.com/denchik37/aftercheck/actions/runs/47331125381) | Exact published head | test, browser and outcome-evm **SUCCESS**, first attempt |
| [PR Verify 47331225834](https://github.com/denchik37/aftercheck/actions/runs/47331225834) | Merge `4a62229c0aced475f2a95a6b15ddaa85f801d093`, identical complete tree | test, browser and outcome-evm **SUCCESS**, first attempt |
| [Optional CRE 47331225908](https://github.com/denchik37/aftercheck/actions/runs/47331225908) | Same PR merge/tree | Actual SDK-to-WASM build **SUCCESS**; authenticated simulation **SKIPPED** by the PR event condition |

Both Verify runs passed **722/722** Node tests at that checkpoint. Browser gates
passed 40 complete browser/Node parity cases; 46 historical workspace checks with
18 actual export replays; 103 F1 workspace checks with 14 package and 14 feedback
comparisons; 75 inspector cases; five F2 states with five actual downloaded-package
replays; and 44 local HTTP/privacy checks, including 36 browser checks.

Each EVM job passed the public-source proof tests and actual clock regression,
executed four real disposable baseline operations, passed three protection-gap
tests with the actual positive/adverse/mover experiment and offline replay, and
executed the complete unchanged 602-byte metadata format. These are isolated local
transactions, not public-chain dispatch. The adverse outcome remains a financial
VIOLATION even though its transaction succeeded.

A second checkpoint at `4f9a2e92dd459d92820220583491db1837da2b5c`, tree
`4c6ab9e19a1782a2623030d3aaccf12256b5d562`, passed **723/723** and all the same
browser/EVM gates in [push 47332195860](https://github.com/denchik37/aftercheck/actions/runs/47332195860)
and [PR 47332202773](https://github.com/denchik37/aftercheck/actions/runs/47332202773).
PR merge `8f81288ad09a4d377308e3320bde1dbe574aaaf3` has the identical complete tree.
[CRE 47332202776](https://github.com/denchik37/aftercheck/actions/runs/47332202776)
built successfully and skipped authenticated simulation. No required job failed,
was skipped or was retried in either checkpoint.

That checkpoint precedes the final Markdown safety correction. The corrected
delivery receives a separate complete push/PR CI run. Its exact source,
**724-test** results, job/skip statuses and source-tree comparison are recorded on
[PR #49](https://github.com/denchik37/aftercheck/pull/49). Earlier runs are not
relabeled as validation of later files. Canonical report/package identities remain
unchanged by the Markdown-only rendering correction; derived text bytes are tied
to the source revision used to render them.

## Retained failures and resulting corrections

| Finding | Correction and regression |
| --- | --- |
| A later receipt was initially omitted from the requested comparison's chronology | Include execution acquisition and registration times; retain original F1 report but exclude later gas/finality claims and mark the earlier context conflicted |
| Exact prepared input below the frozen exact input could be described as compatible if the cap passed | Separate exact identity from cap-only policy denial; explicit expected/actual raw input and shared F1 finding |
| Recovery from bad runtime/version could be mislabeled unchanged | Recompute the previous assessment and compare observed semantic invariants before market fields |
| Equivalent proxy hex letter case could appear to be identity drift | Normalize byte representation for comparison only; original source bytes/digests remain distinct |
| API transport ignoring abort left durable timeout bookkeeping uncertain | Bound the bookkeeping wait and preserve the consumed RESERVED attempt without retry |
| Optional RPC fetch/body/cancel could ignore abort | Independent deadline around shared RPC call and bounded bookkeeping; no later dispatch after timeout |
| Grant could expire between quote and swap | Revalidate authorization immediately before every actual dispatch |
| Final directory rename could replace a concurrently created empty destination | Exclusive output-directory claim, pending marker and authoritative package last; interrupted publication remains incomplete |
| A file could become a FIFO between metadata inspection and open | Nonblocking no-follow descriptor open followed by regular-file/inode verification |
| An upstream request ID could become an active remote image in derived Markdown | Escape Markdown controls as literal text; end-to-end source/compare/export/replay regression preserves exact JSON evidence and safe HTML |

These are local development/review failures, not observed upstream incidents.
An initial chronology regression also had an incorrect test premise because the
controlled package's preflight and acquisition times were equal; the test was
replaced with an explicitly synthetic later-acquisition vector. Raw private review
records stay private; public tests preserve the applicable deterministic failures.

## G0–G6

| Gate | Current assessment |
| --- | --- |
| G0 baseline | Reviewed actual repository/checkpoint, official API/source semantics and narrow admitted profiles; access budget remains explicit |
| G1 F1 semantic freeze | Inherited stable F1 contracts/registry/decoder/lifecycle/debit/settlement ports; no shared-core amendment in F2 |
| G2 F1 controlled loop | Actual four-case EVM, protection-gap and metadata executions passed at the published F2 implementation pin; final descendant regression tracked separately |
| G3 F1 release candidate | Inherited genuine API/profile qualification. Owner-local public-testnet acceptance is a separate private record; public fixtures and deployment claims are not expanded here |
| G4 F2 acceptance | Local implementation and retained/synthetic verification available; **BLOCKED** for CF-02 fresh genuine probe; no full G4 claim |
| G5 F3 acceptance | Outside this branch; F2 neither implements nor certifies the concurrent coordinator |
| G6 integrated release | Not achieved by this branch; needs relevant accepted features, F4 integration, complete regressions and separate release authority |

## Levels 1–4

| Level | Assessment |
| --- | --- |
| 1 — implemented deterministic foundation | F2 contracts, baseline, comparison, package, CLI and isolated presentation are implemented and locally exercised |
| 2 — controlled execution/reproduction | F1 controlled lifecycle is inherited and regression-gated; F2 uses its actual retained inputs plus explicitly synthetic negative cases |
| 3 — prospective public-testnet lifecycle | Owner-local public-testnet acceptance is a separate private record. The public F2 inputs establish retained API qualification, not a newly executed F2 probe |
| 4 — hosted product | No new F2 hosted release, shared F4 application or deployment acceptance |

G4 is a feature-acceptance gate, not the same claim as Level 4 hosted delivery.
No audit, production protection, sponsor approval or event eligibility follows
from these engineering results.

## Remaining fresh-probe checkpoint

Current cumulative consumption is **23/25 Trading API** and **250/250 public RPC**.
The two unconsumed API calls are not a dispatch grant. No live request was made
while implementing this branch. Old grants and spent ledgers remain closed.

The smallest useful new observation is one `POST /quote` and, if its response is
usable, one `POST /swap` at `https://trade-api.gateway.uniswap.org/v1`, with router
version 2.1.2, a new frozen diagnostic operation, a normal simulated preparation,
no approval query, no retries and **zero RPC calls**. It uses the previously
qualified Sepolia USDC/WETH exact-input scope; a separately admitted alternate
pool is reported explicitly. The exact private account/template and fresh grant
are reviewed before dispatch.

Maximum resulting consumption is **25/25 API, 250/250 RPC**; no ceiling amendment
is needed for that narrow probe. The existing locally configured key is supplied
through `AFTERCHECK_UNISWAP_API_KEY` and HTTPS `x-api-key`, never a CLI argument or
artifact. Account-associated request/response, ledger and portable evidence are
private pending publication review. No signing, approval, broadcast, wallet timing
workflow or repeat swap is needed.

The expected result is actual new acquisition/preparation provenance, diagnostics,
exact budget accounting and independent offline replay, including honest failure
or unsupported outcomes. With zero RPC, current runtime continuity stays UNKNOWN.
It cannot establish a current favorable F1 preflight. If dispatch remains
unauthorized, CF-02 and full G4 remain blocked while the local retained-evidence
workflow remains usable.

## Next consumer

Start from the actual current branch and [CONTRACT.md](CONTRACT.md). Use
`compatibility-view.json` for F4, and keep F3 on unchanged F1 action/settlement
ports. Do not copy financial rules or consume a monitor result as current
admission. Preserve the existing retrospective inspector and historical reports.
