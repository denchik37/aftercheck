# F5 contribution and Tomorrow Is Payday recording handoff

**Prepared: 5 December 2026.** The CLI and independent consumer have completed clean committed-source acceptance and CI. Use the linked release record for the exact qualified source and original evidence. This document is a submission handoff, not an external submission, deployment report or proof of a named LLM runtime integration.

## Release evidence and permitted claims

| Release item | Required source-bound record |
| --- | --- |
| Implementation | Installable skill, scoped CLI, independent consumer and operator visibility; exact candidate source in [release record](RELEASE.md). |
| Tests and CI | [Acceptance matrix](ACCEPTANCE.md) and [source-bound release record](RELEASE.md); intermediate development runs are not attributed to a later SHA. |
| Independent consumer | Deterministic standalone consumer invokes all seven tools in separate processes. External LLM startup was blocked; no LLM execution claim. |
| Financial lifecycle | Actual protection-gap denial, unchanged policy, 400k accepted / 350k denied / 200k accepted, matching separate execution and qualified settlement. See release evidence for exact raw units/order/digests. |
| Independent replay | Retrieved denied/final operation packages and owner-exported coordinator package recompute through the existing guarded replay path. |
| UI/public capture | Actual local adapter activity appears separately from committed capital events. Existing public retained application is preserved; no new public deployment/capture claimed. |

## Copy-ready technical description with the qualified release record

> Control Tower makes independent Uniswap strategies accountable to one treasury
> mandate. Its portable agent skill and versioned local tools let a cooperating
> consumer read its assigned scope, request supported swap preparation, receive
> deterministic financial feedback, compete for advisory shared-capital
> reservations and retrieve independently replayable evidence. An independent
> deterministic strategy consumer exercises the interface alongside existing
> reference clients. Control Tower retains its execution-neutral boundary:
> signing and broadcast remain in a separate, explicitly invoked disposable
> local executor.

Use the runtime sentence above only if that deterministic consumer is actually
qualified. If a separate LLM runtime is qualified, name it and link its actual
invocation evidence; do not silently relabel a deterministic program as an LLM.

### Sponsor relevance

Uniswap's official skill ecosystem includes DCA, copy-trading, rebalancing and
swap-integration workflows. Control Tower contributes shared financial
coordination and independent outcome evidence that a strategy host can consume
without replacing its strategy framework. The adoption boundary is a
versioned local interface, not a partner API account or founder approval.

Clock, Echo and Tide are Aftercheck reference strategies. Their relationship to
the official workflows is documented in the [source register](SOURCES.md).
The already retained official `swap-integration` skill is development guidance.
Do not claim that official DCA, copy-trade or index bots were run unless the
release evidence demonstrates it. Do not claim Uniswap or Base endorsement.

### What F5 adds and what it reuses

| Layer | Contribution and evidence boundary |
| --- | --- |
| F5 | Installable `.agents/skills/control-tower` package, `bin/control-tower-agent.mjs` adapter, `scripts/agent-skill/consumer.mjs` independent consumer, developer guidance and verified activity visibility. Completion is governed by the release record above. |
| F1 | Existing frozen intent/policy, supported exact preparation, financial assessment, execution binding and portable operation evidence. |
| F2 | Existing conformance checks and supported-profile boundaries. |
| F3 | Existing atomic advisory Capital Coordinator, one authoritative lane and qualified snapshot settlement. |
| F4 | Existing operator application and reference clients, with additive visibility for actual F5 activity. |

F5 must not be described as a new wallet, policy engine, transaction decoder,
execution platform or spending enforcement system. It does not need a publicly
accessible coordinator. Each accepted operation still requires the existing
separate authority and evidence transitions.

## Submission references

