# Security, authority and publication review

Recorded 6 December 2026. This is an engineering review of the local profile,
not an independent security audit or production-protection claim. The existing
F1/F2/F3 acceptance remains authoritative for financial semantics. The original
F7 delivery added transport and adoption boundaries around that implementation.
F7.1 adds the native preparation boundary described below. Historical F7
acceptance, F7.1 development evidence and final clean-source acceptance are
separate records; this review does not promote any of them to an audit.

## Qualified trust boundary

The operator controls the reviewed checkout, executable paths, local account,
mandate and scoped assignment. Clients cooperate under one OS account. A local
process with filesystem access to another process's credential is not isolated
by MCP, a Python object, a model prompt or a TypeScript type. Hostile tenant
separation and remote authentication are outside this profile.

| Boundary | Enforced behavior | Evidence |
| --- | --- | --- |
| Tool authority | Exactly seven tools; existing requests unchanged. The negotiated native proposal accepts a complete untrusted action envelope for the existing fixed assignment, never an actor, lane, policy, endpoint or path override. | Contract/schema parity, actual MCP identity-injection tests and native importer conformance |
| Execution authority | No signer, approval, broadcast, cancellation, recovery or settlement tool exposed | Tool catalog and module review; separate executor in actual adoption |
| Request parser | Exact schema, bounded UTF-8/JSON, duplicate/unsafe-key rejection and exact integer metadata | CLI regressions, schema parity, MCP strict-framing tests |
| Response parser | Version, status, tool and identity validation; historical environment must match; uncertainty preserved | Both SDKs tested against actual hostile subprocess output |
| Financial quantities | Canonical integer strings; bigint/Python integer conversion; no float authority | Schema/SDK tests and exact-amount EVM assertions |
| Idempotency | Same persisted actor/key/payload across transports has one effect; changed payload conflicts | Four-transport actual conformance; restart and race evidence |
| Concurrent admission | Existing atomic SQLite F3 store is sole authority | Three independent processes released at a barrier into one lane |
| Failed dispatch | No automatic retry after timeout, cancellation, crash or malformed output | SDK fault tests; MCP cancellation and hard-kill acceptance |
| Process boundary | Argument arrays, fixed entry points, minimal environment, bounded streams/timeouts and POSIX process-group cleanup | SDK/harness subprocess regressions |
| Provider text and provenance | Data cannot introduce new callable tools, mutate startup configuration, declare a trusted profile or establish a debit/ALLOW verdict | Closed envelope schemas, independent native import checks and negative tests; no model-based authority |
| Replay | Historical financial recomputation with no reservation creation | Independent read-only processes; Linux seccomp blocks socket and io_uring network entry points |

The client structural validator does not independently verify every financial
claim. Portable packages must be recomputed by the existing verifier. A current
response is not an allowance; transport success is not a policy verdict; a
receipt is not complete state proof. A successful observed transaction does not
release a hold until canonical snapshot reconciliation permits closure.

## Native Gateway preparation boundary

`NATIVE_GATEWAY_V1` is an additive `propose_swap` variant, negotiated through
`get_capabilities.data.extensions.nativeGatewayPreparation`. It is available
through the same JSON CLI, MCP, Python and TypeScript entry points. Capability
discovery declares syntax and scope; a client must still submit the particular
action for independent assessment. The authority continues to own the fixed
actor, operation, account, environment, policy, lane and supported deployment.

The strict [`aftercheck.gateway-preparation.v1`](../../src/gateway-preparation.ts)
envelope is at most 6,500 bytes within the existing 8,192-byte request limit.
It requires the complete unsigned transaction, exact raw integer strings,
18-decimal token metadata, canonical block identity, instance/genesis and frozen
intent/policy references. Closed fields exclude credentials, endpoints, file
paths, instruction text, claimed debit and self-declared profile qualification.
The importer accepts only the existing disposable local chain-31337 profile.
It does not register arbitrary operations or broaden the router registry.

An envelope digest binds the declared data to itself. It is not a signature,
proof of upstream authorship, trustworthy quote timestamp or authorization.
The source revision and capture ID have the same provenance limit. A quote UUID,
cache entry, display amount or reported native success is insufficient evidence
of a complete supported action. A repeated capture cannot become a fresh
preparation through a new idempotency key, and a conflicting reuse of the capture
identity is rejected. Completed request duplicates preserve their original
historical result across transports.

[`gateway-import.mjs`](../../scripts/outcome-local-evm/gateway-import.mjs)
independently binds the producer data to live canonical block and genesis
observations, configured token/pool metadata and the existing exact Quoter
observation. The original prepared bytes then pass through the existing router
decoder, supported profile registry, preflight and operation journal. The
importer neither trusts the producer's output amount nor computes a separate
admission verdict or reservation debit. Unsupported selectors, extra command
bytes, recipient/payer changes, nonzero value, wrong account/token/deployment,
unknown fields and stale or conflicting evidence cannot inherit a source claim.
An actual protection gap remains a denial with the frozen owner minimum.

