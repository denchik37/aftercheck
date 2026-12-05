# F1 protection-gap evidence — 4 December 2026

This index separates development captures, clean-source local verification and
CI. The financial interpretation is in [F1_PROTECTION_GAP.md](../../F1_PROTECTION_GAP.md);
current release boundaries are in [READINESS.md](../../READINESS.md) and
[ACCEPTANCE.md](../../ACCEPTANCE.md).

## Source identities

The clean verification uses public functional commit
`605f66881a5943be3421cd05993d93fed57492e8`, tree
`3689d4488bbc1c982b169e5bdf13bd4514b838b1`.
[source-publication.json](source-publication.json) records its identical tree with
local commit `9645abd37a4a459f7711445cb597b0281260c437` and the different publication
metadata. Development evidence retains baseline `11b1ff91` plus its captured
working-tree hashes; it is not relabeled as a clean run.

## Development evidence and retained failures

| Entry | Actual scope |
|---|---|
| [Attempt 01](dev-attempt-01.tar.xz) | Actual positive execution, followed by a harness object-prototype comparison failure; adverse execution was not completed. |
| [Attempt 02](dev-attempt-02.tar.xz) | Positive, separate market move and adverse swaps; three tests passed and both complete packages replayed with exits 0 / 2. |
| [Attempt 03](dev-attempt-03.tar.xz) | Repeated the actual experiment with complete prospective records persisted before execution; supplies the two new browser samples. |
| [Development browser](development-browser.tar.xz) and [summary](development-browser-summary.json) | 103 checks, 14 downloaded-package replays and 14 feedback comparisons on the recorded working tree. |
| [Reference-consumer audit](reference-consumer-audit.json) | Actual prospective record produces `WAIT_FOR_PROTECTED_PROPOSAL`; policy and calldata remain unchanged. |
| [First expanded regression failure](working-verify-failure.log) | 642/643 passed before the explicit static-publication allowlist update; preserved separately from the clean final result. |

[development-status.json](development-status.json) distinguishes each attempt.
[archive-inventory.json](archive-inventory.json) and the corresponding `.files.json`
maps retain archive and member hashes. The
[preservation audit](preservation-audit.json) checks earlier evidence unchanged;
the [publication audit](publication-audit.json) states its selected-artifact scope
and limitations. Correcting a harness or audit tool did not relax a financial rule
or overwrite earlier captures.

## Clean local verification at `605f668`

| Evidence | Observed result |
|---|---|
| [Node summary](verification-605f668/node-qa-summary.json) and [verification log](verification-605f668/verify.log) | 643 tests passed; typecheck, reproducible assets and all historical/Outcome/retained-CRE demos passed. |
| [Outcome browser](verification-605f668/outcome-browser-summary.json) | 103 checks, 14 actual downloaded-package CLI replays and 14 canonical feedback comparisons; retained phase 04 remains DENY with no observed execution. |
| [Historical browser](verification-605f668/historical-browser-summary.json) | 46 checks and 18 actual downloaded-package CLI replays. Both browser suites recorded zero offline requests and page errors. |
| [EVM summary](verification-605f668/evm-summary.json) and [protection-gap result](verification-605f668/protection-gap-result.json) | Fresh original four swaps and the separate three-swap protection-gap experiment; source/runtime, clock and metadata-execution gates passed. |
| [Post-capture review](verification-605f668/postcapture-summary.json) and [consumer audit](verification-605f668/reference-consumer-audit.json) | Complete fresh package replays and unchanged-record WAIT decisions; no new execution in this review. |
| [Retained public comparisons](verification-605f668/public-proof-final-summary.json) | Separate offline phase 01 runtime (24/24) and phase 02 library comparisons match pinned reviewed sources. These are distinct from the 14 constructed proof tests. |
| [Retained audit failures](verification-605f668/postcapture-audit-failure-notes.json) | Digest-prefix comparison and external-inventory lookup failures; corrected audit tooling, unchanged financial source and captures. |
| [Source comparison](verification-605f668/source-comparison.json) | All 664 tracked files unchanged; same HEAD/tree and clean status before and after. |

The clean [archive inventory](verification-605f668/archive-inventory.json) and
[source map](verification-605f668/source-map.json) locate original logs, command
metadata, captures, screenshots and file maps. Fresh dependency installation and
contract compilation reused the pinned upstream source checkout. The
[browser runtime record](verification-605f668/browser-runtime.json) documents reuse
of existing Python/Playwright and Chromium, without a fresh browser-download claim.

## Functional CI and retained cancellation

[Verify run 47219873476](https://github.com/denchik37/aftercheck/actions/runs/47219873476)
is separate from local verification. In attempt 1, the test and local-EVM jobs
passed. After a long runtime-dependency installation, the browser log reached
103 Outcome checks, 14 package comparisons and 14 feedback comparisons, but the
job hit its 12-minute timeout before the remaining report/privacy steps completed.
Those passing checks do not make the canceled job a successful CI run.

Only the canceled browser job was requested for retry; no live qualification plan
was rerun. **Attempt 2 completed successfully**, including the final report and
HTTP/privacy checks. The [CI record](ci-605f668/summary.json) indexes original
canceled/successful logs, job metadata, partial artifact summaries and artifact
digests. The complete upstream ZIPs retain GitHub's stated expiration dates;
the record does not claim that every CI ZIP is committed here.

The later delivery changes documentation/evidence and raises only the browser
job's time limit from 12 to 20 minutes after the observed slow installation.
Application code and all acceptance steps remain unchanged from the functional
pin. The final delivery push/PR statuses are separate checks against its actual
head; functional CI success is not a substitute for reading them.

## Public evidence and request accounting

These experiments use disposable local test assets and actual local QuoterV2
calls. They establish neither a new Trading API acquisition nor public execution,
custody, spending enforcement, shared-capital coordination or deployment.
The earlier [public live captures](../live-2026-12-03/README.md) remain unchanged.

[request-accounting-update.json](request-accounting-update.json) reports only
aggregate authorized use: **11 API / 84 public RPC consumed**, leaving
**14 API / 66 RPC** under the 25 / 150 ceilings. It adds nine authorized private
prerequisite reads to the earlier 11 / 75 accounting; it does not replace that
historical ledger. No new owner acquisition, public approval or public swap is
claimed. Private account identifiers, policy values, balances, observations and
detailed request ledgers are excluded from this public evidence set. The separate
unused acquisition allocation and external execution authority remain subject to
the current [continuation boundaries](../../CONTINUATION.md).
