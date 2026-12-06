# Security, authority and publication review

Recorded 6 December 2026. This is an engineering review of the local profile,
not an independent security audit or production-protection claim. The existing
F1/F2/F3 acceptance remains authoritative for financial semantics. This change
adds transport and adoption boundaries around that implementation.

## Qualified trust boundary

The operator controls the reviewed checkout, executable paths, local account,
mandate and scoped assignment. Clients cooperate under one OS account. A local
process with filesystem access to another process's credential is not isolated
by MCP, a Python object, a model prompt or a TypeScript type. Hostile tenant
separation and remote authentication are outside this profile.

| Boundary | Enforced behavior | Evidence |
| --- | --- | --- |
| Tool authority | Exactly seven existing tools; no actor, lane, policy, amount, calldata, endpoint or path override | Existing contract and adapter tests; actual MCP identity-injection tests |
| Execution authority | No signer, approval, broadcast, cancellation, recovery or settlement tool exposed | Tool catalog and module review; separate executor in actual adoption |
| Request parser | Exact schema, bounded UTF-8/JSON, duplicate/unsafe-key rejection and exact integer metadata | CLI regressions, schema parity, MCP strict-framing tests |
| Response parser | Version, status, tool and identity validation; historical environment must match; uncertainty preserved | Both SDKs tested against actual hostile subprocess output |
| Financial quantities | Canonical integer strings; bigint/Python integer conversion; no float authority | Schema/SDK tests and exact-amount EVM assertions |
| Idempotency | Same persisted actor/key/payload across transports has one effect; changed payload conflicts | Four-transport actual conformance; restart and race evidence |
| Concurrent admission | Existing atomic SQLite F3 store is sole authority | Three independent processes released at a barrier into one lane |
| Failed dispatch | No automatic retry after timeout, cancellation, crash or malformed output | SDK fault tests; MCP cancellation and hard-kill acceptance |
| Process boundary | Argument arrays, fixed entry points, minimal environment, bounded streams/timeouts and POSIX process-group cleanup | SDK/harness subprocess regressions |
| Provider text | Data cannot introduce new callable tools or mutate startup configuration | Closed schemas and negative tests; no model-based authority |
| Replay | Historical financial recomputation with no reservation creation | Independent read-only processes; Linux seccomp blocks socket and io_uring network entry points |

The client structural validator does not independently verify every financial
claim. Portable packages must be recomputed by the existing verifier. A current
response is not an allowance; transport success is not a policy verdict; a
receipt is not complete state proof. A successful observed transaction does not
release a hold until canonical snapshot reconciliation permits closure.

## Process and request failure behavior

All mutation requests retain their original key and arguments. Completed
duplicates are `HISTORICAL_ONLY`; they do not renew admission. A started request
without a definitive completion remains `AGENT_COMMIT_UNCERTAIN`, even if the
client disconnects or changes transports. A fresh status read supplies current
observations but cannot alone resolve that receipt.

The race harness retries only explicit stale-reference non-admission with fresh
references and a new deliberate request. It does not retry unknown outcomes.
Financial denials such as `INSUFFICIENT_CAPITAL` cause the external consumer to
wait. Hummingbot's protection-gap path obtains a fresh preparation while keeping
the frozen owner minimum; it does not weaken policy.

The optional MCP dependency uses the official protocol implementation. A strict
framing gate runs before it because a general JSON parser can otherwise discard
duplicate keys. Standard output contains protocol data only. Diagnostic codes
exclude configuration paths and upstream exception text. Cancellation is not
rollback. The actual tests distinguish a completed canceled operation from an
ambiguous hard-killed request.

## Source, dependency and distribution review

Permitted inputs are the authorized public Aftercheck baseline, official public
upstream source/documentation and separately installed public dependencies.
The following reviewed manifests retain immutable versions and file identities:

- [Hummingbot/Gateway source manifest](hummingbot-source-manifest.json) and
  [retained strategy provenance](../../examples/hummingbot/provenance.json).
- [Condor source manifest](../../examples/condor/upstream.json),
  [30 pinned minimal dependencies](../../examples/condor/requirements.txt) and
  [reported licenses](../../examples/condor/dependencies.json).
- [MCP lockfile](../../integrations/mcp/package-lock.json) and
  [14-package dependency/license manifest](../../integrations/mcp/DEPENDENCIES.json).

The retained strategy and Apache-2.0 license are byte-exact upstream copies.
The selected upstream tree contains no additional NOTICE file. Condor is cloned
at the recorded revision; its license stays with that checkout. MCP packages
retain their distributed notices and are not vendored or relicensed. Both local
SDK distributions include the existing Aftercheck MIT license. npm/PyPI registry
publication, upstream submissions and provider endorsement are outside this
delivery.

Existing compiled protocol evidence retains the separately applicable
[Uniswap/Permit2 harness notices](../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md)
and corresponding pinned public source, including Universal Router's
GPL-3.0-or-later terms. Aftercheck's MIT license does not relicense those inputs.

The workflow installs lockfile dependencies with lifecycle scripts disabled.
The existing isolated EVM setup/compilation is then invoked explicitly. Condor's
minimal Python component dependencies are separately pinned; this is not a
qualification of the full upstream environment. Linux, Node 24 and Python 3.12
are the tested platform profile.

## Publication boundary

Public source, Git metadata, dependency notices, executable examples and the
explicit evidence set receive source/provenance and confidentiality review.
Private session stores, credentials, disposable executor keys, request-receipt
directories, native Condor runtime state and raw host startup logs are kept
outside artifact output directories.

[`review-evidence.mjs`](../../scripts/open-agents/review-evidence.mjs) accepts an
explicit filename allowlist, regular files only, size bounds and valid UTF-8. It
rejects credential fields, secret patterns and private runtime paths. Every file
passes before the reviewed directory is atomically made available to CI upload.
Original financial package bytes are preserved and hashed. Missing outputs are
labeled partial; this content check never declares financial acceptance.

String scanning is a supporting check, not proof of lawful provenance or absence
of every secret. Manual source and actual-output review therefore remains part
of this delivery. Development failures are retained in sanitized descriptions
and hash records. No private project instructions, unrelated context, private
candidate code or secret-bearing runtime state is included.

## Remaining work for a different operating profile

Production or remote operation needs its own threat model and qualification:
authenticated remote assignment, OS/tenant separation, operational monitoring,
durable recovery ownership, secret management, dependency update policy, and
financial evidence for the selected public-chain/account/action profile. Native
Gateway execution additionally requires an immutable exact-action envelope and
reviewed complete command semantics. These are future prerequisites, not
properties established by this disposable local test.
