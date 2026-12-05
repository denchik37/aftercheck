# F5.1–F5.4 continuation — 5 December 2026

This early checkpoint is followed by the [complete implementation qualification](CONTINUATION_READINESS_2026-12-05.md) and [separate production registration/hosting addendum](REGISTRATION_AND_HOSTING_2026-12-05.md). Their later observations supersede open items below without rewriting these captures.

This addendum separates later registration and repository observations from the
original F5 implementation captures. It does not relabel synthetic tests as
provider acceptance. Final demo integration is deferred; the existing demo
record and retained captures are unchanged.

## Registration: a live, narrowly scoped result

At **17:07:33 UTC**, the public authorization endpoint accepted `control-tower`
with the exact development callback
`http://127.0.0.1:4173/circuit/linked`: HTTP 302 to a Circuit origin, with no known
OAuth error reported. A deliberately invalid client returned HTTP 400
`invalid_client`. The probe generated fresh state and S256 PKCE material for
each request, did not follow redirects and did not exchange an authorization
code. The application display name was not observed on an approval screen.

Evidence:

- [Executed CI job](https://github.com/denchik37/aftercheck/actions/runs/47545975253/job/145754555103).
- [Exact workflow source](https://github.com/denchik37/aftercheck/blob/6494d8c23a38580b41c73be0a3908d4d4eef92c4/.github/workflows/circuit-registration-observation.yml).
- [Sanitized observation](evidence/2026-12-05-continuation/registration-entry.json).

This qualifies **CI-01's development authorization-entry subcase**. CI-01's
production configuration and CI-02's genuine completed local linking remain
open. The check used two unauthenticated authorization requests, zero
authenticated partner requests and zero Paper starts. It does not consume the
60-request/two-start authenticated qualification allowance. Aggregate accounting
must still be reconciled before any subsequent genuine activity.

## Current repository and release baseline

The continuation inspected main and the release references before reconciliation:

| Reference | Observed SHA |
| --- | --- |
| `main` | `b32c7a0fbd583b1fe3678808f4dad1e326ac5453` |
| `release/accepted` | `b32c7a0fbd583b1fe3678808f4dad1e326ac5453` |
| `release/digitalocean` | `b32c7a0fbd583b1fe3678808f4dad1e326ac5453` |
| `release/previous` | `47b4acdabb78f0dfe6bbcc41ec7fea588767745d` |
| PR #52 head before reconciliation | `85df313afcd5c83dcf9c5fcaa3341423cd439043` |

The reconciliation commit
`2c30f7b75d8758d6a9c127505bb04e5440aab25b` combines that F5 head and main without
conflicts. At this addendum's preparation it was a candidate awaiting new
exact-source CI and public acceptance, not a deployed F5 release. Later release
records must identify their own actual tested and deployed source.

Inspection confirmed preservation of the dedicated static application,
`enabled:true` release policy, clean detached provider build, exact-source
promotion/rollback machinery, newer agent interfaces and disposable-EVM gas
correction. Public Circuit mode is offline replay. It does not make provider API
calls or advertise a live Connect action; the authenticated shell is excluded
from the static distribution.

A focused local review against the staged reconciliation ran:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test \
  test/circuit-*.test.mjs test/control-tower-transport.test.mjs \
  test/agent-tool-contract.test.mjs test/deployment.test.mjs \
  test/release-delivery.test.mjs
git diff --check
```

Result: **102 tests passed, zero failures or skips**; the whitespace check
passed. This was an uncommitted candidate check. It is not a replacement for the
full exact-source regressions, actual browser checks, EVM qualification or
release acceptance.

The full candidate `npm run verify` then passed **904 tests, zero failures or
skips**. A local browser attempt stopped before any check because the installed
Chromium wrapper had no executable; its `TargetClosedError` is an environment
failure, not a passed browser gate. Fresh committed-source browser/EVM CI and
actual public acceptance remain required.

## Intended hosted origin and remaining boundary

The current dedicated public origin is
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/`. The selected
production callback is exactly:

```text
https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked
```

The previous historical application at
`https://aftercheck-g4nsb.ondigitalocean.app/` remains separate. It is not the
Circuit production target. No new resource, backend deployment or cost is
established by this addendum.

The production callback was not included in the registration probe above.
Its provider allowlisting, secure hosted callback, persistent authority ledger,
proxy/log privacy and genuine hosted observation require separate qualification.
The current static release cannot retain a permit or perform a token exchange.
See the [current deployment runbook](DEPLOYMENT.md).

## Active acceptance checkpoint

| Workstream | Scope established by this addendum | Still required |
| --- | --- | --- |
| F5.1 | Live development authorization entry; current-main reconciliation | Exact-source combined regression, reviewed merge and actual release acceptance |
| F5.2 | Existing controlled-tested linking implementation and registered development entry | Owner approval in a browser that can reach the same loopback server, real callback/code exchange and empty-wallet observation |
| F5.3 | Existing controlled-tested Paper controls and portable replay | Genuine discovery, confirmed bounded start, activity, confirmed stop and actual private package replay |
| F5.3 cooperation | Existing partner evidence limitations remain explicit | A genuine agent consuming an actual structured decision; no inferred shared Paper capital |
| F5.4 | Dedicated production origin identified in current release configuration | Qualified authenticated compute/storage, exact production callback, release/rollback and genuine hosted acceptance |

The authenticated allowance remains **0/60 requests and 0/2 starts at the last
genuine checkpoint described here**. Controlled test requests are separate.
Retain the same durable accounting across restarts and environments; do not
create a second budget to work around consumed authority. No financial PASS,
shared-capital admission, real-money execution or provider endorsement follows
from this registration result.
