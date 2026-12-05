# Agent Skill integration decisions

Recorded 5 December 2026. These are public implementation decisions, not a claim that every delivery gate has passed. See [acceptance](ACCEPTANCE.md) and its source-bound release record.

## Baseline and parallel work

Implementation started from actual main `47b4acdabb78f0dfe6bbcc41ec7fea588767745d`. F1 Outcome Contracts, F2 Integration Conformance, F3 Capital Coordinator and F4 Control Tower already existed. Existing local setup/execution, Clock/Echo/Tide clients, financial feedback and portable evidence were inspected and reused. The existing official Uniswap `swap-integration` skill was preserved; its source pin and license are in the [source register](SOURCES.md).

The independently progressing Circuit observation integration is PR #52. This feature is PR #53, branch `feat/control-tower-agent-skill`. Neither is a dependency of the other. The feature label F5 is disambiguated by the `agent-skill` path. No Circuit branch, credential, hosted connection or deployment configuration was changed. Main's public delivery switch remained disabled during this implementation; merging code does not establish a deployed release.

## Narrow transport and authority

A one-request JSON CLI is sufficient for complete local interoperability, so MCP and hosted endpoints are deferred. The seven-tool allowlist wraps existing operations. It does not expose a CapitalStore command passthrough. `CapitalStore.principal(token)` is the sole new core-store method: it projects the already authenticated identity without changing policy, ledger or authorization semantics.

The operator bootstrap reads the existing private session and creates one private assignment. The tool runtime never opens the operator runtime or loads operator credentials. A credential file's claimed metadata is insufficient; the store-authenticated principal must be AGENT and match the binding. Shared-capacity reads deliberately omit other agents' operation records. Full capital evidence remains owner-controlled.

Financial inputs remain owner-registered and fixed-size. `propose_swap` acquires actual local Quoter data and uses the existing exact preparation/F1 evaluation helper, then records it through F3. It cannot change a minimum, amount, profile, network or policy. F3 separately makes the atomic reservation decision. Outstanding commitments block agent repreparation. Handoff, cancellation, observation, recovery and settlement remain in the established operator workflow; signing remains in the separate disposable executor.

## Transport durability

Private bounded request receipts are added because a process may die between quote acquisition, database commit and returning the response. They are transport bookkeeping, not a second capital ledger. An exclusive STARTED record precedes acquisition. A completed duplicate exposes its historical response and current references; an unresolved request stays uncertain across restart. Reusing the key with a different request conflicts.

The existing store retains its own atomic idempotency and expected-revision checks. No change makes a favorable historical response current. Explicit stale noncommitting results may lead to a fresh status read and new request; ambiguous results never trigger automatic retries.

## Evidence and operator visibility

Denied and final operation packages are retrieved at their actual lifecycle points. The active package changes after fresh preparation, so the denied package is saved first. The separate capital package preserves the whole committed history. The concurrency scenario has its own disposable chain/instance and is never combined into the main prospective timeline.

Adapter invocation records are explicitly `ACTUAL_LOCAL_ADAPTER_INVOCATION`, distinct from authoritative F3 capital events. The UI shows observed local CLI participation without inventing agent reasoning or claiming a specific LLM. Current reservation state remains independent of the last client response. When a strategy switches interfaces, completed revision/time chooses the newer response rather than letting an old reference-client result mask it.

The public static application retains its existing evidence and provenance. No new public integration capture or deployment is implied by these local UI changes.

## Runtime and scope cuts

An independent deterministic consumer is qualified against the exact CLI, including actual denial, constructive fresh preparation, contention, restart, execution observation and replay. A bounded Codex probe using the existing authenticated runtime failed at startup on read-only runtime state; no LLM turn or financial tool invocation was established. Installation/discovery conventions are checked separately from execution. No new model credentials or expenditure were introduced.

No new Base/public-chain profile, live Trading API acquisition, partner framework or registry publication is needed for this local release. Official DCA/copy/index skills provide the documented strategy categories, while their Trading API execution model differs from this qualified local route. This is complementary workflow interoperability guidance, not unchanged upstream bot execution.

## Reproduction limits and development failures

Node 24's permission model does not itself block networking. Replay uses the existing explicit guards for common JavaScript network entry points, with filesystem/child restrictions as separate controls. OS network namespace creation was attempted and unavailable. A separate qualification then reused the existing public-browser test's Linux seccomp launcher, verified IPv4/IPv6/Unix socket denial, and successfully replayed the four primary F5 packages. That additional kernel prohibition is recorded separately from the ordinary guarded replay command.

The initial browser attempt failed because the available Chromium wrapper had no binary. The standard Playwright browser download then returned HTTP 403. An isolated MIT-licensed `@sparticuz/chromium@158.0.0` dependency supplied Chromium 158.0.8127.0 for local acceptance, with ordinary Playwright flags. CI retains its existing pinned Playwright installation. These prerequisite failures are retained and are not passed browser tests.

Public engineering provenance must describe AI assistance and pre-existing work truthfully. The organizer's broad spec/prompt disclosure requirement needs a permitted owner/organizer resolution before external submission. Clean public implementation documents do not prove that the competition has accepted an exemption or that the project is eligible. No external form or submission was sent.
