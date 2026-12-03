# F1: a favorable quote with insufficient output protection

The controlled experiment establishes a specific financial distinction: an actual
quote can meet the frozen owner minimum while the exact prepared transaction
permits less. After a separately executed market move, that unchanged transaction
can succeed within its encoded protection and still violate the owner minimum.
The separate positive control satisfies both requirements.

**Evidence status:** the captures below are development executions on a disposable
local EVM. Their recorded source is commit
`11b1ff91c321c26e446623629736c8db16620ebd`, tree
`602117eea408466cb7886ae1d3883cea4cb7af61`, with the three new experiment files
uncommitted. Each capture records the exact source-file hashes; the successful
runs verify that those files stayed unchanged during execution. They do not
establish clean-source verification of the full feedback/UI amendment. The browser
and reference-consumer runs have their own working-tree evidence. Final functional
pin verification is a separate checkpoint.
The [development status](evidence/protection-gap-2026-12-04/development-status.json)
and [archive inventory](evidence/protection-gap-2026-12-04/archive-inventory.json)
retain the per-run qualification and byte hashes.

**Separate clean-source verification — 4 December 2026:** a clean checkout at
`605f66881a5943be3421cd05993d93fed57492e8`, tree
`3689d4488bbc1c982b169e5bdf13bd4514b838b1`, repeated the three actual local swaps
and passed all three protection-gap tests, including exact positive/adverse
package replay with exits 0 / 2. The reference consumer also ran on the new
prospective record and returned `WAIT_FOR_PROTECTED_PROPOSAL`, preserving the
policy and calldata. The same source passed 643 Node tests, 103 Outcome browser
checks with 14 package and 14 feedback comparisons, and 46 historical browser
checks with 18 package comparisons. All 664 tracked files remained unchanged.
These are new clean-source results, documented in [ACCEPTANCE.md](ACCEPTANCE.md)
and the [current evidence index](evidence/protection-gap-2026-12-04/). They do not
change the source identities or findings of the development captures below.

## The four observed quantities

Both operations use `1000000000000000000` raw input units on chain `31337`, a
fee-3000 V3 pool, and plain local test assets with 18 decimals. These quantities
are neither USDC/WETH balances nor dollar valuations. The quote is an actual
block-bound call to the deployed local QuoterV2, recorded as
`LOCAL_EVM_SIMULATION`; it is not a Trading API response.

| Quantity, raw output-token units | Positive control | Adverse protection-gap case |
|---|---:|---:|
| Original quoted output | `996999005991991025` | `996997017979937173` |
| Frozen owner minimum | `996000000000000000` | `996000000000000000` |
| Effective encoded minimum | `996000000000000000` | `990000000000000000` |
| Supported observed output | `996999005991991025` | `991059641994297716` |

At the qualified 18-decimal precision, the adverse comparison is:

```text
original quote 0.996997017979937173 >= owner minimum 0.996
encoded floor 0.990 <= actual output 0.991059641994297716 < owner minimum 0.996
```

The protection gap is `6000000000000000` raw units (`0.006`); the separately
observed shortfall is `4940358005702284` raw units (`0.004940358005702284`). The
protection gap describes a difference between requirements, not a realized loss.
Both gaps are zero in the positive control. All subtraction and comparison use
exact integers.

| Result dimension | Positive control | Adverse case |
|---|---|---|
| Preflight | `ALLOW_ADVISORY` | `DENY` |
| Quote-output check | `PASS` | `PASS` |
| Encoded-output-protection check | `PASS` | `VIOLATION` |
| Prepared/actual binding | `MATCH` | `MATCH` |
| Execution / support / coverage | `SUCCEEDED` / `SUPPORTED` / `COMPLETE` | `SUCCEEDED` / `SUPPORTED` / `COMPLETE` |
| Owner-policy verdict | `PASS` | `VIOLATION` |

