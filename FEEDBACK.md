# Uniswap developer feedback

Prepared 5 November 2026 from Aftercheck's implementation work. **Submission update (7 November 2026 IST):** The owner submitted the Uniswap Developer Feedback Form and supplied its on-screen success confirmation, “Thanks for sharing your feedback.” No response ID was supplied. This records the form submission, not sponsor qualification.

## Integration

Aftercheck implements read-only inspection of an existing Ethereum Sepolia transaction that directly calls Uniswap v3 SwapRouter02 `exactInputSingle`. The adapter decodes calldata, checks the official router and factory, binds the selected pool through historical RPC observations, and reconciles its Swap event with the two ERC-20 Transfer events. It compares those receipt-emitted amounts with a separately supplied retrospective policy.

Relevant implementation: [`src/uniswap.ts`](src/uniswap.ts) (`decodeExactInputSingle`, `protocolStateRequests`, `poolStateRequests`, `evaluateReceiptBundle`), [`src/collect.ts`](src/collect.ts), and [`docs/PROTOCOL.md`](docs/PROTOCOL.md). The repository's tests include malformed calldata, wrong deployments, inconsistent pool metadata, unavailable historical state, transfer mismatches and exact arithmetic.

No new transaction was signed for this implementation. The [retained historical example](examples/sepolia/README.md) is a third-party swap from February 2025, captured read-only in November 2026 with independent literal receipt expectations.

## What helped

The [official deployment table](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments) separates Ethereum mainnet and Sepolia addresses and explicitly cautions against assuming identical deployments. The [Router02 interface](https://github.com/Uniswap/swap-router-contracts/blob/main/contracts/interfaces/IV3SwapRouter.sol) and [pool implementation](https://github.com/Uniswap/v3-core/blob/main/contracts/UniswapV3Pool.sol) made the precise call shape and output-transfer/payment-callback/Swap-event order inspectable.

## Friction and concrete suggestions

- **Router versions:** Router02 uses a seven-field `exactInputSingle` tuple; the older router's deadline-bearing ABI has eight fields. A prominent side-by-side ABI and selector example would help readers following older swap tutorials.
- **Factory getter:** The implemented Router02 exposes the inherited `factory()` getter. An explicit deployed-contract read example would reduce confusion with constructor parameters such as `_factoryV3`.
- **Historical evidence:** Deployment documentation identifies contracts, but reproducible transaction inspection also needs a provider that accepts EIP-1898 block-hash state parameters. A small public example showing `getPool`, pool metadata and the exact historical block context would be useful. An unavailable historical call must remain unknown; a latest-state read is a different observation.
- **Receipt scope:** A reference fixture containing calldata, raw Transfer/Swap logs and their exact signed amounts would help integrations distinguish observed event amounts from proof of wallet balances. Aftercheck deliberately does not infer reserves or arbitrary token semantics from those logs.

These are implementation observations and suggestions, not survey ratings, measured onboarding times or a claim of an independent security audit.

## Observed historical capture

Publicnode returned missing receipts in some attempts and a receipt with unavailable historical state in another. Its retained incomplete bundle independently replays as UNKNOWN. dRPC failed the initial chain-ID request, so that attempt produced no evidence bundle or policy verdict. A subsequent [keyless Tenderly capture](https://github.com/denchik37/aftercheck/actions/runs/42068312090) returned the receipt and all twelve required hash-bound observations in nineteen read-only calls. The [retained Publicnode partial bundle](examples/sepolia/evidence-publicnode-partial.json) keeps that incomplete result reproducible. Sanitized errors do not establish whether an individual failure was caused by history retention, parameter support or another provider condition.

## Form handoff

The [Mumbai Uniswap challenge](https://ethglobal.com/events/mumbai/prizes/uniswap-foundation) requires the [Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) and this file's URL. The project owner must submit the form with:

<https://github.com/denchik37/aftercheck/blob/main/FEEDBACK.md>

**Developer Feedback Form:** submitted and confirmed by the owner's success-screen screenshot on 7 November 2026 IST; screenshot retained privately. **Sponsor qualification:** not independently established.

## Outcome Contracts implementation feedback — 3 December 2026

This is new product-development feedback, separate from the earlier submitted
form. No new feedback form or external message was sent during this upgrade.
We reviewed current official documentation/OAS and pinned public source, built
the read-only Trading API integration, and executed official Universal Router
2.1.2, Permit2, V3 pool and QuoterV2 contracts on a disposable local EVM. An API key
and authorized public RPC were unavailable: **live Trading API requests 0;
public RPC requests 0**. Contract-shaped unit fixtures and local QuoterV2 results
are explicitly not represented as newly observed Trading API responses.

### Version-specific decoding needs an explicit fail-closed option

The reviewed 2.1.2 `V3_SWAP_EXACT_IN` input includes `minHopPriceX36` after the five
earlier fields. The inspected current SDK release was 5.17.0; the relevant
version-aware support arrived in 5.12.0. A decoder using its older default version
can successfully decode an earlier tuple without preserving the new field. Our
decoder pins 2.1.2, validates canonical complete encoding and tests the per-hop
price arithmetic independently. A public version-to-command-layout matrix and
an option that rejects a missing version or trailing unconsumed fields would
make this failure easier for integrations to prevent.

### A V3 route request is not a one-command execution profile

The official contract allows embedded `swapTransaction` only in appropriate
cases. Documented safety behavior can introduce additional commands, including
output handling. `protocols: ["V3"]` cannot promise a single pool or exactly one
swap command. We inspect the retained actual calldata and keep extra commands
unsupported. A versioned fixture corpus containing complete quote, approval,
prepared transaction, decoded command sequence and receipt would help evidence
and agent integrations establish those semantics without guessing.

### Distinguish gross quote output from recipient output

The current OAS exposes `aggregatedOutputs`, `bps`, fee classifications and minimum
amounts. Integrator fees, multiple recipients and transfer-tax semantics can make
a gross route output different from the owner's received amount. Our initial
normalizer rejects these cases. More explicit examples connecting each output
field to the exact recipient and encoded protection would improve integration
clarity. This is a documentation/schema observation, not a measured live API bug.

### Approval and agent metadata need precise scope labels

Token allowance to Permit2 and Permit2 allowance to Universal Router are distinct.
An unsigned quote/preparation service does not establish that either remains
sufficient at execution. The documented `x-permit2-disabled` proxy is a different
execution profile, not a verifier shortcut. We expose prerequisites without
generating permits or requesting keys. The agent metadata fields
`decision_origin`, `integration_name` and `version` are useful attribution labels;
they do not authenticate a principal or prove a financial instruction existed
before execution.

### What worked in actual local execution

Pinned source and public artifacts made it possible to independently encode and
execute the supported 2.1.2 path, compare compiled and observed runtimes, and check
raw output against both QuoterV2 and a separate exact-in AMM calculation. The
controlled negative experiment succeeded onchain while violating a wider owner
minimum; it had already been denied in advisory preflight, and the isolated test
harness explicitly continued. Uniswap's encoded minimum remained satisfied.

The [dated primary-source register](docs/agentic/UNISWAP_SOURCE_REGISTER.md),
[integration boundaries](docs/agentic/UNISWAP_INTEGRATION.md),
[controlled execution](docs/agentic/LOCAL_EVM.md) and
[acceptance evidence](docs/agentic/ACCEPTANCE.md) support these observations.
Public Sepolia liquidity, actual API route shape, rate-limit behavior under a real
credential and live prepared-transaction compatibility remain unobserved.
