# Preserved failures and independent review probes

Recorded on **3 December 2026**. Corrected functional source:
[`4f599c40955634999b84d8f7b6e813e9a443b607`](https://github.com/denchik37/aftercheck/commit/4f599c40955634999b84d8f7b6e813e9a443b607).
This directory separates actual local execution observations, synthetic review
inputs, and diagnostic projections. None establishes a public swap or account
readiness. No public API or RPC request was made by these review probes.

## CI chronology failure: the rejection was correct

The original Verify run
[`47201462006`](https://github.com/denchik37/aftercheck/actions/runs/47201462006),
job `144594382911`, used source
[`fab9755140b3eba3a2681aeda60df4d269537b23`](https://github.com/denchik37/aftercheck/commit/fab9755140b3eba3a2681aeda60df4d269537b23).
Its first controlled case executed successfully, then failed the harness's
expected-COMPLETE assertion because the final verifier returned CONFLICTED.

| Original observation | Timestamp |
|---|---:|
| Policy and intent creation | `1796331552` |
| Quote acquisition and preparation | `1796331552` |
| Actual inclusion, block `0xf` | **`1796331551`** |
| Evidence acquisition | `1796331552` |

The actual block predates preparation by one second. The unchanged
[original report](ci-original/outcome.json) correctly retains
`OUTCOME_EXECUTION_CHRONOLOGY_CONFLICT`, UNKNOWN and no financial effects.
Core event reconciliation alone is complete; it does not override this final
chronology rejection. Offline replay reproduces the **whole original report**.

The harness used host timestamps for instructions while allowing Anvil to choose
its mined timestamp. The observed one-second disagreement exposed an unsupported
clock-alignment assumption. The exact internal Anvil timer path was not traced.
The correction schedules the actual next local block at or after all recorded
preparation times and strictly after its parent. A bounded wait lets the real
host clock reach that target before scheduling. No verifier check, instruction
time, acquisition time or original evidence was altered.

The [actual clock regression](clock-regression-original/result.json) used real
disposable Anvil transactions: its negative control mined at `1796333560` after a
real preparation record at `1796333561`; the corrected transaction mined at
`1796333561`, no later than its real acquisition time. The experiment passed.
Its source record truthfully identifies base commit `6c9246c1...`, a dirty tree,
and exact helper/test hashes. It is not labeled as an execution at the later
corrected commit. Final-pin validation is recorded separately in the main
acceptance evidence.

The complete original
[GitHub artifact](https://github.com/denchik37/aftercheck/actions/runs/47201462006/artifacts/15771363181)
is **149,870 bytes**, SHA-256
`9d23537446829d2ba29d449bd68e3a442792aca922f0dd4c92f87b469ced6c1f`.
[ci-clock-failure.json](ci-clock-failure.json) retains all 13 original file hashes
and identifies the six unchanged financial/qualification files copied here.
The five copied clock-experiment files are also unchanged. Logs containing
machine paths were not copied. The full original archive remains separately
retained; the diagnostic JSON is explicitly a projection, not a rewritten
original capture.

## Two prepublication false-positive findings

[prepublication-observations.json](prepublication-observations.json) preserves
the actual before/after review observations and exact adversarial transformations.

| Synthetic review input | Observed before correction | Observed after correction |
|---|---|---|
| Insert USDC Approval of 999 to Permit2 between the two transfer events | SUPPORTED, COMPLETE, all seven policy checks PASS | UNSUPPORTED, PARTIAL, no effects |
| Remove `/swap` acquisition when the quote has no embedded transaction; keep matching quote-ID metadata | ALLOW_ADVISORY | AWAITING_REQUIRED_INPUT; preparationSource UNKNOWN |

The reviewed USDC ordinary `transferFrom` updates allowance directly and emits
Transfer through `_transfer`. The admitted single V3 command cannot emit the
extra Approval. The correction rejects extra public-profile events while
preserving historical local-token behavior. The other correction requires API
preparation correspondence; local sealing and a matching quote identifier cannot
establish that correspondence or successful simulation.
See the retained [USDC source and provenance](../../../../../scripts/outcome-local-evm/public-sources/README.md#usdc-linked-signaturechecker).

The first observations were made against an **uncommitted working tree**. No
exact pre-fix tree or source-file hashes were captured at that moment. Therefore
these are preserved observations, not an independently replayable historical
source snapshot. The included program repeats the adversarial input categories
against the corrected implementation; it does not reconstruct or relabel an
earlier source tree. Post-fix file hashes and two intervening review-script
errors are preserved separately in the observation record.

## Repeat the offline checks

From the repository root, using the corrected functional sources:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types --import ./scripts/offline-guard.mjs docs/agentic/evidence/live-2026-12-03/review/replay-review.mjs
```

The program verifies all unchanged-copy hashes and checks its functional source
files against commit `4f599c4`. It replays the original CI failure and exercises
both synthetic review cases. The original CI job stopped before exporting its
registration file, so the replay derives only the required association from the
captured transaction hash and labels that association as derived. Original
financial records and timestamps remain unchanged.

The missing-source probe deliberately uses artificial balances, permissions,
block identities and API-shaped text with retained runtime bytes. Its favorable
control is synthetic and cannot serve as a genuine quote or account-readiness
package. Only diagnostic findings are printed.

[replay-results.json](replay-results.json) is the actual successful output recorded
at corrected pin `4f599c4`; it includes the probe hash and all checked functional
source hashes. To repeat the separate actual-EVM clock regression after installing
the isolated harness dependencies, run:

```bash
node --experimental-strip-types --test scripts/outcome-local-evm/local-clock.test.mjs
```

That command starts its own disposable loopback chain and writes a new experiment
directory. It does not replace these preserved records. Runtime bytes retain
their upstream [third-party notices](../../../../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md).
[manifest.json](manifest.json) records this directory's file identities; hashes
establish integrity, not independent source authentication.
