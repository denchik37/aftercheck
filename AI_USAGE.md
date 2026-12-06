# AI assistance and development attribution

Aftercheck uses ChatGPT for engineering assistance. This disclosure records the dated sessions below; it is not an independent human audit or a complete development-input archive.

## 5 November 2026 — implementation assistance

AI assistance covers implementation, test generation, debugging, code review, public documentation research and documentation drafting. That session's affected areas include:

- JSON parsing, RPC transport, evidence collection and integrity: `src/json.ts`, `src/rpc.ts`, `src/evidence.ts`, `src/collect.ts`.
- Uniswap calldata/event decoding and retrospective policy replay: `src/uniswap.ts`, `src/verify.ts`, plus changes to `src/policy.ts` and `src/report.ts`.
- Local file handling and CLI integration: `src/io.ts`, `src/output.ts`, `bin/aftercheck.mjs`.
- The local viewer `web/inspector.html`, regression tests under `test/`, `scripts/test-inspector.py`, `scripts/capture-example.mjs`, `scripts/demo.mjs`, `scripts/offline-guard.mjs`, and workflows under `.github/workflows/`.
- README, protocol documentation, developer feedback and submission preparation.

The starting repository already declared AI-assisted code and test generation. Actual changes and their dates are recorded in Git history. Model-generated review and passing automated tests do not establish independent human review, complete token behavior validation, or production readiness.

## 6 November 2026 — CRE scope decision and evidence reconciliation

ChatGPT assisted with research into the public event deadline and sponsor requirements,
inspection of repository and GitHub Actions evidence, and documentation drafting
and review. This update affects `README.md`, `docs/CRE_DECISION.md`,
`docs/READINESS.md`, `docs/SUBMISSION.md`, and this disclosure.

The update records the decision to omit optional CRE work after the deadline-derived
gate. It adds no CRE workflow, dependency or simulator result, and does not establish
independent human review, accepted participation or sponsor qualification.

## 6–7 November 2026 — optional CRE implementation and submission evidence

Subsequent ChatGPT-assisted development (after the earlier 6 November decision
snapshot) created and refined the optional Chainlink CRE HTTP-plus-EVM workflow,
manifest generator, shared comparison and strict parsers, source-integrity and
bounded CLI simulation runner, consumer report appendix, tests, GitHub Actions,
Windows tools and documentation. Materially affected paths include
`integrations/cre/`, `src/corroboration.ts`,
`scripts/cre-*.mjs`, `scripts/cre-windows-*.ps1`,
`test/cre-*.test.mjs`, `test/browser-export.test.mjs`,
`.github/workflows/cre.yml`, `.github/workflows/cre-evidence.yml`,
`.github/workflows/windows-cre-runner.yml`, the official CRE evidence
and sponsor documents. Exact file-level attribution is inspectable in Git
commits and pull requests, including PRs #33, #36–#40 and the later source-bound
submission-evidence PR. This supplement does **not** backdate any implementation.

The owner executed first-time Chainlink account login/MFA setup and manually
ran the authenticated CRE CLI on Windows. Their supplied operator logs, results
and exports were reviewed for integrity and sensitive data; the actual
`CRE_CLI_SIMULATION` reference, intentional mismatch and unavailable cases
are tied to source `1ad2dd1ba629bd0751748a7451619cfe8c5d488d` and published
under [the official evidence record](docs/evidence/cre/official-2026-11-07/README.md).
Automated checking, assistant review, and a locally authenticated simulator
do not establish an independent human code audit or a Chainlink DON
attestation. The owner remains responsible for final video, human
contribution, permission to use dated pre-event planning inputs, and accurate
ETHGlobal disclosure.

The 6 November section above describes an earlier, incomplete scope checkpoint.
Its past-tense omission decision was explicitly overridden; the later
implementation and verification are recorded here and in actual Git history.

## 7 November 2026 — final submission copy and editing direction

ChatGPT reviewed current public ETHGlobal submission/partner requirements and the already verified Aftercheck repository, then assisted in drafting `docs/ETHGLOBAL_SUBMISSION_HANDOFF.md` and updating the README, submission, CRE, and readiness references. The planned 2:58 master is editorial guidance using user-prepared real footage and human narration; **no new video was rendered, uploaded or submitted** in this documentation update. This does not establish independent human audit or resolve the Classic prior-design eligibility question.

## 3 December 2026 — earlier controlled Outcome Contracts checkpoint

This independently dated product upgrade was implemented with AI engineering
assistance for source research, TypeScript contracts/evaluation, CLI and browser
integration, an isolated local EVM harness, adversarial tests, documentation and
review. Parallel assistance separated router/reconciliation review, controlled
execution, and API/browser work. This is a development record, not an independent
security audit or a claim that the owner personally reviewed every line.

