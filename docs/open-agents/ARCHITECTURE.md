# Open agent interoperability: implementation decisions

Recorded 6 December 2026. Baseline: main
`a6183dd896b7eca25a5e6b21909c95efb169f3fc`. Its Verify workflow
[47565791734](https://github.com/denchik37/aftercheck/actions/runs/47565791734)
passed; the initial local baseline also passed all 984 root tests. PRs #53 and
#57 were already merged. No published F6 branch or PR was visible at baseline
inspection. This branch is additive developer interoperability; final integration
with the separate operator-experience work requires compatibility review.

## One authority and the preserved v1 contract

All four transports reach `src/agent-tools/runtime.mjs::invokeAgentTool`:

| Access path | Adapter | Financial authority |
| --- | --- | --- |
| JSON CLI | Existing `bin/control-tower-agent.mjs` | Existing F1/F3 runtime |
| MCP stdio | Optional `integrations/mcp/server.mjs` | Same runtime and private binding |
| Python | Thin subprocess binding | Existing JSON CLI |
| TypeScript | Typed subprocess binding | Existing JSON CLI |

The request discriminator remains `aftercheck.agent-tool-request.v1`, response
`aftercheck.agent-tool-response.v1`, and interface version `1`. No financial
contract extension is necessary for the first assigned-operation adoption path.
`schemas.json` describes the existing exact seven-tool contract. The original
runtime parser remains authoritative. Schema parity and real transport tests
guard drift; `response.mjs` performs structural client validation only.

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

The demonstrated current assignment remains one owner-registered fixed-size
operation in a disposable local EVM. `Clock`, `Echo` and `Tide` are existing
assignment IDs, not proof of provider identity. Evidence explicitly maps each
actual consumer process to its actor, operation and the common lane. The
Hummingbot consumer replaces Clock's reference decision source; it is not the
reference client relabeled as an external product.

## Exact external preparation remains a separate capability

Gateway's reviewed quote response does not export the exact retained action
with complete raw-unit, account and preparation identity. Cached `executeQuote`
and fresh-quote `executeSwap` have different semantics. Neither can inherit
Aftercheck's local profile qualification simply from a quote ID. Path B is
unsupported in this release; the source-bound missing interface is in
[HUMMINGBOT.md](HUMMINGBOT.md). No arbitrary calldata, owner-policy override,
caller-chosen lane or new router profile is admitted.

## Identity, concurrency and recovery

Trusted startup configuration binds each process to an existing AGENT credential
and assigned operation. No model argument can select paths, identities,
credentials, endpoints or clocks. Operator handoff, execution observation,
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

No presentation code, existing financial engine, Circuit path, deployment
configuration, release ref or F6 storyboard is changed. F6 can later consume
these same scoped tools and sanitized observed activity, but must label actual
consumer/runtime and retain the existing distinction among proposed, held,
executed and settled. Public release and final merge remain separately reviewed.
