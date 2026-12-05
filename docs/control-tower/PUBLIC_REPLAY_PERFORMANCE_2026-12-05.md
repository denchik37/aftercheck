# Public replay performance — 5 December 2026

## Actual delivery finding

The connected operator browser reported `PUBLIC_REPLAY_TIME_LIMIT` on the public
HTTPS application at source `084cc9fa06682788384629e79c72d19c5449b3b2`, including
after one deliberate reload. The [sanitized observation](evidence/2026-12-05-replay-performance/owner-browser-baseline.json)
preserves the visible failure. The application withheld financial results.
Earlier controlled and public-delivery acceptance does not override this later
device-specific failure.

A separate controlled browser completed the same source in 10.317 seconds. A
bounded Node CPU profile identified repeated strict serialization and record
validation within nested calls. It did not establish the cause of the connected
browser's timeout. Capturing the initial checkpoint during replay would save
only about 192 ms locally, so that was not selected as the primary change.

## Narrow change

The reviewed local implementation commit is
`c0d7a12642f9912b4d68ac3cdc178462c96cf5e4`, based on the verified F5 documentation
head `b81ecc8ce95b79b4d93bad4f1a7679b6fee91985`. The
[source manifest](evidence/2026-12-05-replay-performance/reviewed-source.json)
pins all nine changed files. Publication, CI and deployment have separate source
identities and must be observed separately.

Published code commit
[`ba0950aef099ba68bab3b040b1b462e551d7a0e2`](https://github.com/denchik37/aftercheck/commit/ba0950aef099ba68bab3b040b1b462e551d7a0e2)
has the identical complete Git tree
`6be9217e7a5ae8c6e4840958bf51736af6fd8888`. The different commit metadata does
not change the captured source bytes. The local execution records retain their
original commit identity; published-head CI must still qualify the final head.

Private helpers reuse records produced by the complete parser within one call.
Public functions accepting unknown input still detach and strictly validate it.
A fully validating journal inspection returns both the immutable journal and its
immutable projection, avoiding immediate reparsing by the capital command path.

All financial, exact-call, profile, chronology, digest, ownership, freshness,
execution-binding and settlement checks remain. No global cache, supplied
validation flag, protocol schema, provider authority or second financial engine
was added. The existing 45-second deadline is unchanged.

## Controlled measurements and complete-result parity

The clean committed candidate was compared with the clean `b81ecc8` baseline in
the same controlled environment. These are individual bounded measurements,
not a distribution or a guarantee for other devices.

| Work | Baseline | Candidate | Observed reduction |
|---|---:|---:|---:|
| Cold Chromium startup | 9.588 s | 7.181 s | 25.1% |
| Initial Node checkpoint projection | 10.662 s | 7.431 s | 30.3% |
| Complete Node capital replay | 10.070 s | 6.553 s | 34.9% |
| Final Node checkpoint projection | 1.217 s | 1.106 s | 9.1% |

All three complete canonical Node results were byte-for-byte identical, including
the 1,331,002-byte full replay. The
[comparison record](evidence/2026-12-05-replay-performance/performance-parity-summary.json)
contains sizes and independently compared SHA-256 values. The cold browser
reported successful recomputation with no page errors. Initial working-tree
measurements remain separately labeled and do not replace the clean capture.

Four focused tests cover input and environment mutation after invocation,
deeply frozen returned objects and attempt arrays, duplicate keys, supplied
validation flags and forged prepared data. A development-only test expectation
initially compared null-prototype parsed objects with a plain JSON fixture;
that [test failure](evidence/2026-12-05-replay-performance/test-development-finding.json)
is retained without describing it as a financial mismatch.

On that exact clean candidate, `npm run verify` exited zero with **984 tests
passed, zero failures and zero skips**, including the type, generated-asset,
public-evidence and Circuit checks. The
[local qualification record](evidence/2026-12-05-replay-performance/local-qualification.json)
retains the command, source/tree and original log digest. This local result is
separate from the subsequent published-source CI and actual public deployment.

## Reproduction and limits

The ordinary full verification command remains `npm run verify`. The focused
command is:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/replay-local-validation.test.mjs
```

The original measurement harnesses are retained under
`evidence/2026-12-05-replay-performance/harness/`. To reproduce the Node measurement
from an exact checkout with Node 24, copy `measure-replay.mts` into its ignored
`output/` directory, then run:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types output/measure-replay.mts candidate
```

Run the same retained harness on `b81ecc8` with argument `baseline` to compare
complete outputs. The browser diagnostic is an isolated local harness requiring
the pinned Playwright dependency, a built public distribution and Chromium at
`/tmp/chromium`; it is not a script for the operator's connected browser.

The CPU summary retains the original profile digest; the raw V8 profile is not
published because it contains execution-environment paths. No private browser
details, provider observations or credentials are included.

This checkpoint establishes controlled improvement and result parity. It does
not establish that the operator-browser failure is resolved. That requires an
actual test of the subsequently released source. F5 account linking, Paper
activity, paid runtime provisioning and final demo integration remain separate
gates; none is established by faster replay.