Source: `result.json` and each case's `independent-measurements.json` in
[development attempt 03](evidence/protection-gap-2026-12-04/dev-attempt-03.tar.xz).
The exact retained packages are also available as the
[positive browser sample](../../web/evidence/outcome-protected-positive.json) and
[adverse browser sample](../../web/evidence/outcome-protection-gap.json).

## What actually happened

The [execution harness](../../scripts/outcome-local-evm/run-protection-gap.mjs)
deploys the pinned router, Permit2, V3 factory/pool and ordinary test tokens on a
fresh local chain. It checks the source-compiled runtime identities against the
registered local profile. A distinct disposable account receives and approves
the input tokens needed for the intervening swap.

The retained `events.json` in attempt 03 records this order:

| Event sequence | Captured action |
|---|---|
| 1–6 | Freeze the positive operation, obtain its actual quote, save its prospective record, and execute the exact compliant call in block `0x12`. |
| 7–10 | Freeze the separate adverse operation before its quote; retain the favorable quote, weaker preparation, `DENY`, and complete prospective record. Its quote uses block `0x12`. |
| 11 | Record the isolated harness override of `DENY`, including the original preparation digest and full transaction, before moving the market. |
| 12–15 | Quote and execute the distinct account's `3000000000000000000000`-raw-input swap; include it in block `0x13`. |
| 16–17 | Measure the changed state with a separate QuoterV2 call. This measurement does not replace the operation's original quote, preparation or assessment. |
| 18–19 | Submit the original adverse prepared bytes unchanged and observe their successful inclusion in block `0x14`. |

The market-moving transaction actually receives
`2982074659540850830891` raw output units. The harness independently compares
account balance deltas, the pool's resulting square-root price, the receipt logs,
the included full transaction bytes and the original prepared transaction. Both
operation swaps produce the supported two token transfers and one pool swap.
There is no snapshot rollback between the positive control, market move and
adverse execution. Their exact observations are retained in the archive's
`actual-execution.json` files.

The adverse submission is a deliberate **external local test-harness override**.
Aftercheck's advisory remains `DENY`; the verifier does not sign, approve, submit
or change the call. The test demonstrates a consequence of ignoring that denial.
Its standard encoded swap protections remain satisfied. Local event order and
hashes describe this controlled run, without independently authenticating owner
consent or public-chain chronology/finality.

The original [policy-violation example](../../examples/outcomes/policy-violation/outcome-package.json)
and the other three historical local examples remain preserved. That older
violation already had a quote below its owner floor. It must not be relabeled as
the newer favorable-quote case or replaced by its evidence.
The [preservation comparison](evidence/protection-gap-2026-12-04/preservation-audit.json)
records the unchanged historical bytes at this development checkpoint.

## Effective protection includes the hop constraint

The supported action is one Universal Router 2.1.2 `V3_SWAP_EXACT_IN` command,
with a complete six-field input, one pool, wallet payer and zero native value.
Both new controls explicitly encode an **empty** `minHopPriceX36` array. The
independent ethers ABI encoding and the shared decoder agree on every prepared
byte. For these two controls, the ABI minimum therefore is the effective floor.

That equality is not assumed for every admitted action. The additive pure helper
[`effectiveOutcomeOutputProtection`](../../src/outcome-router.ts) interprets the
reviewed version-specific arithmetic. Let `A` be the positive exact input, `M`
the ABI output minimum, `P` the optional single hop-price entry, and `S = 10^36`:

- Empty array: the effective lower bound is `M`.
- Present entry: the hop lower bound is `H = ceil(P × A / S)` and the effective
  lower bound is `max(M, H)`.
- A present entry also executes the router's checked `output × S`
  multiplication. Consequently a successful output must be at most
  `floor((2^256 − 1) / S)`, including when the entry is explicitly `[0]`.
- With an empty array, the checked negation of the signed pool delta still
  excludes an output of `2^255`. An ABI minimum above `2^255 − 1` is infeasible.

