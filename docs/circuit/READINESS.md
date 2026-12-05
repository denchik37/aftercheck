# F5 Circuit readiness — 5 December 2026

## Continuation update

Current controlled acceptance is recorded in the
[F5.1–F5.4 readiness and 18-gate matrix](F5_1_4_READINESS_2026-12-05.md).
Exact source `c3a34bd406a87af398b80a7ef1719781afc7182a` passed complete push
and PR verification, including the corrected session-recovery regression.
That acceptance does not establish genuine provider linking or operational
DigitalOcean deployment.

The [F5.1–F5.4 continuation record](CONTINUATION_2026-12-05.md) and
[production registration record](REGISTRATION_AND_HOSTING_2026-12-05.md)
supersede this earlier record's pending-registration and historical-host
assumptions. Both exact development and production authorization entry points
have been observed live, with crossed-pair and invalid-client controls. Genuine
approval, callback exchange and Paper activity remain unexecuted. The later
[runtime hardening record](RUNTIME_HARDENING_2026-12-05.md) records native hosted
views, session cleanup, durable admission and the isolated operational asset
namespace. Current-main reconciliation is separate from the original controlled
implementation and its retained evidence.

The dedicated public origin is
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/`. Static publication
does not establish an authenticated Circuit service. Use the updated
[deployment runbook](DEPLOYMENT.md) for current URLs and local startup.

Final demo integration is deferred to a separate later workstream. The previous
demo material below remains a dated historical record; it is not acceptance of
a final presentation or an instruction to change the current storyline.

## Original implementation result

The optional Circuit integration is implemented and qualified against controlled
synthetic provider responses. It is not yet a genuinely linked or deployed
Circuit integration. Registration, owner approval, actual Paper activity and a
secure hosting topology remain unqualified. No authenticated Circuit requests,
genuine Paper sessions, public-chain transactions or deployment changes were
performed.

Implementation source:
[`b096d05b4b896d60db3c8d12096a12ec7c9de21f`](https://github.com/denchik37/aftercheck/commit/b096d05b4b896d60db3c8d12096a12ec7c9de21f).
Review: [PR #52](https://github.com/denchik37/aftercheck/pull/52).
The acceptance documentation is a later record of this implementation revision;
its addition does not change the original capture source.

The [machine-readable acceptance matrix](ACCEPTANCE.json) contains all CI-01–CI-18
gates, exact source, commands, independent expectations, actual results, evidence
digests, environments, CI links, limitations and deployment status. Unsupported
or unexecuted capabilities are not marked passed. Existing F1–F4 gates retain
their original meaning.

## What works in the qualified scope

- Account-link initiation, one-use code/PKCE callback processing and return to a
  clean URL through the actual authenticated HTTP service.
- Private per-session permits, empty-wallet admission, CSRF/origin/host checks,
  disconnect, explicit provider-side removal link, expiry and failure states.
- Bounded official-endpoint transport, exact decimal strings, strict identities,
  unknown enum handling, durable cooldown and cross-process budget admission.
- Explicitly confirmed Paper start/stop, durable unresolved-start handling and
  separate retained POST receipts. A stop with an error or changed agent cannot
  establish terminal cleanup.
- Native Control Tower integration views and an independent public replay mode.
  Catalog agents are not portrayed as running sessions. Circuit Paper capital
  never contributes to treasury capacity.
- Actual browser download, portable coverage recomputation, separate-process
  network-denied replay and tampered-package rejection. No provider status can
  become an Aftercheck financial-policy PASS.

These are tested software behaviors. The fixtures do not establish Circuit's
actual availability, account authorization, live agent behavior or honesty.

## Executed evidence

| Check | Actual result | Source and evidence |
| --- | --- | --- |
| Circuit unit, service, transport, OAuth and HTTP security | 58/58 passed | Clean implementation SHA; [actual output](evidence/2026-12-05/circuit-tests.txt) |
| Full root verification | 877/877 passed, no skips | Frozen implementation tree; exact-source CI runs below provide independent execution |
| Circuit browser workflow | 33 assertions passed | Clean SHA, real HTTP/UI, synthetic upstream; [record](evidence/2026-12-05/browser/acceptance.json) |
| Existing public Control Tower browser | 365 assertions, 14 actual downloads, 14 independent replays passed | Clean SHA; [summary](evidence/2026-12-05/public-control-tower-summary.json) |
| Original local-EVM Control Tower browser | 279 assertions and 11 actual downloads passed | Exact-source GitHub CI; disposable loopback execution, no public-chain transactions |
| Static release assembly | 90 files, 10,870,507 bytes, clean source | `node scripts/build-public-release.mjs`; static financial authority remains NONE |
| Public hostname observation | Homepage 200; `/release.json` 404; `/api/circuit/status` 404 | [Sanitized HTTP observation](evidence/2026-12-05/public-origin-observation.json); no deployed revision inferred |

Implementation CI:

- [Push Verify](https://github.com/denchik37/aftercheck/actions/runs/47505511942).
- [PR Verify](https://github.com/denchik37/aftercheck/actions/runs/47505609428).

Push Verify tested the exact implementation SHA. PR Verify tested merge revision
`67dbcdc349c854f2c14e727c516280ca535293f8`; its fetched Git tree equals the
implementation tree. Both runs completed successfully. Their job identities,
artifact digests and limits are retained in the [CI observation](evidence/2026-12-05/ci-verification.json).
The public-delivery job was skipped; no deployment took place. The full workflow
includes historical inspector/browser parity, F1–F4 financial regressions,
disposable local-EVM execution and the original Control Tower operator/browser
tests. A successful CI run is not hosted or genuine provider acceptance.

Local browser acceptance used Chromium 158.0.8127.0 from an isolated
`@sparticuz/chromium@158.0.0` test runtime, with the installed pinned Playwright
API. The normal Playwright download was unavailable in the local environment;
this runtime was not added to project dependencies. GitHub CI installs the
repository's pinned browser runtime independently.

The controlled Circuit browser ledger used nine synthetic upstream attempts and
one synthetic session. The genuine provider allowance remains **0/60 requests
and 0/2 sessions**. Those counters must not be conflated.

## Gate summary

| Gates | Acceptance |
| --- | --- |
| CI-01, CI-02, CI-04, CI-05 | Blocked: actual registration, approval and provider observations are unavailable |
| CI-03, CI-06, CI-08, CI-12–CI-15 | Verified controlled within the recorded synthetic/local scope |
| CI-07, CI-09–CI-11 | Outside the qualified observational profile; no favorable financial/cooperation/settlement claim |
| CI-16 | Local full root and public browser regression passed; independent CI records its own exact-source results |
| CI-17 | Blocked: authenticated hosting and real hosted Circuit workflow not established |
| CI-18 | Claims reviewed; Option C now, Option B conditional on genuine acceptance |

## Integration levels

| Level | Status |
| --- | --- |
| L1 — Secure account linking | Implemented and verified controlled; genuine local and hosted linking blocked |
| L2 — Agent/activity visibility | Implemented and verified controlled; actual account observations blocked |
| L3 — Actual Paper observation | Blocked; no genuine provider session was started |
| L4 — Supported financial proposal assessment | Unsupported for the selected partner projections; coverage reports UNKNOWN/UNSUPPORTED |
| L5 — Genuine cooperative feedback and capital coordination | Unqualified; no consumed advisory decision, common Paper pool or F3 reservation |
| L6 — Independently verified supported execution and reconciliation | Not authorized for real execution and not established by Paper observations |

## Reproduce the portable result

From the reviewed branch checkout containing this acceptance record (its later
documentation commit leaves implementation code unchanged):

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run test:circuit
npm run --silent circuit:replay -- docs/circuit/evidence/2026-12-05/browser/circuit-browser-package.json
```

