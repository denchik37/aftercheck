# Outcome Contracts acceptance — live qualification continuation

**3 December 2026.** Source-bound live observations, controlled execution,
synthetic adversarial tests and deployed behavior remain distinct. The
[earlier controlled acceptance record](ACCEPTANCE_CONTROLLED_2026-12-03.md)
is preserved verbatim. Current source, request totals and release levels are in
[READINESS.md](READINESS.md).

## Delivery gates

| Gate | Current evidence and status | Remaining boundary |
|---|---|---|
| G0 — Baseline | **Verified.** Authenticated main/PR/source inspection; fresh 513-test prior-feature baseline; current official API/source review; genuine route and provider observations | Historical facts do not grant new execution authority |
| G1 — F1 semantic freeze | **Verified in implemented scope.** Full quote/action identity, explicit public profile revision, qualified debit bound, assessment references, durable attempt journal and settlement facts | Append new profile revisions; do not silently reinterpret old records |
| G2 — Controlled loop | **Verified controlled.** Four real fresh local swaps, independent integer expectations, negative/unknown cases and offline replay | Clock-skew regression, corrected four-swap run and clean browser rerun passed at `4f599c40` |
| G3 — Release candidate | **Verified engineering release candidate.** Genuine quote, supported public action semantics and integrated application/CLI | OB-08 public execution and actual hosted release remain separate gates |

## F1 acceptance matrix

| ID | Requirement | Evidence / status | Material qualification |
|---|---|---|---|
| OB-01 | Strict policy/intent, exact raw units, frozen revisions | **Verified.** Existing immutable schemas plus environment/profile/assessment references and append-only journal tests | Locally recorded identity/time does not authenticate consent |
| OB-02 | Actual Trading API acquisition | **Verified live scoped.** Original phase01–04 requests/responses, router header, times and ledgers retained | Earlier mainnet credential check has no retained raw response and is not public-profile evidence |
| OB-03 | Complete prepared-action semantics | **Verified live scoped and controlled.** Genuine 602-byte `/swap` action plus actual full-byte local EVM execution | Embedded `0x0004` sweep form, other commands/paths remain unsupported |
| OB-04 | Financial preflight | **Verified.** Original caps, recipients, tokens, encoded protection, freshness, deadline, prerequisite and public-state checks; actual latest deadline DENY retained | Inspection does not establish simulated readiness; no favorable public account result claimed |
| OB-05 | Execution binding and attempts | **Verified controlled / adversarial.** Exact chain/from/to/value/data, retained metadata, replacements, uncertainty, stale revisions and duplicate-domain associations | No global coordinator or network-wide deduplication claim |
| OB-06 | Controlled execution | **Verified controlled.** Four actual swaps with receipts and prepared-action binding | Anvil clock-race repair verified with actual negative-control and corrected transactions; public execution not substituted |
| OB-07 | Supported post-outcome reconciliation | **Verified controlled; public safeguards tested with synthetic observations.** Independent raw expectations, success with violation, reserve UNKNOWN, conflicts, proxy continuity and extra-event rejection | No actual public matching execution package yet; receipt evidence is not a full state proof |
| OB-08 | Prospective public-testnet lifecycle | **Blocked on indispensable owner inputs and external authority.** | Need actual account/policy, freshly compatible exact action, external execution, coherent collection and replay |
| OB-09 | Portable independent replay | **Verified for retained controlled/live records.** Recomputed reports, hashes and offline CLI; eight actual browser downloads and four fresh controlled packages replayed at `4f599c40` | Phase 02's original malformed-quote report requires its exact source; preserved parser-fix exception is explicit |
| OB-10 | Browser and agent integration | **Verified local application and shared agent/CLI interfaces.** Shared adapter/engine, full preparation/evidence journey, stale association protection | Local application acceptance is separate from deployment |
| OB-11 | Authority/privacy/resources | **Verified scoped.** No verifier signing/broadcast, single-use grants, durable ledger, explicit publication review, retained secret-free captures | Engineering review is not an independent security audit |
| OB-12 | Existing regression | **Verified at public source `4f599c40`.** 602 tests and complete CI; earlier independently executed historical/CRE demos and browser 46/18 at `6c9246c1`; original four local v1 packages preserved | Original live phase 02 parser behavior remains exact-source only |

