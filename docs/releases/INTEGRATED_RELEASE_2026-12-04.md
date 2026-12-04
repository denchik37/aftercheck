# Integrated local release — 4 December 2026

**Integrated local product acceptance: PASS.** All four authorized features are
merged, actual-main CI passed, and two independent fresh checkouts reproduced the
application and its financial results. This record qualifies the exact product
source below. The documentation/evidence publication head requires its own CI
checkpoint in PR #50.

Aftercheck's Outcome Contracts, Integration Conformance, Capital Coordinator and
Control Tower are integrated on main. The original retrospective inspector and
portable package formats are preserved. Control Tower is the operator-facing
local application; Aftercheck remains the repository and underlying technology.

## Source and merge record

Qualified product source: `023e68985a858d48f6c71bc05d467d50fb2fbbaf`.
Tree: `ab5a4d48b45b561188a518fa4954ee5739df2084`.
See the [PR #50 release checkpoint](https://github.com/denchik37/aftercheck/pull/50)
for the documentation/evidence publication head, tree and verification status.
Release completion requires successful applicable CI for that exact head.
A commit cannot include its own SHA. Later source is not automatically qualified
by this record; compare the exact source identity and executed checks.

| Order | PR / component | Actual main merge | Candidate Verify: push / PR | Resulting-main Verify |
| --- | --- | --- | --- | --- |
| 1 | [#47 — Outcome Contracts](https://github.com/denchik37/aftercheck/pull/47) | `5197af8ba16c7d783fbf67344766b78206e861df` | [47406249128](https://github.com/denchik37/aftercheck/actions/runs/47406249128) / [47406259941](https://github.com/denchik37/aftercheck/actions/runs/47406259941) | [47407036550](https://github.com/denchik37/aftercheck/actions/runs/47407036550) |
| 2 | [#49 — Integration Conformance](https://github.com/denchik37/aftercheck/pull/49) | `29acb65c51763512a62e0fde419bde7ade2a2022` | [47407909542](https://github.com/denchik37/aftercheck/actions/runs/47407909542) / [47407920798](https://github.com/denchik37/aftercheck/actions/runs/47407920798) | [47408773557](https://github.com/denchik37/aftercheck/actions/runs/47408773557) |
| 3 | [#48 — Capital Coordinator](https://github.com/denchik37/aftercheck/pull/48) | `6fb00bdc416db112c4b72c0b950c69dda1f91bcc` | [47411700295](https://github.com/denchik37/aftercheck/actions/runs/47411700295) / [47411710886](https://github.com/denchik37/aftercheck/actions/runs/47411710886) | [47413243386](https://github.com/denchik37/aftercheck/actions/runs/47413243386) |
| 4 | [#50 — Control Tower](https://github.com/denchik37/aftercheck/pull/50) | `023e68985a858d48f6c71bc05d467d50fb2fbbaf` | [47414246142](https://github.com/denchik37/aftercheck/actions/runs/47414246142) / [47414257744](https://github.com/denchik37/aftercheck/actions/runs/47414257744) | [47416112069](https://github.com/denchik37/aftercheck/actions/runs/47416112069) |

Each earlier resulting main passed its applicable CI before the next PR advanced.
Every merge preserved history; the PR candidate tree matched the resulting main
tree. F2, F3 and F4 were retargeted to the actual verified base as necessary.
All six supplied historical source pins remain ancestors of the integrated main.
Dependency branches are preserved. PR #46 remains open and unmerged.

The [machine-readable release manifest](evidence/2026-12-04/release-manifest.json)
contains full feature heads, test-merge identities, trees, parent identities,
workflow references and evidence hashes. The dated original implementation and
acceptance records remain unchanged beneath the current release pointers.

## Focused integration corrections

1. **Pending to first inclusion:** the F1 journal now accepts a first inclusion
   only when the earlier transaction has no block hash, block number, index,
   receipt, block or canonical block claim. Partial/conflicting prior inclusion
   remains excluded; an already observed block change still requires invalidation.
   The exact F4 correction and two regression tests were promoted into F1 before
   its merge.
2. **Pending exposure:** the F3 exception accepts only matched, nonconflicting
   PENDING evidence with a null receipt. The full hold remains counted, with
   financial outcome UNKNOWN. Mismatch, conflict, unknown observation, reverted or
   unsupported terminal execution, invalidation and replacement ambiguity retain
   conservative dispute/freeze behavior. The exact F4 correction and two tests
   were promoted before F3 merged. F4's immutable handoff-reference correction is
   retained and its genuine pending recovery is reexecuted.
3. **Acquisition authority in CI:** automatic main pushes previously could invoke
   public-RPC CRE simulation using stored authentication. The existing simulator
   now requires explicit `workflow_dispatch` opt-in, default false. Automatic
   compilation and offline gates remain; all manual simulation cases and assertions
   remain available for separately authorized use. One new authority regression
   explains the root-count increase from **795 to 796**. Skipped public simulation
   is never counted as a pass.
4. **Corresponding source notices:** two nonexistent V3 source-tag links now use
   immutable official npm `gitHead` commits. npm release metadata, locked integrity
   values and official tarball URLs were matched; all nine retained license texts
   matched pinned upstream bytes. No contract source or runtime was changed for
   this correction.
5. **Shared files and practical entry points:** README, FEEDBACK and package-command
   conflicts use the already verified combined implementations. Every applicable
   regression and acceptance command is preserved. The first-run guide clones main;
   all five product entry points are present. Earlier roadmap and handoff records
   receive dated current-status pointers instead of rewritten history.

The final F4 tree adds no financial, application-runtime, browser or compiler
implementation change relative to the completed F4 application. No feature
development was restarted. [Pending amendment](../control-tower/PENDING_OBSERVATION_AMENDMENT.md)
defines the preview-version compatibility boundary: old buggy disputed-pending
packages require their original pinned implementation; no arbitrary store
migration or silent historical relabeling is supplied.

## Clean-main acceptance

Two new remote checkouts of the actual product merge independently installed
their dependencies. No prepared dependency directory, compiled contract or prior
output was copied into either checkout. Source identities and cleanliness were
recorded before and after each qualification.

| Gate | Actual final-source result |
| --- | --- |
| Root-only Node / TypeScript / both generated-asset checks | **796/796 PASS**, zero failures, cancellations or skips; isolated EVM dependencies absent |
| Documented verification after isolated setup | **796/796 PASS** again, with typecheck and both generated-asset checks |
| Preserved offline CLI gates | Historical demo, persisted public example, Outcome Contracts, optional CRE replay and conformance replay **PASS** |
| Six preserved browser suites | **PASS**: 40 parity cases; 75 inspector checks; 46 historical workspace checks plus 18 export replays; 103 Outcome checks plus 14 full CLI and 14 feedback comparisons; five conformance cases/download replays; 44 HTTP checks including 36 browser checks |
| Fresh local runtime qualification | **14/14 command stages PASS**, no failed or skipped command; source-proof, clock, gas, actual EVM, metadata, capital and Tower coverage preserved |
| Control Tower application/runtime | **6/6 PASS**, zero failures or skips, including genuine pending-to-included recovery |
| Control Tower desktop, mobile and narrow browser | **279 checks PASS**, 22 retained screenshots; zero external browser requests or page errors |
| Actual downloaded-package replay | **11 actual downloads**, all completely replayed in separate network-guarded processes |
| Documented startup/reset/replay commands | **PASS**: all 23 QA stages; three documented replay aliases; occupied-directory reset refusal preserves all 15 files; new directory creates a distinct fresh environment |
| Original F3 package compatibility | **8/8 historical packages PASS** in separate network-guarded processes; additional pending-operation export replay passed |
| Actual product-merge GitHub CI | [Verify 47416112069](https://github.com/denchik37/aftercheck/actions/runs/47416112069): all three jobs **SUCCESS**, exact source `023e6898`; [CRE 47416111854](https://github.com/denchik37/aftercheck/actions/runs/47416111854): compilation **SUCCESS**, public simulation **SKIPPED** |

The runtime steps include pinned source compilation/comparison, the actual local
clock and gas regressions, four original Uniswap executions, favorable-quote
adverse experiment and separate positive control, metadata suffix execution,
both capital demonstrations and Control Tower's six runtime/application tests.
These are overlapping check families, not additive totals of unique tests.

The retained commands, source/lockfile hashes, tool versions, exit statuses,
original logs and selected outputs are indexed in
[the release evidence directory](evidence/2026-12-04/README.md).
The current local browser prerequisite is independently recorded; earlier browser
installation failures and earlier source failures remain failures in their dated
records. The qualified platform is Linux. Native Windows, macOS and WSL2 have not
been independently qualified by this consolidation.

Both fresh acceptance runs completed without product changes or command retries.
The local run used Node 24.22.3, npm 11.19.1, Python 3.12.16 and Playwright 1.62.0.
Its separately verified Chromium 152.0.7977.0 executable came from the pinned
`@sparticuz/chromium` 152.0.0 package after the default browser CDN returned 403;
that prerequisite failure remains recorded. GitHub CI independently used Chromium
151.0.7922.34. The evidence records the exact executable hash and supplier integrity.
No alternate browser result is presented as a successful failed download.

## Independent financial acceptance

The balance, reserve, outstanding and available columns below are exact TEST-IN
units. Clock's 388,000 and 396,000 protection amounts in the stage labels are
TEST-OUT. Both assets use 18 decimals and integer raw-unit arithmetic. They are
fictional local assets and obligations, without fiat valuation.
An independent Python acceptance checker imports no Aftercheck financial code:
it decodes the retained fixed-layout local calldata, hash-bound balance calls,
canonical ancestry, transfer logs and committed commands. Complete strict product
replay is a separate required gate; retained evidence is not a consensus proof.

| Stage | Expected balance | Reserve | Outstanding | Available | Actual |
| --- | ---: | ---: | ---: | ---: | --- |
| Mandate activation | 1,000,000 | 400,000 | 0 | 600,000 | **Exact match** |
| Clock 388,000 protection denied | 1,000,000 | 400,000 | 0 | 600,000 | **Exact match** |
| Fresh Clock 400,000 accepted at 396,000 protection | 1,000,000 | 400,000 | 400,000 | 200,000 | **Exact match** |
| Echo 350,000 refused; Tide 200,000 accepted | 1,000,000 | 400,000 | 600,000 | 0 | **Exact match** |
| Clock observed, before qualified closure | 1,000,000 | 400,000 | 600,000 | 0 | **Exact match** |
| Qualified snapshot closes only Clock | **600,000** | **400,000** | **200,000** | **0** | **Exact match** |

Clock's fresh preparation keeps its frozen owner policy and earlier denied
history. Its initial 8,000 TEST-OUT protection gap is prospective, not a realized
loss. A successful receipt retains the full hold until a qualified snapshot
incorporates the debit and closes only Clock. The adopted 600,000 balance already
contains that debit; it is not subtracted again. Tide remains committed.

The **separate Clock-only pending recovery** retained 400,000 exposure before
and after first inclusion, then settled to balance 600,000, reserve 400,000,
outstanding zero and available **200,000**. That is a different scenario from the
three-agent final state. The independent 100-unit race accepted only one of requests
40 and 35 against capacity 60. **Echo won with 35**; its proven-unused hold was
cancelled before a separately ordered 40-unit Clock admission and execution.
That scenario ended at balance/reserve/outstanding/available **60/40/0/20**.

The independent checker passed 25 raw capacity comparisons for the original
capital Payday package, 35 for Tower Payday, 15 for pending recovery, 27 for the
race and **39 for the actual browser-downloaded capital package**. That unchanged
1,897,219-byte download has SHA-256
`89efecf01ef02841d73ebd5bfe5b1992cf393aab23efb2e0b9248ad389d1fb50`.

The **separate one-token adverse experiment** retains quote
0.996997017979937173 TEST-OUT, owner minimum 0.996, encoded minimum 0.990 and actual
output 0.991059641994297716. The protection gap is 0.006; actual shortfall is
0.004940358005702284. A matched successful transaction produces financial
VIOLATION. Its separate protected control returned quote and actual output
**0.996999005991991025**, with owner and encoded floors both **0.996**, and passed.
Independent integer V3 arithmetic reproduced both outputs and checked the receipt
and balance effects; 65 source-file hashes matched. Neither experiment is the
400,000-unit Clock timeline.

Two acceptance-helper development failures are preserved: a mistaken assumption
about a hexadecimal RPC chain value and an overly strict rejection of a legitimate
stale-revision refusal. Their corrections were qualified against retained inputs
and twelve explicitly synthetic negative controls, without modifying product
source or evidence. They are not added to the 796 application-test count.

## Run and demonstrate the application

Use the [complete Linux first-run guide](../control-tower/README.md) and
[operator click-through](../control-tower/DEMO.md). Git, Node 24 and npm are the
application prerequisites; Python/Playwright are needed only for browser tests.

```sh
git clone --branch main https://github.com/denchik37/aftercheck.git
cd aftercheck
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/outcome-local-evm --ignore-scripts --no-audit --no-fund
npm run setup --prefix scripts/outcome-local-evm
npm run compile --prefix scripts/outcome-local-evm
npm run verify
```

Terminal A creates a new disposable local treasury. Keep it running:

```sh
npm run tower:setup -- --session output/tower-demo-01
```

After `TOWER_SESSION_READY`, start Terminal B in the same repository:

```sh
npm run tower -- --session output/tower-demo-01 --port 4173
```

Open the printed `http://127.0.0.1:4173` origin and use its private access code.
In Mandate, save/review/activate payroll 250,000, suppliers 100,000 and buffer
50,000. In Agents, select **Register owner policies**, check Clock's protection gap, then
request its fresh protected preparation. Run Echo, then Tide. Inspect the denial
and actual client responses. The shortcut **Run agents** uses protected actions
and does not demonstrate the first denied preparation or execute a transaction.

Commit Clock handoff in the application, then explicitly use Terminal C:

```sh
npm run tower:execute -- --session output/tower-demo-01 --agent clock
```

Back in Operations, observe external execution, then reconcile the canonical
snapshot. The final Overview should show **600,000 balance / 400,000 reserve /
200,000 outstanding / zero available**. The app itself has no signing, approval
or broadcast command. Initial setup and the explicit executor are isolated local
test capabilities.

Download the actual operation, capital and conformance packages in Evidence.
Reproduce each from a separate process:

```sh
npm run tower:replay -- operation /absolute/path/to/operation-package.json
npm run tower:replay -- capital /absolute/path/to/capital-package.json
npm run tower:replay -- conformance /absolute/path/to/conformance-package.json
```

These commands recompute complete applicable outputs with acquisition disabled.
Replay grants no current capacity, reservation or execution authority. To reset,
stop the old setup/service, retain their files and start setup with a **new unused**
directory such as `output/tower-demo-02`; reuse of an occupied directory is refused.
Restarting only the UI preserves state while the original local chain remains
alive. A vanished chain is not recovered by restarting its old store.

For automated browser acceptance, use the separately pinned Python environment
and exact commands in the first-run guide. See the evidence command records for
all six preserved browser suites and the broader fourteen-step runtime gate.

## Remaining gates and release decision

The [complete 69-gate matrix](evidence/2026-12-04/gate-matrix.md) and its JSON
companion preserve G/OB/CF/CR/IN/CT distinctions.

| Scope | Achieved / remaining boundary |
| --- | --- |
| G0–G2; applicable OB/CF/CR/IN/CT local checks | Actual merged source, full applicable CI and two fresh local reproductions **PASS**. The matrix preserves each gate's historical scope and remaining boundary. |
| G3 / OB-02 / OB-08 | Genuine historical public acquisition/runtime evidence is preserved. Owner-controlled prospective public-testnet outcome and OB-08 remain unestablished. |
| G4 / CF-02 | The later genuine quote-only probe remains **VERIFIED_LIVE_SCOPED**: APPROVAL_REQUIRED / UNKNOWN / NOT_COMPARABLE / PARTIAL. No new acquisition, compatible current prepared action/runtime, second-environment full private-capture replay or full G4 is claimed. |
| G5 / CR-01–18 | Cooperative single-store local accounting. No global spending enforcement, cross-host consensus, arbitrary mixed-version migration or automatic reorg reconstruction. |
| G6 | Integrated local acceptance is scoped separately from **full G6**, which remains open. Hosting and public prospective prerequisites are not silently replaced by local tests. |
| Other release claims | No independent human security audit, production protection, sponsor acceptance or new event submission is established. |

New public RPC and Trading API acquisition budgets remained **zero**. Local EVM,
retained public-chain evidence, synthetic cases and previously authorized genuine
live acquisition remain separately labeled. Source, license, generated-output,
archive, transport and authority inspections are engineering review, not an audit
certification.

**Deployment:** none authorized or performed by this consolidation. The checked-in
DigitalOcean spec has automatic deployment disabled; the owner also confirmed
that current automatic deployment is disabled. That is owner-confirmed provider
configuration, not an independently authenticated dashboard attestation. Automatic
CI does not dispatch public CRE simulation.

**Release decision:** accept this integrated local application for personal use
and demonstration. All four requested merges and the product-source acceptance
are complete. Use the PR #50 checkpoint for the separately verified final
documentation/evidence head. Hosting, prospective public execution and broader
assurance require their own later scope and evidence; none is part of this release.