Validation that returns a definitive rejection creates no new preparation or
hold. After a durable request has started, loss of a response is different:
the client preserves uncertainty and does not automatically retry acquisition.
The actual native importer qualification deliberately cancels a real MCP
response and separately kills the server after its STARTED receipt. Completion
and interruption are recovered according to that durable receipt, without
treating cancellation as rollback. These are native **import** fault cases;
they do not establish native broadcast recovery.

The live boundary harness starts from fresh genuine Gateway captures, then
labels its rehashed adversarial changes as synthetic mutations. It checks each
negative case before any hold exists and requires unchanged operation journals,
reservations and lane revision. Unit fixtures, actual upstream capture, actual
transport behavior and successful on-chain execution retain distinct labels.
The source-to-test mapping is in [SECURITY_COVERAGE.md](SECURITY_COVERAGE.md).

## Separate local execution boundary

No financial tool signs, approves or broadcasts. The main native import
scenario hands the admitted original bytes to the existing explicitly
authorized disposable local executor. The optional
[`cached-executor.mjs`](../../integrations/gateway/cached-executor.mjs)
experiment invokes genuine retained Gateway `executeQuote` in a separate
execution-only module. It retains the same native quote/trade/cache objects,
uses a recorded local Permit2 address patch and runs the original confirmation
helpers through fixed local wallet/network ports. It does not expose a wallet
to the importer or start a full HTTP Gateway server.

The existing executor requires a current supported action and durable handoff,
verifies chain/genesis/account and the complete admitted call, and creates an
exclusive potential-submission marker before dispatch. Its checked `sendExact`
port permits one submission and persists the returned transaction reference
before native confirmation or response processing. Both state files are written
exclusively, synchronized with `fsync`, and followed by a parent-directory sync.
A missing result must not cause cache reconstruction, a fresh quote or another
broadcast. Actual host power-loss fault injection remains unperformed.

[`gateway-executor-boundaries.mjs`](../../scripts/open-agents/gateway-executor-boundaries.mjs)
checks 12 rejected dispatch attempts around one real authorized local send. It
deliberately throws a component exception after the hash has been persisted,
then starts a genuinely fresh external executor CLI process. The recovery must
return `ALREADY_RECORDED_NO_RESUBMISSION`, preserve the same attempt and held
preparation, and leave the account nonce unchanged. The retained process IDs
distinguish initial execution from recovery. This is an injected post-send
component failure with a known transaction hash, not an upstream Gateway defect
or a native process hard-kill experiment. Exposure remains counted through the
failure and subsequent observation until canonical snapshot settlement.

The controlled cached-execution development run is recorded separately from the
primary integration scenario. Its native expected-amount summaries are provider
estimates, not accounting authority. The F1 observer and F3 canonical snapshot
still decide outcome and settlement, preserving another agent's hold. Final
clean-source/CI acceptance must reference the actual retained run. Native
pending, replacement, induced reorg and hard-kill recovery with an unknown
submission result remain unqualified. Neither the successful cached execution,
the injected known-hash failure nor the importer fault cases establishes them.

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
- [Gateway source manifest](../../integrations/gateway/source.json), retained
  upstream license, [isolated lockfile](../../integrations/gateway/package-lock.json)
  and [local component/execution scope](../../integrations/gateway/README.md).
- [Optional Condor Codex bridge lockfile](../../examples/condor/model-runtime/package-lock.json)
  and [dependency/license record](../../examples/condor/model-runtime/DEPENDENCIES.json).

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
financial evidence for the selected public-chain/account/action profile. The
new envelope and reviewed complete-command semantics support the stated narrow
local Gateway import; they do not establish other chains, accounts, assets,
routes, a full HTTP Gateway deployment or native broadcast recovery.

The actual Condor deterministic routine has capability negotiation and
read-only lifecycle continuation through its native journal. The separate real
Condor-to-Codex startup attempt failed before any model turn or financial tool
selection. [CONDOR.md](CONDOR.md) retains that blocker and the supported-host
next step. No model-driven authority, model prompt-injection resistance or
Condor-native trading execution follows from the deterministic result. For
F7.1, the owner identified repository main and the existing Control Tower as the
compatibility candidate. The 6 December 2026 baseline is
`a6183dd896b7eca25a5e6b21909c95efb169f3fc`; actual operator/browser/financial
regressions and branch ancestry review determine compatibility. The original
F7 unavailable-F6 record remains historical, not a requirement to invent or
await a separate unpublished implementation. Final clean-source/CI results
remain a separate acceptance gate.
