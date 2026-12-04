# Outcome Contracts browser acceptance

## Four-value comparison acceptance — 4 December 2026

The clean functional source `605f66881a5943be3421cd05993d93fed57492e8`, tree
`3689d4488bbc1c982b169e5bdf13bd4514b838b1`, passed **103 Outcome browser checks,
14 complete downloaded-package offline CLI comparisons and 14 canonical feedback
comparisons**. The historical workspace separately passed 46 checks / 18 downloads.
Both browser suites ran from the same clean checkout; all 664 tracked files
remained unchanged.
The graph is 25 assets / 318,394 bytes, source digest
`00dcba30df6d48fde535eaae88c9cdaadb926cba1f3f12beaaa6524633dc7775`.

Six actual retained local scenarios are visible, including the new favorable-quote
protection gap and separate protected positive control. Each four-value card and
signed difference is checked against independent integer expectations at 1360,
390 and 320 pixels. Mismatch leaves intended observed output unavailable while
separate actual-transaction quantities remain inspectable. Invalid inputs and edits
clear feedback/exports; no prior result reappears through a delayed file read.

The new Agent feedback JSON download is compared byte-for-byte with a separate
network-disabled CLI evaluation, including original record preservation, captured
time basis and no execution authority. The unchanged actual phase 04 package is
still imported and replayed on desktop/mobile, with its 602 prepared bytes, DENY
preflight, UNKNOWN outcome and no observed execution. No public API/RPC request
is made by this browser test.

The existing Python 3.12 / Playwright 1.62 runtime and recorded Chromium 152.0.7977.0
were reused locally; no fresh browser download is claimed. Zero offline requests,
page errors and dialogs were observed. Actual source/command/hash records,
screenshots and download/replay outputs are retained in the
[current evidence index](evidence/protection-gap-2026-12-04/).
Development screenshots below retain their dirty `11b1ff91` identity in their
manifests; final clean-source evidence is separate.

- [Desktop four-value comparison](evidence/protection-gap-2026-12-04/development-browser-desktop-comparison.png)
- [Mobile four-value comparison](evidence/protection-gap-2026-12-04/development-browser-mobile-comparison.png)
- [320 px four-value comparison](evidence/protection-gap-2026-12-04/development-browser-narrow-comparison.png)


## Live continuation acceptance — 3 December 2026

The final corrected application passed at public functional source
`4f599c40955634999b84d8f7b6e813e9a443b607`, tree
`002c1c7fbe811949e298b8e7201bcc01d942ed57`, from a clean detached checkout.
The [original browser summary](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/summary.json)
records all 59 checks, actual downloads, source/hash identities and network ledger.
[Complete functional CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405)
also passed, including its separate browser run.

| Actual local measurement | Result |
|---|---|
| Browser | Chromium 152.0.7977.0, pinned npm fallback described below |
| Source graph digest | `21eb936e347aad97cf5471e4769dee761a89058260e19a6ef401779f94addda7` |
| Reproducible assets | 24 assets, 294,087 bytes |
| Browser checks | **59 passed** at 1360, 390 and 320 px; live-package checks at desktop/mobile |
| Actual downloaded-package CLI comparisons | **8 passed**, complete canonical reports and package bytes |
| Offline operation requests / page errors / dialogs | **0 / 0 / 0** |
| Original screenshots | **11**, plus one separately recorded public-results capture |
| Genuine phase 04 package | Unchanged SHA256 `6bd90f4374f54dad2ac6bd3761b9056e0514700149b6b6733455a26c846a2df3` |

The retained public action imports and replays as **DENY / unavailable binding /
UNKNOWN outcome**, with no observed execution. All 602 calldata bytes remain intact.
Captured USDC 6/WETH 18 precision appears alongside raw values only when the explicit
public-v2 state, runtime, implementation and decimal checks qualify it. Missing,
stale or conflicting state falls back to raw values and cannot authorize handoff.
The additional synthetic browser mutations are test inputs, not public evidence.

Registered execution rejects quote refresh while retaining the complete original
record. The original source `6c9246c1` browser test failed because it expected that
refusal alert to be both visible and hidden. The corrected harness checks its exact
visible text and full-record equality. The old failure remains retained; no UI
alert was suppressed and no execution association was erased.

| View | Original final-source capture |
|---|---|
| Genuine public inspection and financial comparison | [Desktop result](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/desktop-public-results.png) |
| Genuine public inspection overview | [Desktop](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/desktop-public-inspection.png), [mobile](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/mobile-public-inspection.png) |
| Controlled result comparison | [Desktop](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/desktop-comparison.png), [mobile](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/mobile-comparison.png), [320px](evidence/live-2026-12-03/verification-4f599c4/outcome-browser/narrow-comparison.png) |