New financial expectations were checked against raw local executions, QuoterV2,
an independent integer AMM calculation and actual token-balance deltas. Browser
exports were replayed by a separate Node process. Observed failures and fixes,
source identities and remaining qualification gaps are recorded in
[Outcome Contracts acceptance](docs/agentic/ACCEPTANCE.md) and
[readiness](docs/agentic/READINESS.md).

The implementation used original Aftercheck code and attributed public libraries
and contract sources. At this earlier checkpoint, no live Trading API request,
public-chain transaction or new deployment was performed. Controlled local
transactions used disposable test assets under the owner's explicit authorization.
This update does not relabel
any earlier work as new event-submission development.

## 3 December 2026 — subsequent live qualification and shared-contract work

ChatGPT assisted with the later bounded live Trading API/public RPC qualification,
source/runtime review, implementation, executable checks and documentation.
Parallel AI work covered reviewed router semantics and public source reproduction,
proxy-token boundary evidence, additive operation lineage and operator interfaces,
browser usability and integration QA. These were cooperating AI reviews, not
independent human audits. The existing deterministic reference agent remains an
example consumer of the verifier; development assistance does not turn it into an
independently operated production agent.

Materially affected areas include:

- Public-profile version selection, complete calldata interpretation, quote/value
  normalization, current preflight observations and transaction-boundary
  reconciliation in `src/outcome-*.ts`.
- The bounded acquisition workflow, durable request accounting, retained evidence
  review and source/runtime comparison tools under `.github/workflows/` and
  `scripts/`, including attributed public compiler inputs and source artifacts.
- Environment-scoped references, complete prepared debit bounds, local journal
  persistence, uncertainty/invalidation, settlement-facing facts and their CLI.
- The no-network prospective testnet generator, CLI refresh guards, static browser
  workspace and exact raw-unit display with scoped public precision.
- Focused adversarial, integration, replay, local execution and browser checks;
  the dated technical documentation and developer-feedback supplement.

### Actual acquisition and source metadata

The existing repository secret was mapped only into the authorized bounded
acquisition step. Its value is not part of the retained request bodies, logs,
source, packages or browser configuration. Publication review and independent
offline replay run without that secret. A successful provider request establishes
an observation, not provider authentication, consent or successful execution.

