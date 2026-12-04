# Capital Coordinator evidence — 4 December 2026

The final implementation qualification is bound to
`58c1e8942f89988621b42f688d215b5116d6b56b`, tree
`d5440259adee040e6699e725aa4afbadbed0427a`. Earlier `49f97fd` artifacts retain their
original source, including its successful local run and failed push-CI setup.
The [acceptance record](../../ACCEPTANCE_2026-12-04.md) explains the results,
CR/IN/CT coverage, correction and remaining limits.

## Files

| File | Purpose |
|---|---|
| [capital-58c1e89.tar.xz](capital-58c1e89.tar.xz) | Final actual F3 execution, separate coordinator/F1 exports, all four replay outputs, traced setup-gas failure/controls, source manifests and command logs |
| [verification-58c1e89.tar.xz](verification-58c1e89.tar.xz) | Clean installation, complete 697-test/CLI verification and source/hash records |
| [ci-58c1e89.tar.xz](ci-58c1e89.tar.xz) | Complete exact-head Node/browser/EVM job logs, CI job/artifact metadata and downloaded-EVM-artifact inspection |
| [browser-49f97fd.tar.xz](browser-49f97fd.tar.xz) | Direct browser review, all five suite results, complete original artifact manifest and four inspected screenshots; exact earlier source retained |
| [capital-49f97fd.tar.xz](capital-49f97fd.tar.xz) | Earlier clean local F1/F3 success and its original identities |
| [verification-49f97fd.tar.xz](verification-49f97fd.tar.xz) | Earlier 694-test/CLI results, later read-only inspection of that retained demo, and the complete failed EVM push-job log |
| [artifact-review-58c1e89.json](artifact-review-58c1e89.json) | Separate final artifact/source/arithmetic review; 7 credentials absent, 808 source hashes match, raw receipts/balances and event hashes reconcile |
| [ci-record-58c1e89.json](ci-record-58c1e89.json) | Actual workflow/job/step outcomes and artifact identities; authenticated optional CRE simulation explicitly skipped |
| [ci-artifact-review-58c1e89.json](ci-artifact-review-58c1e89.json) | Inspected actual downloaded CI EVM archive, including its distinct scenario package identities |
| [SHA256SUMS](SHA256SUMS) | Exact checksums of the six archive files |

The archives contain retained data and logs. They exclude active SQLite stores,
local actor credentials, private agent request files and connection configuration.
Internal manifests preserve member hashes. The local artifact review recomputes
raw arithmetic and hashes; it is an AI-assisted engineering review, not an
independent security audit or a signed attestation.

The compact browser archive contains 30 members selected from the original
682-file evidence directory. The original run retained 89 screenshots; 11 were
directly inspected and four are included here. Omitted per-case replay outputs
are represented by the complete original artifact hash manifest and retained
suite results. Current full CI independently repeats browser acceptance.

## Replay the final local evidence

From the repository root on the qualified Linux/Node 24.22.3 runtime, extract into
a new directory and run the already supplied verifier. Extraction does not
start the local EVM or recreate a coordinator store.

```sh
mkdir -p output/capital-review
tar -xJf docs/capital/evidence/2026-12-04/capital-58c1e89.tar.xz -C output/capital-review

node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --permission --allow-fs-read=. scripts/capital-replay.mjs \
  output/capital-review/output/capital-demo-58c1e89/tomorrow-is-payday/evidence/capital-package.json

node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --permission --allow-fs-read=. scripts/capital-replay.mjs --outcome \
  output/capital-review/output/capital-demo-58c1e89/tomorrow-is-payday/evidence/operation-dossier/outcome-package.json
```

Replace `tomorrow-is-payday` with `independent-race-100` to replay the other
scenario. The replay script guards fetch/TCP/TLS/HTTP/UDP, and the command grants
filesystem read permission only. Historical reproduction does not establish a
current balance, current hold, public finality, global exclusivity or execution
authority. A fresh demonstration produces new local blocks, transaction/package
identities and credentials; it is not expected to reproduce a prior timestamp
or event digest.

To inspect the historical operator sequence, read each scenario's
`evidence/operator-stages.json`, actual client decisions, `summary.json`, retained
receipt/raw observations and separate F1 dossier. The current CLI operates on a
locally retained store created by a fresh demo; an exported historical package
is never silently imported as that live store.

## CI source and failures

- Corrected exact-head push Verify:
  [47334029098](https://github.com/denchik37/aftercheck/actions/runs/47334029098),
  all required jobs passed. The downloaded EVM artifact is
  [15840124003](https://github.com/denchik37/aftercheck/actions/runs/47334029098/artifacts/15840124003),
  SHA-256 `037724da71288e2302cc0430d2618362a42387584e7bf58083bbf3f2cf9c4bd6`.
- Corrected associated PR Verify:
  [47334039098](https://github.com/denchik37/aftercheck/actions/runs/47334039098),
  all required jobs passed. PR workflows may check out the associated synthetic
  merge; the exact-head push run is separately retained.
- Optional CRE:
  [47334039280](https://github.com/denchik37/aftercheck/actions/runs/47334039280),
  WASM build succeeded; authenticated simulation was skipped. No new simulator
  or deployment claim follows from that build.
- Earlier failed push:
  [47331155639](https://github.com/denchik37/aftercheck/actions/runs/47331155639).
  Its receipt and qualification are preserved in
  [the failure record](../development/ci-49f97fd-setup-failure.json). A separately
  traced local regression reproduces the same signed transaction and failed gas
  usage at the later timestamp. The original CI trace was unavailable.

GitHub artifacts have their workflow retention period. The compact committed
archives keep the selected verification, execution, replay and failure records
available independently of that retention. The full CI archive was inspected
as 246 regular files, including 55 capital-demo files; no excluded private paths
or secret-pattern findings were present. Its scenario digests differ from the
separate clean local run, as expected for distinct actual executions.