These captures were opened and visually inspected. Exact numbers remain intact
when wrapped; mobile table scrolling stays inside its container. The additional
public result screenshot has [separate provenance](evidence/live-2026-12-03/verification-4f599c4/additional-public-ui-capture.json).
Its first supplementary capture attempt expected `NOT OBSERVED` where the actual
report enum is `UNKNOWN`; only the capture-script assertion was corrected. No
application text or retained package was changed.

The historical browser separately passed 46 checks/18 exported-package CLI replays
at source `6c9246c1` before the harness correction. Its relevant application sources
are unchanged; that is a prior-source observation, not a relabeled final-source
local run. Final `4f599c4` CI independently reran the complete browser job.
The four fresh final-source EVM packages also passed separate CLI replay; those
are distinct from the browser's preserved sample downloads.

```bash
python scripts/test-outcome-workspace.py --local --out output/outcome-browser --live-package docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json
```

Use the already prepared pinned browser through `--chromium /tmp/chromium` only
where that path exists; ordinary CI installs its own pinned Playwright browser.
All screens here are local. This acceptance does not claim that Outcome Contracts
is deployed at the historical public Aftercheck origin. The older records below
remain unchanged historical observations.


## Final clean acceptance — 3 December 2026

The final application and refreshed controlled packages passed from a detached,
clean checkout at local commit `ded5bf1c0a2084da25f54aed074c2fa135a43ce4`, tree
`ea19bc62114251862d00fef6cf8927f5b7610e1d`. The completed run at **19:22:32 UTC**
records `workingTreeHasChanges: false`. Fresh `npm ci --ignore-scripts --no-audit
--no-fund` and committed-asset verification both succeeded.

