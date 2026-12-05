# Establish the first accepted public release

This procedure records the first verified Control Tower deployment. It does not
create a DigitalOcean app, authorize a charge, deploy a selected branch, or
replace the historical Aftercheck app. Provider setup and its actual deployment
must be completed separately within the owner's deployment and cost authority.

## Preconditions

Keep `.do/release-policy.json` at `enabled: false` until the initial release has
been accepted. Configure the dedicated Control Tower origin in the reviewed
`PUBLIC_ORIGIN` constant in `scripts/release/core.mjs`; the workflow has no origin
input. Preserve the historical app and its existing URL.

Merge the reviewed deployment configuration and acceptance workflow through the
normal verification process, and wait for its own main revision's required
`Verify` jobs to pass before dispatching acceptance. Choose a full source SHA with a **completed,
successful `Verify` run triggered by a push to main**, including successful
`test`, `browser` and `outcome-evm` jobs on that exact source. The chosen SHA must
be the workflow's main revision or its ancestor. An explicitly chosen earlier
verified main revision can establish a historical baseline; the acceptance
record keeps its source separate from the current workflow revision. A newer
failed or incomplete run is not qualified by an older source's results.

The provider's `release/digitalocean` branch must already point to the chosen
source. Inspect the provider's actual successful deployment, application
identity, public URL and cost. There must be no `release/accepted`,
`release/previous` or `control-tower/FULL_SOURCE_SHA` tag. Do not remove an
existing accepted baseline to make this procedure applicable; use the ordinary
delivery or recovery workflow instead.

## Run and inspect

From GitHub **Actions → Accept initial public release → Run workflow**, select
**main** and supply:

| Input | Value |
| --- | --- |
| `source_sha` | The deployed source's full 40-character lowercase Git SHA |
| `verification_run_id` | The completed successful main-push `Verify` run for that SHA |

The workflow uses only GitHub's built-in short-lived repository token. It needs
no DigitalOcean token or personal access token. It runs under the same
non-canceling release concurrency lock as automatic delivery and rollback.

The adapter checks the repository and main-branch dispatch context, disabled
policy, emergency-pause state, exact source ancestry, existing provider branch,
and absence of initial acceptance references. It fetches the nominated
verification run and pins its completed attempt before inspecting every
required job. The selected source is independently rebuilt without credentials
in its build environment. The existing public acceptance implementation then
checks the exact manifest and every public file, operates the actual HTTPS app,
downloads its evidence and runs the isolated offline replay checks.

Only after those checks pass does one atomic, absence-leased Git push create:

- `release/accepted` at the selected source;
- `control-tower/FULL_SOURCE_SHA` at that same source.

The adapter never advances `release/digitalocean` during initial acceptance and
never manufactures `release/previous`. It inspects the refs again after the
write. Repository writers outside the shared workflow lock remain a trust
boundary; an observed intervening change is reported as failure and requires
reconciliation, without overwriting the competing change.

Download the `public-bootstrap-RUN_ID-RUN_ATTEMPT` artifact. A completed workflow
alone is insufficient: require `result.json` to record
`INITIAL_RELEASE_ACCEPTED`, compare `sourceSha` with the actual public
`/release.json`, and inspect the asset inventory and `bootstrap-browser` evidence.
The event log separately records the verification run/attempt and the acceptance
workflow run/attempt. Record the provider deployment ID alongside that source and
evidence; the workflow's content checks are not a provider-signed attestation.

## Failure and the next release

Any failed gate, mismatched source, existing acceptance identity or observed ref
change records `INITIAL_ACCEPTANCE_FAILED`. Because there is no previously
accepted baseline, this procedure performs no automatic rollback and claims no
restoration. `acceptanceRefsWriteAttempted` distinguishes failures before the
write from a rejected, uncertain or completed write; it does not prove the
resulting remote state. Inspect the actual refs before retrying. If refs
were created and an outside writer then changed the release, reconcile the
observed state explicitly; do not erase the accepted history or blindly repeat
bootstrap.

After the first acceptance, use a separate legitimate product improvement and
the reviewed policy change to enable normal delivery. Its own exact-source CI,
provider deployment, public byte checks and browser acceptance establish the
second accepted release and `release/previous`. That observed second delivery
qualifies the complete automatic path. The historical Aftercheck application
remains separate from both Control Tower releases.
