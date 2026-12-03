# Aftercheck Outcome Contracts

**Product upgrade: 3 December 2026.** An Outcome Contract is a versioned financial
instruction and evidence record. It connects a frozen owner policy, an agent's
proposal, a quote, the exact prepared financial action, an external transaction
and independently recomputed findings. It is not an onchain enforcement contract.

The implementation has a complete **controlled local-EVM lifecycle** and a working
browser/Node interface. Live Uniswap Trading API acquisition is implemented against
the verified official contract, but no credential or authorized public RPC was
available in this session. A public Sepolia pair, real API route and public runtime
profile remain unqualified. The new interface has not been deployed.

See [READINESS.md](READINESS.md) for the actual release levels and source identities,
[ACCEPTANCE.md](ACCEPTANCE.md) for executed validation, and [DEMO.md](DEMO.md) for
the complete local presentation. Earlier event/submission records remain historical.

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
creates a different revision. Quote refresh clears its superseded preparation,
assessment and execution association. Invalid input clears old findings and export
availability; asynchronous completion cannot restore an older PASS.

## Developer interface

Import the TypeScript entry point using a Node 24 strip-types process or a suitable
TypeScript toolchain. The verifier has no runtime npm dependencies:

```typescript
import {
  createIntent, createTradingClient, getQuote, prepareExecution,
  evaluatePreflight, registerExecution, verifyOutcome,
  exportOutcomePackage, replayOutcomePackage, collectAgentOutcome
} from './src/outcome-agent.ts';

// policy and proposal are caller-supplied strict objects described in SCHEMAS.md.
// The proposal omits policyId/policyDigest; createIntent assigns that binding.
const operation = await createIntent(policy, proposal);
const client = createTradingClient({
  apiKey: process.env.AFTERCHECK_UNISWAP_API_KEY!,
  maxRequests: 3,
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
bodies, uses an embedded transaction when supplied, or requests an unsigned `/swap`
when appropriate. Missing permit preparation stays incomplete. An imported body
cannot grant deployment support. Configuring a key does not qualify public runtime
identities or turn an unsupported route into an advisory approval.

| Function | Contract and boundary |
|---|---|
| `createIntent(policy, proposal)` | Normalize, digest and freeze policy/intent before acquisition; returns `Operation`. |
| `getQuote(operation, client, options?)` | Bounded read-only acquisition; returns record, attempt ledger and safe errors. |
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

Store credentials through the local environment, outside command history/source:
`AFTERCHECK_UNISWAP_API_KEY` for acquisition and `AFTERCHECK_RPC_URL` for authorized
read-only collection. The CLI has no approval, signing or broadcasting commands.
The client has fixed endpoints, a configurable timeout/response cap, no automatic
retry and a lifetime maximum of 25 requests. One CLI quote invocation has a stricter
three-request ceiling. Attempts and sanitized failures are exported. Independent
processes do not share a global quota; the operator must track the session budget.

Exit codes for final outcomes are **0 PASS, 2 VIOLATION, 3 UNKNOWN/incomplete,
1 invalid input**. Quote/preflight return 0 for ALLOW_ADVISORY, 2 for DENY, and 3
for unavailable/unsupported. Negative demonstration cases intentionally exit
nonzero. A failed new input does not make earlier output current.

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

The next external checkpoint is a real bounded Trading API response, then pinned
public runtime/token/pool qualification. External testnet execution and deployment
each require separate owner authorization. The [integration continuation](UNISWAP_INTEGRATION.md)
states the exact sequence and fail-closed fallback. The [next-features contract](NEXT_FEATURES.md)
defines future conformance monitoring and shared reservations without claiming
those services already exist.
