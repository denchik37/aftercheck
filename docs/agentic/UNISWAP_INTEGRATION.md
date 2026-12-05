# Uniswap integration — live qualification, 3 December 2026

The existing secret has now produced genuine retained Sepolia Trading API
responses. The supported public profile is USDC → WETH, one V3 pool at fee 500,
Universal Router 2.1.2, wallet payer and zero native value. This qualification
remains separate from owner authorization, account readiness and actual execution.
The [earlier controlled-only checkpoint](UNISWAP_INTEGRATION_CONTROLLED_2026-12-03.md)
is preserved verbatim; its zero-live status is historical.

## Actual acquisition

The production adapter calls only the fixed official `/quote`, `/check_approval`
and `/swap` endpoints, with `x-universal-router-version: 2.1.2`. The current
[official references and reviewed sources](UNISWAP_SOURCE_REGISTER.md) and the
[retained live evidence](LIVE_QUALIFICATION.md) describe their distinct roles.
Authentication uses the existing GitHub Actions secret in the one-shot reviewed
workflow; no API credential appears in browser fields or exported packages.

Phase 01 obtained a genuine CLASSIC quote but retained permit prerequisites.
Phase 02's actual embedded response exposed an Aftercheck `"0x00"` native-value
normalization defect. The parser correction retains original response bytes and
converts only the normalized exact integer. The original malformed-quote report
still requires its acquisition source to reproduce its original interpretation.

Embedded quote calldata contained commands `0x0004`, including a native sweep.
That full form remains unsupported. A separately requested `/swap` with no
optional SAFE sweep returned a single `0x00` command and a 22-byte quote-ID trailer.
The complete 602-byte data is retained, independently decoded and bound; no suffix
or command is removed to obtain support.

Unsigned inspection deliberately requests `simulateTransaction:false`; it is
useful for construction evidence while prerequisites are absent. It always retains
an UNKNOWN simulation requirement and cannot produce advisory ALLOW. Normal
owner acquisition requests simulation and retains any failure or unsupported form.

The phase 04 public profile/runtime checks passed, but the original preflight
returned **DENY**. Its encoded deadline exceeded the original policy expiry even
after five seconds of requested headroom. The implementation always checks the
returned deadline; it never extends the owner policy or edits returned data.
The documented deadline customization was not honored in that capture. An owner
choosing a shorter validity window may therefore still face this precise blocker.

## Supported profile and exclusions

| Dimension | Qualified scope | Outside this scope |
|---|---|---|
| Network | Ethereum Sepolia 11155111, explicit public-v2 registry revision | Other public chains and all forks unless separately reviewed and qualified; identity alone does not establish support |
| Assets/route | Test USDC proxy to WETH, factory-selected pool `0x3289680dd4d6c10bb19b899729cda5eef58aeff1`, fee 500 | Other assets, multi-hop/split paths, arbitrary token behavior |
| Router | `0x7e4f6c5e954da5c61b3423d81e2277431ac043f3`, reviewed 2.1.2 runtime | Different version/runtime, proxy-router mode |
| Action | `execute(bytes,bytes[],uint256)`, exactly one `0x00`, six-field canonical V3 exact-input argument | Extra commands, allow-revert, nested execution, native wrapping/unwrapping, V4, UniswapX |
| Funding | Wallet payer, positive exact input bounded by Permit2 uint160, zero native value | Router-balance funding, auxiliary input fees/debits, arbitrary signatures |
| Metadata | Exact observed `756e69780000` plus 16-byte quote ID, explicit public opt-in and full-byte identity | Unknown trailers, silent stripping, implicit opt-in for legacy packages |
| Token boundary | Pinned USDC proxy/implementation/library and WETH; strict event effects and conservative block continuity | Arbitrary proxy upgrades, unknown extra events, token balances inferred from generic logs |

The version-specific input is
`(address,uint256,uint256,bytes,bool,uint256[])`; the final array is
`minHopPriceX36` and is never silently omitted. A single-hop path is 43 bytes.
The public profile further constrains the generic strict decoder to its reviewed
pool, fee and runtimes. Legacy v1 records do not automatically select public support.

## PublicNode and token qualification

Actual recent-block observations establish the endpoint's support for EIP-1898
code/call/storage selectors, canonical rechecks, a finalized-header query and an
exact block-hash upgrade-log filter. No fallback to `latest` is used when a required
historical/hash-bound read fails. Availability for arbitrary archive blocks, future
provider service, consensus and complete honest responses remain assumptions.

Preflight collects 25 RPC requests, including current USDC 6/WETH 18 decimal values;
USDC precision is stored state and is not inferred solely from its runtime.
Public outcome collection requires 31 reads, including canonical parent state and
both parent/end USDC implementation/library identities. Any containing-block
upgrade remains unsupported, including upgrade-and-restore. See
[PUBLIC_TOKEN_BOUNDARY.md](PUBLIC_TOKEN_BOUNDARY.md) for precise evidence semantics.

## External prerequisites and exact next operation

ERC-20 allowance to Permit2 and Permit2 allowance to this router are separate
requirements. The probe account had neither. An API-generated approval request is
not an observed approval, and its unlimited amount is not recommended here.
Aftercheck never signs, grants approval, sends a transaction or holds a key.

Use [TESTNET_PREPARATION.md](TESTNET_PREPARATION.md) to freeze the actual selected
external account and owner policy before a new quote. Its owner-plan mode reuses
the existing secret and single-use grant controls; it has been tested offline,
not run with an owner account. Do not reuse expired feasibility calldata.

Current cumulative use is 11 of 25 API requests and 75 of 150 public RPC requests. Keep
at least 25 reads for fresh preflight and 31 for a single outcome collection. The
[reconciled ledger](evidence/live-2026-12-03/request-accounting.json) and
[continuation](CONTINUATION.md) define remaining scope. External execution and a
new hosted release require their separate explicit authorizations.

Agent attribution uses the official `decision_origin`, `integration_name` and
`version` fields only. These are analytics hints, not authenticated agent identity.
The reference agent reuses the actual adapter and evaluator and remains a
reproducible simulator, not a production autonomous trading agent.
