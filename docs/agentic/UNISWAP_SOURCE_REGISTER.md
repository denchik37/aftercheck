# Uniswap integration source register — 2026-12-03

The initial source-research checkpoint below made **zero authenticated Trading API
requests and zero blockchain RPC requests**. Subsequent authorized live work is
recorded in [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md), with unchanged raw
captures and exact acquisition revisions. That continuation rechecked the official
quote, swap, supported-chain and Permit2 references on 3 December 2026.

## Accepted live qualification amendments

- The observed pair is Sepolia test USDC→WETH through fee-500 V3 pool
  `0x3289680dd4d6c10bb19b899729cda5eef58aeff1`.
- Actual embedded quote calldata contains swap plus native sweep. Requesting the
  official `/swap` endpoint without optional SAFE mode returned the admitted single
  V3 command in phases 03–04. Future responses still require complete-action review. Aftercheck retains original bytes and does not remove a command.
- Actual API native value `0x00` is a byte-form integer, accepted by exact integer
  normalization while retaining source text. The initial malformed classification
  and its source-specific replay are preserved.
- The observed API appends exactly 22 bytes, tag `756e69780000` plus quote ID,
  outside canonical ABI data. Explicit public-v2 decoding validates the canonical
  command prefix and trailer separately; full bytes remain in action binding.
  [Source review and controlled execution](PUBLIC_PROFILE_SOURCES.md) justify the
  narrow inert-metadata interpretation. No formal future API trailer guarantee is
  claimed. Default legacy decoding still rejects trailing data.
- [Public runtime comparison](PUBLIC_PROFILE_SOURCES.md) independently reproduces
  router, public Permit2, pool/factory and token identities, including the USDC
  linked SignatureChecker. The initial Permit2 mismatch and metadata exceptions
  are retained. [Versioned token-boundary evidence](PUBLIC_TOKEN_BOUNDARY.md)
  supplies per-action implementation continuity and explicit provider assumptions.
- The API returned a deadline one second above a requested boundary. Phase 04
  still exceeded the frozen expiry despite five seconds of requested headroom:
  requested 1796335026, returned 1796335032, expiry 1796335031. The original decision
  is DENY. Requested deadline customization is not assumed to be honored; the
  actual returned deadline must still fit the unchanged owner policy.

## Effective encoded output protection — additive review

