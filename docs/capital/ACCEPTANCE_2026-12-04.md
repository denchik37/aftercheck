# F3 Capital Coordinator acceptance — 4 December 2026

**G5 is verified for the documented single-store local F3 profile.** Persistent
atomic admission, independent clients, actual matching execution, safe snapshot
settlement, process recovery and historical replay have completed at the pinned
implementation below. F4, G6, hosted release and production protection are not
claimed. The earlier `49f97fd` local success and failed push run remain separate
facts, with their original evidence retained.

## Scope and implementation

The supported deliverable is a persistent, atomic, advisory local capital lane
for cooperating agents, using the existing F1 profile registry, full prepared
debit, journal, current preflight and scoped settlement facts. The qualified
financial profile is the existing plain-token, single exact-input Uniswap V3
action through Universal Router 2.1.2 on the disposable local environment.

| Component | Delivered behavior | Evidence class |
|---|---|---|
| Identity and shared mandate | Exact environment/chain/account/input-asset lane; immutable operator policy and actor caps; explicit pause and frozen dispute state | Fixture-tested and controlled-verified |
| Persistent atomic admission | Actual Node SQLite, serialized writers, exact bigint capacity, durable idempotency, same-transaction authoritative F1 journal | Independent process-tested |
| Handoff and uncertainty | Durable attempt/action binding; no expiry after handoff; lost-response/restart recovery; no implicit rebroadcast | Independent process-tested and controlled-verified |
| Financial settlement | Matching successful execution remains held until qualified snapshot adoption closes it atomically; no second debit | Fixture-tested and actual controlled-verified |
| Three reference clients | Independent Clock, Echo and Tide processes; real deterministic triggers, local quotes, prepared actions and consumed refusal | Actual controlled-verified |
| Historical evidence | Separate coordinator package and F1 dossier; deterministic recomputation in separate guarded processes | Fixture-tested and actual controlled-verified |
| Operator/F4 ports | Authenticated state/events/export, exact view and attention, mutation SDK, read-only CLI | Process-tested; F4 application remains planned |
| Public coordination, hosted product and deployment | No new public acquisition or execution, no hosted coordinator/F4, no merge or deployment | Not performed or claimed |