| Retained phase | Acquisition source revision | Workflow evidence |
|---|---|---|
| 01 | `c6dd1f64a9a1d94911638909d25663acea4e198a` | [Run 47198552715](https://github.com/denchik37/aftercheck/actions/runs/47198552715) |
| 02 | `4e14a875f106f27a3fa5667684e4eab9725afeed` | [Run 47200732177](https://github.com/denchik37/aftercheck/actions/runs/47200732177) |
| 03 | `fab9755140b3eba3a2681aeda60df4d269537b23` | [Run 47201462182](https://github.com/denchik37/aftercheck/actions/runs/47201462182) |
| 04 | `6c9246c1e20b3dc45c61b72f04702fbcef003c50` | [Run 47206741362](https://github.com/denchik37/aftercheck/actions/runs/47206741362) |

Phase 04's acquisition tree is `e78c30de4b18515702417fede7b82429f4298708`.
Its actual three HTTP-200 API responses and twenty-five successful public RPC
reads bring confirmed cumulative consumption to 11 API / 75 public RPC requests.
The complete 602-byte public action, runtime/implementation/library observations
and captured 6/18 token precision passed their relevant checks. The overall
preflight remained DENY: encoded deadline `1796335032` exceeded the frozen expiry
`1796335031` despite a requested deadline of `1796335026`. The previous headroom
change did not resolve that behavior. Unsigned construction, zero allowances and
UNKNOWN required approval provenance were retained, without claiming readiness or
changing the owner-policy fields. See the
[actual phase 04 summary](docs/agentic/evidence/live-2026-12-03/phase-04/summary.json).

The [evidence index](docs/agentic/evidence/live-2026-12-03/archive-index.json),
per-phase source/tree summaries, request ledgers and publication manifests retain
the acquisition and file-integrity metadata. They keep the original artifact
bytes, including unfavorable findings. The phase 02 native-value parser defect
and phase 03 unsupported trailer were discovered from genuine responses rather
than invented fixtures. The initial failed Permit2 runtime comparison is also
retained alongside the corrected source reproduction.

Historical replay limitations are explicit: the original phase 02
malformed-quote report requires its original source after the value-parser fix;
current replay rejects a supplied report that differs from recomputation. The
new registry capability does not silently qualify old v1/null-state public records.
See [LIVE_QUALIFICATION.md](docs/agentic/LIVE_QUALIFICATION.md) for the actual
compatibility boundaries, request counts and source-qualified results.

Public source reuse retains its licenses, notices, compiler settings, immutable
checks and documented metadata limitations. The
[public source register](docs/agentic/PUBLIC_PROFILE_SOURCES.md),
[token-boundary model](docs/agentic/PUBLIC_TOKEN_BOUNDARY.md) and
[third-party notices](scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md) describe that
reuse. AI-generated code and passing checks are not substituted for authentic
public source or actual captured runtime bytes.

### Boundaries at this continuation checkpoint

Phase 04's acquisition and artifact review completed. Final functional source
`4f599c40955634999b84d8f7b6e813e9a443b607`, tree `002c1c7fbe811949e298b8e7201bcc01d942ed57`,
passed independent clean local verification and [complete CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405): 602 tests,
actual controlled execution/clock regression, 59 browser checks and eight complete
download/CLI replays. Four fresh controlled packages also replayed independently.
Evidence/documentation publication is recorded by the current PR head. The successful
qualification workflow is not a substitute for the complete CI, local-EVM or
browser gates. Final source SHA, CI/browser results and any hosted release must
be recorded from their actual outputs in [readiness](docs/agentic/READINESS.md)
and [acceptance](docs/agentic/ACCEPTANCE.md).

The published correction implements `aftercheck.live-owner-plan.v1`
selection in `scripts/qualification-operation.mjs`, reusing the strict testnet
generator and normal simulated acquisition. Three focused offline checks use
explicitly synthetic owner-input shapes; no real owner plan has run and this
addition is published at the final functional source above. The original generated operation
is saved before acquisition. The existing secret, one-shot branch, budget ledger
and publication gates are reused. The owner must explicitly accept account,
policy and capture disclosure before a completed plan enters this public
repository; neither the plan nor its timestamps authenticate consent.

A separate [phase 03 CI run, 47201462006](https://github.com/denchik37/aftercheck/actions/runs/47201462006),
at source `fab9755140b3eba3a2681aeda60df4d269537b23`, failed its local-EVM coverage
expectation in job `144594382911`: expected COMPLETE, observed CONFLICTED. The
retained failure artifact `15771363181` has SHA-256
`9d23537446829d2ba29d449bd68e3a442792aca922f0dd4c92f87b469ced6c1f`.
AI-assisted investigation identified an actual chronology conflict: the harness
recorded host time `1796331552`, while the included Anvil block timestamp was
`1796331551`. The verifier correctly refused to call an action recorded after
inclusion prospective. A harness-only timing correction and actual deterministic Anvil reproduction
passed at the final functional source. Evaluator chronology was not relaxed.
The separate browser-harness assertion repair also passed; its original failure
is preserved. A supplementary screenshot script initially expected the wrong
label (`NOT OBSERVED` instead of actual report enum `UNKNOWN`); that capture-only
assertion was corrected without modifying application or evidence.

The live phases used a public reference address only for read-only feasibility.
No owner-controlled wallet, owner-approved financial minimum or externally signed
prospective swap was fabricated. No public approval, spending signature or
transaction was submitted. Controlled EVM execution continued to use disposable
local assets under its separate authorization. The owner remains responsible for
the real test-account selection and policy, applicable external execution/release
authorization and any human contribution or event disclosure. This later product
work does not amend earlier submission history or establish sponsor eligibility.

## F1 financial-feedback continuation — 4 December 2026

AI-assisted work extended the existing F1 implementation from actual PR #47 head
`11b1ff91`; it did not restart or relabel prior work. The additive functional source
is `605f66881a5943be3421cd05993d93fed57492e8`, tree
`3689d4488bbc1c982b169e5bdf13bd4514b838b1`.
Separate agent tasks covered controlled execution, source semantics and structured
interfaces, with root integration, code review, local verification and publication
review. These are engineering checks, not an independent security audit.

The stronger example was actually executed with local test assets. Its owner
minimum was persisted before a genuine local Quoter call; another actual swap
moved the pool; an explicit isolated harness override submitted the denied action
unchanged. The successful receipt's output met its encoded floor and violated the
original owner floor. A positive control remains separate. No public API quote or
public transaction is manufactured from that local evidence. Independent integer
expectations, captured observations and separate-process replay support the findings.

Clean-source local verification passed 643 Node tests, 103 Outcome browser checks
with 14 package and 14 feedback comparisons, 46 historical browser checks with
18 downloads, original demos and actual local-EVM execution gates. Original development failures
and dirty-source captures are retained with their true identities. The public
phase 01–04 artifacts and deadline failure remain unchanged. Complete functional
CI passed after a browser-only retry; its original cancellation after a slow
dependency download remains retained. The delivery workflow raises only that
job's time limit from 12 to 20 minutes and preserves all acceptance checks. Current
source-bound results and outstanding boundaries are in
[READINESS.md](docs/agentic/READINESS.md).

Owner-associated prospective inputs and private observations are excluded from
public artifacts. Public Actions owner plans now require explicit disclosure
approval; a private choice does not silently become public. No new key, public
approval/swap, merge, deployment, sponsor submission or eligibility claim is made.
Control Tower is the approved subsequent product direction; F3/F4 remain unbuilt.

## F2 Integration Conformance — 4 December 2026

ChatGPT assisted with this additive continuation from the verified F1 candidate
`d59a3534a26c7711f9750ccdf9f4084af2316f10`: official source/documentation review,
conformance contracts and comparison, bounded acquisition and file handling,
operator CLI and isolated presentation, adversarial tests, browser acceptance,
documentation, CI inspection and publication review. Separate agent tasks reviewed
external semantics, acquisition/resource boundaries and retained-evidence replay.
Those are AI-assisted engineering reviews, not independent human security audits.

The F1 registry, financial decoder, canonical identities, lifecycle and browser
assets remain unchanged. New tests include independently specified hashes, exact
raw input expectations, hostile transport/file behavior and original-report parity.
Existing actual controlled-EVM checks remain required in exact-source CI. Actual
source pins, failures, executed checks and remaining gates are recorded in
[F2 readiness](docs/conformance/READINESS.md) and [PR #49](https://github.com/denchik37/aftercheck/pull/49).

The work uses authorized Aftercheck source and attributed public references, with
no new core dependencies or copied contract sources. Authenticated Git Data
publication recreates account-attributed commit metadata; it does not imply the
owner manually authored every line. Matched local/public trees preserve actual
source provenance. Private acceptance records remain separate. No fresh F2 API/RPC
dispatch, public transaction, new deployment or event submission is claimed.

## F4 Control Tower — 4 December 2026

ChatGPT assisted with combining the current F1/F2/F3 source, local operator
application design, obligation and review records, authenticated transport,
reference-client integration, responsive UI, separate disposable execution,
adversarial tests, browser downloads/replay, and source-bound delivery review.
Parallel AI tasks worked on the runtime, interface and independent expectation
checks. These are engineering checks, not an external human security audit.

Implementation continues the authorized public Aftercheck history. The delivery
uses existing pinned dependencies and reviewed local protocol tooling. Private
project instructions and account-associated captures are not public application
inputs. Local sample obligations and policies are fictional demonstration choices;
actual quote/execution evidence keeps its own environment and chronology.

Git Data publication may assign account-attributed metadata to a tree tested at
a local commit with different metadata. Matched tree identities and separate
CI runs preserve that distinction; account attribution does not claim that the
owner manually authored the code. See [Control Tower checkpoints](docs/control-tower/PLAN.md)
and the later source-bound acceptance record for achieved versus outstanding work.

## Control Tower implementation and review

AI-assisted work extended the existing Aftercheck F1/F2/F3 code into the local
Control Tower application. Parallel implementation/review covered browser UX,
operator transport/authoring, independent strategy execution, pending lifecycle
recovery and executable acceptance. Human-facing records distinguish actual
local EVM/browser results from retained and synthetic examples. No account-
associated private probe capture or private project instruction document is
published. New UI assets use CSS and system fonts; no external visual asset or
new root runtime dependency was introduced. This is an extension of existing
work with preserved history, not a claim of independent unaided authorship.

## Integrated release consolidation — 4 December 2026

ChatGPT assisted with dependency-aware release review, promotion of the existing
F1/F3 pending corrections, history-preserving merges, CI acquisition safeguards,
source/license inspection, fresh-checkout QA and the integrated acceptance record.
Parallel AI tasks reviewed source, generated evidence and financial expectations;
these are AI-assisted engineering checks, not an external human security audit.
The independent acceptance checker reads fixed local-scenario calldata, raw
balances, transfer logs and committed commands without importing the product's
financial engine. It complements complete product replay and is not a new runtime
financial engine or consensus proof.

All original implementation history and dated evidence remain intact. Git Data
and merge API metadata are account-attributed; they do not imply unaided human
authorship. The release uses authorized public Aftercheck source and inspected
sanitized outputs. Private instructions, captures, credentials and session stores
are excluded. No new deployment, public acquisition/execution or event submission
is claimed. See the [integrated release record](docs/releases/INTEGRATED_RELEASE_2026-12-04.md).

## Public retained-evidence application and delivery — 5 December 2026

ChatGPT assisted with the public five-view presentation, browser-compatible
historical replay, immutable evidence curation, explicit static build allowlists,
CI-gated release and rollback implementation, and independent browser/financial
acceptance. Parallel AI tasks covered evidence/provenance, release safety and
independent testing. The owner supplied the product direction and canonical
scenario and authorized the deployment work. These are AI-assisted engineering
checks, not an external human security audit.

This work extends the recorded local F1–F4 application. Original retained
packages and screenshots preserve their bytes and source identities. The
browser adapter reuses the established financial engines; the presentation does
not implement a second financial evaluator. Existing source history and third-
party notices remain intact. Deployment, external acceptance and competition
submission are separate statuses recorded in their respective release documents.

## Separate public deployment and initial acceptance — 5 December 2026

ChatGPT assisted with creating the dedicated Control Tower static site within the
owner-approved hosting budget, preserving the original Aftercheck application,
diagnosing the provider's buildpack additions, exact-source build isolation,
initial acceptance automation, independent HTTPS byte checks, and publication
review. The original two failed provider builds and executor browser limitations
remain recorded alongside the successful deployment. This is AI-assisted
engineering and provider configuration, not an independent human security audit.

The first live source retains its original commit and evidence identities.
Acceptance references and automatic delivery are reported only after their actual
workflows complete. No wallet authority, public-chain execution, new credential,
external event submission, or revision of historical submission claims is part
of this deployment. See the [provider record](docs/releases/CONTROL_TOWER_PROVIDER_2026-12-05.md)
and [initial acceptance procedure](docs/releases/INITIAL_ACCEPTANCE.md).

## Disposable first-mint setup correction — 5 December 2026

ChatGPT assisted with preserving the failed PR #56 CI evidence, comparing the
liquidity setup paths, extending the existing actual timestamp/gas regression,
and applying the finite setup allowance to the remaining matching harnesses.
The original CI receipt has no retained execution trace; the local controlled
reproduction establishes the mechanism without claiming an original trace.
Financial checks, execution authority and failed-transaction handling remain
unchanged. This is AI-assisted implementation and peer review, not an external
human security audit.

## Open agent interoperability — 6 December 2026

ChatGPT assisted with source-level Hummingbot/Gateway/Condor feasibility review,
the optional local MCP adapter, thin Python and TypeScript clients, strict
transport boundaries, external strategy/routine adapters, concurrent capital
qualification, offline evidence replay, developer documentation and publication
review. Parallel AI tasks reviewed transport security, upstream strategy
provenance and the actual Condor routine component. The owner supplied the
product direction and authorized local implementation, isolated test execution
and reviewed repository delivery.

The upstream Hummingbot strategy is retained verbatim at its recorded revision
with its Apache-2.0 notice. The adapter substitutes its local connector/runtime
ports; it does not claim original authorship of the strategy or a full native
Hummingbot installation. Condor routine execution and journaling use pinned
upstream source under its MIT license. Actual execution remains in the existing
separate disposable executor. These are AI-assisted implementation and peer
checks, not an independent human audit. Source-bound results, development
failures, unsupported Gateway preparation and the blocked model-host startup
are recorded in [the integration documentation](docs/open-agents/README.md).

## Native Gateway integration and developer adoption — 6 December 2026

The subsequent F7.1 iteration used ChatGPT for implementation, public upstream
source review, actual local runtime qualification, debugging, developer UX,
adversarial testing and evidence/publication review. Parallel AI work covered
the pinned Gateway components and compiled Hummingbot runtime, actual Condor
routine continuation and model startup, and the Developers interface and
installed-client experience. The owner supplied the product mandate and
authorized disposable local execution, reviewed repository publication and a
conditional source merge. These are cooperating AI engineering reviews, not an
independent human audit.

Gateway's retained upstream files and the existing strategy preserve their
original notices. The optional native framework and cached execution have
explicit adapted ports and a recorded local Permit2 address patch; the
financial authority continues to use Aftercheck's existing contracts and
replay. Actual failures, dirty development runs, new clean-source results and
blocked model startup retain separate identities in the
[current acceptance record](docs/open-agents/ACCEPTANCE.md). Earlier F7 evidence
is preserved rather than relabeled as this new scope.

No new public-chain transaction, funded wallet, package-registry publication,
partner communication or event submission is part of this iteration. The
automatic delivery policy is held disabled so a verified source merge remains
separate from public deployment. GitHub API commit attribution does not imply
unaided human authorship.
