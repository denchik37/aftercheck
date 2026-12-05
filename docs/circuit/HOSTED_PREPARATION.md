# Circuit hosted runtime preparation

## Status and scope

This is a **preparation and release-review procedure**, updated 5 December 2026.
The exact development and production registration pairs have been accepted at
Circuit's public authorization entry point. The operational Circuit service,
database provisioning, genuine account linking and additional recurring cost
remain unapproved or unexecuted as described below. Preparation scripts make no
DigitalOcean or Circuit requests and do not deploy resources. The container CI
harness pulls its pinned public build inputs and builds a disposable image; it
does not publish an image or change the existing static release configuration.

The intended application is `aftercheck-control-tower`, application ID
`39307ee1-94c3-4507-b085-f0919302bcbc`, with public origin
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app` and exact return URL
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked`.
The separate historical Aftercheck site is outside this preparation.
The current [deployment record](DEPLOYMENT.md) and
[public release procedure](../releases/PUBLIC_DELIVERY.md) govern the existing
static release; do not replace their accepted revision or release mechanism.

| Registration | App ID | Exact return URL |
| --- | --- | --- |
| Development | `control-tower` | `http://127.0.0.1:4173/circuit/linked` |
| Production | `control-tower-prod1` | `https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked` |

Both correct pairs returned HTTP 302 to a Circuit origin; both crossed pairs
returned HTTP 400. These are scoped observations from source
`f05becbfaac99698d019630c87701fd2f0bbd9b3`,
[workflow 47555508912](https://github.com/denchik37/aftercheck/actions/runs/47555508912),
retained in the [public registration probe](evidence/2026-12-05-continuation/production-registration.json).
The probe followed no redirect, submitted no approval and exchanged no code.
It establishes registration entry-point acceptance, not completed authorization.

The smallest proposed extension is one fixed Circuit service in the same
application, backed by an authorized managed PostgreSQL database. The static
viewer remains independently available. The service has no treasury executor,
signer, mutable Capital Coordinator, or generic upstream proxy. PostgreSQL holds
the qualification allowance and attempt history; it does not hold Circuit permits.
Permits and authenticated sessions remain in memory. Multiple service replicas are
not qualified by this design.

The [sanitized control-plane inspection](evidence/2026-12-05-continuation/do-control-plane-2026-12-05.json)
observed the existing application as Healthy in FRA1, with only the `control-tower`
static component, source `084cc9fa06682788384629e79c72d19c5449b3b2`, and a displayed
application estimate of **$0/month**. The attachment picker offered no existing
DigitalOcean database to attach. This is scoped to the inspected application and
available attachment inventory, not an account-wide resource or invoice audit.

| Proposed addition | Configuration | Additional base monthly cost |
| --- | --- | --- |
| Circuit service in the existing application | One fixed `apps-s-1vcpu-0.5gb` instance; no autoscaling | $5.00 |
| Managed PostgreSQL | PostgreSQL 17 Standard; FRA1; Basic Regular shared CPU; one 1 vCPU / 1 GB node; 10 GiB storage; displayed 22 connections; storage autoscaling off | $15.15 |
| Total | No additional standby or unrelated resource | **$20.15** |

The database price is an actual **unsubmitted** control-panel quote: $13 compute
plus $2.15 storage. The fixed service price follows current
[App Platform pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/).
Taxes and additional usage are excluded. Explicit owner cost approval has not
been received; no service or database was created, attached, upgraded or charged.
The [registration and hosting record](REGISTRATION_AND_HOSTING_2026-12-05.md)
preserves the observation and its limits. Recheck the quote before provisioning.
Approval of this cost does not establish the ingress or callback-privacy gates.

Managed PostgreSQL is the selected proposal for ongoing hosted operation.
DigitalOcean [recommends managed databases for production](https://docs.digitalocean.com/products/app-platform/how-to/manage-databases/)
and [does not provide built-in backups for development databases](https://docs.digitalocean.com/support/how-do-i-back-up-my-dev-database-on-app-platform/)
(official documentation rechecked 5 December 2026). A development database is not
qualified by this proposal. An ephemeral SQLite file cannot preserve the durable
grant through application replacement; see DigitalOcean's
[storage documentation](https://docs.digitalocean.com/products/app-platform/how-to/store-data/).
The existing local SQLite path remains available without new cloud resources,
provided it runs on the operator's own machine and the same ledger is retained.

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

## Prepare the executable container context

The container builder now generates an executable Dockerfile and restricted build
context from the exact clean source and its public release. The generated context
is separate from a built image, published registry manifest and running deployment.
From a clean checkout with locked dependencies installed:

```sh
node scripts/build-public-release.mjs
node scripts/circuit/prepare-hosted-container.mjs \
  --source-sha "$(git rev-parse HEAD)" \
  --public-directory build/public \
  --out build/circuit-container-review
node scripts/circuit/prepare-do-candidate.mjs \
  --container build/circuit-container-review \
  --out output/circuit-container-review/digitalocean-candidate.json
```

The builder creates the runtime internally and verifies each public file against
both the release manifest and tracked source. It rejects dirty source, additional
public files, altered instructions, symlinks, and dependencies copied into the
context. `circuit-container.json` binds the source SHA, source builders, runtime
artifact, public release, hosted shell, pinned base image and complete file list.

The generated Dockerfile pins the official Node 24.22.3 bookworm-slim image by
manifest digest. Its build stage installs the reduced production lock with
`npm ci --omit=dev --ignore-scripts`. Only the reviewed runtime, public artifacts,
hosted shell, entrypoint and production dependencies enter the final image. Files
are root-owned; execution uses UID/GID `1000:1000`. The fixed entrypoint selects
PostgreSQL, the approved production registration, HTTP port 8080 and a distinct
probe listener on 8081. It requires actual literal trusted proxy addresses and
private runtime secret bindings. It cannot start a second local SQLite grant.

`CIRCUIT_HOSTED_LINKING_ENABLED` defaults to `false`. Its existing explicit `true`
setting is reserved for a separately reviewed enablement after the actual hosted
gates pass. Generating an image or a candidate does not grant that approval.
Leave the platform's run-command override unset when using this image: overriding
the Docker entrypoint would bypass the prepared startup path. Require a verified
Linux/AMD64 image before DigitalOcean deployment, as specified by
[the container deployment documentation](https://docs.digitalocean.com/products/app-platform/how-to/deploy-from-container-images/).

### Native hosted views and pinned browser assets

The operational shell is derived from the verified public `index.html` by changing
its Circuit mode from replay to authenticated service. Its HTML and manifest are
retained separately in `hosted/circuit.html` and `hosted/circuit-shell.json`; the
original public `index.html` and `release.json` remain unchanged. The binding
identifies source, original index, release manifest, derived bytes, route and
callback return path. Native Agents, Operations and Activity consume the linked
Circuit state inside the same document, while the treasury remains the retained
public scenario. A hosted shell does not activate the local Capital Coordinator.

The canonical operational page is `/circuit/`; `/circuit` redirects to it. Its
relative browser assets and retained public evidence are served from the same
pinned backend artifact under `/circuit/`. The provider callback remains exactly
`/circuit/linked`, and protected API routes remain under `/api/`. Callback cleanup
returns to `/circuit/#integrations`. This namespace keeps later static-site
promotions and rollbacks from replacing the active operational page's browser
files. No permissive CSP, injected base element or alternative callback is needed.
Validate the actual namespace routing and every shared backend artifact hash at
release; a compatible file graph is still required inside the image. Independent
public root releases must not silently retarget these operational asset routes.

A controlled browser run at local source
`e58d6b52e694a801eff48378af83fd64ed3fec7d` passed 25 checks while deliberately
incompatible public-root artifacts were served. Its acceptance record digest is
`9153355cf63afe43224c3318ef3f9ce7c6f65c80d3d54c531c2b49d58a8d48ed`.
That check exercised the pinned namespace and retained-evidence replay; it was
not a DigitalOcean or genuine Circuit authorization test. The final combined
source still requires its own CI and hosted acceptance.

### Required actual container qualification

The Verify workflow runs the following harness on its existing Docker-capable
runner, after dependency installation. Use a fresh checkout: this harness creates
its own new `build/circuit-container` directory.

```sh
node scripts/circuit/container-ci.mjs
```

It actually builds the image, inspects source and runtime labels, checks artifact
hashes under UID 1000 with a read-only filesystem and networking denied, verifies
safe missing-configuration refusal, and checks exclusion of the initializer,
treasury, signer and source history. It makes no authenticated provider request,
starts no Paper session, pushes no image and provisions no infrastructure.
It retains `context.json`, `digitalocean-candidate.json` and `qualification.json`
under `output/circuit-container/`. A local image configuration digest is recorded
as such; it must not be presented as a published registry manifest digest.

The current accepted source must have its own successful CI record. The local
preparation checkpoint at `822eb13492da91d7d74bd10cfcd937ec351090cd` passed 17
focused container/runtime/shell tests and generated a verified context; Docker
was unavailable in that local environment. Those results do not prequalify later
source changes, a built image, an actual PostgreSQL deployment or hosted linking.

### Held additive DigitalOcean candidate

The candidate generator emits `HELD_INCOMPLETE_PROVIDER_CANDIDATE` with
`deployable: false`. It deliberately does not emit an applyable app specification.
It preserves the repository static-spec digest and existing release branch, and
describes only the proposed service, precise operational routes with
`preserve_path_prefix: true`, internal probe port and held environment settings.
The public `/` catchall remains the static component.

Actual cost approval, the current downloaded provider spec, a published immutable
image identity, initialized database authority, runtime secret bindings, ingress
trust, callback-log exclusion, internal probe isolation and release/rollback
acceptance remain unresolved fields. No proxy address, registry, database identity
or evidence hash is invented to make the candidate deployable. Neither this
candidate nor the review packet below may be submitted as a complete replacement
for the current application spec.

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

The packet binds the prepared public distribution and backend revisions and
requires identical bytes for every shared browser asset. Use the public artifact
embedded in the image for this comparison. The standalone Circuit shell is the
sole excluded shared-asset comparison because it has a separately bound entry
page. The older filesystem review accepts different source revisions only when
the complete shared browser graph still matches; the container builder requires
one exact source. Unknown files, altered hashes, stale public bytes or a changed
static app specification fail the review. The separately hosted public root may
later evolve without replacing the image's `/circuit/` files.

The service description is fixed to one instance, manual deployment, PostgreSQL,
and linking held. It names only `CIRCUIT_OPERATOR_ACCESS_CODE`,
`CIRCUIT_DATABASE_URL`, and `CIRCUIT_DATABASE_CA` as secret inputs. The CA variable
contains certificate text. `CIRCUIT_SOURCE_SHA` identifies the reviewed source,
`CIRCUIT_APP_ID` asserts `control-tower-prod1`, and
`CIRCUIT_HOSTED_LINKING_ENABLED` remains `false`. The container takes the inspected
literal peers through `CIRCUIT_TRUSTED_PROXY_ADDRESSES`; do not fill it from a
client-supplied header. The packet's filesystem-runtime command is descriptive,
not an override for the generated container entrypoint. Neither source environment
variables nor supplied evidence hashes replace verification of the released
build and actual infrastructure.

## Hosting boundaries that remain to be established

The actual platform configuration must preserve same-origin routing for the
canonical Circuit namespace, exact callback, authenticated session routes and
fixed Circuit API routes while retaining the existing static views. The candidate
uses the documented `preserve_path_prefix` field, which the provider control
panel alone does not configure; inspect the actual applied spec and live paths.
Only the Circuit component may receive its server-side secret configuration.

Hosted request admission requires an exact trusted socket peer, exact public Host,
and `X-Forwarded-Proto: https`; the server rejects `Forwarded` and
`X-Forwarded-Host`. Determine whether the actual platform can satisfy this contract
before configuring trust. Do not trust all container-network addresses or relax
the server based on a guessed ingress layout. If platform ingress cannot satisfy
the contract, hold the hosted feature and review a supported narrow adaptation.
DigitalOcean's [request-IP documentation](https://docs.digitalocean.com/support/where-can-i-find-the-client-ip-address-of-a-request-connecting-to-my-app/)
describes `do-connecting-ip` and `X-Forwarded-For`; it does not establish a stable
trusted socket-peer list or the required protocol-header overwrite behavior.
One observed address is not proof that the same trust boundary survives restart
or rescheduling. Qualify those lifecycle conditions without real authorization
material before accepting the configuration.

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
The provider's [runtime-log documentation](https://docs.digitalocean.com/products/app-platform/how-to/view-logs/)
describes application-emitted logs; it does not establish exclusion of callback
queries at the edge. The observed accepted production registration and a genuine
hosted linking test remain separate release gates.

## Minimal operations after the indispensable owner decisions

The owner must explicitly approve the stated additional base cost before any paid
resource is created. The other indispensable owner interaction is Circuit's
account/passkey approval when the qualified hosted page is ready, with no
spending-enabled wallet selected. Ordinary build, configuration, review and
deployment work can then proceed within that authorization; these are not requests
for repeated permission at each technical step.

1. Reinspect the current app and quoted resources, confirm the approved fixed
   sizes and cost, and preserve the downloaded complete current provider spec and
   rollback identity privately. The repository's historical static-only spec
   must not replace a later complete spec.
2. Resolve ingress peer/header behavior, direct-backend isolation and callback
   logging using supported provider controls and credential-free bounded checks.
   If a required property cannot be established, retain the hold and prepare the
   smallest precise provider question or reviewed adaptation. Cost approval does
   not authorize weaker trust or automatic linking.
3. Use the exact source whose required CI passed, including the actual container
   and integrated browser checks. Publish its reviewed Linux/AMD64 image only to
   an authorized registry, bind the resulting immutable registry manifest digest,
   and keep deployment manual. The current CI image is disposable and unpushed;
   registry identity/access is a separate unresolved deployment input.
4. Provision only the approved PostgreSQL resource and fixed service. Restrict
   database access to the application and any temporary authorized initializer
   source. Establish verified TLS, the separate limited runtime role, and one
   authoritative existing qualification grant using the ledger runbook. Do not
   supply an automatically injected administrator database credential to runtime.
5. Add only the reviewed service and operational routes to the actual full app
   spec. Preserve the static component, `/` route and release policy. Set
   `CIRCUIT_HOSTED_LINKING_ENABLED=false`, service-only runtime secrets, actual
   literal proxy peers, fixed instance count and internal probes. Validate the
   real provider schema before applying the amendment.
6. Verify actual HTTPS routing, pinned `/circuit/` assets and shell, source/image
   identity, protected operational endpoints, private probe isolation, failure
   behavior and unchanged database authority across restart and compatible code
   rollback. A static promotion/rollback must leave the operational namespace
   pinned. Do not test callback privacy using a real code or permit.
7. After those gates are recorded, explicitly enable linking through the existing
   runtime flag and have the owner complete the provider's required approval.
   Verify the empty-wallet Paper context before bounded observations. Any Paper
   start still requires its specific confirmation and subsequent verified stop.
   Preserve the original global 60-request/two-start allowance and cleanup reserve.

These are conditional deployment operations, not a record that they occurred.
No additional paid plan, replica, standby, registry charge or unrelated resource
is approved by this procedure. If provider access or a required platform control
needs owner action, describe that exact dependency rather than assuming it exists.

## Durable authority, restart, and rollback

Follow [the ledger operations runbook](LEDGER_OPERATIONS.md) for the one-way
SQLite-to-PostgreSQL transfer, stopping all previous writers, separate initializer
and runtime roles, verified TLS, and the actual controlled PostgreSQL test scope.
Do not initialize or reset the grant at application startup. The runtime package
deliberately omits the administrative transfer CLI.

Release or roll back only the service code against the same current authority and
a compatible schema. Keep its exact source/artifact/build identity and embedded
public-release identity in the restricted release record. Static and backend
releases remain separate; neither should silently retarget the other's source or
asset namespace. A schema mismatch or incompatible image browser graph is a hold,
not a reason to weaken checks.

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
  test/circuit-hosted-build.test.mjs test/circuit-container.test.mjs \
  test/circuit-hosted-shell.test.mjs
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
