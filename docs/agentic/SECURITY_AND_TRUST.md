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

The exact controlled runtime registry is supplied by reviewed evaluator source.
It is not supplied by the imported operation. Source-to-runtime comparisons,
immutable substitutions and plain-token source inspection justify only the
qualified local deployment. Empty sender code at the retained block is a scoped
EOA observation, not a proof of all historical account behavior. Ordinary Transfer
events from arbitrary ERC-20 implementations are not sufficient balance proofs.

## Fail-closed boundaries

- The new decoder rejects unsupported schemas/versions, trailing/noncanonical
  calldata, unknown/extra/flagged commands, invalid paths, wrong payer semantics,
  router-balance sentinels, native value and unsupported recipient/account paths.
- Required financial constraints remain in the policy. Missing reserve or
  transaction-boundary allowance evidence remains UNKNOWN; it is never dropped
  to obtain PASS. A favorable quote does not excuse a weaker encoded minimum.
- Strict JSON rejects duplicate/prototype keys, unsafe integer metadata,
  malformed raw amounts and excessive size/depth/node counts. General package
  inputs are bounded at 8,000,000 bytes; Trading transport bodies at 1,000,000 bytes.
- Import/evaluation is data-only. Imported URLs are not automatically fetched;
  imported strings are rendered as text. Browser revision counters invalidate
  stale work, and invalid edits/imports clear results and disable exports.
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

No live Trading API credential or authorized public RPC endpoint was available
for this implementation session. There were **zero actual Trading API requests
and zero public blockchain RPC requests**. The controlled quotes are actual local
QuoterV2 simulations and are labeled accordingly. A live API response, usable
Sepolia pair and exact public runtime/route still need qualification.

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
[package re-evaluation](../../src/outcome-package.ts). The linked EIP specifications
were consulted on 3 December 2026; the optional signature/commitment profile above
is a design proposal.
