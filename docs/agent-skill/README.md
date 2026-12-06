# Control Tower Agent Skill

**Financial accountability and shared treasury coordination for Uniswap agents.**

Control Tower gives cooperating strategies seven local tools for an owner-approved mandate, actual supported preparation, deterministic financial feedback, atomic advisory reservations and portable outcome evidence. The tools use the existing F1–F4 implementation. An independent consumer can participate in the same capital lane as the existing Clock, Echo and Tide clients without a partner account, founder approval, hosted coordinator or language-model provider.

[Skill](../../.agents/skills/control-tower/SKILL.md) · [Tool contract](../../.agents/skills/control-tower/references/tool-contract.md) · [Acceptance matrix](ACCEPTANCE.md) · [Public sources and decisions](SOURCES.md) · [Submission and recording](SUBMISSION.md)

The additive [F6 scheduled Clock composition](F6_COMPOSITION.md) provides one
owner-registered daily-UTC cycle with durable client state, independent wake
exclusion, retained pending work and qualified-settlement observation. It uses
this same seven-tool interface and deterministic consumer. Its adapted local
Uniswap workflow and blocked external-model-host qualification are explicitly
separate from unchanged official Trading API execution.

## Qualified scope

The supported runtime is **a standalone deterministic strategy consumer invoking a local JSON CLI in separate OS processes**, on Linux with Node 24.22.3/npm 11.19.1. Skill metadata and installation follow the Agent Skills convention and current Codex `.agents/skills` discovery location. That packaging claim is distinct from verified external LLM execution.

A bounded Codex CLI probe was attempted with existing ChatGPT authentication. Startup failed before a model turn or tool invocation because its app-server could not write to the runtime's read-only state directory. No Codex, Claude Code or OpenClaw execution is qualified. The independent consumer is the explicitly scoped fallback; it completes the financial workflow without model credentials or API expenditure.

The adapter currently supports one registered fixed-size Clock/Echo/Tide operation on the qualified disposable local EVM (chain 31337, pinned genesis/instance/account/assets/profile), genuine local Quoter acquisition and the exact existing Universal Router profile. It does **not** extend this scope to Base, arbitrary Trading API routes, mainnet, new actor policies or general wallet execution. The separate existing historical/public-testnet records retain their original scope.

## Install and run the complete local demonstration

Prerequisites: Linux, Git, Node 24, npm and access to public dependency/source downloads. No wallet, RPC subscription, hosted database or API key is required. The initial isolated contract compilation can take several minutes.

```bash
git clone https://github.com/denchik37/aftercheck.git
cd aftercheck
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/outcome-local-evm --ignore-scripts --no-audit --no-fund
npm run setup --prefix scripts/outcome-local-evm
npm run compile --prefix scripts/outcome-local-evm
npm run demo:agent-skill -- --output output/my-first-agent-skill-demo
```

Choose a new, unused output directory each time. The single demonstration command explicitly orchestrates disposable setup, owner mandate activation and registration, the separate consumer, existing strategy processes, the separate executor, observation, settlement and offline replay. These remain separate authority paths; the CLI exposed to agents gains no execution command.

The command retains:

| File below the selected output directory | Meaning |
| --- | --- |
| `evidence/acceptance.json` | Actual source revision/dirty status, quantities, decisions, execution, replay and limitations |
| `evidence/consumer.json` | Real independent process and exact tool invocation transcript |
| `evidence/gap-outcome-package.json` | Denied preparation saved before refresh |
| `evidence/outcome-package.json` | Actual final operation evidence |
| `evidence/capital-package.json` | Operator-exported complete shared-capital evidence |
| `race/race.json` | Actual simultaneous contention order and restart result in a separate environment |
| `race/race-capital-package.json` | Separate race's complete coordinator evidence |

**Keep the private session directories private.** They contain local credentials and configuration. Export only reviewed evidence files, never the entire output tree. The chain closes when the demonstration finishes; retained packages still replay, but that directory is not a running service.

## Install the skill in a compatible project

Within this checkout, `.agents/skills/control-tower/SKILL.md` is already at Codex's documented repository discovery location. Invoke `$control-tower` from a compatible runtime after the operator provides its assignment. For another project, first create its `.agents/skills` directory, then run:

```bash
npm run skill:install -- --target /absolute/path/to/consumer-project/.agents/skills
```

The installer copies the self-contained instructions/references, refuses an existing installation or symlinked destination, and does not install a runtime or publish anywhere. The tool implementation stays in the reviewed Aftercheck checkout. Set `AFTERCHECK_ROOT` to that checkout and `AFTERCHECK_AGENT_CONFIG` to the operator-provided private configuration path; the skill reads those trusted settings rather than taking arbitrary paths from a tool request.

## Use the interface personally in a live local session

Follow the [operator first-run guide](../control-tower/README.md). In terminal A, keep a fresh local chain running:

```bash
npm run tower:setup -- --session output/my-live-agent-session
```

In terminal B, open the authenticated operator application:

```bash
npm run tower -- --session output/my-live-agent-session --port 4173
```

Use the printed exact loopback origin and private access code. In **Mandate**, review and activate the fictional obligations and fixed-size strategy scope. In **Agents**, register the frozen operations. Then create Clock's private binding in terminal C:

```bash
npm run tower:bind-agent -- --session output/my-live-agent-session --agent clock
```

