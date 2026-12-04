# Control Tower source and evidence index

## Published incremental checkpoints

| Checkpoint | Published source | Evidence scope |
| --- | --- | --- |
| Combined F1/F2/F3 baseline | `4020771c095e2eb01fe46073e8f0627e846ee232`; tree `9d68b1d8ee43305669f3c72c2cf9a42951381160` | Exact identical-tree detached local baseline; Verify push [47364801950](https://github.com/denchik37/aftercheck/actions/runs/47364801950), PR [47364861511](https://github.com/denchik37/aftercheck/actions/runs/47364861511) |
| Durable authoring/recoverable activation | `0b8485334df1938c2107343387fe59364a8f9300`; tree `d87379a7d7fd0d5a3a80b1aaab8e680e3b1944e5` | Focused authoring tests/typecheck; Verify push [47366506829](https://github.com/denchik37/aftercheck/actions/runs/47366506829), PR [47366519224](https://github.com/denchik37/aftercheck/actions/runs/47366519224) |

These are separate checkpoints, not tests of the later complete application.
The baseline's [PLAN.md](PLAN.md) records the metadata/tree equivalence and exact
preserved original gates. Optional CRE compilation succeeded; simulation without
its optional prerequisite remained skipped and is not counted as an execution.

## Complete application candidate

The implementation adds the actual five-view local application, independent
strategy clients, separately invoked executor, observation/settlement, real
downloads and independent full replay. Development browser acceptance completed
the million-unit flow, eleven downloaded package reproductions and desktop/mobile
inspection. Those development runs used an explicitly dirty working tree; they
are diagnostic evidence rather than final-source qualification.

Final acceptance requires the candidate commit/tree, clean-checkout installation,
Node/assets/browser/EVM results, exact CI runs and artifact hashes. The final
source-bound entry is appended after those checks complete. See
[ACCEPTANCE.md](ACCEPTANCE.md) for executable expectations and actual-versus-
synthetic coverage rather than interpreting a planned check as a pass.

## Evidence surfaces and exclusions

The `outcome-evm` CI job uploads explicitly named evidence paths for the original
execution gates and the new application. `output/control-tower-browser/` contains
the actual downloaded F1/F2/F3 packages, retained sample downloads, complete
guarded replay outputs, sanitized browser summary and screenshots. Runtime
evidence directories contain local expectations, observed stages, packages and
execution records. The separate `tower-app-*/app-acceptance.json` records actual
operator authority/authoring recovery assertions.

The browser summary records exact source revision and dirty status, each check,
the actual request paths, financial checkpoints, output file hashes, viewports,
page errors and public-acquisition count. Network requests are restricted to the
application origin. The replay subprocess has no live store or signing path.

Private session directories, credentials, authoring/financial databases, client
requests, executor submission markers and access-code startup output are
excluded. The original account-associated private F2 probe capture is unavailable
in this delivery; the scoped amendment documents its previously accepted status
without publishing or claiming to rerun that capture.

## Failure retention and semantic corrections

Failures are retained as development evidence with their original classifications.
They include unavailable/blocked browser installation, test-harness callback and
chronology-expectation defects, and actual application defects fixed by this
candidate. A later pass alone does not classify an earlier unexplained failure.

The [pending-observation amendment](PENDING_OBSERVATION_AMENDMENT.md) records the
newly exercised F1/F3 lifecycle correction and its narrow scope. Replay must use
the package's actual implementation source when reproducing a historical
development behavior. The preview evaluator label and schema version alone are
not sufficient to establish identical source semantics across bug fixes.

This delivery makes no public-chain execution, hosted-deployment, complete G6,
audit, production protection, sponsor approval or event eligibility claim.
