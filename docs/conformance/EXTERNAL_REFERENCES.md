# F2 external integration references

Revalidated **4 December 2026** against current official Uniswap documentation and
the pinned Universal Router source. This review used public documentation and
source reads only. It made no authenticated Trading API requests or blockchain
RPC requests. Documentation does not establish a new successful probe, current
runtime identity, liquidity, allowance, execution, or financial outcome.

## Acquisition and preparation

| Reference | Observed contract and F2 consequence |
| --- | --- |
| [Supported chains and router versions](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains) | Ethereum Sepolia is chain 11155111; the listed 2.1.2 router is `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3`. Pin the explicit router-version header through acquisition. Defaults and supported chains are not release qualification. |
| [Integration guide](https://developers.uniswap.org/docs/trading/swapping-api/start-building/integration-guide) | The documented API origin is `https://trade-api.gateway.uniswap.org/v1`. Keep API credentials in the local/server acquisition process. Simulation and quote freshness guidance do not guarantee subsequent execution. |
| [Quote endpoint](https://developers.uniswap.org/docs/api-reference/aggregator_quote) | `POST /quote` returns a routing-specific quote. Optional `swapTransaction` uses SAFE behavior and a default deadline 30 minutes ahead; permit conditions and simulation can affect its availability. Distinguish the quote from that embedded prepared action. |
| [Swap preparation endpoint](https://developers.uniswap.org/docs/api-reference/create_swap_transaction) | `POST /swap` accepts the retained quote and returns its transaction under `swap`. Requested deadline, simulation, and SAFE behavior are separate fields. SAFE adds a native-token sweep. Inspect actual returned calldata; a requested field is not proof of the encoded value. |
| [Routing](https://developers.uniswap.org/docs/trading/swapping-api/concepts/swap-routing) | Protocol filtering chooses eligible protocols, while BEST_PRICE/FASTEST control route selection. Neither establishes a one-pool path or a one-command transaction. CHAINED execution remains outside the admitted profile. |
| [Approval endpoint](https://developers.uniswap.org/docs/api-reference/check_approval) | `POST /check_approval` may return proposed approval/reset transactions, or null when unnecessary. These observations do not establish that an approval was executed. |
| [Permit2](https://developers.uniswap.org/docs/trading/swapping-api/concepts/permit2) | ERC-20 approval to Permit2 and permission to spend through the router are distinct prerequisites. A returned permit requirement belongs to an external execution system. |
| [Proxy approval](https://developers.uniswap.org/docs/trading/swapping-api/concepts/no-permit2-workflow) | Disabling Permit2 changes the target/approval path to a proxy. It does not remove approval requirements from the existing direct-router profile. |

The API also exposes other routes, headers, wallet forms, and preparation methods.
Their existence does not expand Aftercheck's admitted profiles. The release's
[registry](../../src/outcome-deployments.ts), shared parser, and exact prepared
call govern local compatibility. There is no automatic version migration.

## Failure classification and retained transport limits

The official [troubleshooting reference](https://developers.uniswap.org/docs/trading/swapping-api/common-errors)
distinguishes authentication/header failures, compliance refusals, rate limits,
provider failures, and several reasons that no quote was returned. In particular,
HTTP 404 can describe no route, unsupported input, an upstream timeout, or an
unclassified failure. HTTP 422 covers construction/simulation failure. Neither
status alone establishes its most specific cause. The default documented rate is
six requests per second, subject to key-specific provisioning; local limits and
owner authorization still apply.

The inherited F1 `TradingClient` deliberately retains safe client codes and HTTP
status without arbitrary non-success bodies. A bodyless
`TRADING_API_NO_QUOTE` observation must not be reinterpreted as proven
`NoRouteFoundError`; `TRADING_API_SIMULATION_OR_BUILD_ERROR` does not uniquely
prove simulation rejection. Unavailable details remain unavailable. New error
values need bounded, explicit interpretation rather than a guessed cause or an
automatic retry. Provider error text must never become an unsanitized report or
log entry.

The troubleshooting reference uses the structured field `errorCode` for precise
source diagnoses. Documented names include `NoRouteFoundError`,
`UnsupportedChainError`, `UnsupportedTokenError`, `UpstreamTimeoutError`,
`QuoteAmountTooLowError`, `UniswapXNotSupportedOnChainError`, and `ResourceNotFound`.
F2's bounded projection can retain these names together with the actual endpoint,
HTTP status, and attempt identity; it excludes arbitrary `detail`, request IDs,
and the rest of the error body. A status-only observation cannot acquire one of
these diagnoses by inference. The reviewed documentation did not establish
`SimulationError` or `TransactionSimulationFailed` as supported `errorCode`
values, so these labels are not treated as verified upstream codes.

## Version-specific source identity

The official [2.1.2 tag](https://api.github.com/repos/Uniswap/universal-router/git/tags/20bdd862ad1749adee99ae8dbd3b08787365353e)
was re-resolved to commit
`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3`. The annotated tag object is
`20bdd862ad1749adee99ae8dbd3b08787365353e`. Freshly retrieved source bytes
reproduced the previously reviewed Git blob identities:

| Source | Bytes | Git blob SHA-1 | SHA-256 |
| --- | ---: | --- | --- |
| [UniversalRouter.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/UniversalRouter.sol) | 3817 | `ff3d7f746a28bf9a8e1cb14c74d002ad7749b073` | `a5cb4897d7d7218c70ac8bc3f2bfbc88a863914ef98e5311389b0de85ed47441` |
| [Dispatcher.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol) | 18780 | `cb2748125232d433c47af781d9103a1f3a777169` | `5f40089555d35d6ece37d61476c48280a8029062eb1dda17855eb7fe517a9882` |
| [V3SwapRouter.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v3/V3SwapRouter.sol) | 11615 | `b7acddce2bc615a4ad80c1d6d3ab9430e64ef0d4` | `b1b161b1643e99d1be99a775ed7f044c5058c29f2451d2fcccaa31e76b01a2b9` |

The [pinned command constants](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/libraries/Commands.sol)
use command mask `0x7f`, allow-revert flag `0x80`, and V3 exact input `0x00`.
Aftercheck admits the literal unflagged `0x00`, not arbitrary commands with bits
masked away. The exact-input input has six fields, including
`uint256[] minHopPriceX36`. Per-hop protection and the overall output minimum are
separate enforced constraints. The deadline-bearing execute form checks the
deadline and requires matching command/input counts.

These GPL-3.0-or-later source files were reviewed, not copied into Aftercheck.
The source identity check is not a fresh onchain runtime comparison. Existing
source-to-runtime qualification and its limitations remain in
[PUBLIC_PROFILE_SOURCES.md](../agentic/PUBLIC_PROFILE_SOURCES.md).

Official [SDK compatibility guidance](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains#sdk-compatibility-for-decoding-calldata)
still warns that an older/default parser can omit the additional hop-price field;
its 2.1.2 mapping requires SDK 5.12.0 or later with the explicit matching enum.
Aftercheck's original narrow decoder is shared by F1 and F2. This observation does
not introduce an SDK dependency or a second decoder.

## Exact observed metadata and historical interpretation

The admitted public profiles recognize the observed 22-byte outer trailer: tag
`756e69780000` followed by the quote ID. The canonical executable ABI prefix is
validated separately, the quote ID must match retained acquisition, and all bytes
remain in prepared-action binding. This is a narrow reviewed observation, not an
assertion that the current public documentation guarantees this trailer forever.
Arbitrary suffixes, mismatched IDs, unsupported flags, and new ABI layouts remain
unsupported or conflicted. Legacy/local profiles keep their original interpretation.

The official [retirement notice](https://developers.uniswap.org/docs/changelog/completed-notifications/sunset-of-universal-router-2-0-and-2-1-1)
records API retirement of explicitly requested 2.0 and 2.1.1 from 21 October 2026.
It distinguishes an address change for 2.1.1 to 2.1.2 from command-layout changes
when moving from 2.0. Use the documented/retained case for diagnostics; no request
to a retired version is necessary to demonstrate failure. Retain the exact
advertised header spelling `2.0` in observations. The current quote-reference
enum also lists `2.2.0`; its presence does not qualify that version's deployments
or decoder semantics in this release.

## Interpretation of integration differences

- A different quoted output, request ID, deadline, or gas estimate is not by
  itself a compatibility regression. Compare supported invariants and separately
  report affected financial-policy constraints.
- Selection between the separately reviewed fee-100 and fee-500 profiles is a
  profile change. It must remain explicit and cannot silently rewrite the chosen
  baseline. An unregistered pool is a support limitation.
- A returned deadline outside frozen owner validity remains a policy denial.
  Later preparations under different instructions do not repair that history.
- An API gas fee is a native-base-unit estimate. Receipt gas accounting is an
  observed cost under its evidence scope. Their difference is informative; it
  neither creates a gas cap nor alters a historical financial verdict.
- A retained compatible observation does not establish current deployment,
  approvals, quote freshness, finality, or eligibility for a later operation.
