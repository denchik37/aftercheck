# Circuit evidence-request experiment

This is implementation preparation for a narrowly scoped Circuit SDK experiment. It has not been uploaded or run on Circuit. The ordinary partner adapter and public retained replay do not depend on it. No endpoint is enabled by these files. Final demo integration is outside this increment.

## Purpose and supported result

An owner-controlled agent constructs an explicitly incomplete swap intent from operator-supplied symbols and a positive decimal amount. These fields describe its proposal; they do not establish balances, token contracts, precision, recipient, quotes or prepared calldata. All those unknown financial facts remain null.

The agent makes one bounded request to the fixed Control Tower production origin, accepts only the existing Circuit evaluator's `UNSUPPORTED`/`UNKNOWN` financial projection with a `WAIT` instruction, records the response digest and stops. It contains no trading, transfer, approval, signing, order or capital-reservation calls. A timeout, malformed response, favorable verdict, reservation or execution instruction also causes it to stop. There is no automatic retry.

This could establish actual consumption of an external evidence limitation after genuine qualification. It cannot establish exact-action F1 qualification, an F3 common capital lane or independent execution reconciliation. The policy digest is a reference to an actual immutable owner policy registered before the experiment; it does not manufacture an F1 operation or prove policy chronology. Existing report fields still correctly say the financial operation lacks a bound owner policy.

## Protocol and server requirements

Fixed endpoint: `https://aftercheck-control-tower-p5fhe.ondigitalocean.app/api/circuit/advisory`.

The request schema is `aftercheck.circuit-advisory-request.v1`. It binds experiment, proposal, agent, runtime process and event UUIDs, the immutable policy digest, and the incomplete intent. `requestDigest` is SHA-256 of canonical `{domain: "aftercheck.circuit-advisory-request.v1", value: <payload without requestDigest>}`. Hex digests use lowercase `0x` plus 64 digits. The existing Aftercheck JSON and hash helpers define the encoding.

The response schema is `aftercheck.circuit-advisory-response.v1`. It echoes every binding, carries the corresponding evaluated report digest and its exact `financial` projection, and has `action: "WAIT"`, `reservation: null`, `executionAuthorized: false`. `responseDigest` uses the response schema as its domain and excludes only itself. Timestamps are integer Unix seconds; validity is at most 60 seconds. The client rejects early, expired or changed bindings and duplicate/unsafe JSON fields. Request and response bodies are capped at 8,192 bytes and the entire request/read deadline is five seconds. Redirects and retries are disabled.

`createCircuitAdvisoryResponse` uses an existing `evaluateCircuitSnapshot` result. It checks its content digest, freshness, live-observation provenance and an admitted running Paper session associated with the agent; it does not create financial findings. **The caller must separately authenticate and authorize the experiment**, verify the actual immutable policy, explicit operator confirmation, wallet-free admission, actual process/session identity, expiry and one-use/idempotent durable request receipt. A body-supplied ID or a provider-provenance flag is not authentication.

Do not assume SDK `processId` equals partner `sessionId` until the actual provider establishes that relationship. The response builder receives an independently admitted session ID. Do not enable a public unrestricted financial gateway. Do not attach this route to the public static application merely because the files exist.

The experiment token is separate from the Circuit permit and operator login code. Give it only this single experiment, expected agent, policy, intent and deadline. Accept no arbitrary target URL or execution method. Store no token in the receipt. Duplicate provider turns must yield the existing server receipt without extending expiry or authority. Circuit saves `ctx.state` after a run, so the agent's `attempted` flag does not replace durable server idempotency.

## Preparation

Official documentation identifies the SDK as `circuit:sdk`, supplied by the CLI and hosted runtime. The npm package `circuit-sdk` is unrelated. Native Windows CLI is not supported; use a documented glibc Linux or Apple Silicon macOS environment.

The public SDK declarations, capabilities and CLI installer returned HTTP 403 in the development executor on 2026-12-05. A separate credential-free CI retrieval subsequently obtained the current declarations (115,224 bytes, SHA-256 `285819115d665434675209fc0d48f1623f689baeda97c5ddd3b752216e3678de`) and capabilities (SHA-256 `32b702bf67604841150013a782697db67d3f59b9d6084eb9893e3d73799b7c82`). Actual SDK validation remains a gate until the candidate is checked against those declarations. Source preparation must not be called a passing Circuit check.

The following explicit command performs one fixed, bounded, unauthenticated public SDK download, verifies the pinned digest and typechecks the staged entry/client against the actual declarations using the repository's pinned TypeScript. It executes no Circuit agent or CLI code and performs no upload. A changed SDK digest fails for review instead of silently adopting new semantics. `--sdk-file <path>` can use the same already downloaded, digest-matching declarations without networking.

```bash
node scripts/check-circuit-advisory-sdk.mjs --fetch-public
```

The source must be clean and committed. The JSON result records its SHA/tree, SDK digest, actual compiler status and exact staged-source digests. This is entry/client type qualification with declaration-library checking skipped; it is not runtime qualification, a provider `circuit check`, source-upload acceptance or genuine cooperation.

Once the official version-matched CLI is available, inspect its installer before execution and scaffold a new strategy into an otherwise empty directory under ignored `output/`. The permanent `agentId` must come from that scaffold. Use no prior active strategy.

```bash
mkdir -p output
cd output
circuit new --name circuit-evidence-request
cd ..
node scripts/prepare-circuit-advisory-agent.mjs --directory output/circuit-evidence-request
cd output/circuit-evidence-request
circuit check --json
```

