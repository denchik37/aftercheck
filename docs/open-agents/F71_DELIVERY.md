# F7.1 delivery status — native Gateway and runtime cooperation

Recorded 6 December 2026. **Status: implemented and exercised in development;
final clean-source qualification and CI pending.** This report does not assign a
final F7.1 commit, call an unexecuted CI job successful, or upgrade a blocked
model run. [ACCEPTANCE.md](ACCEPTANCE.md) is the current acceptance entry point.

## Source and compatibility baseline

| Record | Identity and meaning |
| --- | --- |
| Repository main / existing Control Tower baseline | `a6183dd896b7eca25a5e6b21909c95efb169f3fc`, tree `d771d065a09ac343708cc6aece3736f04e130a03` |
| Original F7 delivery / starting PR head | `7332e9b21cbcf1db0cf9719f44d77e02026acad4`, tree `ddfda6f398ca8dcda40c5b63c434357c9c8dd004`; review PR [#58](https://github.com/denchik37/aftercheck/pull/58) |
| Proven ancestry | Main `a6183dd…` is an ancestor of `7332e9b…` and their merge base. Operator UI `73ceb6caec2e145dc63b011342023125223de7fc` and Windows operator path `d3a48d14d2444ba250168b94cb9a7fd90faa81e1` are ancestors of repository main. |
| F7.1 development evidence | Base `7332e9b…` plus recorded working-tree/source hashes. Runs explicitly report dirty source; they are not final-head acceptance. |
| Final candidate and CI | Pending source freeze, clean execution and recorded workflow results. No placeholder SHA or inherited CI result stands in for them. |

The owner identified the repository and existing Control Tower as the current
compatibility candidate. OA-01/OA-20 therefore require the actual repository
comparison and operator/browser/financial regressions. There is no separate
unpublished F6 candidate to reconstruct or await. The original F7 unavailable-F6
decision remains in the [unchanged historical record](F7_ACCEPTANCE_2026-12-06.md).

The [F7.1 development history](evidence/f71-development/history.json) and
[original development archive](evidence/f71-development/originals.tar.xz)
preserve eight original development acceptance/setup/projection metadata records
with actual byte hashes and dirty flags, plus links to the related Condor and
Gateway histories. They do not substitute for final clean-source evidence. The
planned destination `docs/open-agents/evidence/f71-2026-12-06/` will retain schema
`aftercheck.open-agents-acceptance.v1` and OA-01–OA-22 identifiers after actual
clean qualification and CI; no final result is populated by this report.

## What development execution established

| Experiment | Actual scope | Boundary |
| --- | --- | --- |
| Principal native Gateway adoption | Pinned Gateway `UniversalRouterService.getQuote` reads the disposable local pool/Quoter and constructs complete unsigned bytes. `NATIVE_GATEWAY_V1` imports them through the common authority. The real strategy consumes a protection-gap denial, obtains a fresh native preparation without changing owner policy, participates in shared capital, and reaches exact-byte execution, independent observation and snapshot settlement. | The principal timeline uses the existing separate local executor. Its `nativeGatewayBroadcastPerformedInThisRun: false` remains correct for that timeline. |
| Compiled native Hummingbot | Pinned v2.12.0 DEXTrade directly imports with its actual Pydantic configuration, `ScriptStrategyBase`, compiled strategy/time/event bases, native `ConnectorBase` registration and original asynchronous utility. It consumes actual financial feedback. | A declared financial connector adapter remains. No interactive client, ordinary exchange connector or full HTTP Gateway server is qualified. |
| Adapted native cached execution | Separate execution-only modules invoke retained Gateway `executeQuote` with the same in-process quote/trade/cache, a recorded local Permit2 address patch, actual allowance/nonce/fee reads and original confirmation helpers. One admitted original action executes and independently settles while another agent's hold remains charged. | A separate environment, transaction and evidence set. Native display/expected amounts are estimates. This is not a full HTTP Gateway deployment or a funded public-wallet test. |
| Known-hash execution recovery | A separate scenario rejects 12 dispatch attempts around one real send, injects a post-send component exception, then starts a fresh executor CLI process. It recovers the same hash/attempt/held preparation with no second send or nonce increase. | An injected component failure, not an upstream defect or native OS-process kill. Marker and returned-hash files use file and directory sync; host power-loss fault injection and unknown-submission/pending/replacement recovery remain unqualified. |
| Condor lifecycle continuation | Real pinned `RoutineStore` and `JournalManager` invocations negotiate the extension, consume capital refusal and observe held, awaiting-snapshot and closed states. The separate five-checkpoint regression preserves one native journal; its four resumes make no financial mutations. | Deterministic upstream component execution. The separate component regression and integrated Gateway story are not spliced into one timeline. |
| Native importer boundaries | Four actual fresh transport imports, exact historical duplicates, capture reuse/conflict, 22 labeled mutations of actual native captures, real MCP cancellation and real server SIGKILL. Rejected cases leave journals, reservations and lane revision unchanged. | Mutated inputs are synthetic adversaries, never claimed as Gateway output. Import cancellation/crash is distinct from transaction-broadcast recovery. |

The principal and separate cached-execution scenarios use 18-decimal TEST-IN /
TEST-OUT assets. Their stated controlled result is a 400,000 TEST-IN debit and
`398784096490231969549054` raw TEST-OUT credit, with final balance / reserve /
other-agent hold / available quantities of 600,000 / 400,000 / 200,000 / 0.
Each result belongs to its own recorded environment and transaction. The
separate one-participant recovery/Condor regressions instead close all their
holds and leave 200,000 available; those values are not interchangeable.

## Current OA-01–OA-22 matrix

**Development achieved** means an actual local run or focused test established
the stated scope. It does not mean final clean-source acceptance. Historical F7
passes and machine records remain separately archived. All acceptance rows must
be rebound to the final candidate and required CI before merge.

| Gate | Current F7.1 status | Achieved scope or remaining requirement |
| --- | --- | --- |
| OA-01 | Baseline established; final compatibility pending | Actual main, F7 head and operator-feature ancestry are identified. Compare the combined candidate with the repository's existing operator implementation and run applicable regressions. |
| OA-02 | Development inventory and direct review complete | Hummingbot, Gateway, Condor and tool dependencies are pinned. The native inventory contains 122 distributions and four unknown installed license-metadata declarations; their actual license files were separately reviewed. No blanket compliance determination is claimed. |
| OA-03 | Development achieved | Seven tools and interface version 1 remain; existing proposal modes survive and native import is a negotiated additive variant. Common F1/F2/F3 semantics and the narrow registry remain authoritative. |
| OA-04 | Development achieved | Actual JSON CLI native import, lifecycle reads and historical duplicates. |
| OA-05 | Development achieved | Actual local MCP native import, both retained protocol eras, cancellation and server SIGKILL. Four framing and ten EVM-backed MCP tests also completed in development. |
| OA-06 | Development achieved | Python participates through actual native Hummingbot and the shared CLI contract; original isolated installed-client evidence remains historical until rerun on the candidate. |
| OA-07 | Development achieved | TypeScript participates in actual native import, shared-lane behavior and cross-transport duplicate handling; final installed-package rerun remains required. |
| OA-08 | Development achieved | Four fresh native imports, same-key historical parity, changed-payload conflict, stale references and one authoritative mutation path. |
| OA-09 | Development achieved | Fixed assignment and complete native account/chain/environment/token/deployment binding; no caller-selected lane, policy or privileged operator action. Cooperative same-OS trust remains explicit. |
| OA-10 | Development achieved, deeper runtime scope | Actual pinned DEXTrade with compiled native bases, native configuration/events and original async utility, plus a declared financial connector adapter. |
| OA-11 | Development achieved | Real native protection-gap feedback causes wait and fresh preparation under unchanged owner policy; actual Condor insufficient-capital feedback is consumed. |
| OA-12 | Development achieved | Separate simultaneous processes contend over the same canonical lane with exact capacity bounds, unique holds and persistent one-effect idempotency. Winners are observed, not prescribed. |
| OA-13 | Development achieved | Genuine Gateway-prepared complete unsigned action imports and retains its exact bytes/provenance through shared F1/F2/F3 assessment and replay. Other profiles and arbitrary registration remain unsupported. |
| OA-14 | Development achieved in distinct scenarios | Principal separate executor, adapted native cached execution and fresh-process known-hash recovery each have their own execution/observation/snapshot evidence. No combined or generalized native recovery claim. |
| OA-15 | Development achieved against actual upstream component | Native Condor routine execution, consent, journal, capability negotiation and multi-step read-only continuation. |
| OA-16 | Blocked before model/session evidence | Actual supported Condor ACP → Codex startup fails with read-only runtime state before a model turn or financial tool call. No alternate host is relabeled Condor qualification. |
| OA-17 | Development achieved; final originals pending | Existing operation/capital formats reproduce through network-denied replay. Final source-bound original packages, manifests and CI copies still need retention. |
| OA-18 | Development achieved; final aggregate pending | Native parser/identity/freshness/adversarial tests, actual importer faults, 12 execution dispatch rejections and injected known-hash failure recovery. Legacy non-object quote diagnostics and capture-history compatibility are preserved. |
| OA-19 | Implemented; final independent reproduction pending | Executable guides, SDKs, native capture/runtime commands and an optional native-runtime CI gate exist. A workflow file or local development pass is not its final successful CI run. |
| OA-20 | Repository baseline selected; final combined regression pending | Developers entry, seven-capability reference, native path and source/status distinctions integrate with the existing Control Tower. Operator/browser/financial behavior must pass on the combined source. |
| OA-21 | Development review performed; final publication pending | Original F7 archives remain unchanged. Producer metadata uses safe dependency rows; a separately labeled lossless development projection passed the unchanged reviewer. Final clean originals need the same review. Unknown license metadata stays explicit. |
| OA-22 | Current claims separated; final acceptance pending | Development achievement, inherited historical qualification, actual model blocker, profile limits and undeployed status are explicit. Complete the source/CI/publication record before final acceptance. |

## Model, dependency and publication limits

The [actual Condor startup record](evidence/f71-condor/model-startup.json) binds
the real upstream ACP client, bridge 2.13.0 and existing authenticated Codex CLI.
Documented writable SQLite/log directories were supplied, but startup returned
`Read-only file system (os error 30)` before the session/model evidence required
for OA-16. No model prompt, financial tool selection or denial consumption by a
model occurred. Credentials were not read/copied and no new paid account was
introduced. A supported already-authenticated host is the remaining prerequisite
for a genuine scoped model session; startup readiness alone would not pass OA-16.

The [122-distribution inventory](../../examples/hummingbot/native-dependencies.json)
records package versions, installed metadata, declared licenses and license-file
hashes. Four distributions have no installed machine-readable license
declaration: `commlib-py`, `pandas-ta`, `pytoniq-core-fork` and `TA-Lib`. The
[direct installed-file review](../../examples/hummingbot/NATIVE_DEPENDENCY_LICENSES.md)
records actual MIT text for the first three and BSD-2-Clause text for TA-Lib,
with distribution-relative paths and hashes. The metadata inventory remains
unchanged: a missing machine-readable declaration is distinct from an absent or
unreviewed license file. The repository ships pins, inventory and integration
code, not the environment, dependency wheels or compiled native binaries. This
review does not assert blanket license compliance; retained upstream notices
remain applicable.

The development-6 publication rejection was a distribution name used as a
sensitive object key in runtime metadata. The producer now emits sorted
`{distribution, version}` records. Original bytes/hashes were preserved; the
reviewed public projection is explicitly distinct from its source. Final
qualification should emit the safe representation directly. No credential,
private session, executor key, native runtime directory or raw host log belongs
in public evidence. See [SECURITY.md](SECURITY.md).

## Reviewed integration decisions and deployment hold

The pure native-envelope validator increases the existing browser-core budget
from 320,000 to **330,000 bytes**. This is an explicit reviewed budget change,
not an unchanged-budget claim. The observed pre-history-guard build was 327,113
bytes; final generated output must be measured again. Original inspector
behavior and original graph assets retain their regression gates. Gateway's
runtime, signer and execution module are absent from the browser.

The local Control Tower UI budget remains **120,000 bytes** (last observed
119,310); separate developer code remains capped at **70,000 bytes** (last
observed 39,888), with developer data at most **1.2 MB**. These measurements are
development observations, not the final generated-artifact attestation.

The reviewed [release policy](../../.do/release-policy.json) is `enabled: false`.
It deliberately prevents routine automatic public delivery while this iteration
is reviewed. Source merge, public deployment and accepted/release-ref promotion
are separate actions. Do not silently re-enable delivery as part of merging
this change. No F7.1 public deployment is claimed.

## Merge and finalization criteria

1. Freeze the complete source and generated assets, record the exact commit/tree
   and confirm a clean checkout. Preserve earlier failures and original bytes.
2. Run the existing full verification and applicable operator/browser/financial
   regressions against the actual repository baseline. Regenerate docs/assets
   before the final run; a stale generated guide stopped an earlier development
   verify attempt and is not a test pass.
3. Execute final principal Gateway qualification, the selected native Hummingbot
   runtime gate, separate cached execution and fresh-process known-hash boundary
   scenarios. Keep their source identities, environments and transactions apart.
   Run required transport/install, Condor, adversarial and offline-replay gates.
4. Record completed required CI for the exact candidate. Archive and hash original
   outputs, then run the unchanged publication reviewer. Review actual diffs,
   generated outputs, dependency notices/unknowns and claims before publication;
   do not publish an unreviewed environment or binary bundle by implication.
5. Update this report and current acceptance with observed results. Keep OA-16
   blocked unless a real Condor model session satisfies its evidence contract.
   A scoped deterministic/native integration merge need not pretend that the
   model or broader operating profiles are complete.
6. Merge only when those concrete checks are good and complete under the owner's
   conditional authorization. Keep the delivery switch disabled and public
   release/deployment separate.

Original F7 acceptance, original CI identities and the archived machine matrix
remain historical. The final F7.1 result must be added from actual evidence; it
cannot be inferred from this report or copied from the original F7 passes.
