# F5.1–F5.4 qualification checkpoint — 5 December 2026

This is the historical `670e344` checkpoint. The later separate production
registration and authenticated hosting inspection are recorded in
[their own addendum](REGISTRATION_AND_HOSTING_2026-12-05.md); they do not change
the original capture identities below.

**Implementation `670e3445ab77a5e06d02264daef8adcdab397515` passed both complete
Verify workflows. Genuine Circuit linking, Paper activity and operational
hosting remain unqualified. Final demo integration is deferred.**

This record qualifies that implementation source and tree
`6b5c2f4897c8a19569f830f4bbce475655494073`. Later documentation-only commits do
not retroactively change capture identities. Actual static delivery is separately
evidenced by the served [`release.json`](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/release.json)
and its delivery workflow. No merge or subsequent deployment outcome is predicted
here.

The implementation is recorded in [PR #57](https://github.com/denchik37/aftercheck/pull/57)
through four focused commits: `7bcb6f8c`, `6ffb38fa`, `1f337b7e`, and `670e344`.
The [complete CI record](evidence/2026-12-05-continuation/ci-verification-670e344.json)
and [18-gate acceptance matrix](CONTINUATION_ACCEPTANCE_2026-12-05.json) contain
the source identities, commands, expected results, evidence, and limitations.

## Executed qualification

| Check | Actual result | Scope |
| --- | --- | --- |
| Root verification | 955 passed; no failures or skips | Controlled unit/integration and offline replay; includes 18 advisory-controller tests |
| PostgreSQL authority | 11 passed | Actual pinned PostgreSQL 17.12 container; verified test CA accepted, untrusted certificate refused |
| Circuit browser | 33 checks passed | Controlled synthetic upstream; actual callback, UI, download and replay behavior |
| Public distribution browser | 389 checks passed | Local static build; 14 native downloads/replays plus separate Circuit import/download/replay |
| Control Tower execution browser | 279 checks passed; 11 downloads | Actual disposable loopback EVM and independent reference agents |
| Agent-tool browser | 100 checks passed | Actual controlled agent participation on the disposable local EVM |
| Official SDK entry/client types | Passed | Pinned public declarations and TypeScript 5.9.3; no provider CLI, upload or hosted agent execution |

Both [push Verify](https://github.com/denchik37/aftercheck/actions/runs/47552547117)
and [PR Verify](https://github.com/denchik37/aftercheck/actions/runs/47552607737)
completed successfully. The PR tested merge revision
`70952deeda55fd133ca5630be04980c3e981a979`, whose tree equals the implementation
tree. Feature/PR delivery jobs were correctly skipped. The
[SDK typecheck](https://github.com/denchik37/aftercheck/actions/runs/47552547078)
also succeeded at exact source `670e344`.

Counts describe their named suites; included subsets must not be added again.
Original F1–F4 gates, historical inspector evidence and separately unresolved
live-network requirements retain their existing scope. Development failures and
fixes are preserved in the [sanitized findings record](evidence/2026-12-05-continuation/development-findings.json).
Earlier local-only traces are explicitly identified as private history in the
matrix, rather than represented as public repository files.

## What this implementation establishes

The optional integration has controlled-tested linking, strict provider
normalization, native agent/activity views, explicit financial evidence limits,
bounded Paper controls, and portable replay. The expanded public checks verify
source labels, unchanged treasury capital, absence of live controls in retained
mode, actual downloads, network-disabled replay and tampered-package rejection.
See the [reviewed browser evidence](evidence/2026-12-05-continuation/browser-670e344/observation.json).

Hosted preparation adds one durable qualification authority, one-way transfer,
database-backed readiness and a restricted runtime artifact. The exact
[`670e344` runtime manifest](evidence/2026-12-05-continuation/runtime-manifest-670e344.json)
binds **53 manifest entries, 54 files including the manifest, and 630,826 listed
bytes**. Its artifact digest is
`02b5eeb7a5f5a0e89d8d04ffa836cb99071c3121fe7debd7649f9503524c2943`.
Inventory and hashes were independently checked. No credentials, ledger state,
initializer CLI, signer, Anvil or operational treasury/coordinator runtime is
packaged. Hosted linking remains held; the artifact is not deployed.

The advisory controller remains disabled, unmounted, and excluded from the
hosted runtime and static browser graphs. Controlled tests consume only WAIT
with UNKNOWN/UNSUPPORTED findings, no reservation and no execution authority.
Actual provider process/session identity, scoped capability delivery and private
production adapters remain unqualified. There is no qualified owner-runnable
bootstrap sequence and no genuine Circuit agent-consumption claim. See
[the experiment's explicit hold](COOPERATIVE_EXPERIMENT.md).

## Registration and actual hosting checkpoint

The [retained public probe](evidence/2026-12-05-continuation/public-interface.json)
used app ID **`control-tower` for both URLs**. Its exact development entry,
`http://127.0.0.1:4173/circuit/linked`, returned HTTP 302. The historical pair
`control-tower` plus
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked`
returned HTTP 400 `invalid_request`. That error neither establishes its precise
cause nor qualifies a different production app ID or later registration change.
Those require their own source/probe addendum. Completed approval and token
exchange were not performed by this probe.

The [public Control Tower](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/)
has a separately accepted **static source `084cc9fa06682788384629e79c72d19c5449b3b2`**
checkpoint: 89 listed assets/90 total files, 366 actual HTTPS browser checks,
14 downloads/replays, and zero page/resource errors. Its
[delivery evidence](evidence/2026-12-05-continuation/main-084-public-delivery.json)
records actual byte comparison, browser execution and release refs. This static
experience does not retain Circuit permits or host an operational callback.
No operational Circuit service or PostgreSQL deployment is established here.

## Integration levels and unresolved dependencies

| Level | Result at this checkpoint |
| --- | --- |
| L1 — Secure linking | Partially achieved in controlled tests; genuine local and hosted linking blocked |
| L2 — Agent/activity visibility | Integrated controlled views and replay work; genuine authenticated observations blocked |
| L3 — Actual Paper observation | Blocked; no genuine session/activity/stop evidence |
| L4 — Supported financial proposal assessment | Unsupported by the qualified partner observation profile; coverage remains UNKNOWN/UNSUPPORTED |
| L5 — Genuine cooperation/capital coordination | Blocked; types and controlled controller behavior are preparation only |
| L6 — Independently verified execution/reconciliation | No qualified Circuit execution; public-chain and real-money qualification not authorized |

Genuine usage remains **0/60 authenticated requests and 0/2 Paper starts** in this
qualification continuation. The same authoritative allowance must be reconciled
before use. A provider fill/status cannot become an Aftercheck financial-policy
PASS, and Circuit Paper balances are never combined with native treasury capital.

Remaining operational gates require an owner-accessible browser reaching the
registered local runtime; a dedicated Paper-only approval with every
spending-enabled wallet unselected; separately qualified production app/redirect
configuration; and authenticated DigitalOcean access to inspect resources,
ingress, log privacy, secrets, database roles/durability and rollback. Console
inspection was blocked by HTTP 403. Any additional recurring resource cost needs
an exact owner-approved proposal; no new paid resources or charges were incurred.
The [hosting preparation](HOSTED_PREPARATION.md) and
[ledger runbook](LEDGER_OPERATIONS.md) describe the prepared boundary.

## Portable evidence

The retained [controlled browser package](evidence/2026-12-05-continuation/browser-670e344/circuit-browser/circuit-browser-package.json)
contains synthetic observations and recomputed coverage. From a reviewed checkout
containing this documentation, with Node 24 and the locked dependencies:

```sh
npm run circuit:replay -- docs/circuit/evidence/2026-12-05-continuation/browser-670e344/circuit-browser/circuit-browser-package.json
```

For replay with exact implementation `670e344`, first copy that package outside
the checkout, then use a clean checkout of `670e344` and supply the copied path.
These retained evidence files were added afterward; their documentation location
does not change their capture source. CI separately enforced Linux kernel network
denial and read-only process permissions during replay. Reproducibility does not
prove provider honesty or establish genuine provider activity.

Final demo integration remains a separate owner-deferred step. CI-18 qualifies
the claims in this implementation record only; no new storyboard, recording,
partner endorsement, sponsor acceptance or spending-protection claim is made.
