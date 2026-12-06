# Control Tower — public retained-evidence experience

**Many agents. One treasury. One mandate.**

The public build presents **Tomorrow Is Payday** through the five existing
product views: Overview, Mandate, Agents, Operations and Evidence. It uses
unchanged downloads from an actual controlled local EVM recording and the same
F1, F2 and F3 financial evaluators as the full local application. Browser
verification recomputes complete reports and checks them against the retained
results. It does not merely display a supplied verdict.

[Open public Control Tower](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/).
The [original Aftercheck app](https://aftercheck-g4nsb.ondigitalocean.app/) stays at
its historical submission URL. These are separate static applications. This
document describes the public build's supported behavior; exact deployment and
external acceptance identities are recorded in the
[DigitalOcean operations guide](../DIGITALOCEAN_DEPLOYMENT.md). Compare the full
source SHA in Control Tower's `release.json` with its corresponding acceptance
record. A successful provider build alone is not complete financial acceptance.

## A short workspace journey

1. Open Overview. The initial recorded mandate preserves 400,000 TEST-IN from an
   accepted 1,000,000 balance, leaving 600,000 for strategies. All amounts are
   disposable test-token units. Payroll, suppliers and buffer are fictional.
2. Use **Review recorded mandate**, then **Inspect recorded strategy scope**.
   From Agents, select **Inspect Clock's preparation**. Clock's original
   quote satisfies the owner requirement, but the prepared call permits output
   8,000 TEST-OUT below it. The original advisory DENY remains in the history.
3. Use **Follow recorded fresh preparation**, then follow the attention actions
   for Echo and Tide within the native Agents workspace.
   An operator requested fresh preparation under the unchanged owner policy.
   Clock holds 400,000; Echo's 350,000 request is refused against 200,000 remaining;
   Tide's 200,000 request fits. The three distinct requests total 950,000.
4. Open **Compare a separate adverse execution**. This recomputes the
   separate actual adverse experiment. Its matching successful transaction meets
   encoded protection but violates the stricter owner minimum. It never replaces
   the canonical Clock operation. The isolated test explicitly overrode denial;
   ordinary cooperating clients do not do so.
5. Use the contextual return to the same treasury checkpoint, then follow
   **Inspect recorded handoff** and **Inspect recorded execution**. The receipt
   still retains Clock's full hold. **Review recorded reconciliation** adopts the qualified 600,000
   balance, closes only Clock's incorporated hold, retains Tide's 200,000 and
   leaves zero capacity after the 400,000 reserve.
6. Open Evidence. The three questions link directly to the original operation,
   capital and conformance packages. Select **Recompute this finding**, or
   import the downloaded file. Download the complete recomputation and compare
   it with an independent offline command-line replay.

The guide selects actual original checkpoints; no timer, animation or new label
manufactures agent activity. Every displayed financial quantity comes from the
shared evaluators. UI code only formats canonical raw-unit integer strings.
The persistent summary remains attached to Alex's treasury during a separate
case inspection. **Recorded history** below the views exposes all eight original
checkpoints for advanced inspection. Refresh and browser back/forward restore
the selected view, checkpoint, operation and return context. **Reset viewing**
returns this tab to the opening record and never resets an actual ledger.

This describes the F6 source candidate. Compare the served source with its
acceptance record before assuming the revised controls are publicly deployed.

## What is interactive

| Public capability | Actual behavior |
| --- | --- |
| Five connected views | Navigate the retained treasury, mandate, agents, operations and evidence |
| Recorded checkpoints | Recompute and select prefixes of the original committed coordinator history |
| Financial inspection | Decode original prepared actions, compare four distinct output quantities, inspect findings and identities |
| Browser verification | Recompute complete operation, capital and conformance packages in a dedicated worker |
| Original downloads | Preserve exact source bytes, package identities and SHA-256 values |
| File import | Validate bounded local JSON without uploading its contents |
| Fresh start | Reset only the current tab's selected view/checkpoint and imported result |
| Existing Aftercheck tools | Preserve the historical inspector, Outcome Contracts and saved-report viewer |

There is **no hosted coordinator, mutable treasury, wallet, signing service,
executor or financial acquisition endpoint**. New mandate authoring, client
runs, reservations and execution observation remain in the
[full local application](README.md). Browser replay does not renew historical
freshness, establish current capacity or grant execution authority.

## Evidence and independent verification

The canonical recording's source is
`219fa2df0a457c360d857aea57e38ba2dd223635`, captured on 4 December 2026. A later
public viewer release has its own source identity; it does not rewrite the
evidence's source, original times or history. The primary evidence is accompanied
by separately labeled positive, adverse, missing-evidence, mismatch and synthetic
conformance diagnostics. See the exact [curated input registry](../../scripts/public-evidence-inputs.json).

The shared-capital export contains the frozen policy and original event history.
It excludes the separate authoring database. The fictional 250,000 payroll,
100,000 supplier and 50,000 buffer breakdown is narrative context; the exported
policy independently binds its 400,000 reserve. It does not prove real company
liabilities or a dollar valuation.

Use the full `sourceSha` from the served `release.json`:

```sh
git clone https://github.com/denchik37/aftercheck.git
cd aftercheck
git checkout --detach FULL_RELEASE_SOURCE_SHA
npm ci --ignore-scripts --no-audit --no-fund

# Disconnect networking; substitute the paths to the actual downloaded files.
npm run tower:replay -- operation current-operation-package.json
npm run tower:replay -- capital current-capital-package.json
npm run tower:replay -- conformance current-conformance-package.json
```

The replay command installs network-entry-point guards and does not import the
live coordinator. Release acceptance additionally runs a separate process under
a Linux seccomp filter that rejects networking syscalls and Node read-only
filesystem permissions, then compares the **complete** browser and independent
outputs. This distinction between application guards and actual test isolation
is retained in the acceptance report.

Browser replay works after its reviewed worker modules are loaded even when
networking is disconnected. Downloading a package or opening a new page still
needs its static assets. No service worker or background cache is installed.

## Build and public boundary

Run `npm run verify` and the established complete browser/EVM checks before a
release. `npm run build:public` assembles an explicitly allowlisted static tree
under `build/public`. It requires Node 24 and a clean source revision, verifies
asset/source hashes, and emits deterministic `release.json` containing the full
source SHA and hashes of every other output file. The provider receives only
these reviewed files. It does not receive session stores, credentials, the local
operator transport, source maps or executor code.

The local developer option `node scripts/build-public-release.mjs --allow-dirty`
creates a conspicuously labeled uncommitted preview. Automatic release validation
rejects such a candidate. The same build without that option is used in CI and
DigitalOcean.

`npm run test:public -- --expected-revision FULL_SHA --out output/public-local`
serves the completed static build on loopback and exercises it in fresh browser
contexts. Adding `--url https://aftercheck-control-tower-p5fhe.ondigitalocean.app/` performs
actual external HTTPS acceptance; local results cannot stand in for that gate.

Public imports have an 8 MB limit, strict shared JSON/schema/integrity validation,
one computation per tab and a 45-second worker limit. Rejected imports clear
previous results. Expected rejection leaves the healthy preloaded worker
available for another offline import. Timeouts terminate the worker. Metadata
and package retrieval are bounded same-origin GET requests; imported URLs are
inert. Independent visitor tabs have no shared mutable application state.

The browser CSP restricts scripts, workers, styles and connections to the same
origin. The application uses no credentials, cookies, browser storage, arbitrary
URL proxy or live RPC. Server-session authentication, CSRF, tenant database
isolation and restart recovery are **not applicable to this static scope**;
they are not claimed as passed hosted-runtime tests.

## Limits

Coordination is cooperative advisory accounting, not an onchain lock or spending
enforcement. Receipt-scoped findings are not complete state or consensus proofs.
Hashes identify bytes, not original consent, independent chronology or source
honesty. Missing and conflicting evidence remains unknown. No production
protection, external human audit, sponsor endorsement or competition eligibility
is established by this public demo. Actual competition requirements and required
disclosures remain a separate release decision.
