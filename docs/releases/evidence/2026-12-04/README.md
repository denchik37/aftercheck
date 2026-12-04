# Integrated release evidence — 4 December 2026

This evidence qualifies integrated product source
`023e68985a858d48f6c71bc05d467d50fb2fbbaf`, tree
`ab5a4d48b45b561188a518fa4954ee5739df2084`.
The [release record](../../INTEGRATED_RELEASE_2026-12-04.md) explains the merge
sequence, corrections, financial expectations and local demonstration.
See the [PR #50 release checkpoint](https://github.com/denchik37/aftercheck/pull/50)
for the later documentation/evidence commit's exact SHA, tree and verification
status. Release completion requires successful applicable CI for that exact head.
This directory does not pretend that its containing commit could record its own
SHA.

## Read the results

| Record | Content |
| --- | --- |
| [release-manifest.json](release-manifest.json) | All four merge/head/test-merge identities, trees, CI references, counts, financial results and authority boundaries |
| [qa-summary.json](qa-summary.json) | Fresh clone, 23 commands, two 796-test verification runs, six legacy suites, 279 Tower checks, eleven downloads/replays and documented reset |
| [runtime-summary.json](runtime-summary.json) | Separate fresh clone, fourteen runtime commands, genuine EVM execution, six Tower runtime tests, historical replay and independent financial checks |
| [main-ci-summary.json](main-ci-summary.json) | Exact product-merge source, all three successful Verify jobs, successful CRE compilation, explicitly skipped public simulation and artifact metadata |
| [gate-matrix.md](gate-matrix.md) / [JSON](gate-matrix.json) | All 69 G/OB/CF/CR/IN/CT gates, historical status, current local evidence and remaining limits |
| [archive-manifest.json](archive-manifest.json) | Outer archive hashes, safe regular-file metadata and every retained member's byte count and SHA-256 |
| [root-visual-review.json](root-visual-review.json) | Three actual screenshots independently viewed by the release reviewer; the QA bundle records all 22 |
| [publication-review.json](publication-review.json) | Final selected-file, archive, provenance, confidentiality and documentation inspection; scoped engineering review |
| [SHA256SUMS](SHA256SUMS) | Hashes for the final files in this evidence directory, excluding the checksum file itself |

The [desktop final overview](desktop-final-overview.png),
[mobile final overview](mobile-final-overview.png) and
[original protection-gap view](desktop-current-protection-gap.png) are unchanged
screenshots from the actual fresh-main browser run. They are not mockups. All
22 original screenshots remain in the browser archive, including the explicitly
labeled synthetic display-fault case.

## Retained archives

| Archive | Selected content |
| --- | --- |
| [integration-ci-review.tar.xz](integration-ci-review.tar.xz) | `integration-review/`, `f4-candidate-review/` and `f4-main-review/`: source identities, applicable candidate/resulting-main CI, inspected generated artifacts, corresponding-source/license checks and publication reviews |
| [local-runtime-acceptance.tar.xz](local-runtime-acceptance.tar.xz) | `final-runtime/`: exact local EVM evidence, fourteen command logs, original and Tower Payday packages, pending recovery, race, adverse/positive experiment, eight historical replays and independent helper source/results |
| [local-browser-acceptance.tar.xz](local-browser-acceptance.tar.xz) | `final-qa/`: 23 command records/logs, six legacy browser summaries, eleven exact downloads and complete replay results, 22 screenshots, documented reset and visual review; `browser-prerequisite-addendum/`: actual supplier lock and retained browser-installation records |

Each selected bundle includes an explicit publication manifest or inventory.
Package, replay and image bytes are unchanged. Where a command record or log
contains a local checkout path, the manifest records the original and published
hashes and the exact path-only substitution. Some logs use deterministic gzip;
their uncompressed content and hashes are also retained. Archives use sorted
regular files with empty owner names, uid/gid/mtime zero and mode 0644. No private
session, access code, database, executor configuration or secret-bearing startup
output is included.

Earlier source-review cuts sometimes say CI was pending. Those immutable records
remain alongside the later completed summaries. The release manifest and dated
completed records determine the achieved status. The actual product-merge CI
artifact identities in `main-ci-summary.json` are **metadata-only observations**;
the newly generated F4 candidate ZIP was separately downloaded, digest/CRC checked
and inspected. Fresh local packages and outputs were independently generated and
inspected rather than represented as that main ZIP.

## Independently inspect and replay

From this directory, verify the outer checksums, then extract the archives into a
new local directory:

```sh
sha256sum -c SHA256SUMS
mkdir -p /tmp/aftercheck-release-evidence
tar -xJf integration-ci-review.tar.xz -C /tmp/aftercheck-release-evidence
tar -xJf local-runtime-acceptance.tar.xz -C /tmp/aftercheck-release-evidence
tar -xJf local-browser-acceptance.tar.xz -C /tmp/aftercheck-release-evidence
```

Use a checkout of the exact source above and Node 24. From that repository, replay
the three current-session browser downloads with acquisition disabled:

```sh
npm run tower:replay -- operation /tmp/aftercheck-release-evidence/final-qa/control-tower/downloads/operation-package.json
npm run tower:replay -- capital /tmp/aftercheck-release-evidence/final-qa/control-tower/downloads/capital-package.json
npm run tower:replay -- conformance /tmp/aftercheck-release-evidence/final-qa/control-tower/downloads/conformance-package.json
```

The eleven stored replay results include current-session and retained packages.
The three commands above repeat three of those eleven; they are not additional
downloaded packages. Replay is historical recomputation and creates no live lane,
reservation, current capacity or execution authority.

Run the independent raw-unit financial checker against the exact browser
download. It uses only Python's standard library and imports no product financial
module:

```sh
python3 /tmp/aftercheck-release-evidence/final-runtime/helpers/audit_payday_package.py \
  /tmp/aftercheck-release-evidence/final-qa/control-tower/downloads/capital-package.json \
  --mode control-tower-payday \
  --expected-source 023e68985a858d48f6c71bc05d467d50fb2fbbaf \
  --out /tmp/aftercheck-release-evidence/independent-browser-payday.json
```

The retained download is 1,897,219 bytes with SHA-256
`89efecf01ef02841d73ebd5bfe5b1992cf393aab23efb2e0b9248ad389d1fb50`.
The checker passed 39 raw capacity comparisons. Final balance/reserve/outstanding/
available are exactly **600,000 / 400,000 / 200,000 / 0 TEST-IN**. The first
388,000 TEST-OUT encoded floor was denied against the unchanged 396,000 owner
minimum; the fresh preparation encoded that same 396,000 minimum.

The runtime bundle's README and `helpers/` provide the exact fourteen-command
qualification runner, all eight historical-package replays and independent
integer V3 experiment checks. The QA bundle's `command-records.json` preserves
every actual command and exit status; `procedures/` retains the separate reset
procedure. Use the [Linux first-run guide](../../../control-tower/README.md) to
create a new personal demonstration instead of reusing any archived private state.

## Preserved failures and scope

The default Playwright browser download returned HTTP 403 during prerequisite
preparation. Its failed log remains in the prerequisite addendum. The actual
qualified local run used the separately verified `@sparticuz/chromium` 152.0.0
supplier package, executable Chromium 152.0.7977.0, SHA-256
`0144b4a0f456005a8185bb6a4629e909c8dd1f162b557364aaf5f1b12d4c1dc6`,
with Playwright 1.62.0. GitHub CI independently used Chromium 151.0.7922.34.
Native Windows, macOS and WSL2 are not independently qualified.

Two helper-only qualification failures are retained in the runtime bundle: an
incorrect integer assumption for a hexadecimal RPC quantity and an overly strict
stale-revision refusal check. Corrected helpers passed twelve synthetic negative
controls. Product source and actual package bytes were not changed to satisfy
those checks. Neither these controls nor repeated 796-test runs inflate the
application-test count. The 795-to-796 increase is exactly one new automatic CRE
public-simulation authority regression.

Visual review retained minor digest/link adjacency and narrow badge wrapping.
Some screenshots intentionally capture negative-input test states: an unactivated
410,000 draft leaves the active 400,000 mandate unchanged, later waiting/paused
client responses preserve earlier denial history, and the synthetic deficit view
is display-only. No material layout or financial blocker was found.

New public RPC and Trading API acquisitions, public-chain signing and production
deployment were not performed. Earlier genuine public-chain evidence, quote-only
CF-02 evidence, controlled local executions and synthetic cases retain distinct
labels. Optional public CRE simulation was skipped, not passed. These engineering
checks do not establish full G6, global spending enforcement, complete public-chain
state proofs, an independent human security audit, production protection or sponsor
acceptance. The complete matrix records the remaining gates.
