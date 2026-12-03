# Versioned public token-boundary evidence

## Scope and compatibility

The public profile revision is
`sepolia-usdc-weth-500-2026-12-03.v1`. It describes the reviewed Sepolia USDC →
WETH, fee-500, direct EOA payer path through Universal Router 2.1.2 and Permit2.
The existing decoder must admit the complete exact-input transaction before this
token qualification applies. Receipt reconciliation retains its exact two
Transfer events and one Swap event requirement. Additional router commands need
separate source and financial qualification.

The new execution schema is `aftercheck.execution-evidence.v2`; the new
preflight schema is `aftercheck.preflight-state.v2`. Each requires the immutable
`profileRevision` above. Execution v2 also requires a `tokenBoundary` appendix
(which may be null for an incomplete acquisition). The appendix schema is
`aftercheck.token-boundary.v1` and contains raw, bounded request/result records.
It accepts no producer-supplied decoder, continuity or completeness assertions.

Registry lookup requires both `PUBLIC_V2` and an exact profile revision to select
a public entry. Default lookup remains local-only. This registry addition keeps
the original qualification meaning for v1 records, null evidence and retained
local packages. A new
public profile or different runtime pin requires an appended revision; it must
not replace an existing revision's meaning. Imported packages cannot register
their own trusted deployment or source qualification.

The code path and its synthetic tests do not establish a successful public swap.
Actual runtime comparisons, API action compatibility, preflight readiness and
externally executed transaction evidence are separate qualifications.

A separate API parser correction accepts byte-encoded zero transaction values
such as `0x00`. The retained phase02 package originally recorded that response as
malformed under its acquisition source (`4e14a875`). Its original bytes are
preserved and require that exact source for the original replay. Current code
rejects the old supplied report when it differs from recomputation; this is a
fail-closed source-version exception, not an assertion that all historical API
packages are compatible with every later parser. The four original local
packages and retained phase01/phase03 packages were independently replayed after
the v2 boundary changes.

## Why block-end USDC code is insufficient

The USDC address is a proxy. Its reviewed runtime uses the legacy ZeppelinOS
implementation slot
`0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3`.
Reading that slot and the implementation code at the containing block's end
cannot determine which implementation executed an earlier transaction in that
block. An upgrade followed by a restoration would leave the original final
slot and code observations.

The reviewed proxy's only post-construction implementation writes are through
`_upgradeTo`. Both `upgradeTo` and `upgradeToAndCall` call it, and it emits
`Upgraded(address)` after the write. This event has one topic (the signature);
the new implementation address is not indexed. A reverted upgrade preserves
neither the state change nor its event. A successful upgrade followed by a
restoration leaves events and excludes the whole containing block from this
conservative profile.

The implementation has a linked SignatureChecker library used by its EIP-2612
and EIP-3009 paths. Although ordinary `transferFrom` does not use it, another
transaction could call those paths. The library must therefore be authenticated
before absence of upgrade events can exclude silent implementation writes.
Its independently reproduced executable has no storage-write, delegatecall,
callcode, selfdestruct or contract-creation instructions. Its external contract
signature check uses `STATICCALL`. The reviewed proxy/implementation/library
paths provide no other arbitrary implementation-slot write.

Source authentication and metadata exceptions are documented in
[Public profile sources](PUBLIC_PROFILE_SOURCES.md),
[Sepolia token semantics](../SEPOLIA_TOKEN_SEMANTICS.md) and their retained source
manifests. Some independently reproduced executable comparisons have a recorded
32-byte compiler-metadata digest difference. The evaluator's runtime pins cover
the entire observed code, including metadata; it never masks arbitrary bytes
during outcome reconciliation.

## Eleven additional execution observations

The existing included-transaction collector performs twenty reads. Public v2
adds eleven, for a complete 31-read capture within the existing maximum of 32.

| Observation | Required identity |
|---|---|
| Parent header | `eth_getBlockByNumber` at containing height minus one; returned hash equals the containing header's parent hash |
| Parent proxy code | Exact pinned USDC proxy runtime |
| Parent implementation slot and getter | Both identify the registered implementation |
| Parent implementation code | Exact complete runtime pin |
| Parent SignatureChecker code | Exact complete runtime pin |
| Containing-block implementation slot and getter | Both identify the same registered implementation |
| Containing-block implementation code | Exact complete runtime pin |
| Containing-block SignatureChecker code | Exact complete runtime pin |
| Containing-block upgrade logs | `eth_getLogs` with exact `blockHash`, proxy address and only the Upgraded signature topic; result must be an empty array |

All code, call and storage requests use an EIP-1898 selector with the exact
parent or containing block hash and `requireCanonical: true`. The base evidence
already pins containing-block proxy code and checks the containing canonical
header before and after the state capture, with chain identity checks at both
ends. The parent header must have the immediately preceding height and an
earlier timestamp. No historical-read failure falls back to `latest`.

These observations support implementation continuity only under the explicit
assumption of an honest provider returning complete block-scoped logs and
correct state, and the reviewed source/EVM semantics. They are not consensus,
receipt-inclusion or cryptographic state proofs. Any observed upgrade in the
block is unsupported, even if it occurs after the selected swap. Missing reads
remain incomplete; contradictory identity is conflicted; code or implementation
drift is unsupported. None yields complete financial effects.

## Current preflight eligibility

Public preflight retains the existing sender, router, factory, Permit2, token
and pool code pins, token allowance, Permit2 allowance and input balance checks.
It adds eleven current hash-bound reads, for 25 total requests under a 26-request
limit:

1. Implementation storage word and implementation getter.
2. Implementation runtime and linked SignatureChecker runtime.
3. Proxy admin, which must differ from Permit2 because the admin cannot enter
   the proxy's implementation fallback.
4. Pause state and blacklist state for the account, immediate Permit2 caller and
   receiving USDC pool.
5. Current token decimals, canonically encoded as one ABI word: USDC 6 and WETH
   18. USDC decimals are initialized storage, so code identity alone cannot
   authenticate current display precision. Missing decimal observations keep
   raw-only display; mismatches do not qualify the public profile.

The registered source shows that USDC `transferFrom` enforces pause state,
blacklists for its caller/payer/payee, sufficient allowance and sufficient
balance, and performs ordinary equal raw-unit debit and credit before emitting
Transfer. Once fixed implementation continuity and the exact successful router
path are established, success proves those transfer prerequisites at the
invocation. A later pause or blacklist change in the block does not substitute
for the invocation's state. Preflight observations describe their captured
block and cannot guarantee later readiness.

Transaction-boundary account reserves and allowance history remain unavailable.
The verifier does not infer a reserve from block-end balances, infer allowance
duration from a successful transfer, or generalize these receipt effects to
arbitrary ERC-20 contracts.

## Independent regression expectations

`test/outcome-public-boundary.test.mjs` uses explicitly synthetic observations
and injected readers with network access disabled. It checks every missing
appendix row, both implementation identity paths, every parent/end runtime pin,
parent linkage, exact log filters, same-block upgrade-away/back, contradictory
logs, request exhaustion, unavailable historical reads, pause/blacklist/admin
eligibility, revision mismatches and unchanged reserve/allowance uncertainty.
It executes the actual collectors and asserts 31 outcome reads and 25 preflight
reads. Existing v1 reconciliation, collection and engine tests run alongside it.
