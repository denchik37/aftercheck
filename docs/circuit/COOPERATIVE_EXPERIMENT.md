# Circuit evidence-request experiment

This is source preparation for a narrowly scoped Circuit SDK experiment. It has not been uploaded or run on Circuit. The controller is unmounted and disabled by default; the fixed URL below is a proposed route, not a usable service. **There is no qualified owner-runnable sequence for the current candidate.** Its capability issuance and first-run ordering remain unresolved. The ordinary partner adapter and public retained replay do not depend on it. Final demo integration is outside this increment.

## Purpose and supported result

An owner-controlled agent constructs an explicitly incomplete swap intent from operator-supplied symbols and a positive decimal amount. These fields describe its proposal; they do not establish balances, token contracts, precision, recipient, quotes or prepared calldata. All those unknown financial facts remain null.

When supplied with already valid admission and configuration in controlled tests, the agent makes one bounded request to the fixed Control Tower production origin, accepts only the existing Circuit evaluator's `UNSUPPORTED`/`UNKNOWN` financial projection with a `WAIT` instruction, records the response digest and stops. It contains no trading, transfer, approval, signing, order or capital-reservation calls. A timeout, missing configuration, malformed response, favorable verdict, reservation or execution instruction also causes it to stop. There is no automatic retry. These tests do not establish how to bootstrap a real provider process into that admitted state.

This could establish actual consumption of an external evidence limitation after genuine qualification. It cannot establish exact-action F1 qualification, an F3 common capital lane or independent execution reconciliation. The policy digest is a reference to an actual immutable owner policy registered before the experiment; it does not manufacture an F1 operation or prove policy chronology. Existing report fields still correctly say the financial operation lacks a bound owner policy.

## Protocol and server requirements

Fixed candidate endpoint, currently unmounted: `https://aftercheck-control-tower-p5fhe.ondigitalocean.app/api/circuit/advisory`.

The request schema is `aftercheck.circuit-advisory-request.v1`. It binds experiment, proposal, agent, runtime process and event UUIDs, the immutable policy digest, and the incomplete intent. `requestDigest` is SHA-256 of canonical `{domain: "aftercheck.circuit-advisory-request.v1", value: <payload without requestDigest>}`. Hex digests use lowercase `0x` plus 64 digits. The existing Aftercheck JSON and hash helpers define the encoding.

The response schema is `aftercheck.circuit-advisory-response.v1`. It echoes every binding, carries the corresponding evaluated report digest and its exact `financial` projection, and has `action: "WAIT"`, `reservation: null`, `executionAuthorized: false`. `responseDigest` uses the response schema as its domain and excludes only itself. Timestamps are integer Unix seconds; validity is at most 60 seconds. The client rejects early, expired or changed bindings and duplicate/unsafe JSON fields. Request and response bodies are capped at 8,192 bytes and the entire request/read deadline is five seconds. Redirects and retries are disabled.

`createCircuitAdvisoryResponse` uses an existing `evaluateCircuitSnapshot` result. It checks its content digest, freshness, live-observation provenance and an admitted running Paper session associated with the agent; it does not create financial findings. **The caller must separately authenticate and authorize the experiment**, verify the actual immutable policy, explicit operator confirmation, wallet-free admission, actual process/session identity, expiry and one-use/idempotent durable request receipt. A body-supplied ID or a provider-provenance flag is not authentication.

Do not assume SDK `processId` equals partner `sessionId` until the actual provider establishes that relationship. The response builder receives an independently admitted session ID. Do not enable a public unrestricted financial gateway. Do not attach this route to the public static application merely because the files exist.

The experiment token is separate from the Circuit permit and operator login code. The controller limits it to a single experiment, expected agent/process/session, policy, intent and a deadline no more than five minutes after issuance. The client also rejects configuration more than 300 seconds ahead of its current time. Accept no arbitrary target URL or execution method. Store no token in the receipt. Duplicate provider turns must yield the existing server receipt without extending expiry or authority. Circuit saves `ctx.state` after a run, so the agent's `attempted` flag does not replace durable server idempotency.