The helper uses unbounded bigint for the intermediate ceiling calculation and
then checks these EVM feasibility bounds. An infeasible lower bound returns
`UNSUPPORTED` with a null effective minimum; malformed raw values are rejected.
`maximumOutputRaw: null` for an empty array means the hop-multiplication ceiling
is absent, not that liquidity or other EVM bounds are unlimited. The input is
bounded by the supported Permit2 `uint160` payment path.

`ESTABLISHED` describes a lower bound conditional on the registered call/runtime
semantics. It does not prove current runtime identity, liquidity, funding,
allowances, execution or a presently favorable assessment. Those qualifications
remain separate. Feedback does not change legacy preflight decisions: if a hop
constraint closes an apparent ABI-only gap, the additive comparison must not
advertise that gap, while any original `DENY` remains visible.

Authority: pinned upstream commit
`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3`, especially
[V3SwapRouter](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v3/V3SwapRouter.sol),
[Dispatcher](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol),
[Constants](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/libraries/Constants.sol),
and the [reviewed source register](UNISWAP_SOURCE_REGISTER.md).
The [focused helper tests](../../test/outcome-output-protection.test.mjs) cover
ceiling precision, hop floors that dominate the ABI field, empty versus `[0]`,
checked overflow and malformed/range-limited inputs.

## Debit and independent expected amounts

[`maximumExecutableDebit`](../../src/outcome-lineage.ts) uses the same complete
decoder and source-owned deployment registry. For this single exact-input action,
with the qualified token/payer/fee identities and no auxiliary commands, the
established input-token bound is `1000000000000000000` raw units. It is not taken
from an agent's requested cap or an output quote. The bound is distinct from
actual debit, native gas expense, balance, reserve and a future reservation.
Unsupported or incomplete action semantics do not produce a usable bound.

The [independent arithmetic oracle](../../scripts/outcome-local-evm/local-amm-oracle.mjs)
does not call the financial evaluator. With liquidity `L = 10^24`, initial
square-root price `Q96 = 2^96`, fee 3000 and token0 input, it calculates:

```text
afterFee = floor(input × 997000 / 1000000)
nextSqrt = ceil(((L × Q96) × sqrt) / ((L × Q96) + afterFee × sqrt))
output = floor(L × (sqrt − nextSqrt) / Q96)
```

This oracle is restricted to square-root prices between `0.995 × Q96` and `Q96`,
unchanged liquidity, tick spacing 60 and zero initialized tick crossings. The
nonzero movement stays in the reviewed nearby negative tick-bitmap word after
the zero-size tick-0 boundary step. Other bitmap boundaries can change fee
rounding; the helper is not a general constant-liquidity swap simulator.

The [actual-EVM tests](../../scripts/outcome-local-evm/protection-gap.test.mjs)
require exact agreement between fixed integer expectations, actual QuoterV2
results, resulting pool prices and measured token deltas. They also check
deadlines, sequence, unchanged source, prepared/actual bytes and both complete
reports. Separate processes replay the complete packages with networking
disabled: exit `0` for the positive case and `2` for the coherent violation,
with exact package-byte parity.

## Feedback, the waiting consumer and browser

[`operationFeedback`](../../src/outcome-feedback.ts) adds the four quantities,
qualified signed differences and stable reason codes without rewriting the v1
reports or package. Missing, mismatched and unsupported quantities remain
unavailable; captured-time replay is distinct from an explicit current
assessment. The [feedback/action-port guide](FINANCIAL_FEEDBACK_AND_ACTION_PORTS.md)
defines the API and its F3-facing boundaries.

The actual [reference consumer](../../scripts/reference-feedback-agent.mjs) was
run with the offline guard on attempt 03's saved
`adverse-protection-gap/prospective-record-before-execution.json`. It consumed
`PROTECTION_GAP` and returned `action: WAIT`,
`state: WAIT_FOR_PROTECTED_PROPOSAL`, without changing the saved record, owner
policy or prepared action. It made zero acquisition/public RPC requests and
retained `executionAuthority: NONE`. The readable
[response](evidence/protection-gap-2026-12-04/reference-consumer/reference-response.json)
and [unchanged-record audit](evidence/protection-gap-2026-12-04/reference-consumer-audit.json)
are working-tree development observations, separate from a clean-pin rerun.