The source is stacked on F1 `d59a3534a26c7711f9750ccdf9f4084af2316f10`
(tree `159200077c5d36202eddc08cef14301ffd294976`). F3 does not modify existing
F1 financial modules or browser assets relative to that base. PR:
[denchik37/aftercheck#48](https://github.com/denchik37/aftercheck/pull/48),
`feat/capital-coordinator` targeting `feat/outcome-contracts`. Main and the
separate F1/F2 work are not merged or rewritten by this delivery.

## Exact source and verification

| Record | Exact identity / result |
|---|---|
| Qualified implementation | `58c1e8942f89988621b42f688d215b5116d6b56b` |
| Implementation tree | `d5440259adee040e6699e725aa4afbadbed0427a` |
| Clean local complete verification | **697 passed, 0 failed/cancelled/skipped**; typecheck and browser asset reproduction passed |
| Exact-head push Verify | [47334029098](https://github.com/denchik37/aftercheck/actions/runs/47334029098): **SUCCESS**, Node/CLI, browser and full controlled EVM jobs all passed |
| PR Verify associated with the same head | [47334039098](https://github.com/denchik37/aftercheck/actions/runs/47334039098): **SUCCESS**, all three required jobs passed |
| Optional CRE | [47334039280](https://github.com/denchik37/aftercheck/actions/runs/47334039280): WASM build **SUCCESS**, authenticated simulation **SKIPPED** |
| Fresh corrected-source controlled run | Clean root/harness installations, fresh pinned compilation, actual gas regression, both F3 scenarios and four guarded replays passed; all 808 tracked-file hashes unchanged |
| Retained direct browser and operator CLI evidence | Source `49f97fd2dcf177af80771cf7eec183bc731bed99`; unchanged browser/F1/core coordinator paths, with complete browser/CLI CI repeated at the corrected source |

This record pins execution artifacts to their actual implementation source.
Documentation/evidence-only follow-up commits and their own CI are identified
in PR #48; an older artifact is never relabeled as execution of a later commit.

The clean-install runtime is Linux, Node `v24.22.3`, built-in SQLite `3.54.1`.
Browser verification uses Python `3.12.16`, pinned Playwright `1.62.0` and
Chromium `158.0.8127.0`. Native Windows F3 execution is not verified; the
documented `npm.cmd` path avoids changing PowerShell execution policy.

The complete `npm run verify` covers strict type checking, native browser asset
reproducibility and the Node test suite. The browser build remains 25 assets,
319,363 bytes, source digest
`6f0fd85fc9268ea1bd2ef06a0f28921856eae4ca64b57831ab8b000fd34f58c1`.

| Existing functionality | Executed result |
|---|---|
| Retrospective CLI and retained public example | PASS, VIOLATION and reserve UNKNOWN remain distinct; retained public example reproduces |
| Existing F1 outcome CLI | All four complete controlled packages recompute offline with expected binding/execution/verdict |
| Optional corroboration CLI | Five retained cases reproduce expected MATCH/MISMATCH/UNAVAILABLE without changing core results |
| Browser/Node core parity | 40 complete cases passed |
| Retrospective workspace | 46 checks and 18 exported-package replays passed |
| Outcome Contracts workspace | 103 checks, 14 full-package replays and 14 feedback comparisons passed |
| Offline report inspector | 75 checks passed |
| Local HTTP inspector/privacy | 44 checks, including 36 browser checks, passed |
| Runtime/source comparison | 14 tests passed against fresh pinned contract compilation |
| Original actual F1 executions | Four swaps: PASS, financial VIOLATION, binding-mismatch UNKNOWN and reserve-evidence UNKNOWN |
| Actual protection gap | Three tests and three actual swaps; adverse and positive complete packages retain independent offline byte parity |
| Complete metadata format | Actual unchanged 602-byte calldata executed with the expected supported result |
| Local clock and setup-gas regressions | Actual negative controls plus corrected controls; see preserved failures below |

Browser request logs contained only loopback requests, with zero evaluation,
post-import or offline requests and zero page errors/dialogs. The retained
browser evidence includes 89 screenshots; 11 were directly inspected across
desktop, mobile and 320px layouts. One minor rendering observation remains:
decorative arrow pseudo-icons on Outcome sample buttons appear as missing-glyph
boxes in that local Chromium/font runtime. Labels and actions remain usable.
This is existing F1/inspector qualification, not a new F4 UI claim.

## Actual financial demonstrations

All display amounts in this section are plain local test-token units with 18
decimals. They are not USD, USDC, real payroll, customer liabilities or savings.
Independent expectations are retained before execution and checked against
actual receipt transfers, token balances, qualified observations and replay.

### Tomorrow Is Payday

| Stage | Accepted balance B | Reserve F | Outstanding H | B − F − H | Result |
|---|---:|---:|---:|---:|---|
| Initial snapshot | 1,000,000 | 400,000 | 0 | 600,000 | Exact initial budget |
| Clock requests 400,000 | 1,000,000 | 400,000 | 400,000 | 200,000 | Accepted |
| Echo requests 350,000 | 1,000,000 | 400,000 | 400,000 | 200,000 | Refused: insufficient capital; unchanged owner policy |
| Tide requests 200,000 | 1,000,000 | 400,000 | 600,000 | 0 | Accepted |
| Clock executes successfully; no new snapshot yet | 1,000,000 | 400,000 | 600,000 | 0 | Hold remains against the earlier balance basis |
| Canonical post-execution snapshot adopted with Clock closure | 600,000 | 400,000 | 200,000 | 0 | Clock closed; Tide remains outstanding |

The measured Clock input debit is exactly
`400000000000000000000000` raw units. Its measured output credit is
`398784096490231969549054`. Expected output and allowances do not credit the
input-capital lane. Receipt success/financial PASS alone never closes the hold.

### Independent 100-unit race

Two distinct processes begin their hold request after the preparation barrier.
The treasury balance is 100, the reserve 40 and available strategy capacity 60.
Clock requests 40 and Echo 35; exactly one can commit. Either winner is valid.
The losing stale request rereads and obtains the actual insufficient-capital
decision rather than receiving a second independent budget.

The separately checked 40-unit settlement sequence ends at **balance 60,
reserve 40, no outstanding hold and available capacity 20**. If Echo wins the
race, its proven unused hold is explicitly canceled before a separately labeled
ordered Clock settlement. That continuation never rewrites who won the race.

The final clean local run at `58c1e894` observed Clock win the race. Its identities
are:

| Scenario | Actual transaction | Coordinator package digest |
|---|---|---|
| Tomorrow Is Payday | `0x00135fb0097e57ebc1e6ed9abe748f561d6dc49debb2cecaf44dd663bbdc4e9b` | `0xac0c96ae0c322d4d1be18c04dfece58adb9f24dddb3743d17a28847c2dd813b8` |
| Independent 100-unit race | `0x0d0c84e90c608963634cf7d4309cccf46cb968fe963570ea297d69acfae1c33d` | `0x5e6c14bb688611114dee26d9493dd8973146a0d3c3399cbebd40185efd8d1643` |

The separate F1 package file SHA-256 values are
`0e9e9b64c6a349d12735819f639f00778d34595b3b70eb238152b0b0218d84c8`
(Payday) and
`4adb7835adeda89284401a5e22977ad2cbeb061c3265df83d423a34612c4561d`
(race). These are file checksums, distinct from coordinator package digests.

Both coordinator packages and both separate F1 dossiers reproduce in four
separate processes with network entry points guarded and filesystem writes
prohibited. The replay has no active store dependency and establishes no current
balance, reservation, finality or execution authority.

## CR acceptance matrix

**SYN** means explicitly synthetic financial input through the real engine;
**PROC** means actual SQLite/filesystem and independent Node processes;
**LOCAL** means actual disposable EVM/Uniswap execution, local quote and observed
balances. A PROC test can use SYN financial observations; it is not a fabricated
public execution. All listed test paths are part of the delivered source.

| Gate | Actual verification and result | Class |
|---|---|---|
| CR-01 | `capital-store.test.mjs` races independent 40/35 clients; real demo repeats with actual local quotes/actions. Exactly one committed winner. | PROC, LOCAL |
| CR-02 | `capital-contracts` lane identity excludes policy/agent partitions; owner/actor checks and policy activation cannot duplicate capital. | SYN |
| CR-03 | Equal addresses in different environment/source identities remain isolated; synthetic namespace cannot impersonate actual local evidence. | SYN |
| CR-04 | Same key/payload recovers one historical result plus current state; changed payload throws conflict. Lost committed response is exercised. | PROC |
| CR-05 | Stale policy/journal/quote/action/snapshot/revision cannot admit or hand off. Actual commit-window crossing succeeds only inside the verified interval; expiration rolls back. | SYN, PROC |
| CR-06 | Missing snapshot yields unavailable/null capacity; raw hash context, runtime, age and canonical conflicts are checked. No producer-derived balance is trusted. | SYN, LOCAL |
| CR-07 | Independent bigint oracle covers amounts above 2^53, uint256 limits, wider aggregate holds and exact signed deficits. | SYN |
| CR-08 | Cancellation/expiry release only unused pre-handoff holds; actual expiry deadline and outstanding-policy block are asserted. | SYN, PROC |
| CR-09 | Durable handoff and F1 journal survive real process loss/reopen; expiry cannot release an attempted operation. Missing receipt/replacement keeps exposure. | SYN, PROC |
| CR-10 | Attempt binding and permanent transaction association reject duplicate use, including after an earlier closure; conflicting exposure is disputed. | SYN |
| CR-11 | Exact terminal evidence and actual successful execution both retain the hold before snapshot incorporation. | SYN, LOCAL |
| CR-12 | Qualified ancestry/inclusion closes atomically with adopted balance; arithmetic-only/missing-inclusion closure is rejected. Final available 20 and zero in the two actual examples. | SYN, LOCAL |
| CR-13 | Concurrent observed debit produces an exact visible deficit if admission wins first; no false attribution of external transfer to an agent. | SYN, PROC |
| CR-14 | Missing receipt/replacement ambiguity, direct or bundled invalidation and stale canonical contradictions preserve/restore disputed exposure and freeze as appropriate. Automatic reconstruction remains unavailable. | SYN |
| CR-15 | Actual independent processes race snapshot adoption with admission and qualified closure; expected revisions prevent stale overwrite or double debit. | SYN, PROC |
| CR-16 | Real lock contention, bounded busy failure, lost response after commit, uncommitted process crash and reopen/idempotent recovery preserve exact state. | PROC |
| CR-17 | Authentication before lookup, operator/agent/ownership checks, unsafe filesystem paths and immutable SQL identities are exercised. Common-lane visibility is deliberate. | SYN, PROC |
| CR-18 | Old history independently replays without a store/current authority. Six fully rehashed semantic tamper families and weakened time-bound claims are rejected. | SYN, PROC, LOCAL |

Tests: [contracts](../../test/capital-contracts.test.mjs),
[observation](../../test/capital-observer.test.mjs),
[persistent processes](../../test/capital-store.test.mjs),
[independent adversarial expectations](../../test/capital-adversarial.test.mjs),
[clients](../../test/capital-agent.test.mjs), and
[operator CLI](../../test/capital-cli.test.mjs).

## Integration and Control Tower mapping

| Gate | Achieved scope | Remaining boundary |
|---|---|---|
| IN-03 | Refreshed F1 action cannot inherit the original held action; old journal cannot roll back current state | Synthetic negative case, same real F1/F3 implementation |
| IN-04 | Independent processes share one atomic lane; actual three-client story and simultaneous race | One local authoritative store |
| IN-05 | A delayed matching successful synthetic execution remains financial VIOLATION while its observed debit settles correctly | F3 adverse settlement is synthetic; separate actual F1 adverse execution remains actual local evidence |
| IN-06 | Missing/replaced/invalidated observations preserve exposure; canonical contradiction freezes the lane | Automatic reverted/replacement/reorg recovery unavailable |
| IN-07 | Coordinator and F1 dossier independently replay with networking guarded and no active database | Historical conclusion only |
| IN-08 | Complete existing Node/CLI/browser/controlled regressions executed | Authenticated optional CRE simulation is skipped; retained replay/build are distinct |
| IN-09 | Actual source/history/artifact/credential/license review; no browser authority expansion | No deployment or production security claim |
| CT-02 | Immutable mandate activation, reserve and per-agent caps; operator-only approved operation | No graphical obligation/mandate editor |
| CT-03 | Pause/resume, immutable revisions and outstanding hold protection | Frozen reconstruction not implemented |
| CT-04 | Three actual independently launched clients with real deterministic trigger logic | Trigger inputs are explicitly local demonstration inputs |
| CT-06 | Echo consumes actual refusal and waits under unchanged owner policy | UI feedback/editor remains F4 work |
| CT-07 | Persistent exact atomic lane, process race/restart, actual 400k/350k/200k story | Advisory, no wallet enforcement |
| CT-08 | Actual matching execution retained until qualified atomic snapshot closure | Local canonicality, no public consensus finality |
| CT-09 | Both actual export formats independently replay | No complete F4 download UI |
| CT-10 | SDK/view/events/CLI provide tested integration inputs | Integrated Control Tower UI is not complete |
| CT-11 | Component source, tests, privacy, provenance and licenses reviewed | Full integrated delivery/event/deployment acceptance is not claimed |

The completed checks establish G5 for this qualified persistent local F3 scope.
G6, full CT-10/11 and Level 4 hosted product acceptance remain unachieved. No new
F2 monitoring qualification is inferred.

## Preserved failures and corrective decisions

1. **Development commit-time failure.** The first demo executed Clock, but
   observation persistence retried until failure because a complete journal
   evaluation had to fit one wall-clock second. The fix consumes F1's existing
   exact valid-through interval and performs final cheap checks before commit.
   Actual second crossing and expired-bound rollback tests pass. The original
   failure remains in [development evidence](evidence/development/initial-observation-failure.json).
   That first run did not capture exact source hashes; none are invented.
2. **Published setup-gas failure.** Push Verify
   [47331155639](https://github.com/denchik37/aftercheck/actions/runs/47331155639)
   at `49f97fd2dcf177af80771cf7eec183bc731bed99` failed in initial local liquidity
   setup; its Node/browser and earlier F1 EVM checks passed. The same-head PR
   [47331163094](https://github.com/denchik37/aftercheck/actions/runs/47331163094)
   passed, as did the separately retained clean local run. These outcomes are
   preserved rather than treating one green run as resolution.
3. **Actual gas reproduction and correction.** With identical pre-mint state,
   calldata and an estimated gas limit of 348,936, the same timestamp succeeds
   using 319,857 gas. Changing only inclusion to the next second fails using
   344,256; an actual call trace identifies the nested pool's out-of-gas error.
   The same later timestamp with a bounded 1,000,000 setup allowance succeeds
   using 324,256. The timestamp requires 4,399 additional actual gas. This
   reproduces CI's exact failed receipt usage; the original CI trace was not
   retained, so its causality is consistent with the reproduction rather than
   independently traced. The correction changes only disposable setup gas,
   adds this three-branch real regression to CI, and never retries a failed
   product operation or weakens a financial assertion.
4. **Adversarial corrections.** Independent tests exposed closure invalidation
   hidden by a bundled re-observation and canonical contradiction checked only
   after age rejection. The engine now restores disputed exposure and processes
   coherent contradictions before freshness admission. Both regressions remain.

## Material design choices and limits

The authoritative F1 journal is stored in the same SQLite transaction as its
reservation; JSON files are exports. This deliberately avoids pretending a
database write and separate file write form one atomic handoff. No new backend
service, database package or financial interpreter was introduced.

The supported observation model is local canonical state with a pinned plain
token runtime and exact parent/inclusion chain. Public finalized snapshots are
not newly acquired. Reverted attempts, replacement ambiguity and invalidated
closure remain disputed/frozen until a separately qualified recovery mechanism
exists. All new policy activation/revision waits for outstanding holds; this
MVP does not attempt to prove a policy edit compatible with live commitments.

This is one local cooperative lane, not custody, spending enforcement,
multi-host/tenant isolation or proof of global exclusivity. The provider,
filesystem and local clock are within the stated trust boundary. Receipt logs
are not a complete state proof, and a block-end balance is not generic
transaction-boundary attribution. Details are in [SECURITY.md](SECURITY.md).

Bounds remain explicit: 64 outstanding commitments, 512 events, 8 MB package,
2 MB observation, 256 parent headers and bounded busy/client/transaction time.
No compaction or automatic reconstruction discards unresolved exposure.

New Trading API requests: **0**. New public RPC requests: **0**. No new public
transaction, paid resource, external submission, merge or deployment was
performed. Existing historical public evidence remains independently labeled.

## Reproduce and integrate

Use the [local quickstart](README.md) to install pinned tools, compile reviewed
contracts and run `npm run demo:capital`. It creates independent actual clients,
two separate local environments and guarded offline replay. Inspect `capital
view`, `capital events` and `capital export` against the generated scenario.
Later reads may correctly report stale snapshot/expired-unused-hold attention;
that does not retroactively change the historical run or silently release Tide.

Use the [F4 handoff](F4_HANDOFF.md) for exact commands, return variants,
idempotency recovery, immutable policy boundaries and sample event/operation
paths. It distinguishes running agents from requesting external execution.

### Durable evidence index

| Archive | Source and contents | Bytes | SHA-256 |
|---|---|---:|---|
| [capital-58c1e89.tar.xz](evidence/2026-12-04/capital-58c1e89.tar.xz) | Final corrected local execution, both coordinator/F1 exports and replays, raw gas failure/controls, source/compile manifests and logs; 73 files | 110,028 | `f92eb1c5787f9fd2cec4713fa4777e9fe96437d1d4cb09d452721a8fd5ac528f` |
| [verification-58c1e89.tar.xz](evidence/2026-12-04/verification-58c1e89.tar.xz) | Final clean installation, 697 tests, CLI results and source/hash manifest; 14 files | 28,076 | `6a865efe1901cae96d4b9082e7b0d06d20ef128d13e52fcf8adde85b4e76f7a2` |
| [ci-58c1e89.tar.xz](evidence/2026-12-04/ci-58c1e89.tar.xz) | Complete corrected-source push Node/browser/EVM logs, both workflow records and CI artifact inspection; 6 files | 48,000 | `c9a3f11fcb3146dd5b71c25d4fbaaf5c67177080a77273e6ae9b71dc6199062f` |
| [browser-49f97fd.tar.xz](evidence/2026-12-04/browser-49f97fd.tar.xz) | Original browser suite results/logs, full original artifact manifest and four selected inspected screenshots; 30 members | 534,964 | `0785337ced9ddff347d6680eda42f259c65d053cc551b1fc52753047c5837c20` |
| [capital-49f97fd.tar.xz](evidence/2026-12-04/capital-49f97fd.tar.xz) | Earlier clean local success with original F1 qualification logs and its own distinct F3 packages; 67 files | 78,032 | `07f39effcf2a51435ab401d34a978fcc1342bae406b3134b88560845cccec12d` |
| [verification-49f97fd.tar.xz](evidence/2026-12-04/verification-49f97fd.tar.xz) | Earlier 694-test/CLI logs, unchanged-store operator review and complete failed push EVM job log; 27 files | 38,364 | `2d44aea62527cb2aa1dfda4c46fdeec74f3d431ff0a81906c752de7721bd269a` |

Archive members are data/logs with explicit bounded paths, not active stores or
credentials. Internal manifests preserve file hashes. Review the
[evidence index](evidence/2026-12-04/README.md) for extraction and replay commands,
CI records and the final confidentiality/arithmetic review.
