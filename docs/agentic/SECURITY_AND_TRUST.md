# Outcome Contracts security and trust

**Scope: 3 December 2026 product upgrade.** This is experimental, read-only,
profile-scoped financial verification. It is not audited, an enforcement gate,
custody, a signing service or assurance for production funds.

## Keep the conclusions separate

| Dimension | What the record can establish within its stated assumptions |
|---|---|
| Intent provenance | `SUPPLIED_RETROSPECTIVE` or a locally recorded prospective instruction. Supplied agent IDs are labels. |
| Prepared-action binding | Equality of chain, sender, target, native value and exact calldata with the independently retrieved transaction. |
| Execution | Observed succeeded, reverted, pending or unknown status, subject to identity coherence. |
| Protocol support | Compatibility with the exact source-pinned deployment and admitted command semantics. |
| Evidence coverage | Complete, partial or conflicted evidence for this limited profile. |
| Observation finality | What the retained provider/local-chain observations support; no independent consensus verification. |
| Financial policy | Individually established PASS, VIOLATION or UNKNOWN findings against the frozen owner requirements. |

A mismatched transaction may have separately useful actual-policy findings, but
the bound outcome stays UNKNOWN. A coherent violation can remain visible beside
an independent UNKNOWN reserve check. Conflicting shared identities or untrusted
shared observations prevent a definite financial verdict.

Nonce, gas limit, transaction type, fee caps and transaction signature are not
part of the prepared financial-action identity. Supported transaction types and
fee/receipt coherence are still checked. An actual gas-cost policy is evaluated
from observed receipt fields; an estimated gas amount is not a proved cost bound.

## Immutability and chronology

The implementation freezes normalized policy and intent and binds subsequent
artifacts by canonical SHA-256 digests. It verifies quote/preparation/registration
ordering and rejects prospective records whose included block timestamp precedes
their claimed instruction, quote or preparation, or follows evidence acquisition.
Execution checks also retain instruction expiration and quote-age requirements.

Those checks detect inconsistent claims. **They do not prove when a policy existed
to an independent observer.** A user controlling all inputs can create a consistent
retrospective record with invented local timestamps and recomputed hashes. RPC
responses are observations, not authenticated consensus/state proofs. Hashes prove
consistency of retained bytes, not source identity, historical consent or economic
safety. Offline replay makes no new observation.

The trusted runtime registry is supplied by reviewed evaluator source, not by an
imported operation. The local profile retains its original source/runtime and
plain-token scope. Public qualification is a separate v2 capability requiring an
exact immutable source-owned profile revision and the additional reviewed
implementation/library identities and observations. Legacy v1/null-state public
records do not acquire that capability when the registry expands. A profile
reference hashes the complete selected entry and interpreter/evaluator identity;
its hash is still a consistency reference, not an external audit.

For the proxy-token path, matching the proxy shell at block end is insufficient.
The evaluator requires the reviewed token-boundary observations and excludes
unsupported implementation changes. It does not infer a transaction-boundary
reserve or allowance from ordinary block-end reads. See
[PUBLIC_TOKEN_BOUNDARY.md](PUBLIC_TOKEN_BOUNDARY.md) for the exact provider and
source assumptions, and [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md) for actual
source/runtime comparisons and current limits. Empty sender code at the retained
block is a scoped EOA observation, not proof of all historical account behavior.
Ordinary Transfer events from arbitrary ERC-20 implementations are insufficient
balance proofs.

## Local lifecycle and accounting boundaries

The additive operation journal retains full immutable snapshots and hash-linked
local events. The file adapter checks the current head under a local lock, flushes
the replacement before atomic rename and rejects unrelated or truncated histories.
Idempotency prevents an identical retry from renewing an earlier decision. These
properties do not authenticate the actor, supplied environment, recorded time or
an external handoff. A copied or manually replaced file is outside the local lock's
coordination scope. The duplicate-transaction helper sees only the journals
explicitly supplied to it.

Before recording possible external handoff, the journal recomputes preflight at
the supplied handoff time and requires an established prepared debit. The caller
must persist the event before contacting its separately authorized executor.
After possible handoff, uncertainty or registration, the attempt's intent, quote
and prepared action stay frozen. A timeout, quote expiry or missing hash cannot
establish that no transaction was sent. The ordinary quote/inspection CLI also
refuses registered records before reading credentials or creating a transport.
Callers must retain the journal when a possible handoff exists without a hash;
the bare current Outcome Record cannot express that fact.

Observation invalidation preserves the historical package and report while
current settlement facts become unknown/conflicted and expose no settled debit.
Replacement candidates remain unresolved until adequate reconciliation. A bound,
coherent policy violation can still expose consumed input. Neither financial PASS,
receipt success nor expiry is a capital release instruction. No F1 component
establishes that a later accepted balance snapshot incorporates the debit. Future
F3 must perform its own authenticated, atomic cooperative accounting; Aftercheck
does not enforce wallet spending. See [LINEAGE.md](LINEAGE.md) and
[NEXT_FEATURES.md](NEXT_FEATURES.md).

