# Circuit production registration and hosting — 5 December 2026

The separate production registration is accepted at Circuit's public OAuth entry point. The integration implementation now selects the correct app ID for each exact return URL. Completed account authorization, a genuine token exchange, imported provider activity and the operational hosted service remain separate, unexecuted gates.

This is a later checkpoint than [the complete `670e344` qualification](CONTINUATION_READINESS_2026-12-05.md). It preserves the earlier captures and distinguishes the later observations below. Final demo integration remains deferred.

## Independently observed registration

| Context | App ID | Configured display name | Exact callback | Public entry result |
| --- | --- | --- | --- | --- |
| Development | `control-tower` | Control Tower | `http://127.0.0.1:4173/circuit/linked` | HTTP 302 to a Circuit origin |
| Production | `control-tower-prod1` | Control Tower Production-1 | `https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked` | HTTP 302 to a Circuit origin |

Both crossed ID/callback combinations returned HTTP 400 `invalid_request`; the random invalid-client control returned HTTP 400 `invalid_client`. These controls distinguish the two registered pairs. The earlier HTTP 400 belonged to `control-tower` with the production URL; it does not describe the separate production registration.

The fixed [probe source](https://github.com/denchik37/aftercheck/blob/f05becbfaac99698d019630c87701fd2f0bbd9b3/scripts/circuit-public-probe.py) ran at source `f05becbfaac99698d019630c87701fd2f0bbd9b3` in [workflow 47555508912](https://github.com/denchik37/aftercheck/actions/runs/47555508912), job `145784717982`, on 5 December at 18:44:51 UTC. It made exactly nine bounded unauthenticated GETs: five authorization cases and four official interface sources. It followed no redirects, submitted no approval and exchanged no code. The returned display name was not inspected on an approval screen; the table identifies the configured names.

The [retained observation](evidence/2026-12-05-continuation/production-registration.json) is the original CI artifact entry, SHA-256 `40ab8c376661be6ca8f97e6fd717cf93b4f9dc02a6554622bef02047368d54e5`. Artifact `15947312145` ZIP SHA-256 is `986b79b493921d7d1fdcb515c8fd7bbbf9c5c38e550b650f378767bee93ceb74`; the ZIP digest, sole-entry inventory and CRC were checked before retaining it. No query credentials, state, PKCE verifier, cookies or raw provider response were retained. Partner OpenAPI version 0.1 and the SDK, capabilities and reference-client bytes still match the previously reviewed digests.

## Registration implementation

Published [commit `6629500`](https://github.com/denchik37/aftercheck/commit/6629500f80b42f6ea753367175a2c901592838f2) adds a single immutable registration resolver used by authorization, code exchange, connection-management links and runtime metadata. The browser also binds the returned registration to its current origin and validates the complete provider URL contract.

Unknown origins, the historical provisional hostname, `localhost`, mismatched app IDs, changed callback paths and duplicate/extra authorization parameters fail closed. Optional `CIRCUIT_APP_ID` asserts the configured identity; it cannot introduce another registration. Production still defaults to linking held. The original qualification grant is unchanged: both registrations share at most 60 authenticated requests and two Paper starts, including reserved cleanup capacity.

The seven new registration tests and existing Circuit suite passed **116/116** against clean local commit `db197ecf155aa2c3d7cd768e0a212ecd3d49a133`, with `npm run typecheck` and `npm run check:circuit` also passing. That local commit and the published registration commit contain the same registration implementation; the latter additionally inherits the independently published probe change. The controlled Chromium flow passed 33 checks on unchanged precommit bytes and is correctly recorded as an uncommitted candidate, not a clean-source browser acceptance. The final combined source requires its own CI and browser record; these earlier checks do not prequalify later product or container changes.

## Actual DigitalOcean inspection

The [sanitized control-plane observation](evidence/2026-12-05-continuation/do-control-plane-2026-12-05.json) records an authenticated read-only inspection of the existing dedicated app:

- Application `aftercheck-control-tower`, region FRA1, Healthy.
- Exactly one component, the `control-tower` Static Site.
- Repository `denchik37/aftercheck`, branch `release/digitalocean`, autodeploy enabled, output `build/public`.
- Live deployment `5367f91e-2ba9-4996-b5eb-185dd13d5a88`, source `084cc9fa06682788384629e79c72d19c5449b3b2`.
- Displayed application estimate **$0.00/month**, within the static-site allowance. The earlier $3 allowance was not actual spend.
- The scoped project inventory contains two apps and no listed database or Droplet. The database attachment screen separately reports no available existing DigitalOcean database to attach.

The owner's browser could not reach `http://127.0.0.1:4173/circuit` (`ERR_CONNECTION_REFUSED`). That check is separate from successful controlled browser tests on the execution host. The owner browser must reach the actual registered local process for genuine local linking; a remote scratch server is not that process.

## Concrete resource proposal; nothing provisioned

| Resource | Proposed configuration | Cost basis |
| --- | --- | ---: |
| Existing static component | Preserve current accepted release controls | Observed app estimate $0/month |
| Circuit service within the same app | One fixed `apps-s-1vcpu-0.5gb` instance; no autoscaling | Official plan $5/month; final component quote pending |
| `aftercheck-circuit-ledger` managed database | PostgreSQL 17 Standard; FRA1; Basic Regular shared CPU; 1 vCPU, 1 GB RAM, 10 GiB storage; storage autoscaling off | Actual unsubmitted account quote $15.15/month ($13 compute + $2.15 storage) |

Provisional additional cost: **$20.15/month**, before taxes or additional usage. The database quote was prepared in the Aftercheck project but not submitted. No resource was created, attached, upgraded or charged. This is a bounded single-owner Paper pilot, not a high-availability service claim.

The mandate requires explicit owner authorization before these new recurring charges. The approved existing static deployment does not authorize them. No unrelated infrastructure is a fallback.

The actual operational service also requires qualified same-origin routing, an authenticated ingress boundary, safe callback/log handling, protected service-only secrets, one durable restricted database authority, internal-only probes, a pinned runtime/build identity, compatible static browser assets, and rollback without restoring old allowance. A static homepage, registration redirect or healthy build is insufficient. See [the deployment runbook](DEPLOYMENT.md), [hosted preparation](HOSTED_PREPARATION.md) and [ledger procedure](LEDGER_OPERATIONS.md).

## Current integration status

Registration entry is observed live, scoped. Genuine usage remains **0/60 authenticated qualification requests and 0/2 starts**. No actual provider account link, imported session, genuine Paper lifecycle, cooperative agent response, financial-policy PASS or independently verified Circuit execution is established by this addendum. The existing provider observation profile still produces explicit UNKNOWN/UNSUPPORTED financial coverage. Real-money and public-chain qualification remain unauthorized.

No partner communication or final-demo work was performed. The next acceptance record must bind the final implementation, executed CI, actual public release and any later owner-authorized operational qualification to their own exact identities.
