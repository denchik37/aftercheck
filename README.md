# 📡 Control Tower

### Many agents. One treasury. One mandate.

**Financial accountability and capital coordination for autonomous DeFi agents.**

Control Tower gives treasury operators a common financial mandate for independently operating DeFi strategies. It evaluates supported Uniswap proposals against that mandate, coordinates shared capital commitments among cooperating agents, and independently verifies supported execution outcomes.

Built on **Aftercheck**, an open-source, execution-neutral financial verification and coordination engine.

**[Open Control Tower](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/)** · [Public demo guide](docs/control-tower/PUBLIC_DEMO.md) · [Connect an agent](docs/open-agents/QUICKSTART.md) · [Run locally](docs/control-tower/README.md) · [Developer documentation](docs/open-agents/README.md)

![Control Tower treasury overview in the original qualified local EVM demonstration](docs/control-tower/evidence/2026-12-04/screenshots/desktop-overview.png)

*Original local demonstration screenshot, 4 December 2026. Amounts are test-token units; obligations are fictional. The current public interface uses retained evidence.*

## Why Control Tower

A transaction can succeed without meeting its owner's financial requirements. Independently reasonable agent proposals can also overcommit the same treasury. Control Tower addresses both problems while leaving strategy, wallet authority and execution with external systems.

- **One mandate:** define obligations, liquidity reserve and operation-level financial constraints.
- **Outcome Contracts:** compare the quote, owner minimum, encoded protection and observed outcome; distinguish PASS, VIOLATION and UNKNOWN.
- **Capital Coordinator:** atomically admit advisory commitments against a shared balance and reconcile them with qualified settlement evidence.
- **Integration Conformance:** inspect supported execution profiles and compatibility findings without treating missing or incompatible evidence as success.
- **Open agent interoperability:** use the same local financial tools through JSON CLI, MCP, Python and TypeScript, including the qualified native Gateway preparation path.
- **Independent verification:** download actual operation and capital evidence and recompute supported findings offline.

## Try it

