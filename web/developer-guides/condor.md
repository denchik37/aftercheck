> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/CONDOR.md). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.

# Condor: scoped deterministic financial cooperation

## Scope and source

The F7 integration uses **actual Condor routine execution and its native journal**, with an Aftercheck-authored routine calling the seven financial tools over local MCP. It is a deterministic runtime extension. It is not a Condor LLM turn, an upstream trading strategy, a full Condor installation, or a Gateway execution qualification.

The financial authority remains the existing Aftercheck F1/F3 implementation. The routine receives one operator-issued binding and cannot select another account, actor, lane, operation, endpoint or policy through its arguments. Its configurable routine arguments are a bounded idempotency prefix and a read-only resume flag. Financial quantities remain canonical raw-unit strings.

| Source item | Pin / classification |
| --- | --- |
| Condor repository | [hummingbot/condor](https://github.com/hummingbot/condor) |
| Reviewed revision | [`2d8f563667eaa1dcadc7ed7848a29a10d095df54`](https://github.com/hummingbot/condor/tree/2d8f563667eaa1dcadc7ed7848a29a10d095df54) |
| Source tree | `809b51cbd664c81509e2da0314ccda6372c426b3` |
| Commit date | 2026-11-26; inspected 2026-12-06 |
| Package metadata | `condor` version `0.1.0`, Python `>=3.12,<3.14`; this metadata is not a tagged release claim |
| License | [MIT, Hummingbot Foundation](https://github.com/hummingbot/condor/blob/2d8f563667eaa1dcadc7ed7848a29a10d095df54/LICENSE) |
| Actual runtime components | [`RoutineStore.execute`](https://github.com/hummingbot/condor/blob/2d8f563667eaa1dcadc7ed7848a29a10d095df54/condor/routine_store.py), [`JournalManager`](https://github.com/hummingbot/condor/blob/2d8f563667eaa1dcadc7ed7848a29a10d095df54/condor/agents/journal.py), normal content-bound routine consent and discovery |
| MCP client | Official Python `mcp==2.2.0`, matching the version in the reviewed Condor lockfile |
| Dependency scope | [Exact minimal component requirements](https://github.com/denchik37/aftercheck/blob/main/examples/condor/requirements.txt), [dependency/license manifest](https://github.com/denchik37/aftercheck/blob/main/examples/condor/dependencies.json); not the complete upstream `uv.lock` environment |

Upstream source is downloaded read-only and remains outside this repository. Qualification refuses a different commit, tracked modifications or an existing upstream `.env`. The retained evidence hashes the actual source components and the extension. No upstream endorsement is implied.

## What the actual source establishes

The current [architecture documentation](https://condor.hummingbot.org/trading-agents/architecture) describes agent folders, per-strategy loops, deterministic routines, session journals and the risk gate. Source inspection is needed to distinguish these pieces and their authority.

| Capability | Source observation | Qualification boundary |
| --- | --- | --- |
| Agent identity | `condor/agents/engine.py` derives session/controller identity from agent slug, strategy slug and session number. | Source reviewed. This is strategy attribution, not an independently funded account. |
| Routine execution | `condor/routine_store.py` validates a routine's Pydantic config, runs it under the normal code guard, stores its actual result and records completion. | This is the runtime path exercised by the F7 command. |
| Persistent journal | `condor/agents/journal.py` records decisions and ticks; older bounded sections have archive behavior. | F7 writes the actual chosen response and checks the resulting native journal. |
| Local MCP in a model client | `condor/acp/pydantic_ai_client.py` constructs MCP toolsets from configured stdio commands, arguments and environment. | Source reviewed. No real model-provider invocation is established by the deterministic experiment. |
| Default tool installation | `condor/runtime/toolsets.py` constructs Condor and Hummingbot tool servers and applies seat profiles/mutes. | The reviewed default builder is not proof that arbitrary external MCP servers are automatically registered for every Condor seat. F7 mounts only its explicit MCP process in the reviewed routine. |
| Existing risk controls | `condor/agents/risk.py` has position/exposure, executor count, soft/hard drawdown, drift and leverage checks. Its DEX gate accumulates approved notional during a tick. | Source reviewed. We do not claim Condor lacks aggregate risk controls. F7 neither replaces nor disables them. |
| Runtime state and failures | Providers distinguish missing readings from empty books and expose stranded live positions; native swap monitoring retains unverifiable submissions. | Source reviewed; these are provider/runtime observations, not Aftercheck outcome PASS. |
| Shared-account semantics | `controller_id` scopes executor/position reporting; `account_name` selects a configured account; Gateway calls separately accept `wallet_address`. | These labels do not establish independent capital pools or prove that CEX/account allocation semantics apply to a shared EVM wallet. |
| Direct Gateway execution | `mcp_servers/hummingbot_api/server.py:execute_swap` signs/submits through the API. `tools/gateway_swap.py` passes requested trade fields to the API's execution operation. | Not invoked. Native execution is not bound to the retained Aftercheck action in F7. |
| Exact external preparation | Condor's direct execute call accepts connector, network, pair, side, amount, slippage and optional wallet. It does not accept a previously qualified complete calldata/value digest. | Path B is unqualified for this seam. A native quote identifier is not assumed to be an immutable prepared-action identity. |
| Multi-action executors | Executors can create later child actions and apply their own retry/slippage behavior. | Unsupported by the F7 routine. One reservation cannot be inherited by an unbounded executor lifecycle. |

The official architecture page's statement that unknown risk keys are silently ignored is weaker than the inspected revision: `RiskLimits.from_dict` retains unrecognized keys and surfaces their names as unenforced. This distinction is recorded rather than resolved by assuming the documentation proves current runtime behavior.

Condor's direct-swap tool documentation also distinguishes one-shot swaps from strategy executors: direct swap history does not itself provide the same controller-based executor P&L attribution. These features remain useful, but they are different from a common owner obligation, exact action binding and canonical shared-capital settlement.

## The integration seam

The executable implementation is [examples/condor](https://github.com/denchik37/aftercheck/tree/main/examples/condor):

- `routine.py` defines an ordinary Pydantic-configured asynchronous routine.
- `qualify.py` installs that reviewed routine into a new isolated runtime directory. It exercises Condor's real content-bound consent: discovery refuses the unapproved source, then the trusted operator launcher records approval for its exact digest.
- A narrow `RoutineStore` subclass restricts discovery to that single directory. The upstream `execute`, guarded run, result storage and journal implementation remain unchanged. No general Condor routine catalog, native trading tool, shell tool or executor is mounted.
- `condor_control_tower.py` uses the official MCP client to initialize, discover exactly seven tools and call the existing financial authority. It checks canonical text/structured response agreement and stable actor/operation/lane/environment identity.
- `JournalManager` records the actual decision, reason and references. The evidence records the exact MCP request/response transcript independently of the journal.

The extension reads the actual response. A protection-gap denial can produce one new `OWNER_FLOOR` preparation using current references and a fresh key. It checks that the owner policy digest and raw minimum remain unchanged. An insufficient-capital response produces `WAIT_INSUFFICIENT_CAPITAL`. A current accepted reservation produces `AWAIT_SEPARATE_OPERATOR_HANDOFF`. An unavailable, stale, historical or uncertain response produces a wait; no automatic mutation retry follows a timeout or cancellation.

The routine computes no policy verdict, debit bound, balance or reservation. It consumes the canonical F1 assessment and F3 result. Its decisions are cooperative behavior, not a restriction on an external wallet.

## Reproduce the component qualification

Use the F7 end-to-end harness for an already provisioned disposable local EVM and coordinated participants. The manual path below consumes an existing **local test** assignment created by the operator. The chain must remain running. Use a new output directory per invocation.

```bash
python3.12 -m venv output/condor-env
output/condor-env/bin/pip install -r examples/condor/requirements.txt
git clone --filter=blob:none --no-checkout https://github.com/hummingbot/condor.git output/condor-source
git -C output/condor-source fetch --depth 1 origin 2d8f563667eaa1dcadc7ed7848a29a10d095df54
git -C output/condor-source checkout --detach 2d8f563667eaa1dcadc7ed7848a29a10d095df54
npm ci --prefix integrations/mcp --ignore-scripts --no-audit --no-fund

output/condor-env/bin/python examples/condor/qualify.py \
  --condor-root "$(pwd)/output/condor-source" \
  --aftercheck-root "$(pwd)" \
  --node "$(node -p 'process.execPath')" \
  --config "$(pwd)/output/local-session/agent-echo/binding.json" \
  --output "$(pwd)/output/condor-echo-run" \
  --prefix condor-echo \
  --expect WAIT_INSUFFICIENT_CAPITAL
```

The expected refusal in this command presupposes the common million-unit fictional scenario: 1,000,000 TEST-IN accepted balance, 400,000 reserve and an existing 400,000 commitment. Echo's assigned 350,000 request cannot fit the remaining 200,000. These are local 18-decimal test assets, not dollar balances. Do not select an expected outcome without establishing the actual scenario first.

For a different legitimate state, omit `--expect` or specify its independently established expected action. The script does not alter amounts or capacity to satisfy the expectation.

The command writes:

| Output | Meaning |
| --- | --- |
| `condor-run.json` | Actual upstream/extension hashes, protocol version, tool discovery, scoped identities, canonical financial requests/responses and the consumed decision |
| `journal.md` | The native Condor journal containing that decision |
| `runtime/` | Isolated local Condor state; keep private and outside publication |

The two evidence files contain local test financial observations and must be inspected before sharing. Neither is a substitute for the F1/F3 portable packages. The root F7 harness separately exports and independently replays those packages.

Consumer interpretation tests run separately:

```bash
output/condor-env/bin/python -m unittest discover -s examples/condor -p 'test_*.py' -v
```

The 16 tests cover duplicate/unsafe JSON keys, exact quantity text, invalid revisions, incomplete identity, wrong authority/version/tool, stale/historical results, contradictory acceptance or MCP error flags, unavailable follow-up reads, unknown findings, text-based instruction injection, versioned Gateway capability negotiation and read-only lifecycle continuation. An unavailable read after admission produces a wait and no additional mutation. A successful receipt or PASS cannot turn `SETTLED_AWAITING_SNAPSHOT` into release. Unit tests alone are not Condor runtime acceptance; the actual MCP/routine evidence establishes that scope.

## F7.1: follow the actual operation across process restarts

The routine now negotiates `get_capabilities.data.extensions.nativeGatewayPreparation` while retaining the same seven tools and interface version `1`. A recognized advertisement establishes the import syntax available at the authority. It does not establish support or admissibility of a particular Gateway action. The routine can follow an assigned operation prepared through either path because the common status and evidence preserve the actual preparation and attempt references.

For an existing commitment or attempt, the normal cooperation routine automatically follows it without another proposal or reservation. `--resume` explicitly selects that read-only behavior even when there is no existing commitment. It makes five actual MCP reads: capabilities, mandate, capacity, operation status and evidence. It requires the capacity/status/evidence revisions and status/evidence journal heads to agree before interpreting the lifecycle. A changing state produces `WAIT_FOR_CURRENT_STATUS`; no automatic mutation retry follows.

| Authoritative reservation state | Consumed action | Financial authority |
| --- | --- | --- |
| `HELD_UNHANDED` | `WAIT_FOR_OPERATOR_HANDOFF` | The separate operator decides handoff. |
| `HANDOFF_STARTED`, `SUBMISSION_UNCERTAIN`, `PENDING` | `WAIT_FOR_EXECUTION_OBSERVATION` | Exposure remains outstanding. |
| `SETTLED_AWAITING_SNAPSHOT` | `WAIT_FOR_CANONICAL_SNAPSHOT` | Receipt and outcome findings do not close the hold. |
| `CLOSED_SETTLED` | `OBSERVED_SETTLEMENT_CLOSED` | The coordinator already adopted the qualifying snapshot. The routine does not settle it. |
| `CLOSED_UNUSED` | `OBSERVED_UNUSED_CLOSED` | This is an observed unused closure, not proof of execution. |
| Disputed, unknown, missing or conflicting state | `WAIT_FOR_OPERATOR_REVIEW` or `WAIT_FOR_CURRENT_STATUS` | No favorable inference. |

Start a read-only follow using an owner-issued local assignment:

```bash
output/condor-env/bin/python examples/condor/qualify.py \
  --condor-root "$(pwd)/output/condor-source" \
  --aftercheck-root "$(pwd)" --node "$(node -p 'process.execPath')" \
  --config "$(pwd)/output/local-session/agent-clock/binding.json" \
  --output "$(pwd)/output/condor-follow-held" \
  --prefix condor-follow --resume
```

After the separate operator has changed the actual lifecycle, run another invocation with a fresh evidence output directory and **the original output directory** as `--resume-from`:

```bash
output/condor-env/bin/python examples/condor/qualify.py \
  --condor-root "$(pwd)/output/condor-source" \
  --aftercheck-root "$(pwd)" --node "$(node -p 'process.execPath')" \
  --config "$(pwd)/output/local-session/agent-clock/binding.json" \
  --output "$(pwd)/output/condor-follow-observed" \
  --prefix condor-follow --resume \
  --resume-from "$(pwd)/output/condor-follow-held"
```

Continue to point later invocations to `condor-follow-held`, where the private persistent runtime was created. Intermediate output directories contain immutable evidence copies. The launcher checks the same assignment, prefix, upstream commit, extension sources and existing content-bound consent. It reuses Condor's actual journal, verifies the unchanged owner policy, and records the previous journal hash and before/after tick counts. Each invocation still runs through the upstream `RoutineStore.execute`; this is not a claim that the full Condor scheduling or agent engine has been qualified.

### Independent component regression

With the existing local EVM prerequisites and the minimal Condor environment installed, run:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  examples/condor/lifecycle.mjs \
  --condor-root "$(pwd)/output/condor-source" \
  --python "$(pwd)/output/condor-env/bin/python" \
  --output "$(pwd)/output/condor-lifecycle-evidence"
```

This command provisions its own disposable loopback EVM using the established local harness. Condor consumes a real protection-gap denial, requests a fresh owner-floor preparation and receives a 400,000 TEST-IN advisory hold. Four subsequent processes follow held, handed-off, observed-awaiting-snapshot and closed-settled states in the same native journal. Only the existing explicit local executor signs and submits. The final operation and capital packages are replayed with network access denied by the existing replay launcher.

The expected final local values are 600,000 TEST-IN balance, 400,000 reserve, zero outstanding commitments and 200,000 available capacity. This is a separate single-participant component regression. It does not replace or splice into the integrated Gateway/Hummingbot/Condor/TypeScript demonstration. Its `nativeGatewayPreparationExercised` and `modelInvocation` claims remain `false`.

## F7.1: actual Condor model-runtime startup attempt

The pinned [Condor ACP client](https://github.com/hummingbot/condor/blob/2d8f563667eaa1dcadc7ed7848a29a10d095df54/condor/acp/client.py) supports the Codex bridge and explicit MCP configuration. The [official Condor model guide](https://condor.hummingbot.org/llm-integration) describes this existing-login path. The investigation therefore exercised the real Condor `ACPClient.start` rather than relabeling a standalone Codex invocation.

The retained [startup result](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/evidence/f71-condor/model-startup.json) and [native startup journal](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/evidence/f71-condor/model-startup-journal.md) record the actual attempt with `@agentclientprotocol/codex-acp` 2.13.0 and the existing authenticated `codex-cli 0.172.0-alpha.2`. The adapter used documented writable SQLite/log directories, read-only mode, no native trading or financial tools, and a deny-all permission callback. The Codex app-server returned `Read-only file system (os error 30)` before a model invocation. No model API key was passed; no authentication token was read or copied. This is a blocked startup result, not an OA-16 pass or a model prompt-injection test.

The optional [model-runtime probe](https://github.com/denchik37/aftercheck/blob/main/examples/condor/probe_model_runtime.py) reproduces the startup boundary without sending a model prompt. See its [installation notes](https://github.com/denchik37/aftercheck/blob/main/examples/condor/model-runtime/README.md). A successful startup probe would establish readiness only. OA-16 additionally requires a named Condor model turn, model-selected scoped financial tool calls, consumption of an actual denial, and native journal/tool-event evidence.

The remaining owner action is to provide an already authenticated host where this supported Condor-to-Codex startup succeeds, then run the scoped financial session there. Installing a new paid model account, copying credentials, changing authentication locations or weakening the host sandbox is not part of this qualification.

## Observed development qualification

The [sanitized development evidence](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/evidence/development-condor.json) records an actual completed run on 2026-12-06. Condor's pinned `RoutineStore.execute` ran the reviewed routine once, discovered exactly the seven financial tools, and issued eight real MCP calls. Echo's 350,000 TEST-IN request received `DENIED / INSUFFICIENT_CAPITAL` after another actor had committed 400,000 against a 1,000,000 balance and 400,000 reserve. The routine returned `WAIT_INSUFFICIENT_CAPITAL`, its native journal retained that decision, and no Echo reservation was created. Python MCP 2.2.0 negotiated protocol `2025-11-25` with the local server.

The summary retains the exact extension/source hashes, original transcript and journal hashes, and development failures. One smoke helper initially expected the wrong status name from the existing reference consumer. A later real routine reached the financial refusal and journal but failed during reporting because the Python SDK uses `protocol_version`, `structured_content` and `is_error`; the corrected client checks the actual fields and requires text/structured agreement. The successful qualification used a fresh disposable session. These failures are not counted as passed runs, and uncertain mutations were not automatically retried.

The successful run was against the recorded base commit plus exact working-tree extension hashes. It is development evidence, not a claim that the final F7 candidate's complete CI, combined scenario, public deployment or model-driven Condor operation has passed. The root acceptance manifest establishes those separate scopes.

## Security and remaining work

The launcher removes inherited model/exchange credentials and proxy state before importing Condor, disables dotenv loading and telemetry, uses only operator-trusted absolute process/configuration paths and mounts exactly seven local financial tools. It opens no listener and uses no exchange, wallet, Telegram or model credential. It uses no `shell=True`. Error output is a fixed sanitized code; ambiguous mutations are retained as uncertain.

This is the existing cooperative same-OS trust model. A malicious local process with access to all private files is not isolated by a routine class, an environment allowlist or MCP annotations. Condor's code guard is a runtime reliability mechanism, not a hostile-code sandbox. The experiment is not an adversarial multi-tenant isolation claim.

No financial response signs, approves, broadcasts, creates a native executor, cancels a commitment or settles capital. The operator's established durable handoff and the separate disposable executor remain the only execution path in the F7 demonstration. A successful provider status cannot close a reservation or establish a financial PASS.

The next step for a full model-driven Condor profile is a separately qualified named model/session using this same financial interface, with native execution capabilities excluded or individually constrained and each supported child action assessed. F7.1's independently assessed native Gateway import and separate adapted cached-execution experiment have their own scope in [GATEWAY.md](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/GATEWAY.md); they do not qualify Condor's direct native trading tools. Remote MCP, multi-tenant service operation, real wallets, broader protocols, recurring executor lifecycles and a Condor-native execution binding require their own qualification. None follows from the local routine result.
