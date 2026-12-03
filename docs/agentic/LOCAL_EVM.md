# Outcome Contracts: controlled local execution

**Engineering work dated 3 December 2026.** This is a separate product-development
test, not work attributed to an earlier event. It establishes a controlled local
lifecycle. It does not establish a genuine Trading API quote or a prospective
public-testnet demonstration.

## What actually runs

The optional harness creates a new Anvil 1.7.1 process on an automatically selected
loopback port, chain ID **31337**, Cancun rules. It deploys the actual official
Universal Router **2.1.2**, official Permit2, official Uniswap V3 factory and pool,
official QuoterV2, and two original plain ERC-20 test assets. It mints actual V3
liquidity with a separate setup helper. The verifier and application do not import
any signer, EVM or compiler from this directory.

The test setup creates ERC-20 and Permit2 allowances **only on that disposable
chain**. The process does not accept a user-supplied endpoint or private key and
never reads the user's provider configuration. It sends only to that fresh
loopback chain and does not broadcast to a public network. Test account keys and
addresses are not inherently restricted to one chain. The subprocess is terminated
on success or error. There is no public transaction broadcast, public RPC use or
provider fee.

Each case freezes the original owner policy and agent proposal through
`createIntent`, writes them before acquiring a quote, calls the real local
QuoterV2 with `eth_call` at a retained block hash, records the raw call and return,
prepares exact router calldata, captures code/balance/allowance evidence, and runs
the shared preflight evaluator. A separate harness then submits the local test
transaction. The shared read-only collector and outcome engine reconcile the
result. The harness deliberately overrides a denial in one negative experiment;
Aftercheck does not acquire transaction-execution authority.

The quote is explicitly **LOCAL_EVM_SIMULATION**, obtained from local QuoterV2.
It is not a fabricated Trading API response. Agent identity is a supplied label,
and the decision source is `deterministic_simulator`. Local timestamps and digest
records do not independently authenticate historical consent or chronology.

## Executed cases and independent financial expectations

All four cases spend exactly **1,000,000,000,000,000,000 input raw units**, use one
V3 pool at fee tier 3000, and encode minimum output
**990,000,000,000,000,000**. Both tokens have 18 decimals in their compiled source.

| Case | Owner minimum raw units | Actual received raw units | Preflight | Actual result |
|---|---:|---:|---|---|
| Accepted | 990000000000000000 | 996999005991991025 | ALLOW_ADVISORY | MATCH, SUCCEEDED, COMPLETE, PASS |
| Wider output-policy violation | 1000000000000000000 | 996997017979937173 | DENY | Harness deliberately proceeds: MATCH, SUCCEEDED, COMPLETE, VIOLATION |
| Different executed recipient | 990000000000000000 | 996995029973829448 to a different local recipient | ALLOW_ADVISORY for the frozen intended transaction | Actual calldata changed: MISMATCH; bound outcome UNKNOWN; separate actual-policy VIOLATION |
| Required reserve unavailable | 990000000000000000, plus reserve floor `1` | 996993041973667825 | UNKNOWN | Harness deliberately continues: MATCH, SUCCEEDED, PARTIAL, UNKNOWN; required reserve remains UNKNOWN |

These expected amounts are not derived from the evaluator. The harness checks
them against an independent exact-in integer calculation using the real pool's
pre-swap square-root price and liquidity, the actual QuoterV2 result, and independent
before/after ERC-20 balances. It also checks that no initialized tick is crossed.
The output drops slightly across the four sequential swaps as the pool price
changes. The router's encoded minimum is satisfied in every successful case; the
negative case violates the owner's wider minimum.

The fourth operation freezes its reserve requirement **before** its own quote and
execution. It does not retrofit a policy onto a previous transaction. Its actual
receipt-observed input/output checks pass, while the unestablished reserve remains
UNKNOWN. The isolated test harness explicitly records proceeding after an UNKNOWN
advisory; an ordinary reference agent must wait for adequate evidence.

The actual transaction hashes are generated for each fresh run. The current
retained execution identities belong in the feature evidence/readiness record;
the commands below generate a new local run with new timestamps and hashes.

## Source and runtime qualification

Universal Router is pinned to official tag 2.1.2, commit
`802fe4c18f47300e0f183e2a42e9146ec2ea9fc3`. Permit2 is the pinned submodule
`cc56ad0f3439c502c246fc5cfcc3db92bb8b7219`. Universal Router uses solc 0.8.26,
Cancun, IR compilation, 3000 optimizer runs and no metadata bytecode hash. Permit2
uses solc 0.8.17, London, IR, 1,000,000 optimizer runs and no metadata bytecode hash.
The original test contracts use solc 0.8.26 and 200 optimizer runs.

Deployment order is fixed, producing stable test addresses and runtime identities.
The harness verifies that each observed router and Permit2 runtime exactly equals
the compiler output outside compiler-declared immutable slots. It validates every
immutable slot against independently assembled constructor arguments, chain ID,
contract addresses and EIP-712 domain values. The test token runtimes are byte-for-
byte equal to their original compiler outputs.

