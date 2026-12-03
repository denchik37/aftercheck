# Public profile source and runtime comparison

**Engineering research dated 3 December 2026.** This document describes the
reviewed Sepolia candidate and an offline comparison utility. It is not evidence
that a live quote, public runtime capture, externally executed swap or deployment
succeeded. Actual acquisition results and exact source revisions belong in the
live qualification record.

## Current official API semantics

The official [supported-network table](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains)
lists Ethereum Sepolia (`11155111`) and Universal Router `2.1.2` at
`0x7e4f6c5e954da5c61b3423d81e2277431ac043f3`. Explicitly set
`x-universal-router-version: 2.1.2` consistently. The API default may change;
neither its default nor a successful HTTP status authenticates returned calldata.

The [quote reference](https://developers.uniswap.org/docs/api-reference/aggregator_quote)
documents exact-input requests, percentage-valued slippage, `protocols: ["V3"]`,
`routingPreference: "BEST_PRICE"`, `permitAmount: "EXACT"`, explicit recipient and
wallet payment. Protocol filtering does not guarantee one pool or one command.
Inspect the entire returned route and transaction.

An embedded `swapTransaction` can be absent, including when simulation reports
`txFailureReasons`. Embedded transactions use default SAFE mode and a deadline
30 minutes ahead. The [swap reference](https://developers.uniswap.org/docs/api-reference/create_swap_transaction)
allows constructing calldata from the exact retained quote and selecting a
deadline or simulation behavior. SAFE can append a native-token sweep. Locally
editing returned calldata would produce a different prepared action; the
verifier must not discard extra commands to force compatibility.

A genuine retained candidate response also appended a 22-byte outer trailer:
hexadecimal `756e69780000` followed by the 16 bytes of that response's `quoteId`
with hyphens removed. Independent ABI decoding reproduced the entire canonical
command encoding as a prefix and located the trailer after its end. This is an
observed response format, not a documented guarantee for every API response.
The reviewed router's deadline-bearing `execute` uses only its decoded argument
slices, and those supported command paths do not interpret a trailing outer
calldata region. The [official SDK encoder](https://github.com/Uniswap/sdks/blob/74827a8ad193277ffe42a31635fd77a53f48ae71/sdks/universal-router-sdk/src/swapRouter.ts)
emits the canonical ABI encoding; the observed trailer is outside that encoding.
No public append implementation or formal trailer specification was established
by this research. Admitting the observed format requires an explicit narrow
decoder rule, quote-ID binding and execution regression while keeping the full
original transaction bytes in the prepared-action digest and execution binding.
Arbitrary suffixes, extra commands and edited API transactions do not follow from
this observation.

The implemented decoder requires an explicit third argument,
`{allowApiMetadata: true}`. Its default behavior is unchanged. With this opt-in,
it accepts only an independently re-encoded canonical one-command prefix followed
by exactly the reviewed 22-byte tag/identifier. When present, it reports
`apiMetadata: {format, quoteId, suffix}`; ordinary canonical inputs acquire no
invented metadata field. A separately qualified public profile must bind the
decoded quote ID to its retained API response during preparation. Execution
binding continues to compare the whole original data value.

`scripts/outcome-local-evm/run-metadata-suffix.mjs` independently exercises this
behavior on a fresh loopback Anvil chain. It deploys the pinned router, Permit2,
V3 fee-500 pool and plain disposable tokens; executes canonical 580-byte data;
resets the exact local state through a snapshot; then executes the complete
602-byte suffixed data. Actual retrieved transaction input must equal the full
submitted bytes, and exact token-balance effects and all three receipt events
must agree. Independent integer pool arithmetic supplies the output expectation.
The quote identifier is explicitly constructed for this experiment, not obtained
from an API. The comparison does not assert equal native gas fees. Each run
writes a new `output/metadata-suffix-*` directory, preserving the existing four
lifecycle cases and earlier execution records.

`simulateTransaction: false` is useful for retaining an unsigned feasibility
build but does not establish successful simulation or execution readiness.
The [Permit2 guide](https://developers.uniswap.org/docs/trading/swapping-api/concepts/permit2)
requires a signature when the quote returns `permitData`. Although these fields
are optional in the swap schema, signature-free preparation in that circumstance
must be established by the actual response; it is not assumed to be guaranteed.
`generatePermitAsTransaction: true` separates the permit prerequisite, but the
documentation describes indefinite permission for that path. The verifier never
submits it. An eventual narrow operation should use an explicitly authorized
external allowance with suitable amount and expiration.

The [approval endpoint](https://developers.uniswap.org/docs/api-reference/check_approval)
reports token approval requirements and may return both cancellation and approval
transactions. These are proposed actions, not observed approvals. The
[proxy-approval alternative](https://developers.uniswap.org/docs/trading/swapping-api/concepts/no-permit2-workflow)
changes the transaction target and payer path; setting `x-permit2-disabled` does
not remove prerequisites from the direct Universal Router profile.

The [integration guide](https://developers.uniswap.org/docs/trading/swapping-api/start-building/integration-guide)
recommends refreshing quotes older than 30 seconds before broadcasting. This is
operational guidance, not a guaranteed validity interval. Every failed attempt,
timeout and retry still consumes the authorized acquisition budget.

## Version-specific source

Reviewed official Universal Router source revision:

`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` (tag `2.1.2`).

Relevant original source files:

- [Dispatcher.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol)
- [V3SwapRouter.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v3/V3SwapRouter.sol)
- [Permit2Payments.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/Permit2Payments.sol)
- [Payments.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/Payments.sol)
- [UniversalRouter.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/UniversalRouter.sol)
- [Commands.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/libraries/Commands.sol)
- [DeploySepolia.s.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/script/deployParameters/DeploySepolia.s.sol)

V3 exact input is command `0x00`. The command mask is `0x7f`, while `0x80` is the
allow-revert flag. The six command fields are recipient, input amount, output
minimum, path, payer-is-user and `uint256[] minHopPriceX36`. The one-hop path is
43 bytes. Its price constraint is either disabled by an empty array or specified
by exactly one raw-unit price floor. The contract compares
`floor(outputRaw * 10^36 / requestedInputRaw)` with that floor. Deadline equality
is accepted. Payment from the EOA uses Permit2 and a checked uint160 conversion.

The decoded positive input is a maximum executable input debit for the complete
admitted one-pool ordinary-token path. V3 can consume less at its global price
boundary; the existing full-fill outcome profile deliberately does not admit
that case as a complete supported outcome. An API-generated native sweep moves
the entire router native balance, potentially including earlier funds. Its
effects must be qualified explicitly; ERC-20 logs do not establish native net
account balance.

## Public deployment parameters

The offline utility fixes the following independently reviewed constructor inputs:

| Parameter | Sepolia value |
|---|---|
| Permit2 | `0x000000000022d473030f116ddee9f6b43ac78ba3` |
| WETH9 | `0xfff9976782d46cc05630d1f6ebab18b2324d6b14` |
| V2 factory | `0xb7f907f7a9ebc822a80bd25e224be42ce0a698a0` |
| V3 factory | `0x0227628f3f023bb0b980b67d528571c95c6dac1c` |
| V3 position manager | `0x1238536071e1c677a632429e3655c799b22cda52` |
| V4 PoolManager | `0xe03a1074c86cfedd5c142c4f04f1a1536e203543` |
| V4 position manager | `0x429ba70129df741b2ca2a85bc3a2a3328e5c09b4` |
| SpokePool | `0x5ef6c01e11889d86803e0b23e3cb3f9e9d97b662` |
| V3 pool init-code hash | `0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54` |
| V2 pair init-code hash | `0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f` |

All constructor immutables are compared, including targets of commands excluded
by the narrow financial profile. The public chain ID, verifying contract and
cached EIP-712 domain must also match. Local chain-31337 defaults remain separate.

## Token-source reuse and mutable implementation

[Circle's official table](https://developers.circle.com/stablecoins/usdc-contract-addresses)
identifies test USDC at `0x1c7d4b196cb0c7b01d743fbc6116a902379c7238`.
[Uniswap's deployment table](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments)
identifies the WETH address above. The existing
[token-semantics investigation](../SEPOLIA_TOKEN_SEMANTICS.md) retains independent
source recompilation and runtime bytes for the proxy, implementation and WETH.
Reusing that source authentication does not reuse an old block observation as
current state.

The known USDC implementation is
`0xda317c1d3e835dd5f1be459006471acaa1289068`. The proxy uses the legacy ZeppelinOS
slot `0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3`, not an
EIP-1967 slot. Both the implementation getter and storage word must match, and
the implementation runtime must match its authenticated reference. The proxy
runtime alone is insufficient. The earlier implementation recompilation had a
documented 32-byte metadata mismatch; the executable prefix matched exactly.
The utility retains that limitation instead of claiming a full compiler match.

In the Universal Router wallet-payment path, **Permit2 is USDC's immediate
`transferFrom` caller**. Per-action transfer eligibility must therefore inspect
the actual account, pool and Permit2, together with the token's pause state. The
earlier Router02 caller-specific checks cannot be copied unchanged.

## Linked library and intra-block proxy continuity

The authenticated implementation's EIP-2612/EIP-3009 paths use the external
`SignatureChecker` library at
`0x36939d5a1ca73901058f3fa2ba0b7546e7144d7a`. Solidity calls an external library
through DELEGATECALL, including this source-level view function. It is not enough
to observe that an ordinary transfer does not use this library: an earlier
transaction in the containing block could use a different entry point.

The [retained implementation compiler input and library proof](../../scripts/outcome-local-evm/public-sources/README.md#usdc-linked-signaturechecker)
close that source-review dependency when public library code matches. Every
source content is independently checked against the existing token investigation.
Only original absolute source-directory prefixes were removed for distribution.
Raw and normalized source-name builds produce identical executable bytes, with
an explicitly recorded metadata digest difference. No direct library verification
record was available; the comparison derives from the authenticated implementation
source input and an independent Solidity 0.6.12 compilation.

The library has no further linked dependency. Its reviewed program performs ECDSA
recovery and read-only signer inspection; the signer callback is STATICCALL. It
contains no arbitrary storage write, non-static external call, delegation,
creation or destruction. The comparator checks its precise library-address
relocation and every executable byte. It checks the metadata layout and compiler
marker and permits only the known 32-byte IPFS digest exception.

The authenticated proxy exposes `upgradeTo` and `upgradeToAndCall`. Both invoke
the private implementation setter through `_upgradeTo`, which emits
`Upgraded(address)` with a **non-indexed** address argument. The setter is otherwise
used only by construction. The authenticated implementation does not itself write
the legacy proxy implementation slot. With its linked library also authenticated,
parent and containing-block implementation/code pins plus a complete hash-bound
containing-block Upgraded log query can exclude admitted successful proxy
upgrades within that block. Any matching upgrade event makes the whole block
unsupported, including upgrade-and-return sequences. This remains a conditional
source-and-provider argument, not a consensus state proof. Missing or conflicting
parent, code, library or upgrade observations cannot establish continuity.

## Offline comparison and input format

After the existing pinned harness setup and compilation:

```bash
node scripts/outcome-local-evm/compile-public-permit2.mjs
node scripts/outcome-local-evm/compile-public-signature-checker.mjs
node --experimental-strip-types --test scripts/outcome-local-evm/runtime-proof.test.mjs scripts/outcome-local-evm/public-runtime-proof.test.mjs scripts/outcome-local-evm/public-signature-proof.test.mjs
node scripts/outcome-local-evm/public-runtime-proof.mjs CAPTURE.json PROOF.json
node scripts/outcome-local-evm/public-signature-proof.mjs CAPTURE.json LIBRARY_PROOF.json
```

These commands have no network calls. PowerShell accepts the same `node`
commands. The output path must not already exist. Test cases construct clearly
labeled synthetic contexts and retain that provenance in their results.

Run the separately authorized disposable execution regression with
`node --experimental-strip-types scripts/outcome-local-evm/run-metadata-suffix.mjs`.
It submits only local test transactions to its own newly spawned loopback Anvil
process. It has no endpoint or wallet option and reads no environment credentials.

The capture contains `evidenceClass`, `route: {pool, fee, tokenIn, tokenOut}` and
an `observations` array of `{key, method, params, result}`. Required context rows
are `chain.identity`, `block.observed` and `block.canonical`. The exported
`publicRuntimeRequests(blockHash, pool, fee)` builds 18 fixed hash-bound requests
for code, implementation identity, pool metadata and token decimals; it does not
execute them. Unknown/error responses remain unavailable, and raw provider error
text is not reflected. Duplicate keys, conflicting block identities, extra
request fields or replacement of a hash-bound selector with `latest` are rejected.

For raw `aftercheck.public-qualification-observations.v1` acquisition captures,
append `--public-qualification-capture`. This explicit operator assertion adds
the fixed reviewed USDC/WETH route and `PUBLIC_RPC_OBSERVATION` classification.
It does not authenticate provenance. The proof records the original raw capture's
SHA-256 and source schema; RPC requests, responses and original file remain
unchanged. Generic or synthetic imports retain their own explicit evidence class.
The linked-library comparator accepts the same explicit flag and expects
`tokenSignatureChecker.code`, an exact `eth_getCode` request at the observed block
hash with `requireCanonical: true` and the fixed library address. It reuses the
chain, block and canonical-recheck observations. It reports
`MATCHED_REVIEWED_READ_ONLY_LIBRARY`, `INCOMPLETE` or `REJECTED` separately from the
main router/Permit2/factory/pool/token comparison.

The utility compares router and Permit2 against locally compiled pinned source,
including compiler-declared immutable slots. For published V3 factory/pool
artifacts that lack those compiler references, it uses the separately documented
zero-PUSH32 relocation comparison and independently supplied metadata. Fee and
tick spacing are explicit; the local 3000/60 defaults do not silently apply to
the public 500/10 candidate. The selected pool must also match factory `getPool`
and the CREATE2 address derived from reviewed factory/token/fee/init-code identities.

Public Permit2 requires its own [retained verified compiler input](../../scripts/outcome-local-evm/public-sources/README.md).
Using the local harness's separate Permit2 compilation initially produced a real
runtime mismatch: the 9,152-byte programs differed outside immutable positions.
Those differences were not ignored or converted into a successful comparison.
Recompiling the complete public standard input, including its source-unit paths,
all 30 units and remappings, independently reproduced the public non-immutable
runtime. Its compiler SHA-256 is
`0138d7a3a8d11b824ac3a7bf309c4f44a42f4e1ef2484451f0c3f4db6a03a298`.
The immutable chain ID and cached domain are then independently checked against
Sepolia and the fixed Permit2 address. The local Permit2 build remains unchanged.
The public source file contains original MIT and AGPL-3.0-only units; their SPDX
notices, full corresponding input, license texts and attribution are retained.

Results are `MATCHED_REVIEWED_RUNTIME_SOURCES`, `INCOMPLETE` or `REJECTED`.
They are engineering comparisons of code at a provider-observed block boundary.
They neither add registry entries nor return a financial verdict, and do not
establish wallet readiness, transaction-boundary implementation identity,
liquidity, execution, finality or financial settlement.