## Fail-closed boundaries

- The decoder rejects unsupported schemas/versions, arbitrary trailing or
  noncanonical calldata, unknown/extra/flagged commands, invalid paths, wrong payer
  semantics, router-balance sentinels, native value and unsupported
  recipient/account paths. Only the selected public v2 profile may admit the exact
  reviewed 22-byte API metadata trailer. Its quote ID must match the retained
  quote; complete original bytes remain bound. This adds no sweep command support
  and leaves legacy/local decoding unchanged.
- Required financial constraints remain in the policy. Missing reserve or
  transaction-boundary allowance evidence remains UNKNOWN; it is never dropped
  to obtain PASS. A favorable quote does not excuse a weaker encoded minimum.
- Strict JSON rejects duplicate/prototype keys, unsafe integer metadata,
  malformed raw amounts and excessive size/depth/node counts. General package
  inputs are bounded at 8,000,000 bytes; Trading transport bodies at 1,000,000 bytes.
- Import/evaluation is data-only. Imported URLs are not automatically fetched;
  imported strings are rendered as text. Browser revision counters invalidate
  stale work, and invalid edits/imports clear results and disable exports. A
  forbidden quote refresh of registered execution preserves the original record
  and evidence instead of erasing the association.
- Package replay recomputes findings. Updating a forged report and its integrity
  hashes cannot make a different supplied verdict pass the semantic comparison.

## Credentials, permits and networking

`AFTERCHECK_UNISWAP_API_KEY` and `AFTERCHECK_RPC_URL` belong in the local acquisition
process. They are not browser configuration, query parameters, source files,
package contents or logged provider responses. The Trading client uses a fixed
origin/endpoints, rejects redirects, bounds streaming bodies, and records safe
error codes and attempt metadata. API responses containing credentials or reusable
signature material are rejected rather than silently altered into purported raw
evidence. The browser has no authenticated upstream proxy.

The verifier neither requests nor produces token-spending signatures. It does not
submit approvals, permits or swaps. Required external approvals/Permit2 preparation
leave the operation incomplete. The optional local harness is an explicit test
exception: it signs/sends only through its newly spawned loopback Anvil process,
chain 31337, with disposable test assets. It is outside every verifier/browser
import path. These tests do not authorize any public transaction.

The earlier controlled-lifecycle checkpoint used no live Trading API or public RPC
and its quotes remain labeled actual local QuoterV2 simulations. The later bounded
live qualification is recorded separately in
[LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md), with actual request counts,
source-bound evidence and failures. Per-process request caps do not reset the
owner's cumulative authorization; live work must use its recorded durable grant
and ledger. No retained live quote or successful read authorizes public execution.

The no-network testnet template generator requires an explicit disposable account,
recipient, owner minimum/cap and validity choices. It generates fresh local
instructions before a new operation acquires its own quote; it does not invent an
account or relabel an earlier probe as prospective evidence. `inspect-quote` can
inspect unsigned preparation without a spending signature, but its missing
simulation blocks advisory ALLOW. Current allowances and balances must still be
observed and external prerequisites handled by the owner-controlled application.
See [TESTNET_PREPARATION.md](TESTNET_PREPARATION.md).

## Optional stronger provenance: design only

No policy signature authentication or external timestamp commitment is implemented.
A future [EIP-712](https://eips.ethereum.org/EIPS/eip-712) instruction-authentication profile should bind a versioned domain,
operation/revision IDs, chain/account/recipient/assets, raw financial constraints,
policy and intent digests, validity window and nonce. Verification must recover
the expected principal locally and reject wrong domains, chains, accounts and
replay contexts. The message must be expressly distinct from a Permit2 permit or
transaction authorization; it grants no spending authority.
The consuming application must enforce nonce/replay semantics; EIP-712 does not
provide application replay protection by itself.

A valid signature still does not establish pre-transaction timing. Optional
external witnessing could publish a commitment to the policy/intent digests before
execution, preserving the witness identity, timestamp semantics and inclusion
evidence. It should reveal no private policy contents; a salt is needed when a
low-entropy policy could otherwise be guessed. Verification must distinguish what
that witness proves from chain inclusion/finality and the truth of policy contents.
Any public test commitment requires separate execution authorization. Neither
proposed enhancement should silently strengthen the claims of existing packages.

Implementation references: [strict contracts](../../src/outcome-contracts.ts),
[chronology and binding](../../src/outcome-engine.ts),
[identity/receipt reconciliation](../../src/outcome-reconcile.ts),
[preflight state](../../src/outcome-preflight-state.ts),
[Trading transport](../../src/outcome-trading-api.ts), and
[package re-evaluation](../../src/outcome-package.ts),
[journal](../../src/outcome-lineage.ts),
[local persistence](../../src/outcome-journal-file.ts), and
[public token boundary](../../src/outcome-token-boundary.ts). The linked EIP specifications
were consulted on 3 December 2026; the optional signature/commitment profile above
is a design proposal.
