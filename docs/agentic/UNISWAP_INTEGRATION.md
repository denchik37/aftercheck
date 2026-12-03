# Uniswap qualification — 3 December 2026

The [source register](UNISWAP_SOURCE_REGISTER.md) records current official API
contracts and pinned upstream sources. Documentation inspection is separate
from actual Trading API or public-chain qualification.

## Live status

**No Trading API credential or authorized RPC endpoint was available in the
implementation session. Actual Trading API requests: 0. Public RPC requests: 0.**
No live quote, Sepolia pair/liquidity qualification or API-generated calldata
sequence is claimed. The working local demonstration uses real QuoterV2
`eth_call` simulations and actual disposable-EVM executions; it does not disguise
them as Trading API responses.

The API officially supports Ethereum Sepolia. Its documented Router 2.1.2 is
`0x7e4f6c5e954da5c61b3423d81e2277431ac043f3`. That address alone does not qualify
its runtime, a token pair, a pool or an account. Public support stays unavailable
until those facts are independently pinned in the evaluator registry.

## Adapter and version boundary

[`outcome-trading-api.ts`](../../src/outcome-trading-api.ts) fixes the official
HTTPS origin and exposes only `/quote`, `/check_approval`, and `/swap`. It pins
`x-universal-router-version: 2.1.2`, uses a local environment credential, limits
each client to at most 25 attempts, bounds time/body size, supports cancellation,
and performs no automatic retries. Reuse a client for an entire qualification
session; creating clients repeatedly does not provide a shared quota. The CLI
uses at most three API requests per quote acquisition and saves failures in a
sanitized acquisition log.

The official sunset notice confirms that requests pinned to 2.0 or 2.1.1 became
unsupported on 21 October 2026. SDK decoding of 2.1.2 requires at least 5.12.0
and an explicit V2_1_2 argument; the observed current official SDK is 5.17.0.
This implementation uses an original, dependency-free strict decoder based on
the pinned official ABI. Its encoder is independently cross-checked against
Ethers in the isolated execution harness. No SDK default-version inference is used.

The admitted command is exactly `0x00`, with one canonical input and deadline:
`(address,uint256,uint256,bytes,bool,uint256[])`. The final array is
`minHopPriceX36`; dropping it is not supported. The single-hop V3 path is exactly
43 bytes. Wallet payer is required, amount is bounded by Permit2's uint160
transfer width, native value is zero, and recipient is literal or the correctly
resolved sender sentinel. The actual qualified pool/fee further narrows decoder
support. Unknown/extra commands, allow-revert, nested plans, router balance mode,
multihop/splits, native wrapping, UniswapX, V4 and proxy execution are excluded.

Default API SAFE construction may add a sweep command. A V3 protocol filter
does not prevent that or establish one pool. Such a response remains inspectable
but UNSUPPORTED until its additional semantics are explicitly qualified.

## Permit2

Token allowance to Permit2 and Permit2 allowance to Universal Router are different
requirements. The verifier checks retained read-only observations but never
creates approvals or signatures. A returned permit prerequisite leaves the
operation incomplete. `x-permit2-disabled` uses a different proxy execution
profile and is deliberately excluded. No reusable permit signature may be
imported, logged or exported.

Agent attribution uses only the official `decision_origin`, `integration_name`
and `version` fields. It is analytics metadata, not authenticated agent identity.
The deterministic reference agent is explicitly a simulator, not production AI.

## Exact continuation checkpoint

1. Provision `AFTERCHECK_UNISWAP_API_KEY` locally through the official developer
   dashboard; do not put it in browser assets, shell command history or Git.
2. Freeze an operation using the documented Sepolia router and intended test pair.
3. Run `npm run outcome -- quote operation.json output/quoted`. Inspect the saved
   exact request, route, permit prerequisites and prepared command bytes.
4. With an authorized read-only RPC, qualify actual runtime identities, plain
   token semantics and factory-selected pool at a pinned block. Review and test
   a new registry entry before enabling public support. No automatic self-qualification
   from imported evidence is allowed.
5. Only after separate owner authorization, externally execute the exact
   supported prepared transaction, register its hash, collect and replay.

If the API's actual sequence falls outside the one-command profile, retain the
response and explain the limitation. Do not silently relax the profile, rewrite
its calldata, or fabricate an API-compatible transaction.
