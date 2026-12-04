# Control Tower — retained local delivery evidence

**Implementation:** `2ae2ef4031c45c04772c6a4b12a421c44fdf5b3c`

**Tree:** `f1d3f632d5da2974ac5ed0c8930b203a01ab4f3a`

This directory records the completed local application qualification on
4 December 2026. Its documentation/evidence commit is distinct from the tested
implementation above. It contains actual public-safe evidence and history, not
an installed application, private treasury session or current admission authority.
See the [source/result narrative](../../EVIDENCE.md), [gate scope](../../READINESS.md)
and [first-run guide](../../README.md).

## Files and claims

| File | Retained content |
| --- | --- |
| [local-browser-and-qa.tar.xz](local-browser-and-qa.tar.xz) | Final clean root/CLI/browser qualification; 795 root tests; all six legacy browser result sets; full 279-check Control Tower summary; 11 unchanged downloaded packages and 11 full independent replay outputs; all 22 unchanged screenshots; recorded log derivatives and member hashes |
| [local-runtime.tar.xz](local-runtime.tar.xz) | All 14 fresh-install/compile/EVM steps; 6 actual Control Tower app/runtime tests; 281 allowlisted financial evidence files; original operation/coordinator packages; source/version records; exact financial results; notices/licenses and member hashes |
| [ci-review.tar.xz](ci-review.tar.xz) | Actual implementation push/PR/optional workflow metadata and logs; source and merge tree; downloaded original artifact IDs/digests, ZIP integrity/member checks; preceding failed source's CI record |
| [development-record.tar.xz](development-record.tar.xz) | Combined baseline summary and selected original logs; earlier focused failures/follow-ups; five dirty development browser summaries; failed root-only probe; previous complete candidate's distinct clean runtime result |
| [browser-summary.json](browser-summary.json) | Unchanged final clean browser result, all 279 checks and download hashes |
| [runtime-summary.json](runtime-summary.json) | Unchanged clean EVM qualification and exact financial/source summary |
| [ci-summary.json](ci-summary.json) | Compact actual workflow/job conclusions, source identities and artifact integrity references |
| [qa-archive-review.json](qa-archive-review.json), [runtime-archive-review.json](runtime-archive-review.json) | Original archive sizes/hashes and deterministic-content validation |
| [publication-review.json](publication-review.json) | Final documentation/evidence content, credential/private-source, archive and screenshot-metadata review with explicit limits |
| [manifest.json](manifest.json), [SHA256SUMS](SHA256SUMS) | Integrity of these delivered files; neither manifest claims a cryptographic signature or current financial authority |

Large original GitHub Actions ZIPs were actually downloaded and checked against
GitHub's recorded SHA-256, CRC and safe member paths. They are referenced by
official run/artifact identity in the CI review and have the workflow's 30-day
retention. The compact audit record and portable local packages above remain in
the repository after that retention expires.

Actual TEST-IN/TEST-OUT assets are disposable local contracts with 18 decimals;
obligations and strategy triggers are fictional demo inputs. Quotes, local
transactions, receipts, independent processes, durable holds, restart and
snapshot transitions were executed. Retained earlier operations and synthetic
diagnostic/display/rejection cases are labeled individually. Nothing here proves
public-chain execution, hosted deployment, consensus finality, spending
enforcement, an audit or production protection.

## Representative actual screens

The images below are original bytes from the clean final-source browser run.
They are not mockups. All 22 images are inside the QA archive.

### Settled treasury overview

![Actual Control Tower overview after qualified Clock settlement](screenshots/desktop-overview.png)

The accepted input balance is 600,000; reserve 400,000; Tide's outstanding hold
200,000; available zero. The active obligation basis and committed activity come
from the actual stores.

### Current denied preparation

![Actual current Clock preparation with insufficient encoded protection](screenshots/desktop-protection-gap.png)

This earlier current-session preparation quoted above 396,000 while protecting
only 388,000. The 8,000 prospective gap is distinct from realized shortfall;
actual output is unavailable. The later fresh preparation is retained alongside
this denied history.

