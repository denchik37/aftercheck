# Integration Conformance

**Acceptance update:** the opening live-probe blocker below describes the
original pre-probe checkpoint. The [4 December acceptance amendment](ACCEPTANCE_AMENDMENT_2026-12-04.md)
records the subsequent genuine quote-only probe and replay at the unchanged F2
head. Current prepared-action/runtime compatibility remains unestablished.

Aftercheck F2 evaluates a specific retained Uniswap observation against a
versioned baseline derived from the release's F1 registry. It explains transport,
acquisition, semantic compatibility, baseline changes, freshness and evidence
coverage separately. It preserves the original F1 financial reports.

The local library, CLI, portable package and isolated Compatibility view are
implemented. A newly authorized live F2 probe remains an acceptance gate; genuine
retained responses do not satisfy that gate. See [acceptance](ACCEPTANCE.md) and
[readiness](READINESS.md) for source-bound verification and scope.

## Use it locally

Requires Node.js 24 or newer. From a prepared checkout:

```sh
npm ci --ignore-scripts
npm run conformance -- baseline
npm run conformance -- baseline sepolia-usdc-weth-500-2026-12-03.v1
npm run demo:conformance
```

The demo performs no API or RPC calls. It checks five expected outcomes and writes
complete reports under `output/conformance-demo/`: retained controlled compatibility,
retained genuine API preparation, stale evidence, an explicitly synthetic unsupported
command, and an explicitly synthetic authentication failure. Open each generated
`compatibility.html` locally. Its six dimensions, original F1 result, changed
invariants and recommended actions are rendered without JavaScript, remote assets
or a server. The existing inspector and its asset graph are unchanged.

Inspect a saved original F1 package, operation record, or acquisition directory:

```sh
npm run conformance -- inspect path/to/outcome-package.json output/compatibility-review
```

Inspection defaults to the current comparison time. Older successful captures
will correctly appear stale. This does not reevaluate their historical F1 policy
at today's time. Use `--at <unix-seconds>` only to state an explicit comparison
context; source acquisition after that time is a conflict. An inspection cannot
claim a fresh acquisition.

Select a reviewed baseline and compare with another observation explicitly:

```sh
npm run conformance -- inspect path/to/new-outcome-package.json output/comparison --profile sepolia-usdc-weth-500-2026-12-03.v1 --previous path/to/prior-conformance-package.json
```

`--previous` accepts an F2 package, F2 observation, or F1 input. Different accounts,
chains, assets or exact input amounts cannot establish an apples-to-apples market
comparison. Selection of the other independently admitted pool remains visible.
It cannot borrow state from the selected baseline or amend an older stored profile.

Independently replay the portable package:

```sh
npm run conformance -- replay output/compatibility-review/conformance-package.json output/compatibility-replay
```

For the repository's additional Node network-entry-point guard:

```sh
node --import ./scripts/offline-guard.mjs bin/conformance.mjs replay output/compatibility-review/conformance-package.json output/guarded-replay
```

The guard is not an operating-system network sandbox. The replay graph itself has
no acquisition imports. It needs no credential and recomputes all reports from
the retained inputs; it rejects a supplied report even if an attacker recomputes
the outer hashes. Use a new output directory for each command. Existing targets,
symlink inputs, duplicate JSON keys, invalid UTF-8 and oversized files are rejected.

Output publication exclusively claims a new directory and copies the authoritative
package last. If publication is interrupted, `publication.pending` marks the
destination incomplete and directory import refuses it. Complete staging bytes
are retained beside the destination for local recovery; do not rerun a consumed
acquisition grant. This is a portable no-replacement boundary, not an atomic
whole-directory replacement. Repeated demos likewise require a new directory:
`npm run demo:conformance -- output/conformance-demo-second`.

On Windows PowerShell, use `npm.cmd` in place of `npm` where required by local
execution policy. Quote paths containing spaces. No wallet UI or testnet consumer
website is needed.

### Exit status

| Exit | Meaning |
| --- | --- |
| 0 | Compatible, fresh and complete for the declared profile/context, or a successful baseline command |
| 2 | Observed incompatibility |
| 3 | Incomplete, unsupported, stale, superseded or unknown observation |
| 1 | Invalid input, failed package verification or operator setup failure |

A verified replay may return 2 or 3 because it reproduced an honest adverse or
historical result. `Offline replay verified` and the regenerated package distinguish
that case from invalid input. No exit code admits an operation.

## Baselines and reports

The release admits three distinct revisions:

| Revision | Scope |
| --- | --- |
| `local-uniswap-2.1.2-v1` | Retained controlled EVM; chain 31337 |
| `sepolia-usdc-weth-500-2026-12-03.v1` | Qualified Ethereum Sepolia USDC/WETH fee-500 profile |
| `sepolia-usdc-weth-100-2026-12-04.v1` | Separately qualified Ethereum Sepolia USDC/WETH fee-100 profile |

