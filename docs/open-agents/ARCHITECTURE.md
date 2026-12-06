# Open agent interoperability: implementation decisions

Recorded 6 December 2026. Baseline: main
`a6183dd896b7eca25a5e6b21909c95efb169f3fc`. Its Verify workflow
[47565791734](https://github.com/denchik37/aftercheck/actions/runs/47565791734)
passed; the initial local baseline also passed all 984 root tests. PRs #53 and
#57 were already merged. No published F6 branch or PR was visible at baseline
inspection. This branch is additive developer interoperability; final integration
with the separate operator-experience work requires compatibility review.

That paragraph records the original F7 baseline. The original delivery at
`7332e9b21cbcf1db0cf9719f44d77e02026acad4` qualified assigned-operation Path A;
its Gateway and model limitations remain part of that historical record. The
F7.1 implementation described below adds a narrow native Gateway import path.
For this iteration, the owner identified the repository and its existing
Control Tower as the compatibility candidate. The baseline decision on
6 December 2026 therefore uses repository main
`a6183dd896b7eca25a5e6b21909c95efb169f3fc` and the actual operator implementation,
with branch ancestry and operator/browser/financial regression review. It does
not presume a separate unpublished F6 implementation. Development evidence does
not substitute for the final candidate's source-bound qualification and clean
CI in [ACCEPTANCE.md](ACCEPTANCE.md).

## One authority and the preserved v1 contract

All four transports reach `src/agent-tools/runtime.mjs::invokeAgentTool`:

| Access path | Adapter | Financial authority |
| --- | --- | --- |
| JSON CLI | Existing `bin/control-tower-agent.mjs` | Existing F1/F3 runtime |
| MCP stdio | Optional `integrations/mcp/server.mjs` | Same runtime and private binding |
| Python | Thin subprocess binding | Existing JSON CLI |
| TypeScript | Typed subprocess binding | Existing JSON CLI |

The request discriminator remains `aftercheck.agent-tool-request.v1`, response
`aftercheck.agent-tool-response.v1`, and interface version `1`. The original
assigned-operation requests remain valid. F7.1 adds an explicitly negotiated
variant of `propose_swap`: `preparation: "NATIVE_GATEWAY_V1"` plus an
`externalPreparation` envelope. `get_capabilities.data.extensions` advertises
the exact supported schema and its independent-assessment requirement; the
catalog still contains seven tools. The runtime parser remains authoritative.
Generated schema parity and actual transport tests guard drift;
`response.mjs` performs structural client validation only.

The MCP dependency is isolated in its own package and lockfile. Ordinary CLI
use, core verification and offline replay need neither MCP nor Python. Python
uses only its standard library; the TypeScript package has no npm runtime
dependencies and imports the reviewed checkout's validators. Neither package
is published to a registry.

## Strategy and runtime responsibilities

The upstream Hummingbot DEXTrade class retains its quote-threshold decision,
timing and flags. Its connector boundary receives an actual supported local
quote and asks the existing tools for assessment/admission. A protection-gap
refusal causes the original placement-exception path to wait; the next eligible
check obtains fresh preparation at the unchanged owner floor. A hold does not
return a fake order ID or mark the original strategy executed.

The Condor extension runs through the actual upstream deterministic routine
store and journal. It mounts only the reviewed financial cooperation routine,
calls local MCP and consumes the canonical result. This qualifies a real
upstream component; it does not claim an LLM turn or full native trading runtime.
F7.1 adds capability negotiation and continuation through the same native
journal. An existing commitment or attempt selects read-only observation;
`--resume` can explicitly request it. Capacity, status and evidence must agree
before the routine interprets the lifecycle. A receipt or financial PASS cannot
make the routine release a hold awaiting canonical snapshot reconciliation.

The demonstrated current assignment remains one owner-registered fixed-size
operation in a disposable local EVM. `Clock`, `Echo` and `Tide` are existing
assignment IDs, not proof of provider identity. Evidence explicitly maps each
actual consumer process to its actor, operation and the common lane. The
Hummingbot consumer replaces Clock's reference decision source; it is not the
reference client relabeled as an external product.

## Two preparation paths, one financial lifecycle

| Path | Preparation boundary | Common authority |
| --- | --- | --- |
| A: assigned operation | The existing preparation port obtains the supported action for the frozen owner assignment. `DEFAULT` and `OWNER_FLOOR` retain their existing contract. | F1 records the intent, quote, complete prepared action and policy result; F2 supplies supported profile interpretation; F3 owns advisory admission and settlement. |
| B: native Gateway import | The pinned Gateway component produces its own quote and complete unsigned action. The new bounded envelope retains those original bytes and is independently assessed on import. | The same F1/F2/F3 implementation and atomic store; no adapter-computed debit or provider verdict becomes authority. |

The original F7 review correctly found that Gateway's public quote response and
quote UUID alone did not establish exact-action identity. F7.1 closes that
specific local preparation gap with
[`aftercheck.gateway-preparation.v1`](../../src/gateway-preparation.ts), without
changing what the earlier evidence proved. The envelope includes exact raw
amounts, token metadata, chain/account, instance/genesis, canonical block,
frozen operation and policy references, and the complete `to`/`value`/`data`
action. Capture ID, upstream revision and envelope digest are producer
provenance claims, not authentication or financial approval.

The importer accepts only the existing bound operation in the qualified
disposable chain-31337 environment, the configured account and deployments,
18-decimal assets, and the supported complete V3 exact-input action with zero
native value. Live block, token/pool metadata and Quoter checks are independent
of the producer. The existing decoder, profile registry, exact arithmetic,
preflight and journal validation establish support and debit. Unknown fields,
self-declared profiles, extra commands, conflicting environments and stale or
incomplete observations fail closed. There is no new financial engine.

The genuine Gateway preparation/cache/deployment sources are pinned and retained
with their license. The component adds only the reviewed local deployment and
runtime ports; route construction and original calldata are not replaced with
Aftercheck-generated bytes. The six-field SDK command is interpreted only within
the existing narrow qualified action semantics. Neither the source pin nor this
one action's success qualifies every Gateway route or a full HTTP Gateway server.
See [GATEWAY.md](GATEWAY.md) for executable instructions and scope.

The primary path binds and executes the original imported bytes through the
existing separate disposable local executor. A separate development experiment
also invokes the retained native cached `executeQuote` with the same in-process
cache, an explicitly recorded local Permit2 address patch and original
confirmation helpers. Its checked dispatch port requires the existing handoff,
records potential submission before sending and accepts the admitted action
only once. The submission marker and returned transaction reference are each
written exclusively and synchronized along with their parent directory. A
separate boundary scenario injects a component exception after one real send,
then reopens the existing state in a fresh executor CLI process and requires
the known hash with no second send. This is not a native process hard-kill,
unknown-submission or power-loss experiment. Native response amounts remain estimates; independent F1 observation
and F3 snapshot settlement establish the result. Its scope is
`ADAPTED_UPSTREAM_NATIVE_CACHED_EXECUTE_QUOTE`, not a new execution tool, a full
Gateway server or general broadcast/recovery qualification. The execution
modules are absent from ordinary capture, tool transports, UI and replay.

## Identity, concurrency and recovery

Trusted startup configuration binds each process to an existing AGENT credential
and assigned operation. The native envelope supplies untrusted identity and
action data that must match that assignment; it cannot switch the actor,
operation, lane, account, owner policy or deployment. No model argument controls
credential paths, endpoints or clocks. Operator handoff, execution observation,
canonical snapshot adoption, cancellation and recovery stay outside all seven
tools. The existing SQLite capital store is the sole reservation authority.

Same actor/key/payload through another transport returns a historical result
without another effect. Changed payload conflicts. Stale revision/head is a
definitive non-admission result. Timeout, cancellation, process death or invalid
output may follow a commit and therefore remain uncertain; adapters do not
automatically retry. A subsequent current-status read does not itself resolve a
STARTED receipt. Accepted holds survive restart and remain counted until the
existing settlement rules permit closure.

MCP annotations are descriptive only. SDK subprocesses use fixed entry points,
argument arrays, minimal environments, bounded input/output and timeouts.
Untrusted text remains data. The qualified threat model is cooperative local
processes under one OS account, not hostile-tenant OS isolation. Remote hosting,
new credentials, signing, wallet custody and production fund protection are
outside this release.

## Evidence and parallel-work handoff

Financial packages remain the existing F1 and F3 formats. External runtime
transcripts and journals are separate provenance observations; they do not prove
financial outcomes. Original packages are recomputed by the existing verifier in
independent network-disabled processes. Source pins, exact raw quantities,
process barriers, actual refusal consumption, settlement and failures are
retained in the qualification evidence.

The original F7 delivery left presentation and financial-core files unchanged.
F7.1 extends common quote/journal validation to retain native provenance and adds
developer guidance and scoped presentation of integration status. Existing
legacy quote handling and preparation forms must remain compatible. The
retrospective inspector, Circuit semantics and deployment boundaries retain
their own regression gates.

Compatibility is assessed against the owner-identified repository main and
existing Control Tower. The actual operator/browser/financial regression and
ancestry results must establish that scope; the historical F7 unavailable-F6
record is preserved without carrying a hypothetical private candidate forward
as a new blocker. The actual Condor-to-Codex startup attempt remains blocked before any model
turn, as recorded in [CONDOR.md](CONDOR.md). A working deterministic routine,
native Gateway preparation and cached-execution development run do not remove
the model limit. Final source binding, compatibility checks, clean qualification and CI determine
the achieved acceptance state; merge and product deployment remain distinct.
