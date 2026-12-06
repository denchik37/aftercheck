# Agent Skill: public sources and integration decisions

## F6 source refresh — 6 December 2026

A fresh official GitHub default-branch lookup again resolved
`Uniswap/uniswap-ai` to `989dbafd07009769826f8692fe09b2cb2f686a24`.
The official catalog and Trading Tools announcement were reopened; the four
skill versions and execution/state distinctions below remain applicable.
The source files were fetched at that exact revision. Relevant Git blob IDs:

| File | Git blob SHA |
| --- | --- |
| `dca-bot/SKILL.md` | `624bc92495cb9834e9734b211ec239f7e027e6d8` |
| `copy-trade/SKILL.md` | `12dca20c838a63f3423cd3397e56b53b3dad68d5` |
| `index-bot/SKILL.md` | `417fbe35c27d7b38287e6ae927051891cacdbac3` |
| `swap-integration/SKILL.md` | `1afbfcb8fb0e52336411649767c6c1d49827af28` |
| `references/execution-model.md` | `788f2afa8f0c4432bec9fd588426ef62fbc4fd6b` |
| `references/strategy-state.md` | `0cbc69b4289ccca6a3d6656bc37b45b5906bd414` |

The new [single-cycle Clock composition](F6_COMPOSITION.md) uses the upstream
daily-period pattern and the existing independently invoked financial consumer.
It explicitly substitutes Aftercheck's qualified local acquisition/assessment
and separate owner execution for the official strategy's Trading API/host-signing
flow. It is an adapted local workflow, not execution of an unchanged official
bot. External LLM skill loading remains unqualified after the fresh bounded
Codex process failed during app-server initialization, before a model turn.
Actual composition results require their own recorded source, environment and
evidence; the historical F5 record below is not fresh F6 qualification.

## Historical F5 review — 5 December 2026

**Reviewed: 5 December 2026.** This register records source inspection, not proof
that a third-party agent was executed. Release-specific commands, results and
evidence belong in the F5 acceptance record. Public documentation can change;
the upstream source revision below is immutable.

## Official Uniswap ecosystem