The consumer's implemented constructive behavior is waiting with a reason. It
does not acquire or prepare a replacement. When given an already registered or
executed record, its first response is
`WAIT_FOR_EXISTING_ATTEMPT_RECONCILIATION`; it cannot erase that attempt to make
refresh possible.

The [Outcome Contracts workspace](../../web/outcomes.html) now has six retained
local samples: the new protection-gap and protected-positive cases, plus the
unchanged accepted, original-violation, mismatch and unknown-reserve cases. It
shows the four values, exact differences, structured reasons and downloadable
feedback alongside the existing record/package exports.

The development [browser summary](evidence/protection-gap-2026-12-04/development-browser-summary.json)
and [full browser evidence](evidence/protection-gap-2026-12-04/development-browser.tar.xz)
record 103 checks, 14 complete CLI package replay comparisons and 14 canonical
feedback comparisons, with zero offline requests, browser errors or dialogs.
Its source/asset digest identifies the exercised working tree. These retained
samples do not claim new live acquisition, public execution, shared-capital
coordination or an implemented Control Tower treasury workspace.

## Retained attempts and reproduction

| Evidence | Actual scope |
|---|---|
| [Attempt 01](evidence/protection-gap-2026-12-04/dev-attempt-01.tar.xz) | Preserves a real positive execution followed by a harness object-prototype comparison failure. It is a failed attempt, not a completed adverse experiment. |
| [Attempt 02](evidence/protection-gap-2026-12-04/dev-attempt-02.tar.xz) | Passed the three actual local swaps and both independent offline package replays after changing the report comparison to canonical complete-report equality. |
| [Attempt 03](evidence/protection-gap-2026-12-04/dev-attempt-03.tar.xz) | Repeated the actual experiment with complete prospective record snapshots saved before override, movement and submission. Supplies the two new browser packages. |

Each archive retains the original capture bytes and source identities. A later
successful run does not overwrite the earlier failure. No Trading API or
public-chain RPC requests are part of these local experiments.

From a prepared checkout with Node.js 24 and the isolated pinned tooling installed:

```bash
node --experimental-strip-types --test scripts/outcome-local-evm/protection-gap.test.mjs
node --experimental-strip-types --import ./scripts/offline-guard.mjs bin/outcome.mjs replay web/evidence/outcome-protection-gap.json output/gap-replay
node --experimental-strip-types --import ./scripts/offline-guard.mjs bin/outcome.mjs feedback web/evidence/outcome-protection-gap.json output/gap-feedback
```

The first command creates new disposable local execution evidence. The second
replays the retained adverse package and is expected to exit `2`; the third
exports recomputed feedback and exits `0` on a successful export, including for
`DENY`/`VIOLATION`. Use fresh output directories. Dependency/source installation
is documented in the [local harness guide](LOCAL_EVM.md).

## Public acquisition boundary

Private owner operations are separate from these publishable local test cases.
The public-repository owner qualification path now requires
`disclosure: PUBLIC_APPROVED` for `aftercheck.live-owner-plan.v1`. The
[disclosure guard](../../scripts/qualification-operation.mjs) rejects missing or
other classifications before reading owner parameters; the
[runner](../../scripts/qualify-outcome-live.mjs) invokes it before acquisition.
[Regression tests](../../test/outcome-owner-qualification.test.mjs) exercise this
ordering. A disclosure label does not encrypt data or authenticate consent. The
public workflow is not a private delivery channel, and the marker must not be
changed merely to bypass a private operation's publication review.

The approved future product path is documented separately in
[NEXT_FEATURES.md](NEXT_FEATURES.md): finish the scoped F1 gates, then implement
F3 coordination, then F4's Control Tower operator experience. The measured local
case supplies F1 evidence; it does not implement that later treasury scenario.
