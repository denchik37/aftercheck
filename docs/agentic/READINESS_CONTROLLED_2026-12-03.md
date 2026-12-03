# Outcome Contracts readiness

This is an independently dated product upgrade, begun on **3 December 2026**.
It does not change the dates or claims of the earlier event submission.

## Baseline — checkpoint 0

- Authenticated repository: `denchik37/aftercheck`, public, owner has push permission.
- Current `main`, verified through GitHub and a fresh clone:
  `0f837b3188ac9c888cb38f50939cf351653753dc`.
- No open pull requests were returned at the baseline check.
- Baseline GitHub [Verify](https://github.com/denchik37/aftercheck/actions/runs/42322729247)
  and [Optional CRE](https://github.com/denchik37/aftercheck/actions/runs/42322729179)
  both completed successfully at that SHA.
- Fresh local Node `24.22.3`: `npm ci --ignore-scripts`, `npm run verify`,
  and `npm run demo` succeeded. The suite executed **346 tests, 346 pass,
  0 fail, 0 skipped**. Historical PASS / VIOLATION / reserve UNKNOWN replayed
  with CLI exit codes 0 / 2 / 3 and identical retained evidence digest.
- The existing evaluator is `0.2.0`; its `aftercheck.evidence.v1`,
  `aftercheck.policy.v1`, and `aftercheck.report.v1` remain unchanged.
- Latest recorded public-browser acceptance covers source
  `f4fac3b8b7a3680aaef362c76de39e3d1df65fdd`; this session has not redeployed
  or reauthenticated the hosting provider. See the historical deployment record.

## External qualification ledger

At checkpoint 0, neither `AFTERCHECK_UNISWAP_API_KEY` nor
`AFTERCHECK_RPC_URL` was available in the execution environment.

| Resource | Authorized ceiling | Actual external attempts | Result |
|---|---:|---:|---|
| Trading API | 25 read-only requests | 0 | Credential unavailable; no live response claimed |
| Public blockchain RPC | 150 read-only requests | 0 | No configured authorized endpoint |
| Public transactions / approvals | None | 0 | Not authorized |
| Deployment or paid services | None | 0 | Not authorized |

Public documentation retrieval, package downloads, fake-transport unit tests,
and disposable local EVM calls are recorded separately from these live budgets.

## Clean functional checkpoint

### Public source identity

Publication used the authenticated GitHub Git Data API because the local shell
had no Git push credential. That interface recreated commit metadata and parent
identifiers, so the local test commit IDs differ from the public commit IDs.
**Each complete source tree and file mode was preserved exactly and independently
read back from GitHub.** Original execution/browser records retain their actual
local identities. [The complete publication mapping](evidence/source-publication.json)
provides the explicit correspondence; no test was backdated or relabeled.

| Actual tested source | Public equivalent | Identical Git tree |
|---|---|---|
| Clean Node/EVM: `f7f91857ae4e0c912d29f6959262f04ee04c7164` | [`18454aa26505678242fe191dfab820796db95987`](https://github.com/denchik37/aftercheck/commit/18454aa26505678242fe191dfab820796db95987) | `1241753a9d19079a90d7fc5c50a8773497157bdf` |
| Final clean browser/records: `ded5bf1c0a2084da25f54aed074c2fa135a43ce4` | [`72ada6637cade4b285721ab21eca91a15ca7f427`](https://github.com/denchik37/aftercheck/commit/72ada6637cade4b285721ab21eca91a15ca7f427) | `ea19bc62114251862d00fef6cf8927f5b7610e1d` |

### Actual local execution

The complete functional checkout is local commit
`f7f91857ae4e0c912d29f6959262f04ee04c7164`, exact tree
`1241753a9d19079a90d7fc5c50a8773497157bdf`. It was tested from a detached,
clean checkout using fresh installs of both lockfiles with `--ignore-scripts`.
Node 24.22.3 verification passed **513/513 tests**, zero failures/skips;
TypeScript and committed browser-asset reproduction passed. The historical demo
reproduced its three expected results and optional CRE replay its five appendices.
[Actual clean logs](evidence/clean-node-verify.txt) and
[acceptance details](ACCEPTANCE.md) preserve the evidence.

The retained four-case local execution ran **3 December 2026,
19:13:25.853–19:13:31.272 UTC** at that same clean commit. The harness recorded
42 source-file SHA-256 values and verified they did not change during execution.
It revalidated and freshly compiled pinned public Solidity sources. Its ledger
contains **275 explicitly counted local harness reads**, including **80 successful
outcome-collector reads**. This is separate from internal tooling traffic and the
unchanged external budgets of **0 Trading API / 0 public RPC**. The disposable
local chain was shut down after capture.

The [execution record](../../examples/outcomes/execution-record.json),
[runtime comparison](../../examples/outcomes/runtime-source-comparison.json) and
[execution log](evidence/local-evm-execution.txt) contain actual identities. These
local transaction hashes are not public explorer links.

| Case, chain 31337 | Actual transaction hash | Block | Bound outcome |
|---|---|---:|---|
| Accepted | `0x0ce0f821e58a728a315cc9a1628aefc295ec337e7e8611e0838f863dc0b855a2` | 15 | MATCH / SUCCEEDED / PASS |
| Owner minimum violation | `0xbaccb0903f7ded06b013546356a0ac273536e7c4fc7f5e99edeabb6665c8c058` | 16 | MATCH / SUCCEEDED / VIOLATION |
| Changed recipient | `0x2b585ea8b7d2f732346815e43fb2bcd21c8005fd36cd042af1692365fa0ec406` | 17 | MISMATCH / SUCCEEDED / UNKNOWN |
| Required reserve | `0xa55d65c46ab243c9f50624a046ce39939ae8a85ae66bfe0698832ffcbacf20d9` | 18 | MATCH / SUCCEEDED / UNKNOWN, PARTIAL evidence |

Every input is `1000000000000000000` raw units. Independent outputs are respectively
`996999005991991025`, `996997017979937173`, `996995029973829448`, and
`996993041973667825`. See [DEMO.md](DEMO.md) for owner minimums, exact encoded
protection, the deliberate denial/uncertainty overrides, and separate actual-policy
versus bound-operation findings.

## Delivery matrix

| Capability | Actual implementation and executed evidence | Source identity | Deployed | Remaining risk / next gate |
|---|---|---|---|---|
| Historical Router02 inspector and optional CRE | Preserved; full 513-test regression and historical/CRE demos pass | Clean functional checkpoint above | Historical release only | No new hosting verification claimed |
| Immutable policy and agent intent | Strict schemas, exact values, snapshots, frozen bindings/revisions; 19 contract tests | Clean functional checkpoint | No | Local labels/times do not authenticate consent |
| Read-only Trading API adapter | Fixed endpoints, router pin, limits, cancellation, attempt/secret handling; 20 transport tests and acquisition tests | Clean functional checkpoint | No | No genuine response, public pair or actual route qualification |
| Prepared-action conformance | Complete 2.1.2 decoding, one-command allowlist and exact binding; 24 router and 31 engine tests | Clean functional checkpoint | No | SAFE API output may include excluded commands; public runtime unqualified |
| Controlled prospective lifecycle | Four actual operations, independent raw oracle, runtime checks; 35 reconciliation and 17 collector tests | Clean checkpoint and retained execution record | No | No public consensus or arbitrary reserve proof |
| Portable replay | Full packages, semantic recomputation, 15 package tests and separate-process CLI replays | Clean checkpoint; final packages captured from it | No | Retained observations do not authenticate sources or refresh validity |
| Browser operation journey | Final clean run: 46 checks/6 actual downloaded-package replays, 0 offline requests/errors/dialogs, 9 screenshots; historical regression 46 checks/18 ZIP replays | Clean local commit `ded5bf1c0a2084da25f54aed074c2fa135a43ce4`, tree `ea19bc62114251862d00fef6cf8927f5b7610e1d`; [actual summary](evidence/browser-final-summary.json) | No | Local Chromium152 acceptance only; no public hosted or live API claim |
| Security/confidentiality/provenance | Two confirmed transport issues fixed with regressions; publication scan and upstream source/license review | Functional checkpoint and review documentation | No | Engineering review, not an independent audit |

## Release levels

The final refreshed records also passed **513/513 Node tests** at the clean
browser/evidence checkpoint above. [The actual log](evidence/final-records-verify.txt)
and [desktop/mobile screenshots](BROWSER_ACCEPTANCE.md#final-clean-acceptance--3-december-2026)
complete local acceptance. The browser source digest is
`603e09bfb85c215713bf4565298990a62a80696c38c4932de945a339a4792736`.

| Level | Achieved status | Scope |
|---|---|---|
| 1 — Engineering foundation | **Achieved within the qualified controlled profile** | Immutable contracts, adapter, preflight and exact prepared semantics. Live public/API compatibility remains unqualified. |
| 2 — Complete controlled lifecycle | **Achieved** | Actual isolated execution, binding, reconciliation, export and independent replay, including negative/unknown cases. |
| 3 — Prospective public-testnet demonstration | **Not achieved** | Needs genuine API quote, qualified public route/runtime, separately authorized external transaction and collected package. |
| 4 — Hosted interactive experience | **Not achieved** | New application has not been deployed or tested on the public origin. |

## Owner actions and continuation

1. Make `AFTERCHECK_UNISWAP_API_KEY` and an authorized read-only
   `AFTERCHECK_RPC_URL` available to the local acquisition process. Keep credentials
   out of chat, Git, exports, browser assets and command history. Remaining initial
   ceilings are 25 Trading requests and 150 public RPC reads; used counts are zero.
   Record all actual attempts across processes and any later authorization.
2. Freeze a new Sepolia instruction for the actual intended test account/pair and
   acquire one bounded quote. Retain the raw route/preparation. Verify actual
   supported commands, token behavior, pool and pinned public runtimes before
   reviewing a new trusted registry entry. An official address alone is insufficient.
3. If compatible, obtain separate authorization for external test-wallet approvals
   and execution. Register the actual hash, collect and replay. If extra commands
   or token behavior cannot be qualified, retain the unsupported/incomplete result.
4. Separately authorize hosted release after exact-source CI and PR review.
   [Deployment instructions](../DIGITALOCEAN_DEPLOYMENT.md#outcome-contracts-deployment-boundary--3-december-2026)
   distinguish provider metadata, public byte identity and application acceptance.

Continuous conformance monitoring and atomic shared-capital reservations are
[future interfaces](NEXT_FEATURES.md), not implemented services. The
[continuation handoff](CONTINUATION.md) starts at the remaining live qualification
gate without reopening earlier event eligibility or claiming production assurance.