The published V3 npm artifacts do not contain compiler `immutableReferences`.
For their factory and pool, the harness separately disassembles EVM PUSH data,
admits only original all-zero PUSH32 relocation sites, checks substituted values
against the independently known factory/pool identities and constants, and
compares every remaining byte with the official artifact. This is labeled as an
artifact relocation comparison, not a compiler-reference proof. A first direct
factory byte comparison correctly failed because `NoDelegateCall` embeds its own
deployment address; the final comparison explicitly validates that substitution.

The core registry pins the six independently inspected local runtime SHA-256
values for router, factory, Permit2, input token, output token and pool. An imported
package cannot qualify its own runtime by supplying a new hash. **These local
hashes do not qualify the public Sepolia deployment.** The local router has
explicitly inert constructor targets for unused V2/V4/migration/bridge functions;
those commands are excluded by the verifier.

Upstream licensing and corresponding-source links are in
[the harness notices](../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md).

## Run from a fresh checkout

Requires Node.js 24+, npm, Git, and an Anvil-supported operating system. The first
setup downloads pinned public sources and dependencies; subsequent verification
of retained outcome packages requires none of these harness tools.

```bash
npm ci --ignore-scripts
cd scripts/outcome-local-evm
npm ci --ignore-scripts
npm run setup
npm run compile
npm run demo
```

Windows PowerShell uses the same layout:

```powershell
npm.cmd ci --ignore-scripts
Set-Location scripts/outcome-local-evm
npm.cmd ci --ignore-scripts
npm.cmd run setup
npm.cmd run compile
npm.cmd run demo
```

The Anvil wrapper resolves the pinned platform-specific binary even with npm
lifecycle scripts disabled. The harness doesn't modify an installed wallet or
require a key. An already fetched, unmodified pinned source tree can be reused:

```bash
node setup.mjs --source /absolute/path/to/universal-router
```

The command rejects a different source revision or modified contract/submodule
source. Compiler inputs and installed dependency versions are separately recorded.

## Output and offline use

Output remains in `scripts/outcome-local-evm/output/`. It includes:

- `qualification.json`: candidate deployment addresses and runtime hashes for
  explicit engineering review, not self-authorizing imported evidence.
- `runtime-observations.json` and `runtime-source-comparison.json`: actual code and
  reproducible source-to-runtime checks.
- `execution-record.json`: local deployment/setup/swap identities, collection
  attempts, compiler/source manifest and exact environment labels. It also records
  the Git source revision, whether the working tree was dirty, SHA-256 for each
  evaluator/harness source file, and an assertion that those files did not change
  during execution. A working-tree run is not described as an exact clean-commit run.
- `cases/<case>/operation-before-quote.json`, `quote-before-send.json`,
  `prepared-before-send.json`, `preflight-state-before-send.json` and
  `preflight-before-send.json`: the inputs and real advisory decision saved before
  the test harness submits the swap.
- `cases/<case>/execution-reference.json`, `execution-evidence.json`, `outcome.json`,
  `raw-evidence.json` and `independent-expectations.json`: actual retained observations,
  recomputed financial findings and the independent numeric oracle.

Use the main Outcome Package export/replay interface to assemble the retained
operation and replay it without Anvil, npm harness dependencies, RPC or the
Trading API. Do not copy the candidate `qualification.json` into an imported
package as though it granted protocol support.

The local chain provides no public consensus finality. Receipt-scoped verification
does not establish an arbitrary transaction-boundary account reserve. The test is
not an audit, custody system, transaction-enforcement system or production financial
assurance.


## Live-qualification continuation: actual clock and metadata checks

The original phase 03 CI run correctly rejected a transaction included one second
before the host-recorded preparation. The isolated harness now schedules its next
actual Anvil block at or after all frozen preparation times and strictly after
the parent, waiting at most five seconds for actual host time. It records that plan
before sending and verifies the mined timestamp. No verifier check, evidence time
or owner expiry is relaxed. The separate real Anvil regression deliberately
reproduces the early inclusion and then proves coherent actual scheduling.

Final public source `4f599c40955634999b84d8f7b6e813e9a443b607` passed that regression,
four new actual controlled swaps and independent complete-package replay. The
[original execution record](evidence/live-2026-12-03/verification-4f599c4/execution-record.json)
and [fresh replay record](evidence/live-2026-12-03/verification-4f599c4/fresh-package-replay-summary.json)
are separate from the unchanged earlier example files. The controlled run counts
283 explicit harness reads, including 80 outcome collection reads; these are local,
not public RPC or Trading API usage.

A separate experiment executes canonical calldata and the full 602-byte observed
API metadata format from identical local initial state, requiring equal exact
token effects and three receipt events. Its input/output are local disposable
tokens; it does not claim the public API transaction was submitted. Gas equality
is not asserted. See the [earlier independently executed proof](evidence/live-2026-12-03/verification-6c9246c/metadata-suffix-Q5Xi5J/result.json)
and [final complete CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405).

```bash
node --experimental-strip-types --test scripts/outcome-local-evm/local-clock.test.mjs
node --experimental-strip-types scripts/outcome-local-evm/run-metadata-suffix.mjs
```

These commands use only the separately authorized disposable local execution
harness. They never add signing or broadcast authority to the verifier.
