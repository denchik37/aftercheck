# Isolated local execution harness: third-party notices

This directory is an **optional development and testing harness**. Its EVM,
compiler and signing dependencies are not imported into Aftercheck's verification
runtime or browser bundle. It executes only disposable local assets on a fresh
loopback Anvil process. It never uses an RPC endpoint or wallet credential from
the environment.

The harness compiles unmodified public contracts or deploys public npm artifacts.
Each component retains its own upstream license. The surrounding TypeScript
verifier does not relicense these contracts. Captured runtime bytecode remains
subject to its original component and dependency notices.

| Component | Pinned source | License / corresponding source |
|---|---|---|
| Universal Router 2.1.2 | `802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` | [Official corresponding source](https://github.com/Uniswap/universal-router/tree/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3); GPL-3.0-or-later; [license](licenses/UNIVERSAL_ROUTER_GPL3.txt) |
| Permit2 | `cc56ad0f3439c502c246fc5cfcc3db92bb8b7219` | [Official source](https://github.com/Uniswap/permit2/tree/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219); MIT; [license](licenses/PERMIT2_MIT.txt) |
| Solmate | `8d910d876f51c3b2585c9109409d601f600e68e1` | [Source](https://github.com/transmissions11/solmate/tree/8d910d876f51c3b2585c9109409d601f600e68e1); used ERC20 and SafeTransferLib source files identify AGPL-3.0-only; [license](licenses/SOLMATE_AGPL3.txt) |
| Uniswap V2 core interface | npm `@uniswap/v2-core@1.0.1`, lockfile integrity pinned | [Official source and license](https://github.com/Uniswap/v2-core/tree/v1.0.1); GPL-3.0, [license text](licenses/UNIVERSAL_ROUTER_GPL3.txt). Imported interface has no per-file SPDX line; repository license is recorded here. Required for compilation, not an admitted swap profile. |
| Uniswap V3 core | npm `@uniswap/v3-core@1.0.1`, lockfile integrity pinned | [Official source](https://github.com/Uniswap/v3-core/tree/v1.0.1); published factory/pool artifacts; original BUSL-1.1 terms and stated change license; interfaces/libraries have individual GPL/MIT notices; [license](licenses/V3_CORE_LICENSE.txt) |
| Uniswap V3 periphery | `b325bb0905d922ae61fcc7df85ee802e8df5e96c` for imported source; npm `@uniswap/v3-periphery@1.4.4` for QuoterV2 artifact | [Pinned source](https://github.com/Uniswap/v3-periphery/tree/b325bb0905d922ae61fcc7df85ee802e8df5e96c), [QuoterV2 release source](https://github.com/Uniswap/v3-periphery/tree/v1.4.4); GPL-2.0-or-later with individual file notices; [license](licenses/V3_PERIPHERY_GPL2.txt) |
| Uniswap V4 periphery | `545a5d2a87228167edde48f3b9eda122d1e3c4d6` | [Source](https://github.com/Uniswap/v4-periphery/tree/545a5d2a87228167edde48f3b9eda122d1e3c4d6); MIT; [license](licenses/V4_PERIPHERY_MIT.txt). Required to compile Universal Router, not an admitted swap profile. |
| Uniswap V4 core | `59d3ecf53afa9264a16bba0e38f4c5d2231f80bc` | [Source](https://github.com/Uniswap/v4-core/tree/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc); individual MIT and BUSL-1.1 files, including CurrencyReserves, NonzeroDeltaCount and Lock. This harness is non-production testing; [BUSL license](licenses/V4_CORE_LICENSE.txt), [MIT license](licenses/V4_CORE_MIT.txt). |
| OpenZeppelin Contracts | npm `5.0.2` | [Official source](https://github.com/OpenZeppelin/openzeppelin-contracts/tree/v5.0.2); MIT; [license](licenses/OPENZEPPELIN_MIT.txt) |
| Anvil | npm `@foundry-rs/anvil@1.7.1` | [Official Foundry source](https://github.com/foundry-rs/foundry); the installed distribution carries its own notices. |
| ethers | npm `6.17.0` | [Official source](https://github.com/ethers-io/ethers.js); MIT; independent ABI encoding and local test-only transaction submission. |
| Solidity compilers | npm `solc@0.8.26` and `solc@0.8.17` | [Official source](https://github.com/ethereum/solidity); toolchain notices remain in the installed packages. |

`setup.mjs`, `compile.mjs`, the lockfile, compiler settings and the public pinned
sources provide the materials required to reproduce the local contract artifacts.
`output/compiled/source-hashes.json` records every compiler-imported source digest
and its SPDX label. `output/runtime-source-comparison.json` records exact runtime
comparison and immutable substitutions. No upstream source is modified or claimed
as original Aftercheck implementation.

`contracts/ControlledAssets.sol` is original Aftercheck test code under MIT. Its
tokens have no financial value. Its liquidity helper exists only to initialize
the controlled pool and is not part of a verified swap transaction.
