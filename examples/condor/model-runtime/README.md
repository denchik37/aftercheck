# Optional Condor model-runtime startup probe

This dependency set is separate from the deterministic routine quickstart. It pins the official `@agentclientprotocol/codex-acp` bridge to 2.13.0 and retains the resolved dependency/license inventory. Condor itself remains the reviewed, unmodified `2d8f563667eaa1dcadc7ed7848a29a10d095df54` checkout.

Install the optional bridge from the repository root:

```bash
npm ci --prefix examples/condor/model-runtime --ignore-scripts --no-audit --no-fund
```

Use the already installed Codex CLI with its existing ChatGPT login. The command below uses the minimal Python environment and Condor source installed in the [Condor guide](../../../docs/open-agents/CONDOR.md):

```bash
output/condor-env/bin/python examples/condor/probe_model_runtime.py \
  --condor-root "$(pwd)/output/condor-source" \
  --bridge-root "$(pwd)/examples/condor/model-runtime/node_modules/@agentclientprotocol/codex-acp" \
  --codex "$(command -v codex)" \
  --node "$(node -p 'process.execPath')" \
  --output "$(pwd)/output/condor-model-startup"
```

The output directory must be new. The command verifies the pinned upstream and bridge, confirms the CLI's existing ChatGPT authentication status without reading credentials, and calls the real Condor ACP startup. It supplies supported writable SQLite/log directories, keeps the authentication location unchanged, requests read-only mode, disables shell/web/app tools and denies permission requests. No MCP server is mounted and no model prompt is sent.

`model-startup.json` and `journal.md` are the source-bound result and the actual Condor startup journal. Review them before sharing. `private-runtime/` stays private; it is not publication evidence. A failed startup remains a failure. `SESSION_READY_NO_MODEL_TURN` would mean only that the handshake succeeded, never that OA-16 passed.

The observed F7.1 host returns `BLOCKED_BEFORE_MODEL_INVOCATION / READ_ONLY_RUNTIME_STATE`. The required next environment is an already authenticated host on which the supported startup works. A subsequent financial session still needs actual model-selected calls, authoritative denial feedback, cooperative behavior and independently checked tool authority.

Source: [ACP Codex adapter](https://github.com/agentclientprotocol/codex-acp), Apache-2.0. The dependency package also contains a Codex dependency; the observed probe explicitly selects the existing CLI with the bridge's documented `CODEX_PATH` option. It does not claim that the bundled runtime was exercised.
