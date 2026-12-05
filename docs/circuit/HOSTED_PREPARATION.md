# Circuit hosted runtime preparation

## Status and scope

This is a **preparation and release-review procedure**, dated 5 December 2026.
It does not establish a deployed Circuit service, a provisioned database, accepted
production registration, genuine account linking, or an approved additional cost.
The scripts below make no DigitalOcean or Circuit requests and cannot deploy a
resource. They leave the existing static release configuration unchanged.

The intended application is `aftercheck-control-tower`, application ID
`39307ee1-94c3-4507-b085-f0919302bcbc`, with public origin
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app` and exact return URL
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked`.
The separate historical Aftercheck site is outside this preparation.
The current [deployment record](DEPLOYMENT.md) and
[public release procedure](../releases/PUBLIC_DELIVERY.md) govern the existing
static release; do not replace their accepted revision or release mechanism.

The smallest proposed extension is one fixed Circuit service in the same
application, backed by an authorized managed PostgreSQL database. The static
viewer remains independently available. The service has no treasury executor,
signer, mutable Capital Coordinator, or generic upstream proxy. PostgreSQL holds
the qualification allowance and attempt history; it does not hold Circuit permits.
Permits and authenticated sessions remain in memory. Multiple service replicas are
not qualified by this design.

This proposed topology requires actual account/resource inspection and explicit
approval of its additional recurring cost before provisioning. An existing static
site is not evidence that these resources already exist. Obtain an account-specific
quote from [App Platform pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)
and [managed PostgreSQL pricing](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/).
Do not substitute a development database or an ephemeral SQLite file to avoid that
decision. DigitalOcean's [storage documentation](https://docs.digitalocean.com/products/app-platform/how-to/store-data/)
describes the local filesystem and its replacement behavior; the durable grant
must survive application replacement.

## Prepare an exact-source runtime

Use a reviewed clean checkout, Node 24, and the locked build dependencies. Run the
normal verification and generated-asset checks first. From that exact checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/circuit/prepare-hosted-runtime.mjs \
  --source-sha "$(git rev-parse HEAD)" \
  --out build/circuit-runtime
```

The destination must be new and below `build/` or `output/`. The builder rejects
an incorrect revision, tracked modifications, ordinary untracked files, symlinks,
hard-linked source files, unsupported imports, unexpected dependency graphs, and
generated browser files that fail their existing digest bindings. It uses a fixed
source allowlist and creates a deterministic manifest, `circuit-runtime.json`.

| Included | Boundary |
| --- | --- |
| Circuit server, transport, callback, ledger adapters, and schema/replay dependencies | Fixed reviewed source paths, with bounded static import checks |
| Circuit shell and existing replay browser assets | Exact bytes bound to the existing browser manifests |
| Minimal `package.json` and production lock | `pg@8.23.1` and its reviewed locked transitive graph; no build/test dependency tree |
| License and artifact manifest | Exact source SHA, source package/lock digests, builder digest, per-file byte counts and hashes |

The artifact excludes repository history, tests, governance material, deployment
credentials, initialization/transfer CLI, ledger state, exported private evidence,
local disposable keys, Anvil, and the operational treasury/coordinator runtime.
The shared transport currently imports the SQLite adapter, so its implementation
is included; no SQLite file or SQLite authority is packaged. The prepared hosted
service command selects PostgreSQL explicitly.

The manifest declares ledger schema version `1`, paper-only operation, no financial
execution authority, and hosted linking held by default. Its digest covers the
manifest definition and complete file inventory; the manifest is not included in
its own file list. This establishes reproducible byte bindings. It is not a
signature, provider attestation, dependency audit, or evidence that these bytes
are running on DigitalOcean.

Review the artifact before dependency installation. The review procedure rejects
extra files, including `.env` and `node_modules`. A final runtime image or approved
platform build must use only this reviewed artifact as its application input and
install the production lock with lifecycle scripts disabled. Record the final
image/build identity separately from the source and artifact digests. The full
repository must not become the final service filesystem merely because it was
available to the build stage.

No deployable Dockerfile or DigitalOcean app-spec amendment is supplied here:
the actual ingress, internal health-check routing, log controls, build mechanism,
and resource identities must first be inspected. A guessed specification would
not establish those boundaries. Final packaging must pin the reviewed Node 24
runtime identity and preserve this allowlist rather than broadening its contents.

## Prepare a held review packet

`scripts/circuit/prepare-hosted-release.mjs` accepts a private qualification record,
the unmodified runtime artifact, and a separately built clean static release.
It emits a **nondeployable review packet**, not a DigitalOcean app specification.
It cannot enable linking, create a database, change routes, or modify the accepted
static pipeline.

Only after the following inputs have been established by actual inspection:

```sh
node --experimental-strip-types scripts/circuit/prepare-hosted-release.mjs \
  --runtime build/circuit-runtime \
  --public-directory build/public \
  --qualification output/circuit-private/hosted-qualification.json \
  --out output/circuit-private/hosted-review.json
