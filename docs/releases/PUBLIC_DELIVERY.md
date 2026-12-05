# Verified public delivery and recovery

## Release status and scope

The public application origin is
[https://aftercheck-control-tower-p5fhe.ondigitalocean.app/](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/).
The configuration in this change publishes the **retained-evidence browser
verification** experience. A source change, successful CI, or an enabled switch
is not evidence that the provider has deployed it. Record the actual initial and
second public acceptance results in the dated release record before claiming
automatic delivery is operational.

The reviewed `.do/release-policy.json` initially contains `enabled: false`.
It deliberately prevents promotion until the provider is connected to the release
branch and the first public release has been accepted. The initial switch state
is implementation configuration, not a report of current provider settings.

This publication contains browser code and approved retained evidence. It does
not host a mutable treasury coordinator, SQLite database, signing service, EVM
RPC server, public Trading API gateway or private operator session. Local
coordinator and disposable execution capabilities remain in the independently
reproducible local application. Historical evidence is not current capital or a
fresh execution.

## Exact source and publication boundary

The dedicated `aftercheck-control-tower` app has one `control-tower` **Static
Site** component. The separate historical `aftercheck` app and its original
[submission URL](https://aftercheck-g4nsb.ondigitalocean.app/) are preserved.
Never apply this specification to the historical app. The build uses Node 24,
checked in `.nvmrc`, and the repository root as its source directory. Its strict
release assembly command is:

```bash
node scripts/build-public-release.mjs
```

DigitalOcean adds untracked buildpack directories before invoking the build.
The saved provider command and both app specifications therefore run this same
strict builder in a detached clean worktree at the bound source SHA, and copy
only its completed `build/public` output. The original clean-source guard is
unchanged. Existing output and destination symlinks are refused. The exact
provider command and the two preserved initial build failures are recorded in
[the provider deployment record](CONTROL_TOWER_PROVIDER_2026-12-05.md).

`scripts/build-public-provider.mjs` provides a separately tested wrapper with
tracked-source checks, manifest/inventory/hash validation, staged output and
temporary-worktree cleanup. It is not the active provider command yet: the first
deployed source predates that file. Keep the reviewed inline command while any
accepted or previous rollback source lacks the wrapper. A future cutover requires
both source identities to contain it and an actual provider rebuild; a repository
specification alone does not change the provider's saved configuration.

Only `build/public` is published. The builder copies an explicit public allowlist
and emits deterministic `release.json`; it does not publish the repository root
or local runtime files. The index is `index.html`; `/inspector.html`,
`/outcomes.html` and `/report-viewer.html` preserve the existing entry points.

`PUBLIC_RELEASE_SOURCE_SHA` is a build-only value from DigitalOcean's documented
`${_self.COMMIT_HASH}` binding. It must be a full Git SHA. It is not a credential.
The manifest records the exact source SHA, application version, supported mode,
and the size and SHA-256 of every other output file. CI independently builds that
same source and compares the complete manifest and each public file byte for
byte. A public manifest is an inspectable content identity, not a provider-signed
attestation. Record the provider deployment ID separately.

The generic-Git deploy template preserves the same static build but cannot itself
establish a GitHub integration webhook. For continuous delivery, use the GitHub
source in `.do/app.yaml` and the existing authorized repository connection.
Any additional provider account authorization must be handled separately.

## One-time initial deployment

1. Inspect the dedicated Control Tower app, current deployment and full source
   SHA, static-only cost and environment configuration. Preserve its prior
   specification. The historical Aftercheck app is a separate preserved resource,
   not a recovery target or an app to repurpose.
2. Keep the delivery policy disabled. Merge the reviewed release implementation
   after its required checks. Wait for `Verify` to complete its `test`, `browser`
   and `outcome-evm` jobs successfully on that exact merged SHA.
3. Select an exact source with its own completed successful main-push `Verify`
   run. It may be an earlier verified main ancestor, recorded separately from
   the acceptance workflow's revision. Create `release/digitalocean` at that
   source. Apply the static-site specification to the dedicated Control Tower
   app, with this branch and `deploy_on_push: true`.
   The initial configuration change is a deliberate provider setup action.
4. Inspect the actual provider deployment. From a separate browser context, run
   the public acceptance harness at the exact source:

   ```bash
   python3 scripts/test-public-control-tower.py \
     --url https://aftercheck-control-tower-p5fhe.ondigitalocean.app/ \
     --expected-revision FULL_VERIFIED_SOURCE_SHA \
     --out output/public-control-tower
   ```

5. Accept the initial release only after public source/asset identity, product
   interaction, download/replay, negative cases and applicable security checks
   pass. Record its full source, workflow ID, provider deployment ID and evidence.
6. Follow [initial acceptance](INITIAL_ACCEPTANCE.md): dispatch **Accept initial
   public release** from a separately verified `main`, naming the exact deployed
   source and its completed successful main-push Verify run. The workflow repeats
   the public byte/browser checks and atomically creates `release/accepted` and
   `control-tower/FULL_VERIFIED_SOURCE_SHA` with absence leases. Preserve the tag's
   identity. The automatic job refuses to promote without this baseline. The
   initial source may be an earlier verified main ancestor; it is recorded
   separately from the acceptance workflow's source. Before first acceptance
   there is no invented previous accepted release to roll back to.
7. In a separate legitimate improvement PR, change `enabled` to `true`. Its own
   exact-source verification and public delivery demonstrate the second release.
   Retain the observed evidence; do not describe an unexecuted workflow as proven.

No DigitalOcean API token or personal access token is created or required by this
workflow. Provider autodeploy must actually respond to the release-branch push;
the second release is the end-to-end qualification of that connection.

## Routine release lifecycle

The `Verified public delivery` job is part of the existing `Verify` workflow and
depends on all three established verification jobs. It runs only for a `main`
push in `denchik37/aftercheck`. Feature branches, fork PRs and PR merge-check
contexts cannot run that job. Its repository-write permission is job-scoped.

The release code independently checks the GitHub event, checkout SHA and current
run metadata, including all three successful job conclusions on that same SHA.
It then:

1. Reads `main`, `release/digitalocean` and `release/accepted`. A superseded main
   candidate is skipped. A missing baseline, pending unknown release or candidate
   that does not descend from the accepted source is refused.
2. Uses the built-in short-lived `GITHUB_TOKEN` to push **the tested SHA** to
   `release/digitalocean`, with an explicit old-SHA lease. It never substitutes
   the latest main revision. A shared, non-canceling release concurrency group
   serializes normal promotion and manual rollback.
3. Waits for the expected public manifest at the fixed HTTPS origin. It permits
   at most 40 polls, 15 seconds apart, with bounded response sizes and timeouts;
   it does not follow redirects or contact financial endpoints.
4. Compares every public asset with the independently built bytes, then runs the
   actual public Playwright walkthrough, downloads and network-disabled replay.
5. Only after both acceptance stages pass, atomically updates `release/accepted`,
   `release/previous` and the source-specific accepted tag. The prior accepted
   source remains available for recovery.

GitHub documents that `GITHUB_TOKEN` pushes do not recursively start new Actions
push runs. DigitalOcean's independent source webhook is the deployment trigger.
No authenticated CRE simulation or financial acquisition workflow is dispatched.

The source branch is gated by this automation; this document does not claim that
repository branch rules were configured. Repository administrators and other
authorized writers remain a trust boundary. Do not manually advance release or
acceptance refs to unverified commits. If repository rules are added, qualify that
they admit the intended built-in workflow while rejecting ordinary direct writes.

## Reading status

Open the latest main `Verify` run and inspect `Verified public delivery`. Its
`public-delivery-RUN_ID-RUN_ATTEMPT` artifact contains:

- `events.jsonl` and `result.json`: exact source, gate, promotion, acceptance and
  any rollback observations.
- `assets-SOURCE_SHA.json`: externally fetched bytes, sizes and hashes.
- `browser/summary.json`, downloaded files, replay results and screenshots from
  the actual public walkthrough, plus its `browser.log`.
- Equivalent rollback evidence when recovery was needed.

`ACCEPTED` requires the full public checks. `SKIPPED_DISABLED`,
`SKIPPED_SUPERSEDED`, a build success or a provider deployment in progress is not
a newly accepted release. Compare the public `/release.json` SHA with
`release/accepted`. A provider deployment ID must be read from the authenticated
provider record; the workflow does not invent or infer one from a Git SHA.

Artifacts have 30-day retention. Preserve accepted release evidence in the dated
repository release record after publication review, without overwriting earlier
observations. The branch/tag references retain source, not expired CI artifacts.

## Pause and rollback

For planned maintenance, submit a small verified change setting
`.do/release-policy.json` to `enabled: false`. For an immediate stop to new release
jobs, an administrator can set the repository Actions variable
`AFTERCHECK_AUTO_DEPLOY_PAUSED` to the string `true`, or turn off the dedicated
provider component's autodeploy. A pause does not undo a release already in
progress; inspect it before changing recovery refs. Clearing the pause does not
retroactively run skipped releases: a new reviewed main commit follows the normal
path.

If public acceptance fails after an automatic promotion, the job attempts a leased
rollback of `release/digitalocean` to the last accepted source. It rebuilds that
exact accepted commit in a detached worktree and verifies the restored public
bytes and browser behavior. It records recovery only after those checks pass.
The failed release run stays failed so that the incident is visible. An intervening
ref change prevents automatic rollback from overwriting someone else's release.

For a deliberate return to the previous accepted version, use **Actions → Rollback
public release → Run workflow**, selecting **main** and target **previous**. This
workflow has no arbitrary SHA input. It accepts only the recorded `release/previous` source with its matching
accepted tag, shares the release lock, and verifies the actual restored site before
atomically swapping accepted/previous pointers. If that rollback fails public
verification, it attempts to restore and reverify the current accepted version.
Review the `public-rollback-*` artifact; a requested rollback is not itself a
successful recovery.

If an interrupted or manually canceled delivery left a pending candidate on the
release branch, run the same recovery workflow with target **accepted**. It restores
only `release/accepted` with its matching accepted tag, rechecks actual public bytes
and functionality, and leaves the accepted/previous history unchanged. This option
also rechecks the last accepted release when no branch movement is necessary.

The existing provider Activity rollback is a separate recovery option, particularly
for the initial configuration change. DigitalOcean restores the selected code and
configuration, and its newer rollback API documents a pinned rollback state until
it is committed or reverted. Inspect the actual panel state before re-enabling
automatic delivery. Coordinate provider rollback, source branch and acceptance
refs; do not leave them describing different releases.

These public releases have no shared mutable user database to migrate or restore.
Reloading the public application starts a fresh browser session; imported local
files stay on the visitor's device. Retained historical packages keep their original
environment and operation identity. Local operator stores require the separate
local application's documented restart/recovery procedure.

## Cost and security limits

The dedicated app adds no service, worker, database or purchased domain. Its
observed base estimate on 5 December 2026 was **USD 3/month**, approved for this
separate static site. The account's three free static-app slots were already
occupied. The historical app remains separate. This base estimate is not a hard
bandwidth spending cap: DigitalOcean documents an included transfer allowance
and additional transfer at USD 0.02/GiB. Inspect actual transfer usage and
provider estimates; do not infer a free slot or zero total cost from a static-only
specification. Changing resource type or adding resources needs its own authority.

The hosted browser experience has no shared mutable visitor treasury or server
signer. Hosted coordinator session isolation, persistent SQLite recovery and
runtime quotas are therefore **not applicable to this publication**, rather than
tests that a static site has passed. Browser import boundaries, bounded evidence,
CSP, inert rendering, source identity and independent replay remain applicable.
No audit, fund protection, custody, spending enforcement or competition eligibility
follows from this release process.

## Official references

- [GitHub built-in token and workflow triggering](https://docs.github.com/en/actions/concepts/security/github_token)
- [DigitalOcean source repository and branch configuration](https://docs.digitalocean.com/products/app-platform/how-to/manage-source-repo/)
- [DigitalOcean application specification](https://docs.digitalocean.com/products/app-platform/reference/app-spec/)
- [Build-time source commit binding](https://docs.digitalocean.com/products/app-platform/how-to/use-environment-variables/)
- [Static pricing and transfer allowance](https://docs.digitalocean.com/products/app-platform/details/pricing/)
- [App Platform storage limitations](https://docs.digitalocean.com/products/app-platform/how-to/store-data/)
- [Deployment management and rollback](https://docs.digitalocean.com/products/app-platform/how-to/manage-deployments/)
- [Rollback pinning semantics](https://docs.digitalocean.com/reference/dots/reference/apps/apps-create-rollback/)

Competition submission and required provenance/disclosure review remain separate
from standalone product publication. Preserve the historical deployment records
below the current runbook references; this release does not rewrite earlier demos.