The unmounted controller requires trusted private adapters for actual immutable-policy lookup, independently qualified provider process/session binding, fresh wallet-free Paper observations and an atomic durable receipt sink. These production adapters are not supplied by the controller. An `operatorSessionAlive` port must return a synchronous boolean; Promises, thenables and nonboolean values are rejected. Liveness, revocation and closure are rechecked synchronously at the final capability and response return boundaries. This requirement prevents an awaited liveness result from reviving a capability or response after revocation. Failed or uncertain persistence delivers no response and cannot reset admission.

## Unresolved bootstrap ordering

The current candidate has the following dependency cycle:

| Requirement | Consequence for the current implementation |
|---|---|
| Controller admission needs a fresh running Paper session and an independently established SDK process/Partner session mapping. | The scoped capability cannot be issued before those provider facts exist. |
| The reviewed SDK exposes `ctx.processId` inside `run(ctx)`. | The reviewed sources do not establish a process identity reservation before the first run. |
| The one-shot agent requires the capability on its first run. | Missing configuration immediately calls `ctx.stop()`; the candidate has no unarmed waiting phase or scheduled trigger. |
| Partner API 0.1 starts take effect immediately. | Its `start` schema has only `kind`, `agentId`, `walletId` and `amount`; it provides no paused-start, arm, resume or secret-injection field. |

Do not resolve this cycle by guessing `processId === sessionId`, issuing an unbound token before admission, omitting the running Paper requirement, preloading a long-lived credential, or assuming a stopped process can be armed in place. None is a qualified implementation of this experiment.