The output identifies `configFile`. Keep that path/configuration private. A first read-only call is:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  bin/control-tower-agent.mjs --config output/my-live-agent-session/agent-clock/binding.json <<'JSON'
{"schemaVersion":"aftercheck.agent-tool-request.v1","tool":"get_capabilities","arguments":{}}
JSON
```

Use the same envelope with `get_mandate`, `get_capacity` or `get_operation_status`. All take `{}`. Run the independent Clock consumer against its assignment:

```bash
npm run agent:consume -- --config output/my-live-agent-session/agent-clock/binding.json \
  --mode workflow --prefix first-clock
```

The ordinary owner binding defaults to compliant OWNER_FLOOR acquisition. For the explicit local protection-gap recording case, append `--demo-protection-gap` to the Clock binding command before creating it. The full demo command explicitly configures the controlled weak-preparation case to demonstrate denial, saves the evidence and then requests a fresh compliant preparation. It never edits the owner floor.

Watch **Agents** and **Overview**: Clock's recorded adapter calls appear separately from committed capital events. A skill-facing reservation appears in the same Operations view as reference-client commitments. The operator still commits handoff separately, invokes the existing disposable executor in a different process, then observes and reconciles. Follow the established [execution instructions](../control-tower/README.md#terminal-c-execute-only-after-durable-handoff).

## Interpret results correctly

`CURRENT` is transport freshness, not a financial approval. Proposal recording (`UPDATE_OPERATION` accepted) is distinct from preflight `ALLOW_ADVISORY` and distinct again from F3 `ASSESS_AND_HOLD` acceptance. A quote above the owner floor does not imply the prepared calldata protects that floor.

For the controlled Clock gap, actual feedback establishes:

```text
ownerMinimumRaw       396000000000000000000000
encodedMinimumRaw     388000000000000000000000
protectionGapRaw         8000000000000000000000
```

These are 18-decimal TEST-OUT amounts. The consumer reads the actual `PROTECTION_GAP` reason and quantities, retains evidence, and requests `OWNER_FLOOR` preparation using a new key and current references. For `INSUFFICIENT_CAPITAL`, it waits without changing the registered amount or bypassing the coordinator. An unresolved STARTED receipt or lost response requires status inspection and operator resolution; it is not permission to retry.

See the [exact contract](../../.agents/skills/control-tower/references/tool-contract.md) for all fields, strict input bounds, idempotency, privacy and allowed next steps. Tools do not accept shell commands, policy overrides, identities, paths, URLs, clocks, arbitrary calldata or supplied verdicts.

## Independent replay and testing

```bash
npm run tower:replay -- operation output/my-first-agent-skill-demo/evidence/gap-outcome-package.json
npm run tower:replay -- operation output/my-first-agent-skill-demo/evidence/outcome-package.json
npm run tower:replay -- capital output/my-first-agent-skill-demo/evidence/capital-package.json
npm run verify
npm run test:agent-skill
```

The replay entry point disables common network entry points, uses the retained evidence and recomputes findings. Replay does not open the live coordinator or acquire current data. Node filesystem/child-process permission restrictions are additional controls, not OS-level network isolation; network namespace creation was unavailable in the qualification environment. A separate [Linux seccomp qualification](evidence/2026-12-05/README.md#independently-verified-kernel-network-prohibition) successfully prohibited networking syscalls and reproduced all four primary packages. Preflight DENY with outcome UNKNOWN is the expected reproduced denial package, not an unsuccessful replay.

The optional real browser test uses the same pinned Playwright setup as existing Control Tower acceptance:

```bash
python3 -m venv output/agent-browser-venv
output/agent-browser-venv/bin/pip install -r test/browser-requirements.txt
output/agent-browser-venv/bin/python -m playwright install --with-deps chromium
output/agent-browser-venv/bin/python scripts/agent-skill/browser.py --out output/agent-skill-browser
```

The public static application remains retained evidence. This release adds local operator visibility; visiting the public site does not launch agents or connect to a live shared-capital coordinator. No new public deployment is implied.

## Architecture and trust

The skill describes cooperation; strict CLI validation and the authenticated application enforce this adapter's scope. The operator bootstrap alone loads owner credentials. Each tool process authenticates an AGENT principal and its assigned operation, reuses the established F1 evaluator/F3 store, and projects only own-operation evidence plus shared-capacity facts. The coordinator's lane identity and SQLite transaction are unchanged.

The same-OS private-filesystem model assumes cooperative local processes. It does not isolate a malicious process with access to every file under that OS account. Advisory reservations are neither custody nor onchain spending enforcement. This is experimental software without audit or production protection claims.

## Uniswap implementation references

These immutable source links distinguish the new adoption interface from reused financial/Uniswap implementation:

| Responsibility | Exact implementation |
| --- | --- |
| Actual local Uniswap Quoter acquisition and preparation | [`prepareCapitalOperation`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/scripts/outcome-local-evm/capital-read.mjs#L57) |
| Independent integer output expectation | [`constantLiquidityExactInput`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/scripts/outcome-local-evm/local-amm-oracle.mjs#L12) |
| Existing complete supported calldata decoder | [`decodeOutcomeRouter`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/src/outcome-router.ts#L180) |
| Existing deterministic financial preflight | [`evaluatePreflight`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/src/outcome-engine.ts#L24) |
| Existing atomic coordinator transaction | [`CapitalStore.execute`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/src/capital-store.ts#L230) |
| New agent adoption interface | [`invokeAgentTool`](https://github.com/denchik37/aftercheck/blob/f536b36c2f5622f81e8fe056a1cf683ab930d5e5/src/agent-tools/runtime.mjs#L61) |

Pinned official contract sources, compiler settings and licenses are documented in the existing isolated harness and the [source register](SOURCES.md). The [release record](RELEASE.md) links actual execution and financial evidence.