### Narrow operation detail

[Open the original 320-pixel operation screenshot](screenshots/mobile-operation.png).
It shows the settled supported operation, full fractional precision and both
preparation histories. No horizontal clipping is hidden by a cropped image.

## Verify delivered bytes

From this directory on the qualified Linux platform:

```sh
sha256sum --check SHA256SUMS
```

`manifest.json` describes every ordinary delivered file except the manifest and
checksum list themselves. `SHA256SUMS` also verifies the manifest, excluding only
its own self-reference. Each archive additionally contains its own complete
member manifest. Original command/log hashes remain available when a public log
copy substitutes only a local absolute path; the derivative manifest records
the exact transformation and both hashes.

## Extract and independently replay

Use a **new unused** output directory. From the repository root:

```sh
mkdir -p output
mkdir output/control-tower-accepted-evidence
tar -xJf docs/control-tower/evidence/2026-12-04/local-browser-and-qa.tar.xz \
  -C output/control-tower-accepted-evidence
```

The root is `aftercheck-control-tower-qa-2ae2ef4/`. Its `README.md` gives executable
member-hash verification and a full-result comparison for **all eleven** downloads.
Actual package paths are:

```text
aftercheck-control-tower-qa-2ae2ef4/control-tower-browser/downloads/operation-package.json
aftercheck-control-tower-qa-2ae2ef4/control-tower-browser/downloads/capital-package.json
aftercheck-control-tower-qa-2ae2ef4/control-tower-browser/downloads/conformance-package.json
```

Use a separate source checkout pinned to the implementation commit above, with
root `npm ci --ignore-scripts --no-audit --no-fund`. No isolated EVM installation,
private store, login code or signing material is needed for replay. For example,
after replacing the evidence directory with its absolute path:

```sh
node --permission --allow-fs-read="$PWD" \
  --allow-fs-read=/absolute/path/aftercheck-control-tower-qa-2ae2ef4/control-tower-browser/downloads \
  --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/control-tower/replay.mjs capital \
  /absolute/path/aftercheck-control-tower-qa-2ae2ef4/control-tower-browser/downloads/capital-package.json
```

The entry point installs its network guard; the Node permission model limits
filesystem access to source and the selected download directory. Replay
recomputes the applicable complete reports/state from retained inputs. It does
not open a live coordinator, create a hold or establish current capacity. The
QA archive's all-eleven comparison script was actually executed and matched
every complete retained result after publication staging.

The runtime archive root is `aftercheck-f4-runtime-2ae2ef4031c4/`. Its README and
`qualification/` records map the original and new financial scenarios, including
the separate pending recovery and Echo-win/explicit-cancel/Clock-execution race
sequence. These are separate runs with their own exact identities.

## Publication handling and attribution

Archive paths, metadata and contents were reviewed before publication. PNGs have
no ancillary text or EXIF. Known available local credentials were compared in
memory without copying them into reports. The browser harness already deleted
its temporary session, so its original secret values cannot be retrospectively
compared; the QA review records that limit. String/metadata scans complement
source/provenance and rendered review; they are not an absolute security proof.

Private session/store files, credentials, executor configuration, raw startup
codes, signed artifact download URLs and unrelated private documents are absent.
Some command/log public copies replace absolute checkout paths; package bytes,
financial quantities, result chronology and screenshots remain unchanged.
Deterministic archive header times are packaging normalization, not test times.

Aftercheck source is MIT licensed. The pinned upstream contract attribution and
licenses remain in the corresponding
[source notices](../../../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md)
and in the runtime archive's `source-notices/`. The complete corresponding source
is the [exact public implementation checkout](https://github.com/denchik37/aftercheck/tree/2ae2ef4031c45c04772c6a4b12a421c44fdf5b3c).
The [AI usage record](../../../../AI_USAGE.md) preserves the actual assisted
implementation provenance. No prior history or event claim is rewritten.