The reviewed [execution model](https://docs.circuit.org/agent-developers/concepts/execution-model.md) does document recurring triggers, persisted state and a process remaining scheduled after a turn returns. A separate agent with an explicitly bounded unarmed phase could therefore log its actual process identity and return without a financial action while a scheduled trigger remains. The current candidate does not implement that phase. A log message alone also does not independently bind the SDK process to an admitted Partner session.

The [uploading documentation](https://docs.circuit.org/agent-developers/cli-references/uploading.md) states that re-upload updates active processes on a later wakeup and rotates encrypted environment values. This documents relevant building blocks, but does not explicitly establish a per-process secret-delivery contract, the timing of an updated value for that existing process, or an activation guarantee inside the five-minute capability window. An unarmed/log/wait followed by re-upload is therefore a design requiring provider clarification and qualification, not an available launch procedure. Do not mount the candidate route or instruct an owner to upload/start this source on that assumption.

### Smallest provider clarifications

1. What authoritative field or lookup binds a hosted SDK `ctx.processId` to Partner API `session.id`, including proof that the same running process is Paper with no linked spending wallet?
2. Is there a supported create-paused/arm mechanism that returns that identity before the first `run(ctx)` invocation? If so, what are its exact interfaces and authorization semantics?
3. If the intended approach is an unarmed agent that remains scheduled, how can the owner deliver an encrypted secret only to that existing process? Confirm when it becomes visible, whether re-upload preserves process identity and state, whether other active processes can receive it, and how to bound arming and cleanup within a five-minute capability lifetime.

These are requests for a supported bootstrap contract, not claims that Circuit exposes these mechanisms. No partner message has been sent.

## Source preparation and qualification gates

Official documentation identifies the SDK as `circuit:sdk`, supplied by the CLI and hosted runtime. The npm package `circuit-sdk` is unrelated. Native Windows CLI is not supported; use a documented glibc Linux or Apple Silicon macOS environment.

The public SDK declarations, capabilities and CLI installer returned HTTP 403 in the development executor on 2026-12-05. A separate credential-free CI retrieval subsequently obtained the current declarations (115,224 bytes, SHA-256 `285819115d665434675209fc0d48f1623f689baeda97c5ddd3b752216e3678de`) and capabilities (SHA-256 `32b702bf67604841150013a782697db67d3f59b9d6084eb9893e3d73799b7c82`). Entry/client type qualification against those exact declarations then passed at published source `670e3445ab77a5e06d02264daef8adcdab397515` in [run 47552547078](https://github.com/denchik37/aftercheck/actions/runs/47552547078), job `145775305594`. That run made one unauthenticated public SDK request and no account call, upload or agent execution. It does not establish a passing official `circuit check` or a qualified bootstrap.

The following explicit command performs one fixed, bounded, unauthenticated public SDK download, verifies the pinned digest and typechecks the staged entry/client against the actual declarations using the repository's pinned TypeScript. It executes no Circuit agent or CLI code and performs no upload. A changed SDK digest fails for review instead of silently adopting new semantics. `--sdk-file <path>` can use the same already downloaded, digest-matching declarations without networking.

```bash
node scripts/check-circuit-advisory-sdk.mjs --fetch-public
```

The source must be clean and committed. The JSON result records its SHA/tree, SDK digest, actual compiler status and exact staged-source digests. This is entry/client type qualification with declaration-library checking skipped; it is not runtime qualification, a provider `circuit check`, source-upload acceptance or genuine cooperation.

The preparation script can stage source into a separately created official scaffold. It preserves the scaffold's permanent agent ID, requires regular scaffold files including its lockfile, rejects existing secrets or runtime state, and stages the exact shared Aftercheck pure files. It does not install dependencies, access an account, upload source or start a process. It leaves scaffold SDK declarations and compiler configuration intact. A scaffold, source manifest or successful typecheck does not resolve bootstrap ordering. A future qualified release must retain the actual SDK, lockfile, checked archive and source identities, with no reuse of an active strategy.

The following table describes the candidate's required inputs. It is not a request to configure, upload or start it. Secure delivery of these inputs to a genuinely admitted process is an unresolved gate:

| Variable | Required value |
|---|---|
| `AFTERCHECK_EXPERIMENT_ID` | Registered single-experiment UUID |
| `AFTERCHECK_PROPOSAL_ID` | Immutable proposal UUID for this experiment |
| `AFTERCHECK_AGENT_ID` | Actual scaffold/upload agent UUID |
| `AFTERCHECK_POLICY_DIGEST` | Digest of the actual registered immutable owner policy |
| `AFTERCHECK_INTENT_FROM_SYMBOL` | Owner-selected input symbol; not a token identity |
| `AFTERCHECK_INTENT_TO_SYMBOL` | Distinct owner-selected output symbol |
| `AFTERCHECK_INTENT_AMOUNT_DECIMAL` | Positive decimal intent string, preserved without raw-unit conversion |
| `AFTERCHECK_EXPERIMENT_EXPIRES_AT` | Unix seconds, at most five minutes after controller issuance; the client rejects more than 300 seconds ahead |
| `AFTERCHECK_EXPERIMENT_TOKEN` | Separate high-entropy short-lived experiment credential |

No live defaults or sample secrets are provided. The source does not infer Paper from `ctx.amount == null`, because zero-minimum real starts can also have null amounts. The actual provider admission is the security boundary. Circuit's `actions = []` declaration is a disclosure, not enforcement; the code and wallet-free authorization must independently preserve the no-money behavior.

## Required qualification evidence

These are prerequisites for a future supported experiment, not executable launch steps:

| Gate | Required evidence |
|---|---|
| Bootstrap contract | Provider-supported ordering that establishes the process/session/Paper binding before scoped capability delivery, with bounded waiting, activation and cleanup. |
| SDK and checked artifact | Current official declarations/capabilities and exact-source successful entry typecheck, followed separately by actual official `circuit check` and archive review. |
| Private admission adapters | Actual immutable policy, explicit operator confirmation, synchronous authenticated-session liveness, independent provider binding, fresh wallet-free Paper observation and durable idempotent receipt storage. |
| Endpoint release | Separate review and acceptance of the private adapters, bootstrap implementation and mounted endpoint on authorized infrastructure. The present route remains unmounted/default-disabled. |
| Provider authority | Required owner authentication and explicit Paper compatibility, with no spending-enabled wallet, real-money strategy or provider secrets in chat/source. Uploaded source and active-process update effects must be reviewed. |
| Genuine bounded run | Actual admitted agent request, corresponding endpoint receipt and provider activity tied to the correct process/session; request/response digests retained and terminal stop independently observed through Circuit. |
| Portable analysis | Replay of the supported retained inputs. Reproducible digests do not prove provider honesty, the absence of all execution or current authority. |

CI-09 and genuine cooperative behavior remain blocked. Controlled helper/controller tests verify only prepared contracts and fail-closed behavior. Any eventual qualification remains within the existing aggregate two-start and 60-authenticated-request allowances; source preparation does not reset those budgets.

## Executed controlled verification

Published source `670e3445ab77a5e06d02264daef8adcdab397515` passed `npm run verify` with **955/955 tests**, including the 13 helper and 18 controller tests, in [exact-source CI](https://github.com/denchik37/aftercheck/actions/runs/47552547117). Its official-declaration entry/client type qualification passed separately. Neither result establishes the provider's `circuit check`, upload, bootstrap, agent execution or deployment.

Earlier local Node 24.22.3 verification passed the 13 helper tests and the complete 71-test Circuit suite for preparation content committed as `07c258c755c5ee4d2ad91ddbe79db2aa7920ede6`. The final local controller/client working-tree bytes, subsequently committed unchanged as `98165e915be3b5e7bf50d517fb8e332ee3ec454d`, passed **89/89** Circuit tests with the **18/18** controller subset and no skips. That latter run preceded its commit; it is not described as an execution from a pre-existing clean checkout. The later published-source CI provides the independent integrated execution result.

Commands:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/circuit-advisory-agent.test.mjs
node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/circuit-advisory-controller.test.mjs
npm run test:circuit
npm run typecheck
node_modules/.bin/tsc --noEmit --strict --skipLibCheck --target ES2023 --module NodeNext --moduleResolution NodeNext --allowImportingTsExtensions integrations/circuit-advisory-agent/client.ts
```

The tests independently calculate digest expectations and exercise changed identities, favorable forged responses even after recalculating their digests, expiry, malformed/oversized/secret-bearing input, stalled streams, cleanup, durable receipt failure, replay and concurrent calls. They do not contact Circuit or the public endpoint. A synthetic scaffold verifies exact helper copying and preservation of its synthetic agent ID; it is not an actual `circuit new` or `circuit check` result.

Security review reproduced a final-liveness race against controller source `5730d19fe22a6f5d62b47974fceaa273db8b80ae`: revocation during an awaited liveness result could still return HTTP 200. The focused regression failed against that source and passed after the synchronous boolean contract and final authorization checks were added. Regressions cover revoke/close during final liveness, synchronous callback reentrancy, async/nonboolean liveness rejection, session loss, receipt uncertainty and concurrency. The client expiry test accepts an otherwise valid 300-second configuration and rejects 301 seconds before networking.

Development failures were retained in the execution record: an initial test used an invalid asynchronous default parameter; an early timeout test raced its own asynchronous hashing under the parallel suite; and a fresh worktree lacked its already pinned TypeScript dependencies. The test syntax was corrected, timeout tests now await an explicit dispatch signal, and existing pinned dependencies were made available. The final suite passed without skipped tests. Stalled-response cancellation was also tightened during review so timeout explicitly cancels the reader.

## Official sources

- [Execution model](https://docs.circuit.org/agent-developers/concepts/execution-model.md): process/event identities, state, outbound networking and isolated Paper accounts.
- [Coding-agent setup](https://docs.circuit.org/agent-developers/getting-started/coding-agents.md): official SDK and capabilities resources.
- [Development](https://docs.circuit.org/agent-developers/cli-references/development.md): scaffold/check/local simulation behavior.
- [Uploading](https://docs.circuit.org/agent-developers/cli-references/uploading.md): public source, encrypted environment values and update behavior.
- [Authentication](https://docs.circuit.org/agent-developers/cli-references/authentication.md): passkey and strategy-management permission.
- [Configuration](https://docs.circuit.org/agent-developers/getting-started/circuit-toml-reference.md): permanent agent identity and action-disclosure limitations.
- [Partner API schema](https://docs.circuit.org/partner-openapi.gen.json): reviewed API 0.1 start/session interfaces; no paused-start or capability-delivery contract. Reviewed on 2026-12-05, SHA-256 `16f238551bb96d0fc807f589f7103c7f28cce4058199346dcd3478e74b3c1746`.
