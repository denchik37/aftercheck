# Outcome Contracts browser acceptance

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
