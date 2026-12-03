# Aftercheck Outcome Contracts

**Product upgrade: 3 December 2026.** An Outcome Contract is a versioned financial
instruction and evidence record. It connects a frozen owner policy, an agent's
proposal, a quote, the exact prepared financial action, an external transaction
and independently recomputed findings. It is not an onchain enforcement contract.

The implementation preserves the complete **controlled local-EVM lifecycle** and
the browser/Node interface. It also provides a local operation journal, explicit
public-profile versioning and no-network prospective test-account templates. The
later bounded Uniswap Trading API/public RPC qualification has its own retained
successes, failures and limitations in [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md).
Source/runtime qualification and current per-action eligibility are separate:
an observed route does not establish wallet readiness or authorize execution.

See [READINESS.md](READINESS.md) for the actual release levels and source identities,
[ACCEPTANCE.md](ACCEPTANCE.md) for executed validation, and [DEMO.md](DEMO.md) for
the complete local presentation. Deployment status belongs to that source-bound
readiness record. Earlier event/submission records remain historical.

## Use the application

Requires Node.js 24+ and the locked development dependencies:

```bash
npm ci --ignore-scripts
npm run verify
npm run demo:outcomes
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Open `http://127.0.0.1:8080/outcomes.html` for **Evaluate an agent operation**.
`http://127.0.0.1:8080/inspector.html` preserves **Inspect a transaction**.
Both use the same Aftercheck visual system. Native Web Crypto requires localhost
or HTTPS; direct `file://` module loading is not supported.

On Windows PowerShell, use `npm.cmd` for the npm commands and `py` in place of
`python3`. The retained replay does not require the separate EVM harness or a
wallet. Windows commands are documented; this session's executed host was Linux.

The operation workspace supports:

1. Define owner constraints and the proposed action, then explicitly freeze a new
   revision. Missing stages stay visible and incomplete.
2. Download `operation.json`; acquire a quote with the local CLI. Import the
   returned operation record. No API key belongs in this browser.
3. Inspect quote identity/freshness, exact prepared bytes and the advisory checks.
   A favorable output estimate cannot excuse an encoded floor below owner policy.
4. Register an externally supplied transaction hash and import the corresponding
   collected record/evidence. Registration alone does not establish execution.
5. Compare required, proposed, prepared and observed values; inspect individual
   checks and source evidence; download a complete portable package.

The four sample buttons load actual retained **LOCAL_EVM** executions. Their quotes
are real local QuoterV2 simulations, not Trading API responses. Editing a policy
creates a different revision. Before an execution association, quote refresh
supersedes the current preparation and assessment. After registration, refresh and
quote-only replacement are refused while the existing evidence remains available.
Use the [local journal](LINEAGE.md) to preserve all earlier snapshots and to record
possible external handoff even when no hash is known. Such an attempt stays frozen
through timeout or quote expiry. Other invalid input clears old findings and export
availability; asynchronous completion cannot restore an older PASS.

## Developer interface

The additive [financial feedback and normalized action ports](FINANCIAL_FEEDBACK_AND_ACTION_PORTS.md)
provide the shared four-value comparison, exact signed differences, per-check agent
reason codes and F3-facing identity/debit/attempt facts. Their CLI export and actual
waiting reference client preserve the original v1 package reports and carry no
reservation or execution authority.

Import the TypeScript entry point using a Node 24 strip-types process or a suitable
TypeScript toolchain. The verifier has no runtime npm dependencies:

```typescript
import {
  createIntent, createTradingClient, getQuote, prepareExecution,
  evaluatePreflight, registerExecution, verifyOutcome,
  exportOutcomePackage, replayOutcomePackage, collectAgentOutcome
} from './src/outcome-agent.ts';
import {requestBudgetFromEnvironment} from './src/outcome-request-budget.ts';

// policy and proposal are caller-supplied strict objects described in SCHEMAS.md.
// The proposal omits policyId/policyDigest; createIntent assigns that binding.
const operation = await createIntent(policy, proposal);
// The owner-authorized grant and cumulative ledger are supplied locally.
const budget = await requestBudgetFromEnvironment();
const client = createTradingClient({
  apiKey: process.env.AFTERCHECK_UNISWAP_API_KEY!,
  maxRequests: 3,
  fetchImpl: budget.fetch('TRADING_API'),
  agentInfo: {
    decision_origin: 'human_mediated',
    integration_name: 'Aftercheck integration',
    version: '1.0.0'
  }
});
const acquired = await getQuote(operation, client);
const assessment = await evaluatePreflight(
  operation, acquired.record.quote, acquired.record.prepared,
  {evaluatedAt: acquired.record.evaluatedAt, state: acquired.record.preflightState}
);
// ALLOW_ADVISORY grants no execution authority. The caller must handle every
// other decision explicitly; this interface does not sign or broadcast.
const portable = await exportOutcomePackage(acquired.record);
const replayed = await replayOutcomePackage(portable);
```