- [Repository](https://github.com/denchik37/aftercheck).
- [Skill package](../../.agents/skills/control-tower/SKILL.md).
- [Agent tool adapter](../../bin/control-tower-agent.mjs).
- [Independent consumer](../../scripts/agent-skill/consumer.mjs).
- [Control Tower operator runbook](../control-tower/README.md).
- [Existing operator click-through](../control-tower/DEMO.md).
- [Existing financial evidence index](../control-tower/EVIDENCE.md).
- [Official-source/provenance register](SOURCES.md).
- [Uniswap developer feedback](../../FEEDBACK.md).
- [Developer quickstart](README.md), [acceptance](ACCEPTANCE.md), [release and evidence](RELEASE.md).

Use immutable commit links for final submission references. Preserve the actual
history distinguishing pre-existing Aftercheck work from new event work;
neither this feature name nor its later documentation changes earlier provenance.

## Recording plan: one 3:30 product demonstration

This is an editorial plan, not an assertion that a video has been recorded.
The independent-consumer insert is brief; the treasury problem remains the
center of the demonstration.

| Time | Actual screen or command | Suggested narration |
| --- | --- | --- |
| 0:00–0:25 | Overview: active mandate, treasury and obligations. | “Tomorrow is payday. This local demonstration has one million TEST-IN units, with four hundred thousand reserved for obligations. The strategies share six hundred thousand.” |
| 0:25–0:45 | Agents view, then the separate consumer terminal showing a real capability/mandate read and proposal invocation. | “Clock, Echo and Tide are separate strategies. This consumer uses Control Tower's public agent interface. It receives the same mandate and capacity as the existing clients.” |
| 0:45–1:25 | Clock operation: genuine quote, frozen owner minimum, effective encoded floor and structured denial. Show the real consumer response and fresh preparation or wait. | “The quote looks acceptable, but this transaction permits less than the owner requires. The financial check refuses it. The consumer responds to the actual reason without lowering the owner's minimum.” |
| 1:25–2:10 | Capital/activity view and retained simultaneous-request result. Show requests and decisions in their real committed order. | “These distinct proposals total nine hundred and fifty thousand against six hundred thousand available. Individually acceptable requests compete for one authoritative lane. A different interface does not create another balance.” |
| 2:10–3:05 | Accepted operation, durable handoff, separate executor terminal, observed outcome, qualified settlement; then operation and coordinator replay outputs. | “An external local executor submits the exact handed-off action. Receipt success alone does not free the commitment. Control Tower checks the supported outcome and later settles against a qualified snapshot. The evidence can be recomputed without networking.” |
| 3:05–3:30 | Return to Overview/Evidence; briefly show repository skill entry. | “Developers can bring a cooperating strategy and adopt this financial interface. The demo uses local test assets and advisory coordination. Many agents. One treasury. One mandate.” |

The display-unit arithmetic is `400,000 + 350,000 + 200,000 = 950,000`
distinct demand and `1,000,000 - 400,000 = 600,000` capacity. Show actual raw
amounts from the release evidence when inspecting a financial finding. Retries
are not additional demand. These are qualified local test assets, not USDC,
real payroll obligations or measured funds saved.

Do not script a particular concurrent winner. If Clock/Echo/Tide are admitted in
a different order, narrate the real result. If the demonstrated denial is only a
prospective encoded-protection gap, do not call it a realized loss.

### Rehearsal and exact-command handoff

After the [tested prerequisites](README.md#install-and-run-the-complete-local-demonstration), run `npm run demo:agent-skill -- --output output/f5-rehearsal-01` with a fresh directory. Its safe evidence files and exact replay paths are listed in the quickstart. The harness closes its chain when finished; use the following separate live session for recording.
For a live operator recording, the established application sequence is:

1. Start a fresh disposable treasury with `npm run tower:setup -- --session output/f5-recording-01`.
2. Start the operator application with `npm run tower -- --session output/f5-recording-01 --port 4173` and authenticate privately at its printed loopback address.
3. Activate the approved mandate through the established operator workflow, then register the frozen operations in Agents.
4. Bind and run Clock using the exact terminal commands below. This consumer uses the same session, actor, owner policy and capital lane.
5. Inspect Clock's earlier denied preparation and fresh accepted preparation in Operations. Run Echo and Tide using their existing Agents controls. Inspect actual capacity denials/holds and the three distinct proposals; retries never add demand.
6. Commit handoff for the actual accepted operation. Invoke the separate local executor using its qualified agent identifier, following [the operator click-through](../control-tower/DEMO.md). Do not invoke a denied action.
7. Observe execution, then reconcile the qualified snapshot. Download both operation and coordinator evidence.
8. Replay the actual downloaded files in separate guarded processes with `npm run tower:replay -- operation /absolute/path/to/outcome-package.json` and `npm run tower:replay -- capital /absolute/path/to/capital-package.json`.

In the recording terminal, keep all private startup lines outside the capture:

```bash
npm run tower:bind-agent -- --session output/f5-recording-01 --agent clock --demo-protection-gap
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/agent-skill/consumer.mjs \
  --config output/f5-recording-01/agent-clock/binding.json \
  --mode workflow --prefix recording-clock > output/f5-recording-clock.json
node --input-type=module -e 'import {readFileSync} from "node:fs"; const r=JSON.parse(readFileSync("output/f5-recording-clock.json","utf8")); console.log(JSON.stringify({runtime:r.runtime,actions:r.actions,decision:r.reservation?.data?.result?.decision,reason:r.reservation?.data?.result?.reasonCode,ownerMinimumChanged:r.ownerMinimumChanged,executionAuthorized:r.executionAuthorized},null,2));'
```

This compact terminal view is a projection of the actual retained consumer response. It does not invent an agent conversation or replace the full transcript. Use the GUI's immutable preparation history to show the earlier gap after the consumer has refreshed.

The executor command remains `npm run tower:execute -- --session output/f5-recording-01 --agent <accepted-agent>`; replace the placeholder with the actual
qualified accepted strategy. Handoff and executor authority do not belong to
the agent-skill consumer. A lost or uncertain executor response requires
inspection, not another submission.

### Short recording checklist

- Retain the source SHA, real command transcript, commit order and evidence
  digests used for the take. Record readable raw values and reason codes.
- Keep startup access codes, actor credentials and private session contents
  outside the screen capture. Show only reviewed structured adapter outputs.
- Record normal-speed software behavior with a human voice. Use at least 720p
  and check the final rendered file stays within the official 2–4 minute window.
- Label local execution, demonstration triggers, retained captures and any
  separate historical API evidence at the point they appear.
- If a named LLM runtime is unavailable, show the actually qualified standalone
  deterministic consumer. A retained successful capture is acceptable only when
  visibly labeled as retained; do not replace failed live behavior with invented
  terminal output.
- If the public static site is shown, identify it as retained evidence. Opening
  it does not start agents or connect to a live shared treasury.

## Event requirements and owner handoff

The [official details](https://ethglobal.com/events/agenticmarkets/info/details)
require AI attribution and meaningful team contributions. For spec-driven work,
they require all specifications, prompts and planning artifacts in the submission
repository. Continuity requires clear new-versus-existing provenance. Eligibility
remains unconfirmed; the owner must resolve required disclosures truthfully
before submission. This document does not establish organizer acceptance.
The official deadline is **6 December 2026, 19:00
Europe/Bucharest (17:00 UTC)**; check any account-specific dashboard notice.

The [Uniswap prize page](https://ethglobal.com/events/agenticmarkets/prizes)
requires the developer feedback form with a public `FEEDBACK.md` link:

<https://github.com/denchik37/aftercheck/blob/main/FEEDBACK.md>

Owner actions are to resolve track/disclosure requirements, verify the final
source/evidence links, record human narration, submit the
[current feedback form](https://developers.uniswap.org/hackathon-feedback), and
complete the authorized competition submission. The November feedback
confirmation does not establish a new event submission. No new form, sponsor
selection or competition entry has been submitted by this F5 preparation.

## Scope to preserve in final copy

Only qualified local profiles and assets may be claimed. Reservations are
cooperative and advisory, without custody or production enforcement. Supported
receipt findings and snapshot accounting have distinct evidence limits. A
qualified deterministic consumer proves interoperability, not reasoning quality
or a working third-party hosted bot. Further Circuit, Condor, AgentKit, OpenClaw,
Base or other integrations require their own actual execution evidence.

F5 can provide an adoption path independent of partner API approval within the
qualified local release scope. Additional framework branding is useful only if it
adds a new exercised user path or execution boundary; it is not a substitute for
the existing financial story and evidence.