For replay at the exact original implementation revision, first copy that
package outside the repository. Then check out
`b096d05b4b896d60db3c8d12096a12ec7c9de21f`, install the locked dependencies and
give `circuit:replay` the external package path. The evidence files were added
after capture and therefore do not exist in the original implementation commit.

The original [browser download](evidence/2026-12-05/browser/circuit-browser-package.json)
and [independent recomputation](evidence/2026-12-05/browser/circuit-browser-package.replay.json)
contain the same complete package. Formatting differs. The retained
[tampered package](evidence/2026-12-05/browser/tampered-circuit-package.json) must
exit nonzero; its [rejection](evidence/2026-12-05/browser/tampered-circuit-package.replay.stderr.txt)
also records successful Linux seccomp network denial.

For a complete browser reproduction, install the pinned requirements in
`test/browser-requirements.txt`, install Playwright Chromium, then run:

```sh
node scripts/build-public-release.mjs
python scripts/test-circuit-browser.py --public-directory build/public --out output/circuit-browser
python scripts/test-public-control-tower.py --expected-revision "$(git rev-parse HEAD)" --out output/public-control-tower
```

The Circuit harness injects a synthetic upstream into the real transport. It
never calls Circuit and never consumes the genuine qualification allowance.
Its independent replay subprocess denies network syscalls, permits file reads
only, and checks complete output equality. The browser also replays after its
network is disabled. See the [artifact manifest](evidence/2026-12-05/artifact-manifest.json)
for original byte digests.

