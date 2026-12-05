# Retained public Control Tower evidence

The public retained mode reuses the same F1, F2 and F3 evaluators as the local
Control Tower. It recomputes imported packages in the browser, at their captured
evaluation times. It does not create reservations, establish current capacity,
acquire quotes, sign, approve, broadcast or operate a live coordinator.

The complete local application and its command interfaces remain available for
separately authorized local execution. Public retained mode is a separate entry
point; screenshots show the original local application at capture time.

## Source and byte identity

The canonical "Tomorrow Is Payday" recording was captured on 2026-12-04 from
source `219fa2df0a457c360d857aea57e38ba2dd223635`, source tree
`5faf6d1f7531f0228719b77750c1610cff7b6ad2`. Its original recording manifest,
six package downloads and six screenshots retain their original bytes. The
separate protection-gap and protected-positive controls are distinct experiments;
they are not stages of the canonical Clock operation.

The explicit input registry is `scripts/public-evidence-inputs.json`. It records
each original package and capture's path, length and SHA-256. The six canonical
downloads are supplemented by six previously retained conformance cases and the
existing incomplete and mismatched operation packages. Synthetic conformance
cases retain their explicit synthetic provenance. There are fourteen packages in
the catalogue. No private authoring database, private review materials, full
session archive, credential or local session access token is included.

`web/demo-evidence/catalog.json` is the package and capture index.
`web/demo-evidence/public-evidence-manifest.json` is the exact publication
allowlist, including generated catalogue and presentation files. Its entries are
relative to the web root; existing `evidence/` files must be deduplicated when
assembling a distribution. The manifest itself is an additional explicit file.
The original recording manifest is retained as `source-recording-manifest.json`.

## Replay and display contract

The additive browser graph entry is `web/demo-assets/public-demo.js`, generated
from `src/public-demo.ts`. `replayPublicPackage(input)` strictly parses text or a
JSON value and returns the complete `aftercheck.control-tower-replay.v1` result
used by `scripts/control-tower/replay.mjs`, including the same recomputed reports.
Rehashed supplied reports are still checked against independent recomputation.
Imported packages are limited to 8,000,000 UTF-8 bytes.

`deriveDisplay(capitalPackage, sequence?)` validates and fully replays the
original capital package before projecting a prefix of its committed events.
It uses `applyCapitalCommand`, `getCapitalView`, `projectOperationJournal` and
`operationFeedback`; it contains no separate financial engine. It caches only a
completed replay for one exact input string and one historical prefix. Changed
input must pass complete validation again. Display objects cannot be imported as
packages. All returned public views explicitly deny current authority.

The browser must verify catalogue hashes and derive its displayed financial
values from original packages. `presentation.json` is a deterministic convenience
export, not a financial oracle. Operator authoring records and trigger settings
are absent from the capital package; the display marks them unavailable. The
reserve comes from the actual frozen shared policy. Fictional payroll and supplier
amounts seen in screenshots are scenario context, not independently replayed
obligation records.

The pure capital observation validator was separated into
`src/capital-observation.ts`; the existing `capital-observer.ts` continues to
export it and retains the local acquisition adapter. Runtime-byte hashing uses
the existing browser-compatible SHA-256 helper with the same byte input and
digest. The additive graph does not include that acquisition adapter, a store,
a runtime server or a trading API. Its generator checks an explicit module
allowlist and rejects network, signing, storage and dynamic-import capabilities.

## Independent numerical expectations

All amounts below are TEST-IN units with eighteen decimals. Tests use exact
`bigint` raw amounts; the table is a human-readable expression of those fixtures.
The held amount is cooperative advisory accounting, not an onchain lock.

| Retained sequence | Checkpoint | Balance | Reserve | Held | Available |
| --- | --- | ---: | ---: | ---: | ---: |
| 5 | Initial capacity | 1,000,000 | 400,000 | 0 | 600,000 |
| 7 | Clock protection gap denied | 1,000,000 | 400,000 | 0 | 600,000 |
| 9 | Protected Clock accepted | 1,000,000 | 400,000 | 400,000 | 200,000 |
| 11 | Echo denied for capacity | 1,000,000 | 400,000 | 400,000 | 200,000 |
| 13 | Tide accepted | 1,000,000 | 400,000 | 600,000 | 0 |
| 14 | Clock handed off | 1,000,000 | 400,000 | 600,000 | 0 |
| 15 | Clock observed, snapshot pending | 1,000,000 | 400,000 | 600,000 | 0 |
| 16 | Settlement snapshot reconciled | 600,000 | 400,000 | 200,000 | 0 |

Clock's quoted output is `398784096490231969549054` raw TEST-OUT. The frozen
owner minimum is 396,000 units; the first encoded minimum is 388,000, leaving an
8,000-unit protection gap. The next preparation raises encoded protection to
396,000 without changing the owner floor. Distinct strategy demand is 950,000
against initial capacity of 600,000. Clock's successful observation does not
release its 400,000 hold until the new snapshot is reconciled. Tide remains held.

The separate adverse execution has binding MATCH, execution SUCCEEDED and
policy verdict VIOLATION: actual output is `991059641994297716` raw, below the
owner minimum `996000000000000000` but above encoded `990000000000000000`.
Missing, incompatible and mismatched evidence remain scoped adverse or unknown
results; a successful replay is not a PASS financial verdict.

## Reproducible checks and publication limits

With the repository's pinned Node and TypeScript dependencies installed:

```sh
node scripts/build-public-replay.mjs --check
node --experimental-strip-types scripts/build-public-evidence.mjs --check
node --experimental-strip-types --test test/public-demo.test.mjs
node --experimental-strip-types scripts/control-tower/replay.mjs capital web/demo-evidence/evidence/current-capital-package.json
```

The evidence generator checks original byte identities, rejects extra data files,
fully replays all fourteen packages and recreates the eight checkpoint views.
The targeted tests compare complete generated-browser and source results with
independent CLI JSON, assert fixed raw-unit expectations, preserve uncertainty,
and reject oversized, duplicate-key and tampered imports. Capital observation and
adversarial tests cover the validator extraction.

The original inspector and outcome distribution budget remains 3 MiB. The
additive replay graph has a separate 256,000-byte cap, retained data and captures
have an 8 MiB cap, and the public presentation files have a 100,000-byte cap.
Publication uses exact manifest entries, not a recursive directory upload.
Actual public deployment and release acceptance must be established separately
against the deployed source revision; these retained inputs alone do not prove
hosting, production protection or current external conditions.