```

The private input has schema `aftercheck.circuit-hosted-qualification-input.v1`
and exactly these fields. Preserve the underlying restricted observations; a
well-formed hash alone does not establish a claim or grant approval.

| Field | Required input |
| --- | --- |
| `applicationId`, `publicOrigin` | The application and origin stated above; substitutions are rejected |
| `backendSourceSha`, `staticSourceSha` | Exact 40-character source identities from the reviewed artifacts |
| `runtimeArtifactDigest`, `staticAppSpecSha256` | SHA-256 of the runtime definition and unchanged current `.do/app.yaml` |
| `trustedProxyAddresses` | One to sixteen observed exact IP addresses; no wildcard, CIDR, or unspecified address |
| `proxyQualification` | Restricted evidence digest, exact public Host, `https` forwarded protocol, absence of `Forwarded`/`X-Forwarded-Host`, and verified inaccessible direct backend |
| `callbackPrivacy` | Restricted evidence digest and confirmed exclusion of query strings, request bodies, and authorization headers from relevant logs |
| `internalProbe` | A distinct permitted port and restricted evidence digest proving its internal-only exposure |
| `linkingEnabled` | Must be `false`; an attempt to enable it is rejected |

The schema and nested field spellings are defined in the script. It intentionally
has no provision for secret values. Store private inputs outside Git and public
release artifacts. The output is created with mode `0600`; it remains a private
operational review record even though it contains only secret names.

The packet binds the exact static and backend revisions and requires identical
bytes for every shared browser asset. The standalone Circuit shell is the sole
excluded shared-asset comparison because the static viewer has its own entry
page. Different source revisions are acceptable only if the complete shared
browser graph still matches. Unknown files, altered hashes, stale static bytes,
or a changed static app specification fail the review.

The service description is fixed to one instance, manual deployment, PostgreSQL,
and linking held. It names only `CIRCUIT_OPERATOR_ACCESS_CODE`,
`CIRCUIT_DATABASE_URL`, and `CIRCUIT_DATABASE_CA` as secret inputs. The CA variable
contains certificate text. `CIRCUIT_SOURCE_SHA` identifies the reviewed source;
`CIRCUIT_HOSTED_LINKING_ENABLED` remains `false`. Neither source environment
variables nor supplied evidence hashes replace verification of the released
build and actual infrastructure.

## Hosting boundaries that remain to be established

The actual platform configuration must preserve same-origin routing for the
Circuit page, exact callback, authenticated session routes, and fixed Circuit API
routes while retaining the existing static views. Inspect the provider's actual
route-matching and path-rewrite behavior; this procedure does not assume it.
Only the Circuit component may receive its server-side secret configuration.

Hosted request admission requires an exact trusted socket peer, exact public Host,
and `X-Forwarded-Proto: https`; the server rejects `Forwarded` and
`X-Forwarded-Host`. Determine whether the actual platform can satisfy this contract
before configuring trust. Do not trust all container-network addresses or relax
the server based on a guessed ingress layout. If platform ingress cannot satisfy
the contract, hold the hosted feature and review a supported narrow adaptation.

The separate probe listener serves only `GET /livez` and `GET /readyz`. It must be
reachable solely by the verified internal health-check path and must not receive
public ingress. Readiness checks the durable ledger and reports a sanitized
status and source identity. It does not establish Circuit availability, valid
registration, safe proxy logging, genuine account linking, or the absence of
unresolved provider activity. A successful build, process start, or health probe
cannot close CI-17.

Callback credentials must be excluded from ingress, proxy, application, analytics,
and error logs before linking is enabled. Validate the real logging behavior and
retention controls without using actual authorization material as a test marker.
The application's own sanitization cannot remove secrets retained upstream.
Circuit's acceptance of the exact production return URL and a genuine hosted
linking test remain separate release gates.

## Durable authority, restart, and rollback

Follow [the ledger operations runbook](LEDGER_OPERATIONS.md) for the one-way
SQLite-to-PostgreSQL transfer, stopping all previous writers, separate initializer
and runtime roles, verified TLS, and the actual controlled PostgreSQL test scope.
Do not initialize or reset the grant at application startup. The runtime package
deliberately omits the administrative transfer CLI.

Release or roll back only the service code against the same current authority and
a compatible schema. Keep its exact source/artifact/build identity and the
compatible static release identity in the restricted release record. Static and
backend releases remain separate; neither should silently retarget the other's
source. A schema mismatch or incompatible browser graph is a hold, not a reason
to weaken checks.

Do not restore an earlier ledger or restart a retired local copy to accompany an
application rollback. That can repeat already consumed requests or Paper starts.
An uncertain database restore requires reconciliation and an operational hold,
as described in the ledger runbook. Rolling back an application cannot roll back
Circuit activity.

Application replacement forgets memory-only permits and browser sessions. It
preserves the database grant and unresolved attempts, requires supported
relinking, and does not revoke Circuit authorization or stop provider agents.
Retain an explicit owner recovery procedure for outstanding Paper activity.

## Reproducible preparation checks

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test \
  test/circuit-hosted-build.test.mjs
```

The focused suite exercises deterministic artifacts, an actual offline
production-only dependency install and packaged CLI import resolution, source
and symlink rejection, import/dependency expansion rejection, generated asset
integrity, held/manual review semantics, origin/proxy/privacy checks, extra private
file rejection, and static/backend incompatibility. Its proxy and privacy records
are explicitly controlled test inputs, not observations of DigitalOcean.

The test uses the dependency cache populated by the locked `npm ci`; it cannot
download missing packages during its offline-install check. Record the actual
result and final source SHA alongside the full CI outcome. These tests qualify
preparation behavior only. CI-17 and genuine hosted linking/observation remain
unestablished until their exact released environment is exercised and retained.