| Environment | What you can do |
| --- | --- |
| [Public Control Tower](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/) | Explore **Tomorrow Is Payday**, navigate recorded treasury checkpoints, inspect financial findings, and download and recompute original evidence. The Developers view documents the scoped agent integration. |
| [Local operator application](docs/control-tower/README.md) | Author a mandate, run independent reference strategies, coordinate capital through the persistent local ledger, observe separately invoked disposable EVM execution, and reconcile supported outcomes. |
| [Developer quickstart](docs/open-agents/QUICKSTART.md) | Connect an existing strategy to the same local financial authority through the supported transports. |
| [Original Aftercheck inspector](https://aftercheck-g4nsb.ondigitalocean.app/) | Inspect historical transaction evidence against a supplied financial policy at the preserved original application URL. |

**Scope:** the public application is a static retained-evidence experience, not a hosted mutable treasury, live Trading API gateway or executor. The local coordinator provides cooperative advisory accounting, not an onchain spending restriction. Aftercheck does not sign, broadcast or custody funds; this experimental software is not audited or qualified to protect production funds.

## Release and verification

- **6 December 2026 — verified public Control Tower release:** [PR #59](https://github.com/denchik37/aftercheck/pull/59), source [`062e49556006fb2aed57f1b5254a3fb34207c66e`](https://github.com/denchik37/aftercheck/commit/062e49556006fb2aed57f1b5254a3fb34207c66e). The merged-source [Verify and public delivery workflow](https://github.com/denchik37/aftercheck/actions/runs/47662381860) passed, including local execution, browser checks and verified external public delivery; the accepted and DigitalOcean release references advanced to that source. This establishes the retained-evidence release, not a hosted coordinator or production execution service. Inspect the served [release manifest](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/release.json) for the actual deployed source and the [delivery guide](docs/releases/PUBLIC_DELIVERY.md) for the acceptance protocol.
- **6 December 2026 — open agent interoperability:** [PR #58](https://github.com/denchik37/aftercheck/pull/58) qualified scoped native Gateway preparation, Hummingbot and deterministic Condor participation on the disposable local profile. External Condor ACP/Codex startup remains unqualified. See [F7 acceptance](docs/open-agents/ACCEPTANCE.md), [workspace contract](docs/control-tower/F6_WORKSPACE.md) and [Clock composition scope](docs/agent-skill/F6_COMPOSITION.md).
- **5 December 2026 — first public retained-evidence application:** the dedicated static Control Tower site preserves the original application separately. [Public demo and scope](docs/control-tower/PUBLIC_DEMO.md) · [DigitalOcean release operations](docs/DIGITALOCEAN_DEPLOYMENT.md).
- **4 December 2026 — integrated local release:** all four initial feature PRs merged; see [source, CI, financial acceptance and running instructions](docs/releases/INTEGRATED_RELEASE_2026-12-04.md).

## Product entry points

| Component | Use it for | Start here |
| --- | --- | --- |
| Control Tower | Author a treasury mandate, coordinate three local strategies, observe external execution and replay downloads | [Install and run](docs/control-tower/README.md) · [Tomorrow Is Payday](docs/control-tower/DEMO.md) |
| Public Control Tower | Explore retained original decisions and independently recompute complete F1/F2/F3 evidence in a browser | [Judge quickstart](docs/control-tower/PUBLIC_DEMO.md) · `npm run build:public` |
| Agent Skill | Let an independent consumer use the same mandate, financial feedback and capital lane | [Install and run](docs/agent-skill/README.md) · [Skill](.agents/skills/control-tower/SKILL.md) · `npm run demo:agent-skill` |
| Open agent interoperability | Adopt the scoped financial contract through local MCP, Python or TypeScript; reproduce an upstream Hummingbot strategy and Condor routine against one lane | [Developer guide](docs/open-agents/README.md) · [Source and scope](docs/open-agents/ARCHITECTURE.md) |
| Outcome Contracts | Follow frozen intent, quote, exact preparation, binding and supported financial outcome | [Guide and CLI](docs/agentic/OUTCOME_CONTRACTS.md) · `/outcomes.html` in the local app |
| Integration Conformance | Inspect profile compatibility, diagnostic changes and retained evidence | [Guide](docs/conformance/README.md) · `npm run demo:conformance` |
| Capital Coordinator | Inspect persistent atomic holds, qualified snapshot settlement and historical accounting | [Guide](docs/capital/README.md) · `npm run demo:capital` after isolated setup |
| Retrospective inspector | Evaluate retained transaction evidence against a supplied policy | [Local instructions](#run-locally) · `/inspector.html` in the local app |

The operator application uses one local authoritative coordinator. Signing and
broadcast remain in the separately invoked disposable executor. Historical
public-chain captures, local execution and labeled synthetic cases keep their
separate provenance; replay does not acquire current public data.

## Control Tower — local operator application

**Many agents. One treasury. One mandate.** The [Control Tower first-run guide](docs/control-tower/README.md)
opens a real local treasury workspace over the existing F1, F2 and F3 interfaces.
Author and activate obligations, run independent Clock/Echo/Tide clients, inspect
their real proposals and holds, follow separately invoked disposable execution,
reconcile its snapshot and replay the actual downloaded packages offline.

The **Tomorrow Is Payday** demonstration uses qualified local TEST-IN / TEST-OUT
assets, fictional obligations and genuine local Uniswap quotes/execution.
The UI service has no signing or broadcast command. Initial setup, the app and
the explicitly invoked local executor run as separate processes.

[Click-through](docs/control-tower/DEMO.md) · [Acceptance](docs/control-tower/ACCEPTANCE.md) ·
[Source/evidence](docs/control-tower/EVIDENCE.md) · [Security](docs/control-tower/SECURITY.md) ·
[Integrated release PR #50](https://github.com/denchik37/aftercheck/pull/50).
The full operator application runs locally on Linux. The dedicated public site
supports retained-evidence verification only; hosted mutable coordination and
public prospective execution remain separate release decisions.

## Circuit external-agent integration — 5 December 2026

The optional Circuit adapter adds account linking with PKCE, Paper-only agent and
session observations, explicitly confirmed Paper start/stop, and portable
provider-evidence replay. The existing Control Tower experience remains usable
without Circuit. The public static viewer imports evidence only; it has no
account-linking backend.

This is an implemented integration under qualification. Controlled tests do not
establish genuine Circuit access, Paper activity or a hosted deployment. The
current partner response cannot establish exact prepared-action verification,
a financial-policy PASS or a shared-capital reservation.

Circuit hosted qualification is parked for F6. Its existing adapter, controlled
tests, evidence and runtime preparation remain available as optional platform
work; they are outside the primary Uniswap treasury demonstration.

Start with the [local and hosting runbook](docs/circuit/DEPLOYMENT.md),
[exact-source readiness and CI-01–CI-18 acceptance](docs/circuit/READINESS.md),
[capability matrix](docs/circuit/CAPABILITIES.md),
[architecture and evidence boundary](docs/circuit/ARCHITECTURE.md), and
[demo decision](docs/circuit/DEMO.md).

## Capital Coordinator

The [Capital Coordinator guide](docs/capital/README.md) adds persistent SQLite
commitments for independent cooperating agents on one shared capital lane.
Clock, Echo and Tide use the existing F1 evaluator; the coordinator atomically
admits compatible requests, retains uncertain exposure and closes an executed
hold only when a qualified balance snapshot incorporates its effect.
`npm run demo:capital` runs the local **Tomorrow Is Payday** scenario and a separate
actual two-process oversubscription race after the documented isolated-tool setup.
It exports both F1 and coordinator evidence for independent offline replay.
This is cooperative advisory accounting, not custody or onchain spending
enforcement. The dated F3 record remains separate from the newer Control Tower
application acceptance linked above. The public viewer replays retained capital
records; the mutable coordinator is not publicly deployed.

[Source-bound acceptance and evidence](docs/capital/ACCEPTANCE_2026-12-04.md) ·
[F4 API and event handoff](docs/capital/F4_HANDOFF.md) ·
[Coordinator security boundary](docs/capital/SECURITY.md).

## Integration Conformance — 4 December 2026

The additive [F2 conformance workflow](docs/conformance/README.md) compares retained
Uniswap observations with release-reviewed profiles and explains transport,
acquisition, compatibility, changed invariants, freshness and evidence coverage.
It reuses the F1 financial interpreter and preserves the original reports.

```sh
npm run conformance -- baseline
npm run demo:conformance
npm run conformance -- inspect path/to/outcome-package.json output/compatibility-review
```

Open the generated `compatibility.html` locally or replay its portable
`conformance-package.json` independently. No network request is made by inspection,
demo or replay. The isolated view leaves the existing browser workspace unchanged.
The separately gated acquisition command requires a new bounded grant. The
[later scoped amendment](docs/conformance/ACCEPTANCE_AMENDMENT_2026-12-04.md)
records an earlier authorized genuine quote-only probe and portable replay:
approval remained required, semantics UNKNOWN, comparison NOT_COMPARABLE and
evidence PARTIAL. Its private capture is not shipped here. A compatible current
prepared action and full G4 acceptance remain unestablished; no new acquisition
grant or F2 deployment is implied.
See [current F2 readiness](docs/conformance/READINESS.md),
[acceptance](docs/conformance/ACCEPTANCE.md), and
[F1/F3/F4 interfaces](docs/conformance/CONTRACT.md). Earlier dated checkpoints below
retain their original scope and are not current request authorizations.

## Outcome Contracts — product upgrade, 3 December 2026

**Owner policy → Agent proposal → Quote → Exact prepared action → External execution → Verified outcome.**
The new [Outcome Contracts guide](docs/agentic/OUTCOME_CONTRACTS.md) covers the browser
journey, importable TypeScript interface, bounded Trading API client, local CLI,
immutable instructions and complete offline packages.

The working demonstration uses **four actual isolated local-EVM executions** with
official Universal Router **2.1.2**, Permit2 and a V3 pool. It shows a matched PASS,
a successful swap violating the owner's wider minimum, a changed-recipient
execution mismatch, and a required reserve that remains UNKNOWN. Quotes in those
examples are actual local QuoterV2 simulations.

The [live qualification continuation](docs/agentic/LIVE_QUALIFICATION.md) now
retains genuine Sepolia USDC→WETH Trading API responses, exact unsigned calldata,
bounded PublicNode observations and independently reproduced public runtime
identities. The explicit public v2 profile includes USDC proxy continuity and the
observed quote-ID trailer; default SAFE sweep output remains unsupported.
[Durable operation lineage](docs/agentic/LINEAGE.md) and an
[owner-input preparation command](docs/agentic/TESTNET_PREPARATION.md) expose
stable coordination interfaces. The dedicated Control Tower public build includes
retained Outcome Contracts verification; credential-bearing acquisition remains
local. The linked public feasibility records do not themselves establish an
owner-controlled prospective public-testnet outcome.

```bash
npm ci --ignore-scripts
npm run verify
npm run demo:outcomes
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Open `http://127.0.0.1:8080/outcomes.html` to **Evaluate an agent operation**, or
`http://127.0.0.1:8080/inspector.html` to **Inspect a transaction**. PowerShell uses
`npm.cmd` and `py`. Replay one complete package with:

```bash
npm run outcome -- replay examples/outcomes/accepted/outcome-package.json output/outcome-replay
```

The quote/collect commands use local environment credentials and never sign or
broadcast. Advisory approval grants no execution authority. Required unverifiable
constraints stay UNKNOWN; quote estimates do not replace observed results.

[Current feature readiness](docs/agentic/READINESS.md) ·
[Executed acceptance](docs/agentic/ACCEPTANCE.md) ·
[Demo and Windows commands](docs/agentic/DEMO.md) ·
[Trust boundaries](docs/agentic/SECURITY_AND_TRUST.md) ·
[Official Uniswap source register](docs/agentic/UNISWAP_SOURCE_REGISTER.md).

The records below describe the earlier historical workflow and event handoff;
this independently dated upgrade does not change those submission claims.

**ETHGlobal Mumbai submission handoff:** [final project copy, three partner evidence links and a concise 2:58 video cut plan](docs/ETHGLOBAL_SUBMISSION_HANDOFF.md). The local CRE simulator is verified; **the owner reports completing the ETHGlobal submission with its final video on 7 November 2026 IST**, and supplied the public [Aftercheck showcase link](https://ethglobal.com/showcase/aftercheck-ypb4t). The public page could not be independently fetched in this documentation update. **Owner-confirmed Hacker Dashboard cutoff is Saturday 7 November 2026, 09:00 IST**. Do not rely on a later date displayed in conflicting public guidance.

**Browser-native verifier: public HTTPS acceptance PASSED (7 November 2026 IST).**
The existing [Aftercheck static site](https://aftercheck-g4nsb.ondigitalocean.app/) served the exact reviewed assets
from merged revision `f4fac3b8b7a3680aaef362c76de39e3d1df65fdd`; the external [production acceptance run](https://github.com/denchik37/aftercheck/actions/runs/42280622631)
passed **47 checks**, exported **18 real verification ZIP packages** and reproduced
each package through the unchanged offline CLI, and retained **27 live screenshots**
([artifact](https://github.com/denchik37/aftercheck/actions/runs/42280622631/artifacts/13535895576)). TLS 1.3 validated across three viewports; PASS, VIOLATION,
reserve UNKNOWN, exact report parity and zero policy-evaluation networking passed.
The app remains a static retained-evidence verifier, **not** a live browser RPC collector.
The new provider deployment ID, provider-reported full SHA and rollback retention
have **not** been independently authenticated; matching public bytes are not a
provider-signed deployment attestation. [Release record](docs/DIGITALOCEAN_DEPLOYMENT.md).

## Run locally

Requires **Node.js 24 or newer**. The CLI has no runtime npm dependencies, wallet connection, signing or transaction submission. Locked development dependencies provide TypeScript checking and reproducible browser compilation.

**Windows PowerShell:** Start with the [Windows quickstart](docs/WINDOWS_QUICKSTART.md) for Git/Node setup, `npm.cmd`, offline replay, optional Sepolia inspection, and exact report locations.

```bash
npm ci --ignore-scripts
npm run verify
npm run demo
```

Open `web/report-viewer.html` locally and import `output/demo/pass/report.json` to
inspect a saved result. Compare `output/demo/violation/` and `output/demo/reserve/`;
each directory also contains evidence, policy and Markdown output. The demo
replays one retained **historical Sepolia RPC capture** under three retrospective
policies; it sends no transaction or network request.

The new browser workspace uses committed native JavaScript modules. Serve `web/`
over loopback HTTP and open `http://127.0.0.1:8080/inspector.html`:

```bash
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

On Windows, use `py` instead of `python3` when that is your Python launcher. HTTPS
or localhost is required for native Web Crypto. Direct `file://` module loading is
not the workspace's supported launch path; the self-contained saved-report viewer
and offline CLI remain available without a web server.

Evaluation exits **0 = PASS, 2 = VIOLATION, 3 = UNKNOWN, 1 = invalid input**. Execution, protocol support, evidence coverage and policy verdict are separate fields. The demo exits zero only after checking all three expected outcomes and their individual CLI exit codes.

The original synthetic example remains available with `npm run cli -- examples/synthetic-observation.json examples/synthetic-policy.json output/synthetic`. It is labeled **SYNTHETIC_FIXTURE**, with invented addresses and events; its PASS does not establish a public-chain transaction.

## Collect and replay

Configure `AFTERCHECK_RPC_URL` in your local environment. Keep keyed provider URLs out of shared files and command history.

```bash
npm run cli -- inspect <transaction-hash> <your-policy.json> output/inspection
npm run cli -- collect <transaction-hash> output/capture
npm run cli -- verify output/capture/evidence.json <your-policy.json> output/replay
```

`inspect` performs one read-only collection and immediate policy evaluation using the same single provider. It publishes a coherent evidence/policy/JSON/Markdown set and returns exit code **0/2/3** for PASS/VIOLATION/UNKNOWN. A policy with the wrong chain or invalid input is rejected before RPC reads; incomplete historical observations cannot produce PASS. For a known public example, use the retained retrospective policy `examples/sepolia/policy-pass.json` with transaction hash `0x608ca58e7d01dbe0c7fe48af8c0bb9f2bddcf07ccc36f5c28d033bc8d198d5e9`. A network read is not required for subsequent offline `verify`.

`collect` reads an existing Ethereum Sepolia transaction, its receipt and block, plus EIP-1898 block-hash-bound contract observations. Missing historical calls remain explicit incomplete evidence; there is no latest-state fallback. Collection success is not a policy verdict.

`verify` works offline: it checks the bundle digest and identities, decodes the supported route, reconciles receipt events and applies the separate policy. It writes `evidence.json`, normalized `policy.json`, `report.json` and `report.md`. Use actual case addresses and exact raw-unit limits; the synthetic policy is not a real transaction policy.

Use dedicated output directories and check exit status. The managed output set is staged before replacement; a new collection removes earlier reports in that directory. Invalid input does not refresh earlier output.

## Historical Uniswap integration

The bounded profile supports **Ethereum Sepolia, chain 11155111**, direct Uniswap v3 **SwapRouter02 `exactInputSingle`**, zero native value and price limit, full exact input, and one factory-selected pool. Deployment addresses and ABI details are pinned in [PROTOCOL.md](docs/PROTOCOL.md).

| Implementation | Responsibility |
|---|---|
| [src/uniswap.ts](src/uniswap.ts) | Router calldata, factory/pool binding, Transfer/Swap reconciliation, policy checks |
| [src/collect.ts](src/collect.ts), [src/rpc.ts](src/rpc.ts) | Bounded read-only RPC collection and historical state requests |
| [src/evidence-core.ts](src/evidence-core.ts), [src/verify-core.ts](src/verify-core.ts) | Shared schema/identity validation and report assembly |
| [src/verify.ts](src/verify.ts), [src/browser-engine.ts](src/browser-engine.ts) | Synchronous Node SHA-256 and asynchronous native Web Crypto adapters |
| [src/inspect.ts](src/inspect.ts), [bin/aftercheck.mjs](bin/aftercheck.mjs) | Single-source collection and immediate offline evaluation of the captured bundle |
| [src/amounts.ts](src/amounts.ts), [src/token-precision.ts](src/token-precision.ts) | Exact decimal controls and source-to-retained-runtime precision binding |
| [src/browser-workspace.ts](src/browser-workspace.ts), [web/inspector.html](web/inspector.html) | Transaction-first browser verification workspace |
| [src/browser-export.ts](src/browser-export.ts), [src/report.ts](src/report.ts) | Reproducible ZIP inputs, actual JSON results and deterministic Markdown |
| [web/report-viewer.html](web/report-viewer.html) | Preserved standalone saved-report inspection |

Pinned integration entry points: [calldata decoder](https://github.com/denchik37/aftercheck/blob/678cf4344d22af89f0d1114d97bd3c62500b2784/src/uniswap.ts#L125), [historical protocol requests](https://github.com/denchik37/aftercheck/blob/678cf4344d22af89f0d1114d97bd3c62500b2784/src/uniswap.ts#L162), [pool requests](https://github.com/denchik37/aftercheck/blob/678cf4344d22af89f0d1114d97bd3c62500b2784/src/uniswap.ts#L174), and [receipt/policy evaluation](https://github.com/denchik37/aftercheck/blob/678cf4344d22af89f0d1114d97bd3c62500b2784/src/uniswap.ts#L269).

Amounts use canonical uint256 decimal strings and `bigint`. Owner, recipient, token pair, maximum input and minimum emitted output are checked. Unsupported routes, missing/conflicting observations and incomplete reconstruction cannot become PASS. A required transaction-boundary reserve floor remains UNKNOWN; an established amount-policy violation remains visible alongside it.

Receipt events are evaluated under an explicit plain-token assumption. Nonempty token bytecode does not prove balance semantics. Pool price/tick fields receive ABI/range checks, not AMM simulation. RPC observations and their digests do not prove consensus, finality, source authenticity, original user intent or immediate post-transaction wallet balances.

## Browser verification workspace

The entry point is the transaction hash. One genuine historical transaction has a
published retained capture:

```text
0x608ca58e7d01dbe0c7fe48af8c0bb9f2bddcf07ccc36f5c28d033bc8d198d5e9
```

Loading it retrieves the unchanged public evidence bundle from the same static
origin. An unrecognized hash offers local `evidence.json` import; it does not
trigger an RPC lookup. The workspace explicitly labels this **historical evidence
replay**, with a **user-supplied retrospective policy**. It does not establish the
original trader's instructions.

The browser runs the shared verifier rather than selecting prepared reports. It
checks strict JSON/schema integrity, SHA-256, transaction/receipt/block identities,
the exact supported Uniswap route and event reconciliation before assessing the
policy. Changing financial inputs requires no new network request. The overview,
individual checks, evidence and export views keep execution and policy findings
separate.

The historical tokens' 18-decimal precision is bound to independently compiled
source and the exact retained runtime bytes; [the complete precision evidence](docs/TOKEN_PRECISION.md)
records chain, addresses, block, source and hashes. Other captures use raw units
or explicitly unverified user-supplied precision. Display changes preserve the
existing raw policy; editing an amount changes the policy itself.

| Same retained execution | Minimum received | Financial result |
|---|---:|---|
| Output `0.999496253769344460` | `0.999` | PASS, when the other supplied checks pass |
| Same output | `1` | VIOLATION; execution stays SUCCEEDED |
| Passing amount requirements plus a reserve floor | Any reserve floor, including `0` | UNKNOWN reserve check; no transaction-boundary reserve proof |

A definite violation retains precedence if a reserve check is also UNKNOWN. The
encoded router minimum is separately displayed as `0` raw units; it is not the
retrospectively supplied output requirement.

**Download verification package** exports the original evidence, normalized raw
policy, actual browser JSON report, Markdown, display provenance and offline
instructions in one ZIP. With the CLI already prepared locally, replay the saved
inputs without RPC access:

```bash
npm run cli -- verify evidence.json policy.json output/replay
```

Pass full paths when the extracted files are outside your checkout. Exit codes
are **0 PASS, 2 VIOLATION, 3 UNKNOWN, 1 invalid input**. A full report comparison,
including both digests and every check, is stronger than comparing only the verdict.
See [browser architecture, usage and validation](docs/BROWSER_VERIFIER.md).

## Saved-report viewer and historical demo

The previous viewer is preserved byte-for-byte at
[web/report-viewer.html](web/report-viewer.html). Open it locally and choose a
generated `report.json`; it displays saved findings without recomputing them.
Malformed imports clear the old result and imported text stays inert. It remains
self-contained, with no backend, remote assets, analytics or wallet.

An earlier public release used this saved-report viewer as its root. Its historical
[production HTTPS run 42234449518](https://github.com/denchik37/aftercheck/actions/runs/42234449518)
passed **45 checks**, including **36 browser checks**, against expected source
`d5414cb43c6d31cc66afd070d14dca4ab9921a75`. Those results validate that prior release;
they do not validate or deploy subsequent browser evaluators. The historical
provider record and manual release instructions are in [deployment and rollback](docs/DIGITALOCEAN_DEPLOYMENT.md).

**Historical example:** transaction [`0x608ca58e…98d5e9`](https://sepolia.etherscan.io/tx/0x608ca58e7d01dbe0c7fe48af8c0bb9f2bddcf07ccc36f5c28d033bc8d198d5e9), executed by a third party on **12 February 2025**, was captured read-only on **5 November 2026**. Its unchanged receipt and 12 historical observations are retained in [examples/sepolia](examples/sepolia/README.md), with exact quantities, independent checks and capture provenance. It is not a newly executed Aftercheck transaction.

`RPC_RECEIPT` labels provider observations; `SYNTHETIC_FIXTURE` / `SYNTHETIC_RPC_FIXTURE` label invented test data. Reproduce the real capture's three outcomes with:

```bash
npm run demo
```

It replays `policy-pass.json`, `policy-violation.json` and `policy-reserve.json` against the same `evidence.json`, with common Node network entry points disabled. The cap policy returns VIOLATION; the reserve policy returns UNKNOWN with PARTIAL coverage. The rehearsal guard is not an operating-system network sandbox. The retained incomplete Publicnode observation separately reproduces UNKNOWN when historical state is unavailable.

## Executed verification

**Browser-enhancement acceptance checkpoint:**
[Verify run 42260012899](https://github.com/denchik37/aftercheck/actions/runs/42260012899)
passed both test and browser jobs at source
`1b4729ef259e2c4641e21e1b77d4369c3def0ae6`. It records **343/343 Node tests**,
TypeScript and deterministic asset reproduction; **40 complete Chromium/Node
parity cases**; **46 workspace checks**, including **18 actual downloaded ZIPs
replayed through the offline CLI**; **75 fallback-viewer cases**; and **44 local
HTTP checks, including 36 browser checks**. Chromium was **151.0.7922.34**.
The workspace artifact contains **27 screenshots** across desktop, mobile and
narrow mobile, including the Export tab. Refreshed verdict, mixed-check,
custom-precision and export views were visually reviewed at these sizes; this
CI run used local HTTP and does not establish a new production deployment.

The Node suite includes **24 focused amount, metadata and export tests**, four
independently extracted package/CLI comparisons and explicit synthetic provenance.
Both historical token runtimes were independently recompiled in full. The reviewed
publication contains **21 files / 382,709 bytes**; generated JavaScript plus its
manifest are **13 assets / 104,465 bytes**. The
[readiness checkpoint](docs/READINESS.md) pins the source digest, artifacts and
earlier screenshot findings. Current integration and any subsequent required
checks are recorded on [PR #34](https://github.com/denchik37/aftercheck/pull/34).

`npm run verify` now includes TypeScript, committed-browser-asset reproducibility
and Node tests. `npm run build:browser` regenerates the small native ES-module
graph using the already pinned TypeScript compiler; `npm run check:browser` rejects
stale or unexpected generated assets. CI separately runs the actual Chromium
core/parity, interactive workspace, offline-export and fallback-viewer harnesses.

**Preserved earlier implementation checkpoint:** [Verify run 42244604886](https://github.com/denchik37/aftercheck/actions/runs/42244604886)
at `f7e4048389d3acf85d7c16020b34990c03fde93f` passed TypeScript checking,
**272 Node tests**, the offline PASS/VIOLATION/UNKNOWN demo, **75 offline browser
cases** and **44 local HTTP checks**. The [current readiness matrix](docs/READINESS.md#current-audited-status--6-november-2026)
separately pins the latest real corroboration runs and actual SDK builds to their
source revisions. The public HTTPS viewer retains its own deployment source;
this optional CLI integration does not redeploy it. The records below retain
earlier implementation checkpoints.

**Optional Chainlink CRE integration — official simulation VERIFIED (7 November 2026 IST):**
the official SDK workflow fetches an immutable public evidence manifest with
CRE's HTTPS capability, performs a historical Sepolia Uniswap factory `getPool`
read and separate block-header observation using CRE's EVM capability, and
produces a standalone MATCH / MISMATCH / UNAVAILABLE corroboration appendix.
A locally authenticated **CRE CLI 1.39.0 / SDK 1.23.0** simulator session at
source `1ad2dd1ba629bd0751748a7451619cfe8c5d488d` produced three validated
results: reference **MATCH**, controlled expectation **MISMATCH**, and deliberately
missing-manifest **UNAVAILABLE**. Aftercheck consumed all three without changing
the core financial-policy PASS. The reviewed operator-provided
[complete results, sanitized simulator logs and execution records](docs/evidence/cre/official-2026-11-07/README.md)
are public with an [exact file-hash index](docs/evidence/cre/official-2026-11-07/audit-index.json);
the [integration and reproduction guide](docs/CRE_INTEGRATION.md) and
[Chainlink submission notes](docs/CRE_SUBMISSION.md) identify all limitations.
This is a **local CRE CLI simulation, not a deployed Chainlink DON attestation**.
The number-bound read does not prove hash-bound state, and the same public RPC
provider served the original capture. The ordinary verifier, replay and viewer
require no CRE credentials or packages.

Run `npm run cre:demo` to replay the retained real HTTP/RPC corroboration results
offline and generate five separate appendices under `output/cre-demo`. This
demonstrates MATCH, intentional MISMATCH and UNAVAILABLE while preserving core
PASS, VIOLATION and reserve UNKNOWN. It is labelled **RPC_REHEARSAL**, and does not
claim a fresh observation or official CRE simulation. [Recorded evidence and
sponsor status](docs/evidence/cre/README.md).

[Real-case PR #7 CI](https://github.com/denchik37/aftercheck/actions/runs/42069380806) tested merge revision `40ee01b30505ba8163c7e18011b2a8cb5e4878b3` for implementation commit `678cf4344d22af89f0d1114d97bd3c62500b2784`: TypeScript checking and **109 tests passed** on Node `24.22.2`, followed by all three committed demo policies with CLI exits `0/2/3`. Tests include literal historical observations, one-unit boundaries, offline replay, hostile input and output consistency.

Its [browser artifact](https://github.com/denchik37/aftercheck/actions/runs/42069380806/artifacts/13435176898) records **28/28 checks** using the genuine capture across desktop 1280×900 and mobile 390×844, with zero attempted page requests, errors or dialogs. Downloads and all three verdicts passed; four screenshots were visually reviewed. Runtime: Python `3.14.4`, Playwright `1.62.0`, Chromium `151.0.7922.34`. The harness executes the exact HTML in offline `about:blank`; direct `file://` navigation itself is not exercised. The source revision, test logs and screenshots are retained in the linked CI run.

**Verified one-command read-only collection:** [optional Sepolia inspection workflow](https://github.com/denchik37/aftercheck/actions/runs/42092888204) ran exact main revision [`53dc14a`](https://github.com/denchik37/aftercheck/commit/53dc14ade58ce5faa9edee5e072fc5b202e2ce8f) against the existing third-party historical transaction using Tenderly's documented keyless endpoint. It returned `SUCCEEDED / SUPPORTED / COMPLETE / PASS` under the committed retrospective policy; the saved evidence, policy, JSON and Markdown passed the offline consistency check. The [workflow artifact](https://github.com/denchik37/aftercheck/actions/runs/42092888204/artifacts/13445793682) retains those outputs. This provider-dependent check is optional and is not part of mandatory CI; it does not prove source authenticity, arbitrary token balances or transaction-boundary reserves.

## CROPS

- **Censorship resistance:** No Aftercheck domain or server is required. After checkout and Node setup, saved-evidence replay and the viewer work without GitHub, npm or RPC access; fresh collection still needs an accessible historical RPC provider.
- **Open source:** Aftercheck-authored source is [MIT licensed](LICENSE); Node.js 24 runs the CLI/demo without runtime packages. Locked npm dependencies are needed for development type checks. Optional official CRE SDK/plugin dependencies have separate BUSL-1.1 nonproduction terms, listed in [third-party notices](integrations/cre/THIRD_PARTY_NOTICES.md); the core does not depend on them. Code and public references are linked in [PROTOCOL.md](docs/PROTOCOL.md).
- **Privacy:** The RPC provider sees the client's IP and requested transactions, contracts and blocks. GitHub/npm see initial download metadata. Policies and reports stay local during evaluation/inspection; the client has no trackers or analytics.
- **Security:** No wallet keys or signing. Strict parsing, exact arithmetic and explicit trust limits reduce accidental overclaiming; this prototype has no audit, consensus proof or reserve-state guarantee.

These are implemented properties and limitations, not a security certification. See [protocol boundaries](docs/PROTOCOL.md), [developer feedback](FEEDBACK.md), and [AI engineering assistance](AI_USAGE.md).
