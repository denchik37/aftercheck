# F2 acceptance and integration mapping

**Historical pre-probe checkpoint.** The [subsequent acceptance amendment](ACCEPTANCE_AMENDMENT_2026-12-04.md)
supersedes the CF-02 acquisition blocker below in the genuine quote-only scope.
Its result remains `APPROVAL_REQUIRED` / `UNKNOWN` / `NOT_COMPARABLE` / `PARTIAL`;
it is not a current prepared-action/runtime compatibility or admission claim.

This matrix describes the implemented scope and its actual verification boundary.
The final exact-source runs and retained failures are recorded in
[READINESS.md](READINESS.md). Test names carry the stable acceptance IDs. Original
F1 fixtures and published captures are unchanged; deliberately modified vectors
are explicitly synthetic.

## Conformance cases

| ID | Implemented behavior and exercised evidence | Acceptance boundary |
| --- | --- | --- |
| CF-01 | Three release-derived baselines; independent digest expectations; distinct fee-100/500 pins; exact rejection of a rehashed imported registry change | Retained genuine public preparation and actual controlled packages; no imported self-qualification |
| CF-02 | Bounded probe orchestration, exact request template, grant/accounting, preparation and full export/replay | **BLOCKED for a newly executed genuine F2 probe.** Injected transports are synthetic. Retained genuine API evidence is independently useful but does not close this gate |
| CF-03 | Unexpected router/version diagnostics; shared F1 target/identity findings; prior runtime/version failure followed by recovery is OBSERVED_CHANGE | Synthetic mutations of existing public/controlled inputs; exact earlier report preserved |
| CF-04 | Unknown command and allow-revert flag rejected by the shared strict decoder; no partial favorable preflight | Adversarial vectors and actual unsupported presentation case |
| CF-05 | Missing/extra fields, shifted offsets, path/array errors, trailing data and conflicting quote-ID metadata retain shared F1 rejection | Full inherited router suite plus F2 semantic/report parity cases |
| CF-06 | Quoted output, gas estimate, request/quote IDs and deadlines are ordinary variation when admitted invariants agree; separately reviewed pool selection remains explicit | Independent synthetic variants of genuine retained input; original input bytes and denial unchanged |
| CF-07 | Auth, forbidden, rate limit, timeout, malformed response, provider failure, explicit no route and simulation/build ambiguity remain separate | Injected bounded API transport; no-route requires a matching allowlisted source code. Status-only 404/422 cannot invent a cause |
| CF-08 | Missing runtime is UNKNOWN; observed runtime/proxy drift is material; conflicting hash-bound requests cannot establish continuity; hex letter case is not address drift | Shared F1 public state assessment plus synthetic drift and case-normalization regressions |
| CF-09 | Stale/superseded records cannot authorize later actions; unrelated new attempts cannot refresh an old quote; later receipts cannot be attributed to preflight time | Explicit time contexts and unchanged historical F1 reports |
| CF-10 | Full source/baseline/report/manifest recomputation, independent SHA expectations, tamper rejection, strict JSON and byte-identical exports | Separate Node process with network entry points disabled; five actual browser downloads independently replayed |
| CF-11 | Fixed endpoints/version; exact grants and durable accounting; no retries; input/output bounds; credential/permit rejection; no wallet authority | Injected transport and file-race/timeout regressions, CLI process tests, static output and network checks |
| CF-12 | Same F1 `evaluateRecord`, `inspectQuote`, registry and `decodeOutcomeRouter`; same exact decoded effects and original financial report | Actual retained controlled action, genuine public preparation and adversarial shared-boundary tests |

CF-02 is a real external acceptance gate, not a skipped unit test counted as a
pass. Full G4 acceptance is withheld while that fresh-probe gate is blocked.
There is no exclusion that silently substitutes synthetic acquisition for it.

## Cross-feature requirements

| ID | Verification and scope |
| --- | --- |
| IN-01 | Actual controlled action has identical F1 report and shared decoder result in F2; no new financial interpreter |
| IN-02 | A new action with changed router/runtime/proxy/metadata/exact-input identity receives F1 nonfavorable findings. Its F2 diagnostic cannot alter the prior report or trusted registry. A stale monitor cannot supply current admission |
| IN-07 | Original F1 packages/journals and F2 exports replay offline with unchanged historical results; F3 reservation replay is outside this branch's scope |
| IN-08 | Full original Node, deterministic browser-build, retrospective inspector, F1 workspace, actual controlled execution, protection-gap and optional-integration isolation gates remain applicable |
| IN-09 | Isolated inert Compatibility HTML, escaped source text and Markdown controls, end-to-end hostile request-ID export regression, no remote assets/scripts, exact public source/diff/artifact review, no new browser bundle or coordinator authority |

The absence of a mutable ban list is deliberate. IN-02 is enforced by the same
per-action F1 checks for the observed affected dependency; a diagnostic does not
become an independent admission engine.

## Reproduction

```sh
npm run verify
npm run demo:conformance
node --experimental-strip-types --test test/conformance-*.test.mjs
python3 scripts/test-conformance-workspace.py --out output/conformance-browser
```

The browser harness uses the existing pinned Playwright requirements and an
installed Chromium. `--chromium <absolute-executable>` selects an already
available executable. It tests five states at desktop/mobile sizes, verifies
actual downloaded package bytes, replays them through Node with its network
guard, checks for overflow and blocks external requests. Screenshots and a JSON
summary are retained. The final run is distinguished from development runs in
the readiness record.

The existing Verify workflow also executes the retrospective and F1 browser
acceptance harnesses, four actual disposable local-EVM operations, the favorable
quote/insufficient-protection experiment and complete API metadata execution.
Those are real isolated executions, not a newly submitted public transaction.

## Meaningful independent expectations

Hash tests use Node's SHA-256 directly over independently specified domains and
canonical payloads. Runtime/ABI/command tests state exact expected statuses and
reason codes. The exact-input mismatch explicitly establishes frozen and quoted
input 1000000, prepared input 999999, and an unchanged cap; cap satisfaction does
not repair an exact-input identity mismatch. Controlled financial expectations
continue to come from the original independent raw-unit assertions and executed
receipts, not a second invocation of the evaluator under test.

The demo has fixed expected semantic, transport, freshness, preflight and outcome
results. It does not merely compare two copies of the same unchecked report.
F1 package reports are compared in full, and tamper cases recompute outer hashes
to demonstrate that checksums alone are insufficient.

## Evidence classes

- **Implemented:** library, CLI, safe acquisition boundary and isolated view.
- **Fixture-tested:** all deliberately injected failures, timeouts, hostile files
  and synthetic mutation cases. They are never presented as upstream outages.
- **Controlled:** retained actual disposable-EVM lifecycles and the protection-gap
  case, plus the required new executions in exact-source F2 CI. Their final run
  status is recorded separately from local Node/browser verification.
- **Genuinely observed:** previously retained API/public-chain observations,
  labeled historical. A new monitor acquisition remains blocked.
- **Independently reproduced:** exact local package/report/browser replay at the
  source named in the readiness record. Digests do not supply external authenticity.
- **Publicly releasable:** authorized source, public fixtures and sanitized
  diagnostics reviewed for this branch. Private account evidence is excluded.
- **Deployed:** no new F2 deployment; this is a local engineering delivery.