The inspected `Uniswap/uniswap-ai` main revision was
[`989dbafd07009769826f8692fe09b2cb2f686a24`](https://github.com/Uniswap/uniswap-ai/commit/989dbafd07009769826f8692fe09b2cb2f686a24).
The [official skill catalog](https://developers.uniswap.org/docs/uniswap-ai/skills)
lists the four relevant skills below. These are instructions for a compatible
agent host, not a hosted bot service or independent execution engine.

| Source at the inspected revision | Version | Observed behavior and F5 relationship |
| --- | --- | --- |
| [`dca-bot`](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/skills/dca-bot/SKILL.md) | `0.2.0` | A host invokes a scheduled, fixed-size purchase workflow with cadence/idempotency state and optional price conditions. Clock is the corresponding Aftercheck strategy category; it is not an official Uniswap bot. |
| [`copy-trade`](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/skills/copy-trade/SKILL.md) | `0.2.0` | Cursor-based discovery of a leader's eligible swaps, receipt checks, mirrored-event tracking and scope/size controls. First invocation initializes at the current head by default. Echo's demonstration trigger does not establish a live leader-wallet integration. |
| [`index-bot`](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/skills/index-bot/SKILL.md) | `0.2.0` | Weighted basket construction and periodic drift rebalancing. A ranking-based universe needs a declared data source. Tide's fixed permitted operation demonstrates a related allocation workflow, not an unrestricted index manager. |
| [`swap-integration`](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading/skills/swap-integration/SKILL.md) | `1.6.0` | Guidance for Trading API, Universal Router SDK and direct-contract integrations. Aftercheck already retains this upstream skill unchanged for engineering guidance, with its license and [installation provenance](../../.agents/skills/swap-integration/UPSTREAM.md). |

The strategy plugin's [manifest](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/.claude-plugin/plugin.json)
is version `0.2.0`. Its [execution model](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/references/execution-model.md)
routes the strategy workflows through the Trading API and delegates signing to
the host's execution integration. Its [strategy-state reference](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading-tools/references/strategy-state.md)
describes local strategy state; that is not an atomic shared-treasury ledger.

**Composition decision:** Keep the existing acquisition and financial engine.
F5 adds a narrow cooperating consumer interface. A host may use an upstream
strategy skill to identify a permitted proposal, then consult Control Tower for
the frozen mandate, exact prepared-action assessment, advisory reservation and
evidence. The upstream skill cannot grant permissions that the application
does not grant. An Aftercheck local Quoter demonstration is not execution of an
unchanged official Trading API strategy workflow.

### License and distribution

The upstream repository's [MIT license](https://github.com/Uniswap/uniswap-ai/blob/989dbafd07009769826f8692fe09b2cb2f686a24/LICENSE)
attributes copyright to Uniswap Labs, 2026. Aftercheck's existing copied
`swap-integration` retains that notice. F5's own instructions are original
Aftercheck material under the repository [MIT license](../../LICENSE); this
research adds links and workflow analysis, not copied upstream strategy packages.
Any later vendoring must retain the applicable notice and record its revision.

The catalog documents `npx skills add Uniswap/uniswap-ai`. That is an upstream
installation option, not an F5 dependency or a claim that the command was run in
this release. No upstream registry submission, plugin approval or maintainer
endorsement is required to distribute Aftercheck's own skill in this repository.

## Trading API contract

| Official source | What it establishes for this integration |
| --- | --- |
| [Trading overview](https://developers.uniswap.org/docs/trading/overview) | API responsibilities and separation between routing/transaction construction and client execution. |
| [Swapping integration guide](https://developers.uniswap.org/docs/trading/swapping-api/start-building/integration-guide) | Approval inspection, quote and unsigned preparation flow; complete transaction data must be retained. Route-specific paths require explicit support. |
| [Current OpenAPI document](https://trade-api.gateway.uniswap.org/v1/api.json) | Machine-readable API contract. Revalidate it before changing the existing live acquisition adapter. |
| [Aftercheck's public-source register](../agentic/UNISWAP_SOURCE_REGISTER.md) and [profile review](../agentic/PUBLIC_PROFILE_SOURCES.md) | Existing pinned contract, decoder and evidence work reused by F5. |

This F5 source review made no Trading API request and no public-chain request.
It does not replace earlier [genuine retained API observations](../agentic/LIVE_QUALIFICATION.md)
or establish new live compatibility. Broader upstream chain/route support does
not expand the profiles admitted by Aftercheck. In particular, Base support in
the ecosystem does not prove a qualified Aftercheck Base execution profile.

## Skill packaging and runtime discovery

The [Agent Skills specification](https://agentskills.io/specification) requires
`SKILL.md` with YAML `name` and `description`. The name must match its directory,
use lowercase letters/digits/hyphens, and satisfy the length and hyphen rules.
Descriptions are nonempty and limited to 1,024 characters. Relative references
are supported; executable scripts are optional. `allowed-tools` is experimental,
so it must not be treated as an enforcement mechanism.

The selected source location is
[`.agents/skills/control-tower`](../../.agents/skills/control-tower).
[Codex's skills documentation](https://developers.openai.com/codex/skills/)
(redirected during review to [Build skills](https://learn.chatgpt.com/docs/build-skills))
documents repository discovery under `.agents/skills` and explicit
`$control-tower` invocation. Format conformity and repository discovery are
separate from successfully running a full financial workflow in Codex.

The implementation environment's CLI version check reported
`codex-cli 0.172.0-alpha.2`. A version/help check establishes availability only.
The F5 acceptance record must state whether an actual model-driven invocation
was qualified. The planned independently invoked deterministic consumer uses
the same documented CLI contract and must be labeled as such if it is the
qualified fallback. Other runtimes remain unverified until separately exercised.

## Event and sponsor sources

| Source checked on 5 December 2026 | Material requirement |
| --- | --- |
| [Agentic Markets submission details](https://ethglobal.com/events/agenticmarkets/info/details) | Deadline: 6 December 2026, 12:00 EST / 17:00 UTC / 19:00 Europe/Bucharest. Video: 2–4 minutes, at least 720p, normal playback and human narration. |
| [Agentic Markets start/rules](https://ethglobal.com/events/agenticmarkets/info/start) | Continuity permits existing work with substantive new work identified; Classic has a fresh-start requirement. |
| [Uniswap prize requirements](https://ethglobal.com/events/agenticmarkets/prizes) | A separate Continuity “Build with Uniswap” prize totals $2,000, split into two $1,000 prizes. Ecosystem tooling is in scope. Public open-source code, `FEEDBACK.md`, the developer form and discoverable integration references are required. |
| [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) | Owner handoff destination; no form was submitted by this source review. |

The direct ETHGlobal details/prize fetches failed in the research tool; their
current official-domain search results supplied the requirements above. The
Hacker Dashboard, selected track and account-specific notices were not inspected.
These are public-source requirements, not a determination of eligibility.

## Claims and release gates

Use distinct claims for distinct evidence:

| Claim | Evidence required |
| --- | --- |
| “Inspired by an official workflow” | Pinned public source plus an accurate semantics comparison. |
| “Uses an official skill as development guidance” | Retained skill/provenance and actual reading during implementation. |
| “Skill-compatible package” | Metadata/path validation and documented installation checks. |
| “Independent consumer integration” | Separate consumer process invoking the public adapter, with retained inputs/results and financial evidence. |
| “Qualified Codex or other LLM runtime integration” | Actual invocation from that named runtime, loading the skill and calling the adapter; install screenshots alone are insufficient. |
| “Official strategy combined end-to-end” | Actual upstream skill loading and execution of its relevant workflow through the documented composition, with authority and provenance preserved. |

No source in this register establishes endorsement, audited protection, live
Base support, public deployment or sponsor acceptance. Replace pending release
evidence in the [submission handoff](SUBMISSION.md) only after actual checks.