`getQuote` is limited to Sepolia. It records exact `/quote` and approval-inspection
bodies, uses an admitted embedded transaction when available, or requests an
unsigned `/swap` under the selected preparation mode. It never rewrites returned
calldata to remove an unsupported command. `SIMULATED` is the ordinary mode;
`UNSIGNED_INSPECTION` requests construction without simulation and cannot produce
advisory ALLOW. Missing permit/approval prerequisites remain explicit. An imported
body cannot grant deployment support. Configuring a key does not qualify public
runtime identities or turn an unsupported route into an advisory approval.

For refresh, pass both `previousQuote` and `previousRecord`. The adapter rejects
registered execution, conflicting operation bindings or conflicting prior quote
before acquisition. The CLI supplies those arguments automatically and checks
registration before reading credentials. The caller must consult and persist its
journal for possible handoff without a known hash; the current record alone cannot
represent that unresolved attempt.

| Function | Contract and boundary |
|---|---|
| `createIntent(policy, proposal)` | Normalize, digest and freeze policy/intent before acquisition; returns `Operation`. |
| `getQuote(operation, client, options?)` | Bounded read-only acquisition with previous-record refresh guard and explicit simulated/unsigned-inspection mode; returns record, attempt ledger and safe errors. |
| `prepareExecution(operation, quote, transaction, preparedAt, acquisition?)` | Bind exact financial transaction fields and retained preparation source. |
| `evaluatePreflight(operation, quote, prepared, options)` | Pure deterministic advisory checks at the supplied time. |
| `registerExecution(operation, prepared, hash, registeredAt, history?, replaces?)` | Explicit, idempotent association and replacement history. No submission. |
| `collectAgentOutcome(record, rpc)` | Independently collect the registered transaction under a reviewed deployment profile. |
| `verifyOutcome(operation, quote, prepared, reference, evidence)` | Compare actual action and reconcile observed effects with frozen requirements. |
| `exportOutcomePackage(record)` | Self-contained inputs, manifest, reports and integrity digest. |
| `replayOutcomePackage(package)` | Validate and recompute every supplied report from retained inputs; no acquisition. |

Use the strict [schemas](SCHEMAS.md), [architecture](ARCHITECTURE.md) and actual
[entry-point types](../../src/outcome-agent.ts) when integrating. Financial amounts
are canonical raw decimal strings. Times are Unix seconds. Supplied agent IDs and
decision-origin fields are labels, not authenticated identities.

The additive [`outcome-lineage.ts`](../../src/outcome-lineage.ts) interface exposes
environment-scoped account/asset identity, the selected profile/interpreter,
immutable assessment references, complete prepared debit bound, attempt history
and settlement-facing facts. Its separate file adapter and `outcome:journal` CLI
provide durable local appends. See [LINEAGE.md](LINEAGE.md) for all functions,
expected-head/idempotency rules and the distinction between historical reports and
current invalidation. The [E1–E7 mapping](NEXT_FEATURES.md) identifies the stable
ports available to future F2/F3 consumers.

## CLI and reference agent

```bash
npm run outcome -- create policy.json proposal.json output/operation
npm run outcome -- quote output/operation/outcome-record.json output/quoted
npm run outcome -- preflight output/quoted/outcome-record.json output/preflight
npm run outcome -- register output/quoted/outcome-record.json TRANSACTION_HASH output/registered
npm run outcome -- collect output/registered/outcome-record.json output/collected
npm run outcome -- export output/collected/outcome-record.json output/portable
npm run outcome -- replay output/portable/outcome-package.json output/replayed
```

Replace `TRANSACTION_HASH` with an actual externally supplied hash. Registering a
replacement requires `--replace PREVIOUS_HASH` after the output directory. Commands
accept an operation, record or complete package where indicated by `--help`.
`preflight` explicitly assesses freshness now; `replay` uses captured evaluation
time and makes no new freshness, chain-state or finality observation.

To prepare a fresh disposable-account operation using explicit owner values:

```bash
npm run outcome -- create-testnet owner-parameters.json output/prospective
npm run outcome -- inspect-quote output/prospective/outcome-record.json output/inspected
```

`create-testnet` reads no credentials and performs no network work. It uses actual
policy/proposal schemas and freezes fresh local instructions before their quote.
The account, recipient, input, owner cap/minimum, freshness and validity duration
are required parameters; no wallet address or financial threshold is guessed.
It refuses a nonempty output directory. `inspect-quote` is a separately authorized
read-only acquisition step and remains incomplete without simulation and external
prerequisites. [TESTNET_PREPARATION.md](TESTNET_PREPARATION.md) documents exact
parameters, PowerShell usage and the owner-controlled continuation.