Rechecked on 3 December 2026 against the same Universal Router **2.1.2** commit
`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3`. Current official
[SDK compatibility guidance](https://developers.uniswap.org/docs/trading/swapping-api/supported-chains#sdk-compatibility-for-decoding-calldata)
still requires the version-matched parser and warns that omitting the version can
drop `minHopPriceX36`. Generic current router documentation is not substituted for
the pinned implementation admitted by this profile.

The precise source locations are:

| Pinned source | Reviewed behavior |
|---|---|
| [Dispatcher.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol#L67-L83) | The `0x00` command decodes the sixth `uint256[]` field and passes it into the V3 exact-input implementation. |
| [V3SwapRouter.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v3/V3SwapRouter.sol#L120-L159) | Original encoded input is saved before the swap; the per-hop integer comparison runs before the separate output-minimum check. The signed pool output is negated using Solidity 0.8 checked arithmetic. |
| [Constants.sol](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/libraries/Constants.sol#L29-L30) | The raw-unit price scale is exactly `10^36`. |

The freshly retrieved pinned V3 source matched the retained Git object exactly:
11,615 bytes, SHA-256
`b1b161b1643e99d1be99a775ed7f044c5058c29f2451d2fcccaa31e76b01a2b9`.
This verifies the reviewed source identity, not a new deployed-runtime observation.

### Exact one-hop lower bound

Let `A` be the positive **original encoded input**, `M` the ABI
`amountOutMinimum`, `P` the optional single hop-price value, and `S = 10^36`.
For successful output `O`, a present hop entry requires
`floor(O × S / A) >= P`. Since all quantities are integers, this is equivalent to
`O >= ceil(P × A / S)`. The denominator includes the pool fee; neither fee-adjusted
input nor a later observed debit replaces `A`.

The effective encoded lower bound is therefore:

- Empty hop array: `E = M`.
- One hop entry: `H = ceil(P × A / S)` and `E = max(M, H)`.

The implementation calculates the ceiling with arbitrary-precision bigint, so an
intermediate `P × A` cannot wrap. This offchain derivation does not assume the
router itself multiplies those two operands. The router instead evaluates
`O × S`, using checked uint256 arithmetic. With any nonempty hop array, including
an explicit `[0]`, successful execution consequently requires
`O <= floor((2^256 - 1) / S)`. If `E` exceeds that ceiling, the constraints have no
admissible integer output and effective protection is **UNSUPPORTED**, with no
reported effective amount. An empty array avoids that multiplication; it is not
equivalent to `[0]` at the arithmetic boundary. The router's checked signed-delta
negation also excludes output `2^255` and larger, so an empty-array minimum above
`2^255 - 1` is unsupported.

These are necessary encoded bounds under the registered one-hop runtime and token
semantics. They do not prove available liquidity, simulation success, later code
identity, allowances, execution or financial readiness. Multihop paths, extra
commands, router-funded input and other unqualified forms do not receive a
partially decoded effective floor.

The additive
[`effectiveOutcomeOutputProtection`](../../src/outcome-router.ts) result uses
`aftercheck.ur-output-protection.v1`. Its `maximumOutputRaw` names the checked
hop-multiplication ceiling; null means that check is absent, not unlimited EVM or
pool capacity. On unsupported inputs, `hopMinimumRaw` may retain a mathematical
diagnostic larger than uint256, but `effectiveMinimumRaw` is null. The focused
[arithmetic tests](../../test/outcome-output-protection.test.mjs) compare candidate
outputs against the router's original integer predicates, including rounding,
large operands and both sides of the multiplication boundary.

### Comparison and compatibility boundaries

The four amounts use the same identified output asset: retained quoted estimate,
original owner minimum, effective encoded minimum, and coherent matched observed
output. Quote/action route, token, payer, recipient and input identities must be
comparable. Unsupported or mismatched effects cannot establish an intended
operation's observed shortfall. A separately labeled actual-transaction result may
still be available when exact prepared-action binding fails.

`max(owner minimum - E, 0)` is the protection gap;
`max(owner minimum - observed output, 0)` is the independently observed shortfall.
Missing qualification leaves the corresponding value unavailable rather than
zero. The gap is a difference in constraints, not a realized loss. Raw-unit
subtraction is exact and does not require token decimals. Human-readable precision
requires qualified metadata for that exact asset and observation scope; no dollar
valuation or cross-asset equivalence is inferred.

Legacy v1 preflight and outcome reports remain unchanged. In particular,
`encodedOutputProtection` and `effects.encodedMinimumRaw` retain their original
ABI-field meaning. A stronger hop bound can close the additive effective gap
while the historical ABI-floor check still returns DENY. Feedback reports that
distinction and never upgrades the original advisory to ALLOW. Current readiness,
active revision, attempt history and settlement remain separate assessments.

The following sections preserve the earlier research checkpoint and source URLs.
Their outstanding-live-access statements are historical; current readiness and
request consumption are maintained in the linked live record.

## Historical source-research checkpoint

Ethereum Sepolia is officially listed as a Trading API testnet, with Universal Router 2.1.2 at `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3`. Availability of a particular ERC-20 pair, one-pool route, fee tier and acceptable command sequence remains **unqualified until a real bounded quote and calldata are captured**. Do not equate protocol filtering with one-hop conformance.

Use the existing authorized API credential if available. If absent, implement against the contracts below and label fixtures as constructed contract fixtures. A first successful quote is only qualification input; it is not an executed operation.

## Source register

### S01 — Router sunset and API version

URL: https://developers.uniswap.org/docs/changelog/completed-notifications/sunset-of-universal-router-2-0-and-2-1-1


The official notice is dated 2026-09-21 and makes 2026-10-21 the end of API support for explicitly pinned 2.0 and 2.1.1. The default becomes 2.1.2. The 2.1.1-to-2.1.2 transition changes addresses but not the router command ABI; 2.0-to-2.1.2 does change command fields. Explicitly pin `x-universal-router-version: 2.1.2` consistently throughout quote and swap acquisition. Do not infer the effective version from a successful HTTP response alone.

### S02 — Supported chains and SDK compatibility

URL: https://developers.uniswap.org/docs/trading/swapping-api/supported-chains


The API lists Ethereum Sepolia (11155111), Unichain Sepolia (1301), and Base Sepolia (84532). Ethereum Sepolia 2.1.2 router is the address above. The default is 2.1.2 on supporting chains, with a zkSync exception. Official SDK minimum for `UniversalRouterVersion.V2_1_2` is **5.12.0**. From 2.1.1, V2/V3 commands include `minHopPriceX36`. The parser's default version remains V2_0 and can silently omit those fields. Invoke the parser with the explicit version, then independently compare critical fields. Supported chains and tokens do not prove sufficient liquidity; the documentation directs integrators to test an actual quote.

### S03 — Exact quote request and embedded transaction

URL: https://developers.uniswap.org/docs/api-reference/aggregator_quote


Endpoint: `POST https://trade-api.gateway.uniswap.org/v1/quote`. Use `x-api-key`, `Accept: application/json`, and `Content-Type: application/json`. Request positive raw-unit `amount`, `type: EXACT_INPUT`, equal input/output chain IDs, ERC-20 addresses, `swapper`, explicit `recipient`, `protocols: ["V3"]`, and exactly one of `slippageTolerance` or `autoSlippage`. `permitAmount: EXACT` limits requested Permit2 spend. Slippage is percentage-valued, not basis-point-valued. Construct numeric transport slippage from an integer configuration without using floating-point financial arithmetic.

The top-level `swapTransaction` can be absent. It is included for CLASSIC when calldata needs no embedded permit signature: existing valid permit, separately generated permit transaction, or proxy approval mode. Embedded transactions use SAFE behavior and a default deadline 30 minutes ahead. Simulation failures can suppress it. Retain the full sanitized request and response, and treat quote output as an estimate rather than actual receipt evidence.

### S04 — Swap construction

URL: https://developers.uniswap.org/docs/api-reference/create_swap_transaction


Endpoint: `POST /swap`. Supply the exact quote object. Request fields include `deadline` (Unix seconds), `simulateTransaction`, `refreshGasPrice`, `safetyMode`, and optional signed permit material when required. Response transaction is under `swap`, unlike quote's `swapTransaction`. `simulateTransaction: true` requests simulation and returns an error on detected failure. No response implies broadcasting. `safetyMode: SAFE` can add a native-token sweep, so a one-command validator may reject default API-generated calldata until that exact sequence is captured and qualified. `swapSource: UNIVERSAL_ROUTER` spends an existing router balance and can omit `from`; exclude it from the initial wallet-payer profile.

### S05 — Approval inspection

URL: https://developers.uniswap.org/docs/api-reference/check_approval


Endpoint: `POST /check_approval`. Required request fields are `walletAddress`, `token`, raw `amount`, and `chainId`. The response contains `requestId`, `approval`, and `cancel`; transaction values can be null when unnecessary. A reset-before-approval token can require both cancellation and approval. The endpoint returns proposed transactions; it does not itself execute approvals. Record this as advice and expose the requirement. Do not send either returned transaction without separate authority.

### S06 — Permit2 and compatibility alternative

URLs:

- https://developers.uniswap.org/docs/trading/swapping-api/concepts/permit2
- https://developers.uniswap.org/docs/trading/swapping-api/concepts/no-permit2-workflow


Default flow is token approval to Permit2, followed when necessary by an offchain Permit2 signature and the swap. Existing token approval is different from Permit2's router spending allowance. If quote returns permitData, signing is needed unless the separately generated permit-transaction route was requested.

`x-permit2-disabled: true` is not a way to remove approval assumptions from direct Universal Router execution. It changes the target to a proxy (`0x0000000085E102724e78eCd2F45DC9cA239Affad`) and uses direct token approval to that proxy. That is a distinct execution profile; exclude it initially. `generatePermitAsTransaction: true` can separate the permit transaction from swap calldata, but execution remains an externally authorized prerequisite and the documentation notes different allowance-duration behavior.

### S07 — Attribution header

URL: https://developers.uniswap.org/docs/trading/swapping-api/start-building/agent-attribution


`X-Agent-Info` is a JSON object with required `decision_origin` (`autonomous` or `human_mediated`) and optional `integration_name` and `version`. Other keys are dropped. Raw value is limited to 1024 printable-ASCII bytes; optional strings each allow at most 256 UTF-16 code units and exclude control characters, U+2028/U+2029 and U+FFFD. Escape non-ASCII as JSON Unicode escapes if used. The header is analytics-only, never authenticates an agent, and does not affect quote behavior. Do not include wallet addresses, emails, user identifiers or secrets. Malformed attribution is reported through `x-agent-info-status` without changing normal response semantics.

### S08 — Routing and simulation scope

URLs:

- https://developers.uniswap.org/docs/trading/swapping-api/concepts/swap-routing
- https://developers.uniswap.org/docs/trading/swapping-api/amm-vs-uniswapx-routing


`protocols` selects eligible protocols; it does not limit hops, route splits, recipient handling or command count. `BEST_PRICE` and `FASTEST` concern selection, with FASTEST prioritizing quote response speed. CLASSIC means AMM routing, not exclusively V3 or a single pool. Reject extra route arrays, multiple hops, non-V3 route entries and calldata outside the qualified profile. The experimental Guidestar flow may use `swapSteps` with an empty `route`; its opt-in headers are marked internal in the OpenAPI specification. Do not rely on them for this narrow stable client.

### S09 — Credentials, freshness, failures and limits

URLs:

- https://developers.uniswap.org/docs/trading/swapping-api/faqs
- https://developers.uniswap.org/docs/trading/swapping-api/common-errors
- https://developers.uniswap.org/docs/trading/swapping-api/start-building/integration-guide


The developer dashboard provisions keys; never put the key in browser code. Default key limit is six requests per second, subject to account-specific provisioning. The API advises refreshing quotes older than 30 seconds before broadcasting; this is guidance, not an assurance of a guaranteed 30-second validity window. Simulation does not guarantee eventual execution.

Errors include 400 validation, 401 authentication/header problems, 403 compliance, 404 no viable quote, 422 construction/simulation failure, 429 throttling, and 5xx service/timeout errors. Preserve structured `errorCode` and request IDs without echoing credentials. `NoRouteFoundError` should not be retried unchanged. Unknown errors remain explicit. No exact provider timeout SLA was established; a bounded client timeout is a local design choice and must be described as such. Count every attempt, timeout, failure and retry against the qualification budget; default to no automatic retry.

### S10 — OpenAPI shapes

URL: https://trade-api.gateway.uniswap.org/v1/api.json


Observed public specification: OpenAPI 3.0.0, info.version 1.0.0. This version does not freeze all API behavior. Publicly documented schemas include `QuoteRequest`, `QuoteResponse`, `ClassicQuote`, `V3PoolInRoute`, `QuoteInput`, `QuoteOutput`, `TransactionRequest`, `ApprovalRequest`, `ApprovalResponse`, and `CreateSwapRequest`.

ClassicQuote uses `input.amount/token`, `output.amount/token/recipient/minimumAmount`, `swapper`, `chainId`, `tradeType`, `route` as a nested array, `quoteId`, `blockNumber`, and optional simulation `txFailureReasons`. A V3 hop uses `type: v3-pool`, `address`, `tokenIn/tokenOut` metadata, `fee`, `amountIn/amountOut`, `sqrtRatioX96`, `liquidity`, and `tickCurrent`. Aggregated outputs can include integrator fees; do not assume gross quoted output is user net output. Reject fee-bearing or multiple-recipient results until supported. Preserve unknown response fields as retained evidence, but do not grant them semantics.

### S11 — Published SDK

URLs:

- https://github.com/Uniswap/sdks/blob/main/sdks/universal-router-sdk/package.json
- https://www.npmjs.com/package/%40uniswap/universal-router-sdk?activeTab=versions
- https://github.com/Uniswap/sdks/blob/main/sdks/universal-router-sdk/src/utils/routerCommands.ts
- https://github.com/Uniswap/sdks/blob/main/sdks/universal-router-sdk/src/utils/constants.ts


Official repository package.json inspected through the GitHub connector reports **5.17.0**, MIT license, Node >=18, and an Ethers v5 dependency. Package blob SHA: `1de7f22da7e588f952aa9017236c0243e69b2cd3`. npm's public listing agrees on 5.17.0. An installation must still pin the exact available package and integrity in the project lockfile; no package installation occurred in this research. The SDK constants list Sepolia 2.1.2 creation block **11726370**. SDK router command definitions independently agree on the six-field exact-input tuple below.

### S12 — Pinned Universal Router source

Repository: https://github.com/Uniswap/universal-router

Release: https://github.com/Uniswap/universal-router/releases/tag/2.1.2


GitHub connector resolved annotated tag object `20bdd862ad1749adee99ae8dbd3b08787365353e` to commit **`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3`**. The official release reports a 24,380-byte runtime and optimizer runs 3000. That is an upstream assertion, not a local code observation. Runtime byte length is not sufficient identity evidence, and chain-specific immutable values mean one raw hash cannot be assumed across chains.

Relevant pinned source URLs:

- https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/UniversalRouter.sol
- https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol
- https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/libraries/Commands.sol
- https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v3/V3SwapRouter.sol
- https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/Permit2Payments.sol

These GPL-3.0-or-later files were inspected, not copied into Aftercheck. Preserve their license if incorporating actual source; an original ABI decoder and source-linked semantic description need not reproduce their implementation.

## Verified decoder contract

The supported outer form should be `execute(bytes,bytes[],uint256)` with deadline; source also has a no-deadline overload and `executeSigned`, which should remain unsupported initially. Compute selectors from ABI, and require byte-for-byte canonical re-encoding to detect trailing bytes, aliasing offsets, padding defects and silently omitted fields. The deadline check rejects block timestamps strictly greater than the deadline.

V3_SWAP_EXACT_IN is command `0x00`. At the pinned revision command mask is **0x7f**, and allow-revert flag is **0x80**. A narrow validator should require literal byte `0x00`, rather than mask away unqualified bits. Command and input counts must be equal.

The input tuple is:

```text
(address recipient, uint256 amountIn, uint256 amountOutMin,
 bytes path, bool payerIsUser, uint256[] minHopPriceX36)
```

Single-hop exact-input path is 43 bytes: tokenIn (20), fee (3, big-endian uint24), tokenOut (20). Require distinct nonzero ERC-20 identities and a pinned permitted fee tier. For one hop, `minHopPriceX36` must be empty or have one element. Empty means the per-hop constraint is disabled. A nonempty array enforces integer `floor(amountOut * 10^36 / amountIn) >= minHopPriceX36[0]`; output amount minimum remains independently enforced. The amount uses token raw units, not normalized human units.

With `payerIsUser=true`, the locker/sender pays via Permit2; amounts are cast to uint160. Reject zero input, values above uint160 maximum, router-balance sentinel, payer=false, wrapper/delegated callers and unqualified recipient mappings. An explicit literal recipient is simplest. Address(1) maps to the locker/sender and address(2) maps to the router; admitting the former requires proving direct EOA entry and binding sender. Router-balance sentinel is **2^255**.

Pinned source blob identifiers: Dispatcher `cb2748125232d433c47af781d9103a1f3a777169`; V3SwapRouter `b7acddce2bc615a4ad80c1d6d3ab9430e64ef0d4`; Commands `7861feaccad2432950451a09c0322e2ce596491b`; Permit2Payments `45fef308cc70541fdbe28cadfc7fff2c1dd791c9`; UniversalRouter `ff3d7f746a28bf9a8e1cb14c74d002ad7749b073`.

Sentinels independently verified in the router's pinned v4-periphery submodule:

https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/libraries/ActionConstants.sol

Blob SHA `4c84e11a1c6985551de7c332d1d3fa689c2b28c0`, MIT license.

## Sepolia deployment identities and unresolved runtime qualification

Pinned deployment parameters:

https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/script/deployParameters/DeploySepolia.s.sol

Inspected blob SHA `0f621bdcfdf2faad79037f6c95539117f6ef801f`.

| Identity | Value |
|---|---|
| Chain | 11155111 |
| Universal Router 2.1.2 | `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` |
| V3 factory | `0x0227628f3F023bb0B980b67D528571c95c6DaC1c` |
| V3 pool init-code hash | `0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| WETH9 | `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14` |

A pair must still be selected using actual quote evidence and retained token/runtime observations. Derive and verify the pool with factory getPool plus token ordering/fee and CREATE2 expectations. Acquire runtime code at an identified block through an authorized RPC, record the code hash, and compare with a trusted pinned deployment reference. An observed hash alone cannot authenticate its own meaning. Do not emit full protocol qualification from an address or byte length alone.

## Narrow implementation recommendation

Implement one **candidate** profile: Sepolia, ERC-20 exact input, CLASSIC, one V3 pool/fee, direct EOA, UR 2.1.2, zero native value, no embedded permits and literal recipient or strictly resolved sender sentinel. Treat other command sequences as unsupported. Keep approval inspection and permit requirements as separate observations. Existing valid allowance is an external prerequisite; the runtime must never create it.

Until a real captured API calldata sequence confirms this candidate, label it a source-qualified decoder with fixture/local qualification, not an API-qualified route. Default SAFE output may add SWEEP and therefore fail the one-command profile. Report that restriction rather than quietly broadening the decoder. A read-only /swap construction request can customize a deadline; it must not rewrite signed or prepared calldata locally.

Use strict canonical amounts and bounded JSON. Keep raw API objects in evidence while separately normalizing the exact checked fields. Fail closed on missing identities, an empty route, splits, fees, unexpected commands, stale quotes, uncertain payer/token semantics or inconsistent prepared fields. Cache neither credentials nor mutable policy decisions in the browser. Quote refresh must create a new evidence revision and invalidate its previous assessment.

## Outstanding external facts

- Availability and provisioning of an authorized API key.
- Successful real quote and its exact returned route/command sequence.
- Suitable token pair, pool and liquidity at the observation time.
- Independently pinned router/token runtime evidence on Sepolia.
- Swapper EOA/delegation status and existing Permit2 allowances.
- Separately authorized external execution and its receipt.
- Account-specific rate limits and any billing constraints.

No fallback chain is justified by documentation alone. Make any environment change only after a bounded failed Sepolia qualification and a clearly documented reason.
