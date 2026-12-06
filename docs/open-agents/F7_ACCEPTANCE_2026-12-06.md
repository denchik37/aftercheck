# F7 acceptance — open financial coordination

**Verdict:** the local assigned-operation adoption profile is usable by an independent developer. JSON CLI, MCP, Python and TypeScript reach one financial authority. A preserved upstream Hummingbot strategy consumes meaningful feedback; an actual Condor deterministic routine cooperates through MCP. Native Gateway exact-action ingestion, a model-driven Condor turn and compatibility with an inaccessible private F6 candidate are not accepted.

This is controlled Linux/Node 24/Python 3.12 engineering qualification with disposable test assets. It is not a public-chain, production, remote-tenancy, endorsement or audit claim. Signing, approvals, broadcast and recovery stay external.

## Source and delivery

| Record | Exact identity |
| --- | --- |
| Baseline main and retained release refs | `a6183dd896b7eca25a5e6b21909c95efb169f3fc` |
| Functional implementation and retained clean evidence | `7f3415a8bf212e90cedc4dca38956ae4ff65a669` |
| Functional tree | `84c2cfbe2ae94abdbd44182ed6ddb679689dff0c` |
| Test-only root-verification correction | `992d9d41d47a8016ddfcfaf3e95a5c26edcb6147` |
| Corrected tree | `fefb10767fae755dd876399267320cc04c96ec45` |
| Review branch | `feat/open-agent-interoperability` |
| Review PR | [#58](https://github.com/denchik37/aftercheck/pull/58), deliberately unmerged |

The later evidence/documentation commit changes no runtime behavior. Its exact head and required checks are visible in the PR. The [source manifest](evidence/2026-12-06/source-manifest.json) binds all 65 implementation changes and the one-file test correction. Existing financial engines, CLI/runtime, UI, Circuit runtime and deployment configuration were compared byte-for-byte with the baseline and have no changes in the recorded paths. No private F6 candidate was reconstructed or modified.

## What the actual experiment established

The ordered scenario and the simultaneous race have separate disposable EVM instances and lanes. They must not be presented as one transaction history. The primary scenario uses 18-decimal TEST-IN/TEST-OUT assets and fictional owner obligations:

| Observation | Actual result |
| --- | --- |
| Initial accepted TEST-IN balance | 1,000,000 |
| Owner reserve | 400,000 |
| Available capacity before holds | 600,000 |
| Total demand: Hummingbot 400,000 + Condor 350,000 + Tide 200,000 | 950,000 |
| Owner TEST-OUT minimum / initial encoded minimum | 396,000 / 388,000 |
| Initial protection gap | 8,000; financial denial retained |
| Hummingbot response | Original placement-exception/retry path; fresh OWNER_FLOOR preparation without changing policy; 400,000 hold accepted |
| Condor response | 350,000 request refused for insufficient capital; native journal records WAIT_INSUFFICIENT_CAPITAL |
| Tide response | 200,000 accepted through TypeScript/MCP |
| Separate actual executor debit | 400,000 TEST-IN |
| Supported observed output | 398,784.096490231969549054 TEST-OUT |
| Final reconciled balance / reserve / held / available | 600,000 / 400,000 / 200,000 / 0 |

The actual local transaction is `0x4bfb01adb1a6f11bb59218642742dde2e8924c53bb17b70909b17e9be87f0994`. Its original F1 package reports `MATCH`, `SUCCEEDED`, `SUPPORTED`, complete scoped coverage and `PASS`, with `LOCAL_EVM_NO_CONSENSUS_FINALITY`. These are scoped observations, not a consensus or cryptographic state proof. Receipt-derived token quantities apply only to the pinned plain-token profile. The hold persisted through the receipt and observation, then closed only when accepted snapshot reconciliation incorporated the debit.

In the separate simultaneous race, Hummingbot/Python, an official MCP client and a TypeScript client started from a real process barrier. Echo and Tide obtained 550,000 total, leaving 50,000; Hummingbot received actual insufficient-capital feedback. The test does not prescribe that winner set. It asserts exact one-lane accounting, capacity bounds, unique commitments, persistence after restart and no additional effect from a cross-transport duplicate.

A no-trigger Hummingbot case also ran: its actual quote did not cross target 0.5, so it made no placement decision or hold. At target 1 the preserved upstream logic triggered. The adapter does not invent an order ID or mark the strategy executed when it has only an advisory reservation.

## Upstream scope and exact versions

| Component | Pin | Qualified scope |
| --- | --- | --- |
| Hummingbot DEXTrade | v2.12.0, `1fe83f7e78c380e5a6057d7eeac1e9abeabd8578` | Entire verbatim class, source hash checked; local base/configuration/connector ports adapted |
| Current Hummingbot review | v2.18.0, `3351adad0a09f6a57a202219d3e52fe794672421` | Source review; selected legacy script absent from inspected current tree |
| Gateway review | 2.18.0, `72d3938bd5aee723c9ce607813f572b6444d34d9` | Source review of quote/cache/execute paths; no native Gateway transaction |
| Condor | `2d8f563667eaa1dcadc7ed7848a29a10d095df54` | Actual RoutineStore.execute and JournalManager, ordinary content-bound consent, reviewed deterministic extension |
| TypeScript MCP SDK | 2.4.0, `951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5` | Actual official client/server; protocol 2026-07-28 and 2025-11-25 |
| Python MCP | 2.2.0 | Actual Condor client, protocol 2025-11-25 |
| Existing Universal Router | 2.1.2, `802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` | Existing narrow local exact-input single-swap profile |

The Hummingbot class retains its threshold, check interval, in-progress guard and original exception/retry behavior. Direct import from the pinned Hummingbot source failed because the compiled connector module was absent; the full runtime was not installed or qualified. Condor contributes eight real financial calls and its native decision journal; the financial routine itself is Aftercheck-authored. Neither result is a model-driven session.

Gateway's public quote response supplies an ID and estimates rather than the complete reviewed raw-unit action envelope. Its cached executeQuote path and fresh-quote executeSwap path have different semantics. This release intentionally uses the supported assigned-operation path; arbitrary external preparation remains unsupported. See [Hummingbot/Gateway feasibility](HUMMINGBOT.md) and [Condor qualification](CONDOR.md).

## Acceptance matrix

Each row below is expanded in the [machine-readable matrix](evidence/2026-12-06/acceptance.json) with exact source/tree, upstream pins, commands, independent expectations, observed results, evidence byte digests, CI references, failure history and limitations. Blocked or unsupported rows are not counted as passed. Existing G0–G6 and OB/CF/CR/IN/CT/Agent Skill gates remain in force.

| Gate | Classification | Accepted scope or remaining boundary |
| --- | --- | --- |
| OA-01 | Blocked | Public baseline verified; private F6 comparison remains blocked. |
| OA-02 | Verified controlled | Pinned Hummingbot/Gateway/Condor source, dependencies and notices reviewed. |
| OA-03 | Verified controlled | Seven-tool v1 contract and shared financial engines preserved. |
| OA-04 | Verified controlled | CLI participates in actual parity, holds and historical duplicates. |
| OA-05 | Verified controlled | Official local MCP client/server; both supported protocol eras exercised. |
| OA-06 | Verified controlled | Actual Python strategy participation and isolated installed-package use. |
| OA-07 | Verified controlled | Actual TypeScript participation and bare installed-package use. |
| OA-08 | Verified controlled | Four-transport reads, one-effect mutation/idempotency and stale rejection. |
| OA-09 | Verified controlled | Trusted fixed assignment and same-lane identity checks; cooperative local trust. |
| OA-10 | Verified controlled | Unchanged upstream DEXTrade class with adapted runtime/connector ports. |
| OA-11 | Verified controlled | Protection-gap refusal/re-preparation and actual Condor wait recorded. |
| OA-12 | Verified controlled | Three independent simultaneous processes; no oversubscription or double hold. |
| OA-13 | Unsupported | Native Gateway exact prepared-action ingestion remains unsupported. |
| OA-14 | Verified controlled | Existing separate executor, exact binding, observation and snapshot settlement. |
| OA-15 | Verified against actual upstream runtime | Real upstream Condor RoutineStore and JournalManager component. |
| OA-16 | Blocked | No Condor model turn; alternate Codex host failed before model/tool events. |
| OA-17 | Verified controlled | Five original financial packages reproduced with kernel networking denied. |
| OA-18 | Verified controlled | Six tamper cases; actual MCP faults; SDK/OS faults; inherited financial adversaries. |
| OA-19 | Verified controlled | Clean source, installable clients, pinned dependencies and executable guides. |
| OA-20 | Blocked | Public baseline preserved; inaccessible private F6 integration remains blocked. |
| OA-21 | Verified controlled | Reviewed source, notices, distributions, original packages and CI artifact bytes. |
| OA-22 | Verified controlled | Local fixed-operation adoption qualified; deeper capabilities remain explicit. |

## Executed verification and CI

The clean functional-source local `npm run verify` completed 997 tests: 996 passed, zero failed, one intentionally skipped Windows-only constructor test. All applicable Linux process cases executed. Separate checks passed: 10 actual MCP tests, 4 protocol framing tests, 8 Hummingbot strategy tests and 13 Condor interpretation tests. Installed Python `-I` and bare TypeScript package imports completed real preparation/hold/historical-duplicate calls against one local lane.

Independent kernel-restricted replay reproduced all five financial packages. Six adversarial export cases rejected report tampering, fully rehashed favorable claims, conflicting chain identity and forged capital acceptance; missing execution stayed UNKNOWN, and an unknown selector stayed DENY/UNKNOWN. The [security coverage map](SECURITY_COVERAGE.md) maps 45 categories to 73 exact test titles and 26 source files, distinguishing retained actual evidence, synthetic financial mutations, actual adapter execution and OS/client fixtures.

| Source | Workflow | Result |
| --- | --- | --- |
| Functional 7f3415a | [Open agent interoperability, push 47589615351](https://github.com/denchik37/aftercheck/actions/runs/47589615351) | Success; original 20-member artifact retained |
| Functional 7f3415a | [Open agent interoperability, PR 47589637534](https://github.com/denchik37/aftercheck/actions/runs/47589637534) | Success |
| Corrected 992d9d4 | [Verify, push 47590422925](https://github.com/denchik37/aftercheck/actions/runs/47590422925) | Success: test, browser and outcome-evm; delivery skipped |
| Corrected 992d9d4 | [Open agent interoperability, push 47590422829](https://github.com/denchik37/aftercheck/actions/runs/47590422829) | Success |
| Corrected 992d9d4 | [Open agent interoperability, PR 47590426957](https://github.com/denchik37/aftercheck/actions/runs/47590426957) | Success |

These are completed source-bound runs, captured 6 December 2026. Subsequent documentation/evidence-only delivery is checked separately on the current PR head; its live check results do not replace the original run identities above.

### Failure history is retained

The initial full Verify runs at the functional source had 994 pass, 2 fail and 1 skip because two new tests assumed optional ethers was installed. Ordinary root verification intentionally omits the isolated EVM dependencies. The existing CLI therefore failed during static module loading before it could return canonical missing-binding JSON; both SDKs correctly returned sanitized errors.

The correction changes only the test file. It first establishes that exact missing-ethers startup failure before checking SDK unavailability. With the optional runtime present, canonical REJECTED remains required. Focused tests passed both with the runtime and in an isolated checkout with no node_modules. No financial behavior, dependency requirement or error handling was weakened.

Earlier parity-clock normalization, dynamic-import orchestration, MCP cancellation API and Condor reporting failures remain described with their original log/record hashes in [development history](evidence/2026-12-06/development-history.json). The bounded Codex probe failed before any model/MCP event because existing runtime state was read-only; [its sanitized record](evidence/development-codex.json) does not imply a Condor model turn. Failed and blocked runs are not relabeled successful.

## Original evidence and independent reproduction

Two archives preserve original capture bytes, including actual financial packages, strategy/tool transcripts and native Condor journal. They exclude bindings, credentials, private stores, executor keys, raw host logs and native runtime state. Archive container metadata is normalized where stated; retained member contents are byte-exact.

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| [Local original evidence](evidence/2026-12-06/local-originals.tar.xz) | 114276 | `529b9e4cb94bd7b431d2bf0255741333e2c03c7ca67938e2d9aa18d46753b537` |
| [Independent CI original evidence](evidence/2026-12-06/ci-originals.tar.xz) | 95904 | `fb5d7f4bbf27ee911510b50ba4fd786654708638a782ddcd0d924761e73dc054` |

The [local member manifest](evidence/2026-12-06/local-originals-manifest.json) and [CI member manifest](evidence/2026-12-06/ci-originals-manifest.json) bind every retained member. The local archive also includes the separate actual MCP cancellation/restart transcript and test-log digests. The original CI ZIP had SHA-256 `3736499aaa234d6486fe6aaf34f3d69ff541e89035e881471665613538e1b50e`. Its 19 content files matched the embedded publication manifest; all 20 original CI members, including that manifest, are retained and hashed by the CI member manifest.

From a reviewed checkout with root dependencies installed, extract the local archive to a fresh directory, check SHA256SUMS from that directory, then run:

```sh
python3 scripts/open-agents/offline-replay.py --node "$(command -v node)"   --evidence /absolute/extracted/local-originals
node --disable-warning=ExperimentalWarning --experimental-strip-types   scripts/open-agents/tamper.mjs /absolute/extracted/local-originals
```

Replay needs no wallet, private session, Condor checkout, MCP package or network acquisition. The summaries are rewritten in the extracted copy, so check original integrity first. It recomputes retained evaluation-time observations and creates no hold. For a fresh actual experiment, use the complete pinned command sequence in [the developer guide](README.md), including the separate MCP/EVM and minimal Condor prerequisites. The installed SDK alone does not supply the financial runtime.

Upstream source and notices remain intact, including the retained Apache-2.0 Hummingbot source and the [existing compiled protocol notices](../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md). Aftercheck's MIT license does not relicense upstream contracts. [AI assistance](../../AI_USAGE.md) and [publication/security review](SECURITY.md) are recorded separately.

## Readiness and next decisions

An independent developer can use the local interface now and retain its strategy decision logic. It must use a supported, operator-registered fixed action and cooperate with the separate execution boundary. Different clients share the same authoritative lane and idempotency records. Adding another compatible bot can therefore be a small adapter around the existing financial authority.

Final merge requires the actual F6 candidate comparison and owner approval. Product deployment is not performed by this delivery. A native Gateway profile needs a complete immutable unsigned action envelope plus semantic and execution-binding qualification. Model-driven Condor needs a supported authorized host/model session and genuine tool-event evidence. Remote or production use needs a separately reviewed authentication/tenancy, operations/recovery and public-chain/account/action profile.

The next recommended small adoption is one-period [Uniswap AI DCA composition](ROADMAP.md) through the same contract. The next deeper Hummingbot step is its native exact-action envelope. Neither is represented as already implemented.
