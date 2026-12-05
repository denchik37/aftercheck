# Disposable first-mint gas correction — 5 December 2026

## Preserved failure

PR #56's push [Verify run 47533933837](https://github.com/denchik37/aftercheck/actions/runs/47533933837),
job `145718299524`, failed at the protection-gap experiment's initial liquidity
mint. Its clean source was `a69f374ffa553fe5a68f8e157fbe36969a6c6e00`, tree
`0da5c0ef8f120b143d15f4ff356302afcd85fcd7`. The helper call at
`run-protection-gap.mjs:104` used automatic gas estimation without an override.
That experiment stopped before its financial cases ran.

The retained error contains a receipt for transaction
`0x511a726c0df65f4e59b2000d6754f0df6199467c31d6b6aeb5fde15f9678acc4`:
block **12**, status **0**, gas used **344,232**, target
`0x0165878a594ca255338adfa4d48449f69242eb8f`.
The original raw transaction, inclusion timestamp, pre-mint state and execution
trace were not captured. The specific original cause therefore remains an
inference, even though the controlled regression below reproduces its setup
position and exact failed gas usage.

The original `outcome-evm-47533933837-1.zip` is retained unchanged: **812,098
bytes**, SHA256
`d1b1eaaad789ab3357246f03d299eefdfb8cbfad0c9967c77b9da7749824e248`.
A later successful run does not replace this failure record.

## Mechanism and correction

