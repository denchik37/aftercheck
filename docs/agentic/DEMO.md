# Outcome Contracts demonstration

**Use this as a controlled local demonstration.** The retained examples are real
isolated-EVM executions with real local QuoterV2 calls. They are not Trading API
responses, public-testnet transactions or a new hosted deployment. The session
made zero actual Trading API requests and zero public blockchain RPC requests.
Final source/run identities and acceptance status belong in the readiness record.

## Prepare and replay

From the Aftercheck checkout, using Node.js 24+:

```bash
npm ci --ignore-scripts
npm run verify
npm run demo
npm run demo:outcomes
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

`demo` preserves the earlier historical workflow. `demo:outcomes` recomputes the
four retained controlled records with fetch and common Node networking entry
points disabled; it does not execute another transaction. That guard is a test
instrument, not an operating-system network sandbox.

Open `http://127.0.0.1:8080/outcomes.html`. The separate historical inspector remains
at `http://127.0.0.1:8080/inspector.html`. Serve over localhost/HTTPS for native Web
Crypto and ES modules; direct `file://` module loading is not the supported launch.

PowerShell equivalents:

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run verify
npm.cmd run demo
npm.cmd run demo:outcomes
py -m http.server 8080 --bind 127.0.0.1 --directory web
```

These are documented Windows commands. The local execution session ran on Linux;
do not infer Windows acceptance from those commands until Windows CI/actual
execution establishes it.

## Show four real operations

Load the corresponding example in the browser or import its self-contained
`examples/outcomes/<case>/outcome-package.json`. Show the original owner policy,
agent proposal, local quote, prepared action, preflight and actual observation.
The page's labels distinguish retained controlled replay from a new live operation.

| Case directory | Owner required output | Actual output raw units | Demonstration |
|---|---:|---:|---|
| `accepted` | 990000000000000000 | 996999005991991025 | Advisory ALLOW, exact action MATCH, SUCCEEDED and scoped PASS. |
| `policy-violation` | 1000000000000000000 | 996997017979937173 | Preflight DENY because the wider owner rule is not protected. The isolated harness intentionally proceeded. Execution succeeded while policy failed. |
| `execution-mismatch` | 990000000000000000 | 996995029973829448 to a different recipient | Original preparation received advisory ALLOW, but actual calldata changed. MISMATCH prevents attaching that success to the intended action; bound result UNKNOWN. |
| `reserve-unknown` | 990000000000000000 plus reserve floor `1` | 996993041973667825 | The reserve rule was frozen before this operation. Advisory UNKNOWN; the harness explicitly continued. Matched successful execution still has PARTIAL evidence and UNKNOWN outcome. |

Each operation spends exactly `1000000000000000000` input raw units and encodes
minimum output `990000000000000000`. Both controlled tokens have 18 decimals in
their reviewed source. The encoded minimum is satisfied in every successful case.
The violation is against the wider owner policy, not a supposed failure of Uniswap
to enforce its own minimum.

Inspect the comparison table and individual checks, then open evidence to show
transaction, receipt, block, contract code/metadata, raw quote call/result and
digests. Input/output expectations were independently checked against actual
balances and an integer AMM calculation, not copied from the verifier's verdict.

## Independent package replay

Download the actual `outcome-package.json` from the browser. After installing the
matching evaluator/development dependencies, disconnect networking and run:

```bash
npm run outcome -- replay /absolute/path/outcome-package.json output/replayed-outcome
```

```powershell
npm.cmd run outcome -- replay C:\path\outcome-package.json output/replayed-outcome
```

Exit codes are **0 PASS, 2 VIOLATION, 3 UNKNOWN/incomplete, 1 invalid input**. A
deliberate negative/unknown demonstration therefore has an expected nonzero exit.
The replay recomputes the full report and manifest at the captured evaluation
time. It does not merely display the supplied verdict or refresh historical
freshness/finality. Compare the saved recomputed `outcome.json` and `preflight.json`
with the downloaded package's corresponding reports.

## Author a new operation and hand off to a local developer

In the browser, define the principal policy and proposed action, freeze a new
revision, and download `operation.json`. A credential-free new operation remains
incomplete; later stages must not appear achieved.

The local developer commands are:

```bash
npm run outcome -- create policy.json proposal.json output/operation
npm run outcome -- quote output/operation/outcome-record.json output/quoted
npm run outcome -- preflight output/quoted/outcome-record.json output/preflight
```

For live acquisition, configure `AFTERCHECK_UNISWAP_API_KEY` locally, outside source
files and shell history; optional authorized read-only RPC uses
`AFTERCHECK_RPC_URL`. Do not enter credentials into the browser or exported JSON.
Live `quote` is currently limited to Sepolia. It may inspect approval prerequisites
and obtain an unsigned prepared transaction, but it never signs or sends one.
The public profile remains unqualified until an actual compatible route, pair and
runtime evidence have been reviewed. A missing key or unsupported route is a
truthful incomplete result.

When a separate authorized execution application has supplied a transaction hash:

```bash
npm run outcome -- register output/quoted/outcome-record.json <transaction-hash> output/registered
npm run outcome -- collect output/registered/outcome-record.json output/collected
npm run outcome -- export output/collected/outcome-record.json output/portable
```

PowerShell uses `npm.cmd` with the same arguments; replace the angle-bracket
placeholder with the actual hash. Registration does not prove execution. The
collector requires a qualified deployment and independently fetches the actual
transaction. The currently retained local chain has been shut down, so use its
saved package for replay rather than trying to collect it from a public RPC.

## Reproduce the actual isolated execution

The optional [local EVM guide](LOCAL_EVM.md) contains source pins, exact authority
boundaries and setup. From the repository:

```bash
cd scripts/outcome-local-evm
npm ci --ignore-scripts
npm run setup
npm run compile
npm run demo
```

This command deliberately executes four local experiments, including one denial
and one uncertainty override. It accepts no public endpoint or wallet key. Output
records source revision, dirty status, source hashes and actual transaction IDs.

`--ignore-scripts` was used successfully on Linux x64: the Anvil wrapper resolves
the installed pinned `@foundry-rs/anvil-linux-amd64` optional package directly.
The pinned distribution advertises Linux/macOS x64/arm64 and Windows x64 binaries;
Windows ARM64 is not in its platform mapping. Do not install with
`--omit=optional`. If a platform binary is unavailable, use retained Node/browser
replay; do not enable an unreviewed download/install script as an automatic fallback.
Windows harness execution remains a separate verification step.
