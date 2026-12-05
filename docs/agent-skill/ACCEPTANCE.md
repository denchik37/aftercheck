# F5 acceptance matrix

The supported qualification is **local, cooperative, execution-neutral and deterministic**. The authoritative release record will identify the exact tested source/tree, commands, results, evidence digests and CI. A development test on a dirty tree is retained as development evidence, not silently attributed to a later commit.

This matrix adds transport/adoption requirements. It reuses the established [OB gates](../agentic/ACCEPTANCE_PROTECTION_GAP_2026-12-04.md), [CF gates](../conformance/ACCEPTANCE.md), [CR gates](../capital/ACCEPTANCE_2026-12-04.md) and [CT gates](../control-tower/ACCEPTANCE.md). The existing G0–G6/integration release and public-execution gates are not reset or declared satisfied by F5. In particular, this local adapter does not close the prospective public-chain lifecycle or extend a supported profile.

| ID | Requirement and concrete verification | Existing financial boundary |
| --- | --- | --- |
| AS-01 | Agent Skills name/description, relative references, self-contained installation, overwrite/link refusal; skill-creator validation and `agent-skill-install.test.mjs` | Packaging only; no runtime endorsement |
| AS-02 | Clean instruction installation plus actual separately invoked JSON CLI; `agent-tool-contract.test.mjs`, actual adapter suite and consumer | CT-04/11 |
| AS-03 | Authenticated capability/mandate/capacity reads; exact owner policy and shared-lane freshness/status; incomplete initial record remains unavailable | OB-01, CR-02/03/06/17 |
| AS-04 | Genuine local Quoter acquisition, independently computed output and exact prepared action, F1 evaluation and actual F3 update | OB-03/04, CF-12 |
| AS-05 | Independent consumer reads real `F1_PROTECTION_GAP`, exact 396k/388k/8k quantities and genuine favorable quote; no hold | OB-04/10, CT-05/06 |
| AS-06 | Fresh OWNER_FLOOR quote/action preserves frozen policy digest and owner minimum; adverse/unknown responses wait | OB-01, CR-05 |
| AS-07 | New consumer and existing independently running Echo/Tide clients use the same lane/store; distinct 950k demand against 600k capacity | CR-01/02/07, CT-07 |
| AS-08 | Three independent processes reach an IPC barrier and release actual reservation requests together; actual committed order, stale responses, capacity invariant and reopen are retained | CR-01/15/16 |
| AS-09 | Forged principal metadata, wrong actor operation and OPERATOR token are rejected; arbitrary policy inputs rejected before mutation | OB-11, CR-17 |
| AS-10 | Stale lane/head, real expired snapshot and paused lane cannot reserve; existing F1/CR tests cover stale quotes/state/assessments and commit-window crossing | OB-04, CF-09, CR-05/06 |
| AS-11 | Completed duplicates are historical; changed requests conflict; actual failed acquisition leaves STARTED across a new process; independent restart cannot duplicate a hold | CR-04/09/16 |
| AS-12 | Strict tool input cannot import arbitrary calldata/routes/verdicts; missing evidence remains UNKNOWN; inherited decoder/evidence adverse cases stay unchanged | OB-03/04/12, CF-04/05/08/12 |
| AS-13 | Separate executor follows durable handoff; actual matching transaction/receipt yields scoped result; observation retains hold until qualified snapshot reconciliation | OB-05/06/07, CR-09/10/11/12, CT-08 |
| AS-14 | Retrieved denied/final F1 and separately exported F3 packages recompute in independent guarded processes and a separately verified Linux seccomp network prohibition; no live store or current acquisition | OB-09, CF-10, CR-18, CT-09 |
| AS-15 | Seven tools contain no signing, approvals, custody, handoff, broadcast, recovery or arbitrary command passthrough | OB-11, CT-11 |
| AS-16 | Bounded strict JSON/UTF-8, unknown fields, malicious imported instructions, unsafe private paths, sanitized errors and credential/output isolation | CR-17, CT-11 |
| AS-17 | Actual browser sees denial before hold, current commitment, observed CLI identity, exact call/process/time/revision mapping and separate tool/capital activity; desktop/mobile checks | CT-05/06/10 |
| AS-18 | `npm run verify`, actual `test:tower`, historical browser workspaces, public build/browser, and integrated CI retain existing functionality | OB-12, CF-12, CR suite, CT suite |
| AS-19 | Fully executed standalone deterministic consumer fallback. Codex startup failure retained; no external LLM runtime execution claim | CT-04 plus explicit provenance |
| AS-20 | Reviewed source, dated sources, evidence manifest, actual commands, developer feedback, submission scope and storyboard agree; publication review excludes private session files | Existing confidentiality/provenance release gates |

## Actual suites

- `test/agent-tool-contract.test.mjs`: strict public schema, identity/financial override rejection, canonical bounds and safe errors.
- `test/agent-skill-install.test.mjs`: real clean installation and byte identity, frontmatter/references, refusal to overwrite or follow a target link.
- `scripts/agent-skill/adapter.test.mjs`: genuine disposable environment, 41 distinct CLI invocations, expected rejection and success exits, real gap and reservation/adverse lifecycle cases.
- `scripts/agent-skill/demo.test.mjs`: hostile-output interpretation, prefix bounds, full actual independent workflow, separate barrier contention and offline replay.
- `scripts/agent-skill/browser.py`: genuine operator setup/activation, reference-client to agent-tool transition, denied and accepted UI states, actual events and narrow layouts.

The consumer never imports an internal financial engine or mutates a database. The harness performs owner setup/lifecycle through existing operator APIs; the separately invoked existing executor alone signs/broadcasts on the disposable local chain. Its output labels those roles and environments explicitly.

## Release record

See `RELEASE.md` for exact qualified source, verified result counts and CI, and `evidence/` for the reviewed packages/manifest. Release records are added after a clean committed-source run; missing records are not a passed gate. External submission, feedback form, production protection, sponsor approval, marketplace publication, Base and public-chain execution remain outside these acceptance claims.
