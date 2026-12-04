# Retained live qualification evidence

The phase directories contain the original reviewed GitHub Actions artifact
files. Their `publication-review.json` manifests commit to the captured file
bytes. `archive-index.json` records exact acquisition commits, run/artifact IDs
and original ZIP SHA-256 values. Runtime comparison results are kept separately
in `proofs/`, including the first failed Permit2 comparison.

All inputs describe read-only feasibility against a public documentation
account. No owner wallet, signature, approval or public swap execution is
represented. A successful API response is not a successful financial operation.
The original artifacts preserve unsupported/incomplete assessments and observed
errors; later qualification does not rewrite their historical source or verdict.

Phase 02's original package requires source `4e14a875f106f27a3fa5667684e4eab9725afeed`
to reproduce its original malformed-quote result. The subsequent API byte-form
zero fix changes that interpretation, so current replay rejects the old supplied
report. Phase 01/03 retain their legacy unqualified public interpretation, phase
04 explicitly selects the public-v2 registry, and the previous four controlled
packages retain their local-v1 interpretation. All of these packages preserve
their original reports under current replay.

## Verification records

- [CI run and job observations](ci-runs.json) preserve the successful acquisition
  runs, the two real Verify failures, and the successful final functional CI.
- [Final functional verification](verification-4f599c4/README.md) contains the
  clean-source QA record, four fresh complete controlled packages, actual browser
  downloads and inspected screenshots.
- [Earlier independent verification](verification-6c9246c/README.md) retains the
  source/runtime proof, historical browser and full-calldata execution experiment
  under their actual earlier source identity.
- [Failure and adversarial review](review/README.md) retains the original clock
  failure, explicit pre-fix limitations and repeatable corrected review probes.
- [Source-publication mappings](source-publication.json) identify byte-identical
  local/public Git trees without relabeling original capture or test commits.

See [the live qualification record](../../LIVE_QUALIFICATION.md) for request
accounting, source semantics, actual capabilities and outstanding acceptance.