The byte-identical public source is
[`72ada6637cade4b285721ab21eca91a15ca7f427`](https://github.com/denchik37/aftercheck/commit/72ada6637cade4b285721ab21eca91a15ca7f427).
Commit metadata changed during Git API publication; the independently verified
source tree did not. [The mapping](evidence/source-publication.json) preserves
that distinction without changing the original test record.

| Final measurement | Observed result |
|---|---|
| Browser | Chromium 152.0.7977.0, same pinned fallback binary documented below |
| Source graph digest | `603e09bfb85c215713bf4565298990a62a80696c38c4932de945a339a4792736` |
| Generated publication | 23 browser assets, 262,198 bytes |
| Executed browser checks | **46 passed** |
| Actual downloaded-package CLI replays | **6 passed**; all four desktop cases plus accepted at 390 and 320 px |
| Offline-interaction requests | **0** |
| Runtime errors / dialogs | **0 / 0** |
| Preserved actual screenshots | **9** |

The final checks include exact human token units alongside intact raw values,
using the qualified local token source/runtime provenance. Unobserved or
unqualified records remain raw-only. All four retained transaction identities
match the final clean EVM capture in readiness. Canonical preflight/outcome reports
and complete package objects matched the actual browser downloads in the offline
CLI process.

The [complete machine-readable summary](evidence/browser-final-summary.json)
retains source identity, all checks, network events, downloaded-file hashes and
parity results. Desktop and 320 px overview/comparison captures were opened and
visually inspected. Amounts remain exact when wrapped; horizontal table scrolling
is contained and the page does not overflow.

| Viewport | Overview | Result | Financial comparison |
|---|---|---|---|
| Desktop, 1360 px | [Screenshot](screenshots/desktop-overview.png) | [Screenshot](screenshots/desktop-results.png) | [Screenshot](screenshots/desktop-comparison.png) |
| Mobile, 390 px | [Screenshot](screenshots/mobile-overview.png) | [Screenshot](screenshots/mobile-results.png) | [Screenshot](screenshots/mobile-comparison.png) |
| Narrow mobile, 320 px | [Screenshot](screenshots/narrow-overview.png) | [Screenshot](screenshots/narrow-results.png) | [Screenshot](screenshots/narrow-comparison.png) |

The first-run and historical-regression record below is preserved as a separate
earlier observation. Neither local run establishes a deployed application or a
genuine Trading API response.

## First local acceptance — 3 December 2026

Both browser workflows passed against the actual local static application.
The Outcome Contracts run completed at **19:00:37 UTC**; the historical
transaction-workspace regression completed at **19:00:56 UTC**.

| Executed suite | Browser checks | Actual downloaded packages replayed by CLI | Offline interaction requests | Result |
|---|---:|---:|---:|---|
| Outcome Contracts | 46 | 6 | 0 | PASS |
| Historical transaction workspace | 46 | 18 | 0 | PASS |

Both suites recorded zero page errors and zero dialogs. Outcome Contracts was
tested at 1360, 390 and 320 px viewport widths. The historical suite used 1280,
390 and 320 px. Desktop, mobile and narrow screenshots were opened and visually
inspected, including the financial comparison table and existing inspector
navigation. Horizontal scrolling is contained within the comparison table;
the page itself did not overflow.

### Source and runtime identity

- Checkout HEAD: `3497c3ca097faefc3575da08ce226f09564dc293`.
- **Working tree was dirty.** That HEAD is the base revision, not a claim that
  the tested feature files were already committed. A final clean-revision run
  remains a separate release gate.
- Generated browser source digest:
  `ec97b58681e582c121db9e7fa63462d47b3cfd7446355c5f976808392db3f219`.
  This identifies the browser build's recorded TypeScript source graph and
  generator inputs; it is not a digest of every repository file.
- Observed browser version: **Chromium 152.0.7977.0**.
- Browser binary SHA-256:
  `0144b4a0f456005a8185bb6a4629e909c8dd1f162b557364aaf5f1b12d4c1dc6`.
- Binary supplier: pinned `@sparticuz/chromium@152.0.0`, installed with scripts
  disabled in a disposable directory outside the repository. The package is
  MIT-licensed and names [Sparticuz/chromium](https://github.com/Sparticuz/chromium)
  as its upstream. Its [published usage documentation](https://www.npmjs.com/package/@sparticuz/chromium/v/152.0.0)
  documents `executablePath()` with Playwright.
- Package tarball integrity:
  `sha512-ULl8f7LgwR9SaFRq7YqXEjZQoVlt+N1DAl5QgUiXDTtkqyNyLdSsbHAlSx+aya09xiv+EbBNyyok4+r2n4iQ6g==`.

The normal Playwright Chromium installation was attempted first and its official
CDN returned HTTP 403. The npm fallback supplied a working headless binary at
`/tmp/chromium`. Ordinary Playwright launch defaults were sufficient; no extra
serverless launch flags were used. This run does **not** claim to have used
Playwright's Chromium 151 binary. No runtime dependency was added to the app.

## What was exercised

The Outcome Contracts harness loaded all four actual isolated-EVM packages:
accepted, policy violation, changed transaction and required unknown reserve.
It recomputed the shared evaluator reports, compared actual raw amounts,
distinguished transaction binding from financial verdict, and replayed the
packages actually downloaded from the browser through the CLI. Canonical
preflight and outcome report bytes and complete package objects matched.

It also exercised policy-edit invalidation and new revisions; preserving a
proposal above the owner's maximum; inert imported text; malformed, duplicate-key
and unsupported JSON; quote refresh clearing dependent artifacts; exact
transaction preparation; matching execution-evidence imports; rejecting an
execution import for another policy; explicit replacement-hash history; and a
delayed file read that could not restore a superseded PASS.

After loading same-origin assets and each selected sample, browser networking
was disabled during imports, edits, registration and downloads. CLI replay used
`scripts/offline-guard.mjs`, which blocks common Node network entry points.
This is an application-level network control, not an operating-system sandbox.
These checks made no Trading API or public RPC request and performed no signing
or transaction submission.

## Commands and retained artifacts

With the optional browser executable already prepared:

```bash
python scripts/test-outcome-workspace.py --local --chromium /tmp/chromium --out output/outcome-browser-local
python scripts/test-browser-workspace.py --local --chromium /tmp/chromium --out output/historical-browser-local
```

In an environment where Playwright's pinned browser is installed, omit
`--chromium`. The normal CI installation remains
`python -m playwright install --with-deps chromium`.

Optional disposable npm fallback, from the checkout:

```bash
npm install --prefix ../browser-test-runtime --ignore-scripts --no-audit --no-fund --save-exact @sparticuz/chromium@152.0.0 --registry=https://registry.npmjs.org
cd ../browser-test-runtime
node --input-type=module -e 'import chromium from "@sparticuz/chromium"; console.log(await chromium.executablePath())'
```

Return to the Aftercheck checkout and pass the reported executable path using
`--chromium`. Record the observed browser version; package and browser version
strings are distinct.

Retained local artifacts, under ignored `output/`:

- `output/outcome-browser-local/summary.json`: all 46 checks, six replay
  comparisons, network ledger, source identity and browser version.
- `output/outcome-browser-local/{desktop,mobile,narrow}-{overview,results,comparison}.png`:
  nine screenshots. Mobile comparison captures are horizontally scrolled to
  show the prepared, actual and finding columns.
- `output/outcome-browser-local/{desktop,mobile,narrow}-accepted.json` and
  `desktop-{violation,mismatch,unknown}.json`: actual browser downloads,
  accompanied by CLI logs and replay directories.
- `output/historical-browser-local/workspace-results.json`: the historical
  regression's 46 checks and 18 exported-package replays.
- `output/historical-browser-local/{desktop,mobile,narrow}-landing.png` and
  the other scenario captures: 27 historical-workspace screenshots.

This acceptance establishes local application behavior and offline replay.
It does not establish a deployed site, live Trading API route compatibility,
public-chain runtime qualification, authenticated intent, or consensus finality.