The independent GitHub browser run is also retained as a
[CI acceptance record](evidence/2026-12-05/browser-ci/acceptance.json) and
[actual CI browser download](evidence/2026-12-05/browser-ci/circuit-browser-package.json).
Its complete replay was checked after downloading and verifying the CI archive.
It uses the same synthetic provenance; it is not a genuine Circuit observation.

[Desktop](evidence/2026-12-05/browser/desktop-activity.png) and
[mobile](evidence/2026-12-05/browser/mobile-activity.png) screenshots are controlled
synthetic tests. Keep that caption and the visible synthetic label when sharing;
never crop them into apparent proof of a genuine Circuit connection.

## Preserved development failures and corrections

1. The first full run passed 872 of 873 tests and failed the old exact public
   asset allowlist. The review added only the new Circuit files and separate
   budgets; it retained the original core/evidence allowlists and budgets.
2. Moving stop-agent identity rejection into transport made the stronger guard
   reject before the service error expected by one test. The assertion was
   corrected to the actual earlier error, with a durable-not-stopped assertion.
3. Controlled shutdown tests found duplicate closing of one SQLite connection;
   transport close is now idempotent and server shutdown still closes sockets.
4. An HTTP test used fetch, which normalized its Host header. A raw HTTP client
   now exercises the intended exact host/proxy rejection.
5. Adversarial review found token-header echo, escaped-token echo, nonterminal
   stop retry, stopped-with-error, changed stop-agent identity and transitive
   replay asset defects. Focused regressions accompany their fixes.

Earlier failed runs are not retrospectively relabeled successful. The final
source tests and their limits are recorded separately.

## Remaining owner/provider checkpoints

Confirm `control-tower` registration and exact acceptance of
`http://127.0.0.1:4173/circuit/linked`. Current provider documentation explicitly
names `localhost`; changing the host is not an implicit implementation choice.
Use the [local runbook](DEPLOYMENT.md), approve with every wallet unselected and
qualify one short public Paper strategy before expanding the test scope.

For hosting, establish actual current Aftercheck resources, source revision,
final origin, proxy and release mechanism. The repository currently describes a
static site. Its callback candidate is
`https://aftercheck-g4nsb.ondigitalocean.app/circuit/linked`, still provisional and
unqualified. DigitalOcean App Platform's ephemeral filesystem cannot preserve
the SQLite authority ledger; a reviewed durable alternative or an existing
authorized persistent host is required. No new resource or cost was authorized
by this record. Provider console access was unavailable during this work.

If the runtime restarts or authorization is lost during an unresolved action,
inspect and stop the actual session in Circuit. The application preserves
budget/uncertainty and does not invent a replacement account identity. Local
disconnect and logout do not stop agents or revoke provider authorization.

The next substantive acceptance checkpoint is one genuine wallet-free account
link, real agent/activity observation, explicit bounded Paper start/stop and a
reviewed actual provider package. That can qualify the conditional
[24-second Option B demo segment](DEMO.md). Current public claims remain Option C.
The [dated official event-rule check](DEMO.md#event-rules-checked-on-5-december-2026)
records the current deadline, human-narrated video constraints, prior-work and AI
disclosures, and sponsor requirements. Actual track and disclosure compatibility
remain owner decisions. No competition submission, feedback-form transmission
or sponsor-eligibility claim was made.