Baselines contain the entire applicable release registry entry, registry and entry
digests, endpoint/version semantics, exact supported action, runtime and proxy
assumptions, qualification source, tests and limitations. They are regenerated
from `QUALIFIED_OUTCOME_DEPLOYMENTS`; they are not a second maintained registry.
An imported baseline must exactly match the locally reviewed release.

`conformance.json` separates:

| Dimension | Examples and interpretation |
| --- | --- |
| Transport | OK, authentication failure, forbidden, rate limit, timeout, provider unavailable, invalid response, not observed |
| Acquisition | Prepared action, quote only, preparation required, approval required, no route with a matching structured code, simulation rejection, ambiguous build/simulation rejection |
| Semantic | COMPATIBLE, INCOMPATIBLE, UNSUPPORTED or UNKNOWN under the shared F1 interpreter |
| Comparison | UNCHANGED, EXPECTED_VARIATION, OBSERVED_CHANGE or NOT_COMPARABLE; basis is release invariants or an explicit previous observation |
| Freshness | FRESH, STALE, UNKNOWN or SUPERSEDED at an explicit time/window; retained provenance remains historical |
| Evidence scope | Exact environment, selected/observed profile, endpoints, source identity, runtime coverage and provenance |

Each material finding has a stable code, invariant, expected and actual value,
evidence references, severity, recommended action, and explicit requalification
and fresh per-operation verification requirements. `compatibility-view.json` is a
small additive presentation interface for later F4 integration.

A protocol-compatible preparation can still fail the owner's financial policy.
An accurate historical PASS can still be stale, and its receipt may be
NOT_FINALIZED. The original preflight time and later outcome acquisition time
are displayed separately. No monitor result creates spending authority.

## Portable evidence

An ordinary export contains eight files:

- `conformance-package.json`: complete portable input, baseline, previous context,
  recomputed report, manifest and package identity.
- `baseline.json` and `observation.json`: individually identifiable inputs.
- `conformance.json`: complete machine-readable diagnostic report.
- `compatibility-view.json`: isolated UI/agent projection.
- `compatibility.md` and `compatibility.html`: deterministic readable views.
- `README.txt`: local replay instructions and trust boundary.

The portable unit is bounded JSON, not an archive with executable content or
import-time URLs. Inputs are limited to 8,000,000 bytes. File exports use fixed
names and a 32,000,000-byte aggregate limit. A live probe additionally retains a
sanitized acquisition log and durable budget snapshot. Never publish an
account-associated capture merely because its chain is public.

## Explicit acquisition boundary

Only `probe` imports the acquisition module. The default library template uses at
most two official API requests (`POST /quote`, then `POST /swap`) and zero RPC
requests. It fixes the API origin and router version. It does not retry, sign,
approve, submit a transaction, poll or run a background service.

The CLI requires an explicit, unspent F2 grant and its durable ledger:

```sh
npm run conformance -- probe <reviewed-profile-revision> <frozen-operation.json> <new-output-directory>
```

The local environment supplies `AFTERCHECK_CONFORMANCE_GRANT_FILE`,
`AFTERCHECK_CONFORMANCE_LEDGER_FILE` and `AFTERCHECK_UNISWAP_API_KEY`. Keep the key
out of command arguments, evidence and shared shell history. The grant binds the
exact operation digest, profile, preparation mode, limits, authorization window,
prior consumption and allocation. It has no implicit field defaults. A bare F1
grant, a spent grant or an unresolved probe lock cannot start another probe.

`QUOTE_ONLY`, normal `SIMULATED`, and `UNSIGNED_INSPECTION` are explicit modes.
Unsigned inspection supplies calldata without proving operational readiness.
Optional approval advice costs a third API request and never executes the
returned transaction. Optional F1 runtime collection is a separate, complete
25-request read-only allocation to the fixed Sepolia RPC endpoint. The active
qualification budget has no RPC capacity, so this option is not currently
authorized. Zero-RPC acquisition keeps current runtime continuity UNKNOWN.

Error retention is deliberately bounded. Only allowlisted documented `errorCode`
values linked to the exact failed endpoint/status/attempt are kept from an error
body. Arbitrary detail and request IDs are discarded. HTTP 404 alone does not
prove NO_ROUTE; HTTP 422 alone does not distinguish construction from simulation.

See [the integration contract](CONTRACT.md), [external references](EXTERNAL_REFERENCES.md),
[F1 admission map](F1_BOUNDARY.md), and [acceptance](ACCEPTANCE.md).