The existing [capital setup regression](../capital/ACCEPTANCE_2026-12-04.md)
already established a timestamp-dependent first-mint failure for the larger
treasury scenario. The [V3 pool implementation](https://github.com/Uniswap/v3-core/blob/5ea68a77cb541c6b3812df783be71ba8c081e25f/contracts/UniswapV3Pool.sol)
updates the oracle when liquidity changes inside the current tick range.
[Oracle.write](https://github.com/Uniswap/v3-core/blob/5ea68a77cb541c6b3812df783be71ba8c081e25f/contracts/libraries/Oracle.sol)
returns early for the same timestamp and performs additional storage work when
the timestamp advances. The installed pinned `@uniswap/v3-core` 1.0.1 Oracle
source matches that referenced source exactly.

`local-setup-gas.mjs` now owns the existing finite **1,000,000 gas** allowance.
The capital harness retains its exported constant and behavior. The protection-
gap and base lifecycle harnesses use the same allowance for their initial mint.
Their deployment order, helper, plain-token supply, liquidity and initial pool
state match the new smaller-scale regression.

The fee-500 metadata experiment uses the same in-range mint/oracle path with a
different helper address and deployment count. It also consumes this allowance;
its complete existing controlled experiment passed after the change. The new
shared dependency is included in each affected source manifest, including the
capital demonstration's source-hash list.

Only disposable liquidity setup gas is affected. Swap amounts, encoded floors,
owner requirements, transaction binding, runtime identity checks, failure
handling and release gates are unchanged. A failed harness transaction still
terminates that workflow. No public API/RPC request, public-chain transaction,
credential or additional service is part of this correction.

## Actual regression results

The extended `capital-setup-gas.test.mjs` deploys the pinned contracts and runs
three explicit snapshot branches for each scale. Each branch starts from the
same pre-mint state, nonce, calldata and fee fields. Only the stated inclusion
timestamp and gas limit vary. It retains raw transactions, receipts, blocks,
nested call traces and post-state observations for all six branches.

| Scenario | Inclusion | Gas limit | Receipt status | Gas used | Nested pool result |
|---|---|---:|---:|---:|---|
| Capital, liquidity `10^28` | Same timestamp | 348,936 | 1 | 319,857 | Success |
| Capital, liquidity `10^28` | Next second | 348,936 | 0 | 344,256 | Out of gas |
| Capital, liquidity `10^28` | Next second | 1,000,000 | 1 | 324,256 | Success |
| Protection-gap/base, liquidity `10^24` | Same timestamp | 348,912 | 1 | 319,833 | Success |
| Protection-gap/base, liquidity `10^24` | Next second | 348,912 | 0 | 344,232 | Out of gas |
| Protection-gap/base, liquidity `10^24` | Next second | 1,000,000 | 1 | 324,232 | Success |

Both scales require **4,399** more actual gas at the later timestamp. The failed
branches leave liquidity and the oracle timestamp unchanged. The two estimated-
gas branches in each scale have identical signed transaction hashes, confirming
that only their inclusion environment changed.

## Source-bound local verification

Executed local source: `3ea831e17c0496aab0fb89e2e08202389369466b`; tree:
`90d36ab867d9369868f57b49cd066dcd8da7fa20`. All recorded runs report a clean
working tree. These identify the local executed commit, not a separately
published GitHub commit. Subsequent publication can have different commit
metadata; the implementation file hashes below bind the executed bytes.

Node **24.22.3**, pinned Anvil **1.7.1** and the existing pinned dependencies were
used. Dependencies and compiled artifacts were copied into an isolated checkout
after matching the package locks, compiler/setup sources, controlled contracts
and compiled source manifest. The existing actual runtime identity comparisons
passed. The recorded source hashes remained unchanged during execution.

| Command from repository root | Actual result |
|---|---|
| `node --experimental-strip-types --test scripts/outcome-local-evm/capital-setup-gas.test.mjs` | 2 passed; 0 failed/skipped; six recorded snapshot branches |
| `node --experimental-strip-types --test scripts/outcome-local-evm/protection-gap.test.mjs` | 3 passed; 0 failed/skipped; actual favorable-quote gap, adverse execution, positive control and offline replay |
| `node --experimental-strip-types scripts/outcome-local-evm/run.mjs` | Four actual lifecycle executions retained with their expected separate result dimensions |
| `node --experimental-strip-types scripts/outcome-local-evm/run-metadata-suffix.mjs` | Full 602-byte calldata submitted unchanged; expected output `999499001000748499` |

The protection-gap experiment retains quote `996997017979937173`, owner minimum
`996000000000000000`, encoded floor `990000000000000000` and actual output
`991059641994297716`. Its positive case is PASS and its adverse case is a
VIOLATION. The base mismatched and reserve-unknown cases remain UNKNOWN.

### Executed implementation SHA256 values

| File | SHA256 |
|---|---|
| `scripts/outcome-local-evm/local-setup-gas.mjs` | `cb57a61936d8e7a2142c7d56414b34e89249939ea9bf8fa681d164cdc4502f2f` |
| `scripts/outcome-local-evm/capital-setup-gas.test.mjs` | `76c953de6b87cf0e7ef53d1acdac134bef16081e28b1a0cacd49c81753a5f40e` |
| `scripts/outcome-local-evm/run-capital.mjs` | `79fdefef053c7574913212a33d5636463e2e0f13547d4beaeae961151b7f0158` |
| `scripts/outcome-local-evm/run-protection-gap.mjs` | `213efe4e4496b1b40ee179d34a2353578e5a1100b5bbccdf519fb5372b21c2fd` |
| `scripts/outcome-local-evm/run.mjs` | `e8d1cacaa414930c54decd730aa7258f818d96234ecdb688c665bb74e4317c31` |
| `scripts/outcome-local-evm/run-metadata-suffix.mjs` | `ac69988c707e6781ee2ee24163359b38ba1c036d979cb63488480526743341ae` |
| `scripts/capital-demo.mjs` | `76223176a1535e52bcee823ba3eeff60d2998a7ce7bbaa15b3311aff455a8616` |

### Retained local log SHA256 values

| Log | SHA256 |
|---|---|
| Gas regression | `0673f8a28bbea85d66766a94a18020735314c7867fd4a0449c8d09cbd5ad928f` |
| Protection-gap experiment | `0563efb42e5a24ea342456d16ea31dd989e9cfb61b63724a071b1cf16a04cd27` |
| Base lifecycle demo | `f5cde67f32b17bbaf9775840323c10b1901b2d0c709901f4ff0550d7481dad58` |
| Metadata experiment | `da4a8aa14c9fbfe92771e27eeddb64e32b837eb2eff015cfb54028efe559b041` |

Local verification is complete at this checkpoint. The final published source
still requires normal CI, followed by its separate public delivery acceptance.
This record does not claim that the corrected source is already deployed.