## Executed evidence and failures

[The live archive](evidence/live-2026-12-03/archive-index.json) preserves acquisition
sources and byte-identical artifacts, including unfavorable original assessments.
The latest package is a real read-only probe, with no registered transaction.
Its supported decoder/preflight-runtime findings do not make its execution outcome
supported or complete: no execution was observed.

The independently reproduced public-source comparison passes 24/24 checks. The
initial Permit2 mismatch is retained alongside the exact public compiler-input
reproduction that resolved it. USDC implementation/library reproduction has an
explicit metadata-only exception; financial evaluation pins the complete actual
runtime bytes. See [PUBLIC_PROFILE_SOURCES.md](PUBLIC_PROFILE_SOURCES.md).

Two concrete false-positive paths were independently reproduced and repaired:

- A public USDC Approval log was incorrectly admitted by inherited local behavior.
  The public profile now rejects all events outside its exact two Transfers and
  one Swap; unsupported effects remain null.
- A matching metadata trailer could coexist with missing retained API preparation
  correspondence. That absence now produces `preparationSource: UNKNOWN` and
  `AWAITING_REQUIRED_INPUT`, even when other synthetic state is favorable.

The public proxy boundary requires both sides of the containing block, linked
library identities and an exact block-scoped upgrade query. Missing observations,
conflicts and upgrade-and-restore never qualify effects. These are source/EVM and
honest-complete-provider assumptions, not cryptographic state proof.

Final verification also preserves the real phase 03 CI chronology failure and the
phase 04 browser-harness assertion failure. Their remedies affect isolated test
execution and assertions; the verifier's chronology, financial and uncertainty
requirements stay intact. Final source-specific logs and artifact hashes are retained in the
[verification archive](evidence/live-2026-12-03/verification-4f599c4/README.md).

## Final executed checks

Functional source `4f599c40955634999b84d8f7b6e813e9a443b607`, tree `002c1c7fbe811949e298b8e7201bcc01d942ed57`,
passed [complete Verify CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405). Independent local checks used a fresh clean
checkout and recorded all 548 tracked source hashes. Actual results:

| Check | Result and source |
|---|---|
| TypeScript, reproducible assets, complete Node suite | 602/602, no failures or skips at `4f599c40` |
| Actual local chronology regression | One deliberately early actual inclusion reproduced; corrected real inclusion passed at `4f599c40` |
| Fresh controlled operations | Four actual swaps, independent integer/balance expectations, original reports matched at `4f599c40` |
| Fresh controlled packages | Four complete exports independently replayed offline; exits 0/2/3/3 |
| Outcome browser | 59 checks, eight complete actual download/CLI comparisons, zero offline requests/errors/dialogs at `4f599c40` |
| Earlier independent historical regression | Historical/outcome/CRE demos and historical browser 46 checks/18 replays at `6c9246c1`; those dependencies unchanged |
| Earlier independent source/metadata review | 14 proof tests, 24/24 runtime checks, linked-library match and full 602-byte metadata format executed on local EVM at `6c9246c1` |
| Final functional CI | All three jobs SUCCESS; repeats complete regression/browser/EVM and actual metadata/clock experiments |

The original phase 03 and phase 04 Verify failures remain linked in the live record;
final success does not erase their failed results. Independent local and CI
execution evidence retain their own transaction hashes, times and source SHA.

## Reproduction

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm run demo
npm run demo:outcomes
npm run cre:demo
node --import ./scripts/offline-guard.mjs --experimental-strip-types bin/outcome.mjs replay docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json output/live-replay
```

The last command intentionally exits 3 for the incomplete operation while
reproducing the captured DENY preflight. It performs no network request and does
not refresh quote, allowance, expiry or finality. Use the exact source 4e14a875 for
phase 02's original supplied malformed-quote report. Actual browser-download
commands and screenshots are recorded in [BROWSER_ACCEPTANCE.md](BROWSER_ACCEPTANCE.md).
