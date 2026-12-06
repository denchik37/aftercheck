# Control Tower acceptance contract

This matrix defines the executable local application gates. A test command or
an implemented control is not evidence that a particular revision passed. Use
the source revision, working-tree status, results and artifact hashes in the
accompanying readiness/evidence record for that claim. The combined baseline is
recorded separately in [PLAN.md](PLAN.md).

The additive [F6 workspace acceptance matrix](F6_WORKSPACE.md#acceptance) maps
UX-01–UX-12, AG-01–AG-03 and REL-01–REL-02 to these inherited gates. It does not
replace financial or transport acceptance. Its actual run records must identify
the tested commit, clean/dirty status, environment, expectations and evidence.

The supported exercise uses a disposable local EVM, qualified plain 18-decimal
test tokens and fictional operator obligations. No new public RPC request,
Trading API acquisition, hosted deployment or public-chain execution is needed
for these gates. The retained adverse operation belongs to a separate earlier
controlled experiment. It is not the accepted Clock operation of the new run.

## Independent financial expectations

`TEST-IN` and `TEST-OUT` are local asset labels, not dollar valuations. Every
displayed whole-unit quantity below is multiplied by exactly `10^18` for the
underlying integer assertion.

| Checkpoint | Observed input balance | Active reserve | Outstanding holds | Available capacity |
| --- | ---: | ---: | ---: | ---: |
| Initial accepted snapshot and reviewed activation | 1,000,000 | 400,000 | 0 | 600,000 |
| Denied Clock protection gap | 1,000,000 | 400,000 | 0 | 600,000 |
| Fresh protected Clock accepted | 1,000,000 | 400,000 | 400,000 | 200,000 |
| Echo requests 350,000 and waits | 1,000,000 | 400,000 | 400,000 | 200,000 |
| Tide requests 200,000 and is accepted | 1,000,000 | 400,000 | 600,000 | 0 |
| Clock handoff and supported terminal observation, before new snapshot | 1,000,000 | 400,000 | 600,000 | 0 |
| Fresh qualified snapshot closes Clock's settled hold | 600,000 | 400,000 | 200,000 | 0 |

The reserve is independently calculated from payroll 250,000, supplier
obligations 100,000 and operating buffer 50,000. Distinct proposal demand is
950,000; it is neither accepted exposure nor actual executed input. The final
snapshot already contains the 400,000 Clock debit. Closing that corresponding
hold prevents counting the same debit twice. Tide remains outstanding.

Clock's frozen owner output minimum is 396,000. The first genuine local quote
must meet that minimum while the complete supported prepared action establishes
an effective floor of only 388,000. The exact protection gap is 8,000 and actual
output is initially unavailable. A fresh preparation establishes protection of
396,000 under the same owner-policy digest. The quote is acquired again and the
old denied preparation remains in the immutable operation history.

For the retained adverse experiment, assertions require a favorable quote,
insufficient encoded protection, supported actual output below the owner floor,
matching binding, successful execution and a financial `VIOLATION`. The
separate retained positive control must reproduce `PASS`. Neither sample grants
current execution authority or changes the live coordinator.

## Acceptance matrix

| Gate | Concrete requirement | Executable evidence |
| --- | --- | --- |
| CT-01 — scenario and identity | Persistent local source, chain, asset and precision labels; initial observation distinguished from an accepted snapshot; rejected cross-environment display replacement | Actual browser startup and identity assertions; hostile higher-revision identity response; reviewed desktop/mobile screenshots |
| CT-02 — exact owner inputs | Genuine obligation editing, exact reserve derivation, review before activation; invalid precision, negative/overflow and mixed identity rejected; original immutable policy unchanged by edits | `test/control-tower-authoring.test.mjs`; real form submissions and direct schema-adversarial requests in the browser harness |
| CT-03 — authority and lifecycle | Activation association survives a crash window; outstanding holds block a new policy; pause/resume preserves exposure; old evidence remains intact | Authoring recovery/idempotency tests; actual held-policy denial, pause, recovery and restart browser flow; F3 actor-authority regressions |
| CT-04 — independent clients | Clock, Echo and Tide execute their own trigger and strategy code in separate processes; result fields come from each actual invocation | `scripts/control-tower/runtime.test.mjs`; browser assertions compare three actual process identifiers and inspect structured responses |
| CT-05 — financial interpretation | Four values and two distinct deltas come from F1; missing actual output remains unavailable; matching successful execution is separate from the policy verdict | Browser raw-value assertions and retained adverse/positive package replay; existing protection-gap and profile/decoder EVM gates |
| CT-06 — consumed feedback | Clock consumes denial and obtains a fresh protected preparation without weakening the owner floor; Echo explicitly waits after the real capital refusal | Actual child results and immutable preparation history in the runtime and browser gates |
| CT-07 — shared capital | Exact million-unit flow, safe independent contention, durable holds, no browser-calculated admission | Browser expectations above; existing capital process, SQLite, simultaneous contention and replay regressions |
| CT-08 — settlement | Durable acknowledged handoff precedes the separately invoked local executor; observation preserves exposure until a qualified fresh snapshot closes the corresponding terminal hold | Actual runtime/browser flow, including application restart after handoff and pre-execution observation; F3 terminal lineage and disputed/reorg regressions |
| CT-09 — portable evidence | Downloaded F1/F2/F3 bytes replay completely in new processes with no networking or live store access; imports create no hold and establish no current capacity | Eleven browser downloads: three current packages and eight retained cases; complete report/input/state comparisons and UI reimports |
| CT-10 — connected application | Five functional views, committed activity, drilldowns, latest-response correctness, stale-response refusal, narrow layouts and preserved original workspaces | Full browser gate at 1440, 390 and 320 CSS pixels; real lost response, duplicate click, delayed response, SQLite contention, restart and malformed imports; existing inspector/outcome browser suites |
| CT-11 — bounded delivery | Authenticated loopback transport, bounded input/concurrency, safe exports and errors, source-bound reproducibility, reviewed public artifacts and accurate provenance | Independent transport adversarial tests, exact-source Node/assets/browser/EVM gates and publication review |

F4 consumes the established F1/F2/F3 interfaces. It does not replace OB, CF, CR
or IN acceptance with a presentation badge. In particular, F1 continues to own
per-action interpretation and outcome evidence, F2 remains diagnostic, and F3
owns capacity and commitment transitions. Existing unresolved public or hosted
gates remain unresolved unless separately evidenced.

## Run the application gates

Use the repository's declared Node version and local EVM prerequisites. The
browser harness provisions a fresh disposable session and starts the app itself;
do not point it at private owner evidence or a live treasury.

```sh
npm run verify

node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --test test/control-tower-authoring.test.mjs test/control-tower-transport.test.mjs

npm run test:tower

python3 scripts/test-control-tower.py --out output/control-tower-browser
```

When a compatible existing Chromium executable is required, provide
`--chromium /absolute/path/to/chromium` or
`AFTERCHECK_CHROMIUM_EXECUTABLE`. Browser availability is an environment
precondition. A missing executable or failed installation is a failure/blocked
attempt, not a skipped gate counted as passing.

The browser gate creates private temporary session material and deletes it on
exit. Its output contains only the sanitized assertion summary, selected
screenshots, actual downloaded packages and complete replay results. Access
codes, session cookies, operator/agent credentials, executor configuration,
private database files and raw startup logs are not acceptance artifacts.

Each downloaded package is replayed with the separate CLI below. The Node
permission model limits filesystem access to source and the selected download
directory. The replay entry point also denies network transports, imports no
coordinator store and imports no executor.

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --permission --allow-fs-read="$PWD" \
  --allow-fs-read="$PWD/output/control-tower-browser/downloads" \
  scripts/control-tower/replay.mjs operation \
  output/control-tower-browser/downloads/operation-package.json
```

Use `capital` or `conformance` with the corresponding package. F1 replay compares
the complete original record, preflight and outcome, not only the verdict. F3
replay recomputes every committed event and final state, and the harness checks
the canonical final-state digest. F2 replay reproduces the complete package.
Browser reimports are compared with the full independently emitted process
results, while the live lane revision must remain unchanged.

## Adversarial application and transport coverage

The transport suite uses an inert adapter and real loopback HTTP. This keeps
authentication/protocol failures independent of financial decisions. It checks:

- Required cookie authentication, exact host and origin, CSRF, HttpOnly and
  SameSite cookie properties, no CORS and no-store API responses.
- Host aliases, forwarding headers, hostile or null origins and missing write
  origins rejected before application authority is reached.
- Strict JSON, duplicate keys, invalid UTF-8, command/import size limits,
  unsupported methods and bounded in-flight requests.
- Static routes and exports cannot name arbitrary files, stores, shell commands,
  executor commands or upstream URLs. Errors do not expose stack traces,
  secrets or private paths.
- Named package exports/replays remain separate from command authority; unknown
  kinds, extra/repeated parameters and malformed imports are rejected.

The actual browser flow additionally checks invalid amount editing and mixed
denomination, held-policy activation refusal, stale command revisions, repeated
clicks, real response loss after commit, exact-key historical retry, application
restart, actual SQLite writer contention and early minimal `WAITING` responses.
A delayed older state request is released after a later command's authoritative
refresh and must not restore the older visible state.

Synthetic transport payloads are used specifically to test display refusal for
changed environment identities, lower lane/quote revisions, stale snapshots,
store-unavailable responses and frozen/deficit rendering. These tests are labeled
as display fault injection. They do not prove a new genuine deficit, chain
reorganization or storage outage. Actual F3 domain/process tests provide the
independent frozen, deficit, dispute and authority evidence. The UI offers no
force release or forced unfreeze.

Import checks include duplicate-key JSON, an oversized file and a forged F1
financial report whose report hash, manifest and outer digest have all been
recomputed. The forged report must still fail because financial findings are
recomputed from retained inputs. Rejected imports do not alter live capacity.

## Preservation gates

The combined original features retain their own gates. The exact final-source
run must preserve the applicable commands in CI and the source-bound readiness
record, including:

```sh
npm run demo
node scripts/check-public-example-inspection.mjs output/demo/pass
npm run demo:outcomes
npm run demo:conformance
npm run cre:demo

python3 scripts/test-browser-core.py --out output/browser-core
python3 scripts/test-browser-workspace.py --local --out output/browser-workspace
python3 scripts/test-outcome-workspace.py --local --out output/outcome-browser \
  --live-package docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json
python3 scripts/test-inspector.py --out output/browser-inspector \
  --evidence examples/sepolia/evidence.json --policy examples/sepolia/policy-pass.json
python3 scripts/test-conformance-workspace.py --out output/conformance-browser
python3 scripts/test-hosted-inspector.py --local --out output/hosted-local
```

The separate local EVM job also retains reviewed source/runtime comparisons,
clock and gas regressions, actual controlled outcome operations, the favorable
quote/adverse-output and positive-control experiments, metadata execution, the
million-unit capital workflow and independent contention/restart/replay.
Optional integration checks remain explicit skips when their prerequisites are
absent. Local HTTP acceptance does not imply a deployed hosted product.

## Evidence review and truthful limits

Before publishing, review actual diffs and generated artifacts for credentials,
private paths/source material, unwanted networking, incorrect source labels and
unsupported claims. Record the exact tested source and whether the tree was
dirty. Preserve failed attempts and distinguish an environment failure, test
harness defect, product defect and an unclassified failure; a later pass is not
itself a diagnosis of an earlier failure.

This gate establishes a reproducible local demonstration in the declared
supported profile. It does not establish an audit, custody, spending enforcement,
global account exclusivity, production safety, public-chain prospective owner
consent, sponsor approval or event eligibility. Local access credentials identify
an application operator; they do not prove wallet ownership.
