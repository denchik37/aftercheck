# Circuit deployment boundary and runbook

**Updated 5 December 2026: the dedicated public Control Tower release is static;
hosted Circuit linking remains unqualified.** The registration entry point for
the exact development callback has been observed successfully. A completed
account authorization and token exchange remain separate gates. See the
[dated continuation record](CONTINUATION_2026-12-05.md) for the source-bound
registration result, reconciled baseline and remaining acceptance work.

## Repository baseline

[`../../.do/app.yaml`](../../.do/app.yaml) and the
[deploy template](../../.do/deploy.template.yaml) describe the dedicated
`aftercheck-control-tower` application and `control-tower` Static Site, build
`build/public`, and `release/digitalocean` source branch.
[`release-policy.json`](../../.do/release-policy.json) has `enabled: true` at the
reconciled baseline. Its exact-source CI, public acceptance and rollback checks
must be preserved. The static release branch is not an implicit backend release
or authorization to deploy new components.

The [public-delivery runbook](../releases/PUBLIC_DELIVERY.md) remains authoritative
for the existing retained-evidence release. Its hostname is
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/`. The intended exact
production callback is
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked`.
Provider allowlisting of this callback and genuine hosted account linking have
not been established by the development registration observation. Preserve
`http://127.0.0.1:4173/circuit/linked` as the development callback.

The separate historical application at
`https://aftercheck-g4nsb.ondigitalocean.app/` is not the F5 deployment target.
Do not repurpose it or manually advance release references. The current public
application may expose offline Circuit evidence replay; it must not advertise
account connection until the authenticated backend is separately qualified.

## Local use

Use Node 24 and the existing locked dependencies. Circuit-only development does
not require the local EVM execution harness:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check:circuit
npm run circuit -- --ledger output/circuit-private/qualification.sqlite --port 4173
```

The process creates private ledger storage and prints the local operator code
only to the private startup terminal. Open `http://127.0.0.1:4173/circuit` and sign
in. On the existing initialized Control Tower, enable the same panel using:

```sh
npm run tower -- --session output/tower-demo-01 --port 4173 --circuit-ledger output/circuit-private/qualification.sqlite
```

For the standalone service's Overview, Mandate, Agents, Operations, Evidence and
inspector navigation, build the complete retained-evidence release from a clean
checkout and supply it explicitly:

```sh
npm run build:public
CIRCUIT_SOURCE_SHA=$(git rev-parse HEAD) npm run circuit -- --ledger output/circuit-private/qualification.sqlite --port 4173 --public-directory build/public
```

Without `--public-directory`, `/circuit` and its authenticated integration still
work, but the other application screens are not served. The existing local
Control Tower already serves those screens and needs no separate public build.

Run only one service on that port. Use the same qualification ledger across
restarts; do not create fresh files to evade consumed limits. The registered
numeric-loopback callback passed the public authorization-entry check described
in the [continuation record](CONTINUATION_2026-12-05.md). An alternate `localhost`
URL is a different exact registration; do not substitute it. The browser
approving Circuit must reach the same local process at `127.0.0.1:4173`.
A remote browser's loopback address is not the operator's machine.

For genuine linking, approve with every wallet unselected.
Inspect the returned empty-wallet connection before any Paper test. Use explicit
refresh, start one confirmed Paper-compatible public strategy, inspect bounded
activity, stop it and retain the actual stop response. No automated test in this
repository authorizes or performs a real-money operation.

## Requirements for hosted operation

The narrow Circuit server supports an explicit HTTPS public origin behind known
trusted proxy addresses. Hosted startup requires a protected
`CIRCUIT_OPERATOR_ACCESS_CODE`; it is not printed. `CIRCUIT_SOURCE_SHA` identifies
the deployed source. A verified public release can be supplied with
`--public-directory`; only its checked manifest files are served.

Before enabling it on an existing authorized Aftercheck host, establish:

1. The actual resource, current deployment, final HTTPS origin, exact registered
   callback, source SHA and recoverable previous deployment.
2. One authoritative durable request/attempt ledger. Repeated linking,
   restarts, replacements and concurrent callers must preserve the same grant.
3. Operator authentication, secure cookies, a verified trusted proxy boundary,
   same-origin routing and an inaccessible direct backend.
4. No query-string, authorization-header, request-body or provider-token logging
   at either application or proxy. The callback has no third-party resources;
   its final navigation is clean and sends `Referrer-Policy: no-referrer`.
5. Real hosted link/cancel/expiry/reconnect tests, genuine provider observations,
   controlled Paper start/stop, download and network-disabled replay on the exact
   released SHA. Build success and a reachable homepage do not close this gate.
6. A rollback which preserves consumed budgets and uncertain attempts. Restart
   intentionally forgets in-memory permits; it does not revoke Circuit access or
   stop provider agents.

The server never imports the local treasury executor, disposable signing keys,
Anvil or mutable Capital Coordinator. Existing static replay may remain public;
operational Circuit routes require authentication.

## DigitalOcean storage and cost decision

DigitalOcean's [current storage documentation](https://docs.digitalocean.com/products/app-platform/how-to/store-data/)
states that App Platform local files disappear on deployment/container
replacement and each replica has a separate filesystem; persistent volumes are
not supported. Consequently, putting this SQLite ledger in an App Platform
container would reset qualification authority and is **not an accepted hosting
configuration**. A single replica does not fix replacement durability.

| Candidate | Required work | Cost/authorization status |
| --- | --- | --- |
| Existing dedicated Aftercheck runtime with persistent private filesystem | Verify actual resource and proxy, keep one durable ledger, run hosted acceptance | Availability and marginal cost unknown; do not assume such a resource exists |
| App Platform web service plus a persistent transactional database | Implement and qualify a durable budget-store adapter; preserve atomic admission and uncertain attempts | New resources and charges require a concrete approved configuration |
| Existing static site | Publish only reviewed viewer/replay assets | Cannot handle OAuth token exchange or store a provider permit |

[Official pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)
reviewed on 5 December 2026 lists `apps-s-1vcpu-0.5gb` at **$5/month** and a
512 MB development database at **$7/month**. Their **$12/month sum** is an
illustrative development configuration before applicable extra charges, not an
account-specific quote, authorization or implemented deployment plan. The
[database guide](https://docs.digitalocean.com/products/app-platform/how-to/manage-databases/)
describes dev databases as development-only and recommends managed databases for
production. The current SQLite implementation has no PostgreSQL adapter.

Do not treat object storage snapshots as an atomic cross-worker budget ledger or
ship a temporary writable container merely to make the callback appear live.
The next hosting step is actual account/topology inspection followed by the
smallest reviewed configuration that preserves these boundaries.
