# Circuit deployment boundary and runbook

**Updated 5 December 2026: the dedicated public Control Tower release is static;
hosted Circuit linking remains unqualified.** The registration entry points for
the exact development and separate production callbacks have been observed successfully. A completed
account authorization and token exchange remain separate gates. See the
[dated continuation record](CONTINUATION_2026-12-05.md) for the source-bound
registration result, reconciled baseline and remaining acceptance work.

The continuation adds a PostgreSQL ledger, one-way transfer of the existing
qualification allowance, database-backed readiness, and an exact-source runtime
packager. These are implementation and controlled-qualification results;
no database or hosted Circuit service has been provisioned. Hosted account
linking is held by default. See [hosted preparation](HOSTED_PREPARATION.md) and
[ledger operations](LEDGER_OPERATIONS.md) before selecting any runtime topology.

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
Its separate registered app ID is **`control-tower-prod1`**, display name
**Control Tower Production-1**. The unchanged development app is **`control-tower`**
with `http://127.0.0.1:4173/circuit/linked`. The
[later fixed public probe](evidence/2026-12-05-continuation/production-registration.json)
returned HTTP 302 for both correct pairs and HTTP 400 for both crossed pairs.
The earlier HTTP 400 concerned the development app ID used with the production
URL. These observations establish authorization-entry acceptance only; genuine
approval, token exchange and hosted linking remain separate gates.

The CLI selects the known registration from the exact origin. Optional
`CIRCUIT_APP_ID` asserts that selected identity; a mismatched or unknown ID fails
before opening the authority store or contacting Circuit. Neither registration
creates a new request/session allowance. Preserve the single original grant
across local and hosted qualification.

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

With a complete public release supplied, `/circuit` redirects to the canonical
`/circuit/` operational page. Its scripts, workers, styles and retained evidence
load exclusively from that backend's verified `/circuit/` namespace. The exact
registered callback remains `/circuit/linked`; after processing it, the service
returns to `/circuit/#integrations`. The public root can advance independently
without replacing the operational browser graph. The eventual hosted ingress
must preserve this namespace, the exact callback and the fixed `/api/` routes.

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

For the first genuine qualification, select an actual catalog entry only after
its returned Paper compatibility and simple behavior have been inspected. The
operator must confirm that specific start. Use one session and a three-minute
observation window, with at most three explicit activity reads during that
window. Stop the session at the deadline even if it produced no useful event,
then retain the stop response and make at most one follow-up read where the API
exposes terminal status. Absence from the active-session list alone does not
prove termination. An empty
activity page is an honest incomplete qualification; it does not justify another
start automatically. A failed or uncertain stop requires recovery of that same
recorded session and cannot be reported as successful termination. All genuine
calls and attempts use the original ledger, including relinking and cleanup.

Download the resulting provider package for private inspection and independent
replay. Its Paper provenance must remain visible. Review account-associated
observations before publishing them; a replay result alone does not establish a
genuine provider event or a supported financial-policy outcome.

## Requirements for hosted operation

The narrow Circuit server supports an explicit HTTPS public origin behind known
trusted proxy addresses. Hosted startup requires a protected
`CIRCUIT_OPERATOR_ACCESS_CODE`; it is not printed. `CIRCUIT_SOURCE_SHA` identifies
the deployed source. A verified public release can be supplied with
`--public-directory`; only its checked manifest files are served.

The PostgreSQL runtime selects `--database postgres` and takes its verified-TLS
connection from protected `CIRCUIT_DATABASE_URL` and, where required,
`CIRCUIT_DATABASE_CA` certificate text. It refuses to open against an absent or
incompatible grant. Initialization is a separate operator-only transfer and
never runs at service startup. Use a distinct restricted runtime database role.
Code rollback must keep the same current authority data.

Both the CLI and programmatic hosted constructor disable linking by default.
The hosted enablement flag may be changed only after the actual security,
registration and resource gates are established. Readiness checks database
authority but makes no Circuit requests. An optional separate probe listener
must be internal-only in the eventual provider specification. Memory-only
permits and browser sessions are intentionally forgotten on restart; consumed
requests and unresolved attempts persist in PostgreSQL.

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
| App Platform web service plus a persistent transactional database | PostgreSQL adapter and restricted runtime preparation are implemented; actual account/proxy/storage/release qualification remains | New resources and charges require a concrete approved configuration |
| Existing static site | Publish only reviewed viewer/replay assets | Cannot handle OAuth token exchange or store a provider permit |

[Official pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)
reviewed on 5 December 2026 lists `apps-s-1vcpu-0.5gb` at **$5/month**. The
[managed PostgreSQL calculator](https://www.digitalocean.com/pricing/managed-databases)
lists a one-node 1 GiB / 1 vCPU / 10 GiB configuration at **$15.15/month**.
With a static component inside the paid app, the provisional total is
**$20.15/month** before applicable overages and taxes. The authenticated control
plane currently displays **$0.00/month** for the static application; the earlier
$3 allowance was not actual spend. The database quote form confirmed PostgreSQL
17 Standard, FRA1, one 1 GB/1 vCPU node and 10 GiB storage at **$15.15/month**, with
storage autoscaling disabled in the unsubmitted proposal. The $5 service remains
a public-plan price pending its final account-specific configuration. The
provisional additional monthly cost is therefore **$20.15**. Explicit owner
approval remains required; no resource was created or charge incurred. See
[the current observation](evidence/2026-12-05-continuation/do-control-plane-2026-12-05.json)
and [registration/hosting addendum](REGISTRATION_AND_HOSTING_2026-12-05.md).
The
[database guide](https://docs.digitalocean.com/products/app-platform/how-to/manage-databases/)
describes dev databases as development-only and recommends managed databases for
production. The cheaper development database is not the proposed production
authority store. An already authorized compatible persistent resource could
change the incremental cost, but its existence must be inspected.

Do not treat object storage snapshots as an atomic cross-worker budget ledger or
ship a temporary writable container merely to make the callback appear live.
The account inspection established a static-only app and no available database
to attach. The next hosting step is the reviewed additive service/database
configuration, cost approval, and actual ingress, privacy and hosted acceptance.