Store credentials through the local environment, outside command history/source:
`AFTERCHECK_UNISWAP_API_KEY` for acquisition and `AFTERCHECK_RPC_URL` for authorized
read-only collection. The CLI has no approval, signing or broadcasting commands.
The client has fixed endpoints, a configurable timeout/response cap, no automatic
retry and a lifetime maximum of 25 requests. One CLI quote invocation has a stricter
three-request ceiling. Public quote/collect commands require
`AFTERCHECK_REQUEST_GRANT_FILE` and `AFTERCHECK_REQUEST_LEDGER_FILE`; reuse the
same durable ledger across processes so a restart does not reset cumulative usage.
The grant is an explicit local record of the authorized budget, not permission to
increase it. Attempts, sanitized failures and budget facts are exported. The
actual live authorization and cumulative usage are recorded in
[LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md).

Exit codes for final outcomes are **0 PASS, 2 VIOLATION, 3 UNKNOWN/incomplete,
1 invalid input**. Quote/preflight return 0 for ALLOW_ADVISORY, 2 for DENY, and 3
for unavailable/unsupported. Negative demonstration cases intentionally exit
nonzero. A failed new input does not make earlier output current.
Creation and journal command success denotes artifact creation or persistence,
not financial PASS.

The separate deterministic reference agent records an actual proposal, acquires
a genuine quote when configured, consumes the advisory decision and refuses to
proceed when evidence or compliance is unavailable:

```bash
node --experimental-strip-types scripts/reference-outcome-agent.mjs policy.json proposal.json output/reference-agent
node --experimental-strip-types scripts/reference-outcome-agent.mjs --observe output/reference-agent/outcome-record.json TRANSACTION_HASH output/reference-observed
```

The second command registers and inspects an externally executed operation using
authorized read-only RPC. Missing acquisition preserves an incomplete record and
the attempt/error ledger, never an old PASS. This simulator is not an independently
operated production AI agent. No LLM is required.

## Supported semantics

The admitted new path is one positive exact-input V3 swap through **Universal Router
2.1.2**, one 43-byte path/pool/fee tier, wallet payer, literal or sender-alias recipient,
zero native value, no command flags and no additional commands. The six-field
2.1.2 tuple includes `minHopPriceX36`; checked uint256 arithmetic mirrors the admitted
source semantics. The exact local router/factory/Permit2/pool/plain-token runtimes
are fixed by evaluator source. Legacy, EIP-2930 and EIP-1559 transaction envelopes
are admitted with appropriate receipt/fee checks; delegated/blob execution is not.

Public qualification uses the explicit v2 preflight/evidence capability and exact
immutable source profile revision. The reviewed public entry additionally pins
proxy implementation and linked-library identities; required current and
transaction-boundary observations remain separate. Only this public extension
admits the reviewed API metadata trailer with its quote-ID binding and distinct
interpreter identity. The exact original calldata is retained and compared in
full. Local v1 and historical-inspector decoding/report semantics are preserved.
The original live phase 02 malformed-quote report is the documented parser-fix
exception: replay that unchanged package at its exact acquisition source `4e14a875`,
as described in [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md).

Split/multihop routes, UniswapX, V4, wrap/unwrap, subplans, additional sweep/permit
commands, allow-revert, dynamic router-balance payers, arbitrary token behavior
and contract/delegated senders remain unsupported. `protocols: ["V3"]` does not
guarantee that an API response meets this narrow command profile.

Prepared binding covers chain, sender, target, native value and exact calldata.
It excludes nonce, fee caps, gas limit and signature. Actual gas policy is separately
checked against observed receipt cost. Finality is an explicit observation class,
not an independent consensus proof. Required reserves or transaction-boundary
allowances remain UNKNOWN without adequate evidence. See [trust boundaries](SECURITY_AND_TRUST.md).

## Portable evidence and release continuation

The authoritative `outcome-package.json` includes the complete record, immutable
bindings, captured evaluation time, manifest and reports. The extracted JSON and
Markdown files are for review. Offline replay verifies integrity and recomputes
findings rather than accepting a saved verdict. Integrity hashes authenticate
neither the provider nor historical consent.

The journal is a separate portable history. Its current facts can invalidate an
earlier observation without altering that snapshot's historical v1 report. Retain
both when later consumers need attempt uncertainty, replacements or reorg history.
Financial PASS is never a capital release instruction, and receipt success does
not establish incorporation in a later accepted balance snapshot.

Use the latest [live qualification report](LIVE_QUALIFICATION.md) for the actual
route, runtime evidence, request usage and remaining prerequisites. Prepare a new
owner-account operation through [TESTNET_PREPARATION.md](TESTNET_PREPARATION.md)
and acquire its own fresh quote; an earlier probe or expired calldata cannot serve
as its prospective preparation. External testnet execution and deployment each
require their applicable owner authorization. The
[integration continuation](UNISWAP_INTEGRATION.md) records the qualification path,
and [NEXT_FEATURES.md](NEXT_FEATURES.md) defines future conformance monitoring and
cooperative shared reservations without claiming those services already exist.