The preparation script preserves the scaffold's permanent agent ID, requires regular scaffold files including its lockfile, rejects existing secrets or runtime state, and stages the exact shared Aftercheck pure files. It does not install dependencies, access an account, upload source or start a process. It leaves scaffold SDK declarations and compiler configuration intact. Review the actual generated manifest and Circuit check archive before uploading. The preserved SDK and lockfile identities need to be recorded with the actual check result.

Configure these values through the provider's protected environment-variable mechanism only after the endpoint and admission gates are ready:

| Variable | Required value |
|---|---|
| `AFTERCHECK_EXPERIMENT_ID` | Registered single-experiment UUID |
| `AFTERCHECK_PROPOSAL_ID` | Immutable proposal UUID for this experiment |
| `AFTERCHECK_AGENT_ID` | Actual scaffold/upload agent UUID |
| `AFTERCHECK_POLICY_DIGEST` | Digest of the actual registered immutable owner policy |
| `AFTERCHECK_INTENT_FROM_SYMBOL` | Owner-selected input symbol; not a token identity |
| `AFTERCHECK_INTENT_TO_SYMBOL` | Distinct owner-selected output symbol |
| `AFTERCHECK_INTENT_AMOUNT_DECIMAL` | Positive decimal intent string, preserved without raw-unit conversion |
| `AFTERCHECK_EXPERIMENT_EXPIRES_AT` | Unix seconds, no more than 30 minutes ahead when the agent runs |
| `AFTERCHECK_EXPERIMENT_TOKEN` | Separate high-entropy short-lived experiment credential |

No live defaults or sample secrets are provided. The source does not infer Paper from `ctx.amount == null`, because zero-minimum real starts can also have null amounts. The actual provider admission is the security boundary. Circuit's `actions = []` declaration is a disclosure, not enforcement; the code and wallet-free authorization must independently preserve the no-money behavior.

## Required genuine qualification

1. Obtain and inspect current official SDK declarations and capabilities; record the version/digest and actual successful `circuit check` output.
2. Provide an authenticated, durable, bounded assessment endpoint on authorized infrastructure. Do not route credentials through the static application.
3. Establish an actual immutable policy and reviewed explicit intent; obtain the required operator confirmation.
4. Complete owner CLI passkey approval with all wallets unselected if upload needs it. Never request permits or passkeys in chat. Inspect the complete upload archive; uploaded source is visible to signed-in Circuit users and uploads update active processes.
5. Upload the new agent only with the required authority, discover its actual ID and explicit Paper compatibility, then admit exactly one Paper session within the aggregate two-start grant.
6. Observe the actual agent's request, authenticated endpoint response and provider activity receipt; verify process/session identity and retain both digests. Confirm actual terminal stop through Circuit.
7. Replay supported retained evidence independently. A matching digest does not prove provider honesty, all absence of execution or current authority.

Until these gates execute, CI-09 and genuine cooperative behavior remain blocked. Controlled helper tests verify strict consumption and fail-closed behavior only. Account linking, request budgets and cleanup continue to be governed by the existing Circuit integration; do not reset or bypass its aggregate allowance.

## Executed controlled verification

On Node 24.22.3, the new helper suite passed 13 tests and the complete Circuit suite passed 71 tests. `npm run typecheck` passed for the repository sources. The client also passed an independent strict TypeScript check; the SDK entry module still requires the actual current `circuit:sdk` declarations and provider check.

Commands:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/circuit-advisory-agent.test.mjs
npm run test:circuit
npm run typecheck
node_modules/.bin/tsc --noEmit --strict --skipLibCheck --target ES2023 --module NodeNext --moduleResolution NodeNext --allowImportingTsExtensions integrations/circuit-advisory-agent/client.ts
```

The tests independently calculate digest expectations and exercise changed identities, favorable forged responses even after recalculating their digests, expiry, malformed/oversized/secret-bearing input, stalled streams, cleanup and concurrent calls. They do not contact Circuit or the public endpoint. A synthetic scaffold verifies exact helper copying and preservation of its synthetic agent ID; it is not an actual `circuit new` or `circuit check` result.

Development failures were retained in the execution record: an initial test used an invalid asynchronous default parameter; an early timeout test raced its own asynchronous hashing under the parallel suite; and a fresh worktree lacked its already pinned TypeScript dependencies. The test syntax was corrected, timeout tests now await an explicit dispatch signal, and existing pinned dependencies were made available. The final suite passed without skipped tests. Stalled-response cancellation was also tightened during review so timeout explicitly cancels the reader.

## Official sources

- [Execution model](https://docs.circuit.org/agent-developers/concepts/execution-model.md): process/event identities, state, outbound networking and isolated Paper accounts.
- [Coding-agent setup](https://docs.circuit.org/agent-developers/getting-started/coding-agents.md): official SDK and capabilities resources.
- [Development](https://docs.circuit.org/agent-developers/cli-references/development.md): scaffold/check/local simulation behavior.
- [Uploading](https://docs.circuit.org/agent-developers/cli-references/uploading.md): public source, encrypted environment values and update behavior.
- [Authentication](https://docs.circuit.org/agent-developers/cli-references/authentication.md): passkey and strategy-management permission.
- [Configuration](https://docs.circuit.org/agent-developers/getting-started/circuit-toml-reference.md): permanent agent identity and action-disclosure limitations.
