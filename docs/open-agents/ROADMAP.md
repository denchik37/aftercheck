# External agent adoption roadmap

Reviewed 2026-12-06. Current delivery status is in [F71_DELIVERY.md](F71_DELIVERY.md)
and [ACCEPTANCE.md](ACCEPTANCE.md). The future candidates below retain the
original upstream-source review; listing them does not establish implementation,
endorsement or qualification. Revalidate their exact source and maintenance
status before new work. The original delivery remains in the
[historical F7 acceptance](F7_ACCEPTANCE_2026-12-06.md).

## Current iteration: qualified F7.1 profile

The single native Gateway preparation seam is implemented and qualified at
clean source `1e229a12a95ab87c0242901be6a6666f2aa85ac7`. The complete native
unsigned action reaches the existing financial authority through the additive
`NATIVE_GATEWAY_V1` proposal variant, with the original seven tools and legacy
request modes preserved. Actual compiled native Hummingbot participation,
multi-step Condor routines, exact-byte local execution/settlement, a separate
adapted native cached-execution scenario and fresh-process known-hash recovery
have original clean-source evidence and successful exact-source CI. Their
timelines and profile limits remain distinct.

The [acceptance matrix](evidence/f71-2026-12-06/acceptance.json) records 21
accepted scoped OA gates and the blocked model-driven OA-16 gate. The owner
identified main `a6183dd896b7eca25a5e6b21909c95efb169f3fc` and existing Control
Tower as the baseline; original F7 head
`7332e9b21cbcf1db0cf9719f44d77e02026acad4` descends from it. There is no separate
unpublished F6 candidate to wait for. Actual financial, operator, browser and
prior-feature regressions passed against that combined source. Final delivery
commit, merge and main-CI results are tracked in [PR #58](https://github.com/denchik37/aftercheck/pull/58),
separately from the immutable functional evidence. The reviewed release policy
remains disabled; merge does not imply automatic deployment or release-ref
promotion.

The native environment's 122-package metadata inventory and
[direct license-file review](../../examples/hummingbot/NATIVE_DEPENDENCY_LICENSES.md)
retain their distinct evidence. Four packages lack machine-readable installed
declarations, with their actual MIT/BSD license files reviewed separately. No
Python environment, wheels or compiled native binaries are redistributed here.

## Compatibility model

Keep the financial contract common across every client. A strategy chooses what it wants to do; a trusted operator binds its identity, account, environment and supported operation; the existing F1/F3 authority evaluates the exact prepared action and shared capital. Execution remains an external responsibility. A new SDK wrapper or model host should translate requests and preserve responses, not calculate a second policy verdict or reservation balance.

The next adoption work should pass four distinct checks:

| Check | Evidence needed before claiming support |
| --- | --- |
| Runtime/tool compatibility | A pinned real upstream component loads the tools and actually consumes a response, with license and dependency provenance. A protocol transcript alone does not qualify a named agent runtime. |
| Assignment and trust | The caller cannot select its own actor, lane, account, endpoint or policy through model-controlled arguments. Native trading and unrelated tool capabilities are explicitly accounted for. |
| Financial lifecycle | One independently identified supported action uses exact quantities, current revisions and idempotency; uncertain work remains unresolved; a native execution status does not establish financial PASS. |
| Execution/action binding | The external executor uses the qualified exact transaction envelope, or the integration remains advisory and awaiting a separate operator handoff. Native account permissions remain separate from advisory reservations. |

Existing Python and TypeScript clients are the starting point for independent deterministic bots. A new framework adapter is useful only when a real adopter needs that framework's tool registration or lifecycle. A broader proposal-registration surface would require its own trusted assignment and validation design; a skill must not turn a fixed operation binding into arbitrary transaction admission.

## Recommended next priorities

The ranking reflects reuse of the supported swap lifecycle, practical adoption value and the amount of new execution authority required. It does not rank investment strategies or financial returns.

| Priority | Candidate and narrow next step | Existing overlap to preserve | Acceptance boundary |
| --- | --- | --- | --- |
| 1 | **Condor model-driven cooperation:** finish OA-16 on a supported already-authenticated host, using the same scoped financial tools. | The [current component](CONDOR.md) now exercises native routine execution, persistent journal continuation and capability negotiation. Preserve Condor's own risk/executor lifecycle; the financial authority remains common. | Actual ACP/Codex startup is blocked before model/session evidence. Require model-selected financial calls, actual denial consumption and native journal/tool events, with native trading tools excluded or individually constrained. New credentials/spend or copied authentication are not implied. |
| 2 | **Uniswap AI DCA composition:** qualify one scheduled decision through the existing skill/MCP contract, using one operator-assigned supported swap. | The official [DCA skill](https://github.com/Uniswap/uniswap-ai/blob/main/packages/plugins/uniswap-trading-tools/skills/dca-bot/SKILL.md) owns cadence, idempotency and strategy guardrails, while delegating quote/sign/submit work to other Uniswap skills. Those responsibilities should remain there. | Each acted period needs a new, explicit supported operation and settlement record. Preserve its own spend gates and host scheduling. The newly implemented Gateway path does not automatically qualify a different DCA executor; its actual action binding and settlement still need evidence. Index baskets and copy-trade fan-out are later profiles. |
| 3 | **Broader Hummingbot/Gateway adoption, only for a concrete adopter:** extend beyond the qualified local single-action/component profile. | The [native Gateway guide](GATEWAY.md) now covers the complete unsigned envelope and separate adapted cached execution. Keep strategy attribution, native accounting and execution responsibilities intact. | Full HTTP Gateway, another deployment/action, recurring executor recovery and public funded wallets need separate scope and evidence. Do not treat the current source pin or one successful action as qualification of every native route. |
| 4 | **Coinbase AgentKit custom action provider:** expose the existing financial client through a narrow provider without giving its action methods a signer. | AgentKit [documents custom actions that may omit a wallet parameter](https://github.com/coinbase/agentkit/blob/main/typescript/agentkit/README.md#creating-an-action-provider), with Zod input schemas. Reuse that tool-registration surface. | Preserve canonical response objects despite the framework's string return boundary. Explicitly configure the runtime; its documented default creates a CDP wallet provider. Do not mount default transfer/swap actions or acquire credentials merely to demonstrate the advisory provider. |

The original [standalone Codex blocker](evidence/development-codex.json) remains
historical. F7.1 also exercised the genuine Condor ACP client with the supported
Codex bridge, existing login and documented writable SQLite/log locations. Its
[actual startup result](evidence/f71-condor/model-startup.json) returned a
read-only runtime-state error before model/session or financial tool events.
That is the current OA-16 blocker. An already-authenticated supported host is
needed; changing authentication locations, copying credentials, a fake model or
an alternate host labeled as Condor cannot satisfy the gate.

## Conditional opportunities

These are candidates for later, separately scoped work. Source links establish the upstream feature or status described, not Aftercheck compatibility.

| Candidate | Current source observation | Condition for proceeding |
| --- | --- | --- |
| **Independent bots** | The existing language clients expose the same canonical contract without a model framework. | A real bot with one supported action, a trusted binding and separately controlled executor. Prefer a small adoption example over another generic adapter. |
| **GOAT SDK** | The [official repository](https://github.com/goat-sdk/goat) now describes itself as an archived historical snapshot and says it no longer accepts updates. Its plugin model remains useful historical reference. | A concrete maintained downstream adopter, explicit maintenance ownership and a pinned license/security review. Do not prioritize a new upstream plugin submission or infer that wallet-capable plugins provide advisory isolation. |
| **Almanak** | The [current SDK architecture](https://docs.almanak.co/how-it-works.html) separates strategy decisions from trusted connectors, durable runtime and an authenticated signing gateway. It already retains pending work, outcomes and accounting evidence. | Start with one connector/runtime evidence boundary and one common-account obligation. Preserve native admission, recovery and accounting; prove exact-action and settlement mapping before adding an observer. Avoid a duplicate lifecycle engine or presenting a strategy hook as a privileged connector. |
| **Bankr** | Official [extension documentation](https://docs.bankr.bot/agent/advanced/) supports wallet-specific skills and MCP. The [Agent API](https://docs.bankr.bot/agent-api/overview/) also submits prompts and transactions using account credentials and requires a subscription or credits. | Separate read-only cooperation from native wallet execution, qualify tool filtering and remote identity, and obtain explicit authority for any required credentials or cost. A generic prompt/job ID cannot stand in for the exact prepared action. |
| **Base MCP** | The original [base-mcp package is deprecated and archived](https://github.com/base/base-mcp-legacy/blob/master/package.json). The current [Base agent documentation](https://docs.base.org/get-started/resources-for-ai-agents) distinguishes documentation MCP access from installable skills. | Identify the exact maintained runtime and tool surface first. Documentation search is useful context, not a financial executor or a shared-capital participant. Do not build against the old package name by assumption. |
| **Safe / Zodiac** | [Safe modules](https://docs.safe.global/advanced/smart-account-modules) and the [Zodiac account/module/modifier/guard model](https://github.com/gnosisguild/zodiac) are execution-authority mechanisms. | A separate account profile must bind actual account, module/guard version, call type, nonce and authorization path. Preserve owner recovery and authority semantics. An advisory F3 reservation must never be described as a Safe guard or spending restriction. |
| **Aera** | [Aera guardians](https://docs.aera.finance/guardians-and-strategies) submit owner-scoped vault operations under configured constraints. Its strategy and guardian roles are distinct. | A concrete vault/guardian profile and retained evidence for its operation, asset and hook semantics. Assess institutional reporting value without inventing a public generic guardian integration. |
| **Calibur / The Compact** | [Calibur](https://github.com/Uniswap/calibur) is an EIP-7702 delegated-account implementation. [The Compact](https://github.com/Uniswap/the-compact) creates onchain resource locks with allocator and arbiter roles. | Treat these as separate authority and commitment complements. Review the exact deployed version and delegated call or lock/claim lifecycle. F3 neither locks tokens nor acts as an allocator, arbiter or authority contract. |

Before implementing a candidate, freeze a specific source/version and license, review its actual trust and action semantics, and add an independent local acceptance case. Only extend protocol or account support when the corresponding action decoder, debit bound, execution binding, outcome evidence and deterministic replay are ready together.
