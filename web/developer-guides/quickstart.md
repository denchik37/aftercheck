> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/QUICKSTART.md). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.

# Your first Control Tower response

Connect an existing strategy through JSON CLI, Python, TypeScript or local MCP.
Every path reaches the same financial evaluator and capital coordinator. The
operator gives your client one fixed, registered local operation; the client
does not choose a wallet, chain, policy, amount, endpoint or capital lane.

Use the native **Developers** entry in Control Tower for copyable examples,
canonical schemas and actual retained responses. Its playground reads recorded
evidence. It does not create a fresh session or reservation.

## 1. Prepare the financial runtime once

The qualified environment is Linux, Node 24 and Python 3.12 where Python is used.
Use a reviewed checkout of `denchik37/aftercheck` at the intended commit. A thin
SDK alone does not install the financial runtime.

From that checkout:

```sh
npm ci --ignore-scripts
npm --prefix scripts/outcome-local-evm ci --ignore-scripts
npm --prefix scripts/outcome-local-evm run setup
npm --prefix scripts/outcome-local-evm run compile
```

These commands install pinned local dependencies and prepare public Uniswap
protocol sources for the disposable loopback EVM. They do not use an owner's
wallet, exchange account or public-chain funds. No Hummingbot, Condor or MCP
installation is needed for the JSON CLI first read.

## 2. Try one complete first-read demonstration

After the prerequisites, run this single command with a fresh output directory:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/first-read.mjs --output /tmp/aftercheck-first-read
```

The explicit demonstration starts a fresh local EVM, deploys and approves test
contracts, activates an illustrative owner mandate, accepts the observed local
snapshot, registers the fixed operations and issues an assignment to Clock. A
separate public CLI process then reads capabilities, mandate, capacity and
operation status. It creates no swap or reservation. It closes the EVM and
removes its private session on completion.

The `first-read.json` output contains actual responses, source identity, runtime
versions and measured elapsed time to the first response. That measurement
excludes prerequisite installation. It is not a five-minute installation claim.
Do not treat the closed demonstration's binding or captured lane references as
an active session.

## 3. Connect to an existing operator session

For ongoing work, follow `docs/control-tower/README.md` to start the real local
application, review and activate a mandate, and register its operations. The
operator issues one assignment:

```sh
npm run tower:bind-agent -- --session /absolute/private/session --agent clock
```

Use the returned `configFile` as trusted startup configuration. Do not copy the
private session into a public evidence directory, pass an operator credential
to the strategy or expose a signer through an agent tool.

### JSON CLI — no optional package

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  /absolute/aftercheck/bin/control-tower-agent.mjs \
  --config /absolute/private/session/agent-clock/binding.json <<'JSON'
{"schemaVersion":"aftercheck.agent-tool-request.v1","tool":"get_capabilities","arguments":{}}
JSON
```

Replace the example paths with the actual reviewed checkout and operator-issued
binding. Use literal stdin or a structured subprocess argument array; never
interpolate tool output into a shell command.

### Python — install in your own environment

```sh
python3 -m venv /absolute/private/client-venv
/absolute/private/client-venv/bin/pip install /absolute/aftercheck/sdks/python
```

Run with that environment's Python interpreter:

```python
from aftercheck_client import Client

client = Client(
    aftercheck_root="/absolute/aftercheck",
    config_file="/absolute/private/session/agent-clock/binding.json",
    node_executable="/absolute/path/to/node",
)
response = client.get_capabilities()
print(response)
```

The package has no runtime Python dependencies. Node and the reviewed financial
runtime remain required. See `sdks/python/README.md` for typed mutation arguments,
exact raw quantities and uncertainty handling.

### TypeScript / JavaScript — install in your own client project

```sh
npm install /absolute/aftercheck/sdks/typescript
```

Save as an ES module in that project and run with Node 24:

```js
import {Client} from '@aftercheck/local-client';

const client = new Client({
  aftercheckRoot: '/absolute/aftercheck',
  configFile: '/absolute/private/session/agent-clock/binding.json',
});
const response = await client.get_capabilities();
console.log(response);
```

See `sdks/typescript/README.md`. Exact financial amounts are strings; `rawUnits`
converts them to bigint without using floating-point arithmetic.

### Local MCP — optional stdio transport

```sh
npm --prefix /absolute/aftercheck/integrations/mcp ci --ignore-scripts
```

Put this executable and argument array in a compatible host's trusted startup
configuration, using the actual absolute paths:

```json
{
  "command": "/absolute/path/to/node",
  "args": [
    "--disable-warning=ExperimentalWarning",
    "--experimental-strip-types",
    "/absolute/aftercheck/integrations/mcp/server.mjs",
    "--config",
    "/absolute/private/session/agent-clock/binding.json"
  ]
}
```

Call `get_capabilities` with `{}` after discovery. The seven financial tools do
not include a wallet, shell, arbitrary file reader or generic network proxy.
The maintained protocol and installation details are in `docs/open-agents/MCP.md`.

## 4. Move from reading to cooperation

Read `get_mandate`, `get_capacity` and `get_operation_status` next. Confirm exact
environment, account, token contracts and reviewed profile. For an eligible
strategy decision, use the actual current lane revision and journal head with
a stable idempotency key. Read `CAPABILITIES.md` before mutations.

A proposal can be recorded while preflight denies it. A favorable preflight
does not create a hold. An accepted hold is advisory cooperation and gives no
signing authority. A timeout may leave a committed request; preserve the key
and resolve the existing request instead of automatically submitting another.

## Existing strategy and native-action guides

| Integration | First useful guide | Runtime scope |
| --- | --- | --- |
| Hummingbot assigned operation | `docs/open-agents/HUMMINGBOT.md` | Preserved upstream strategy with explicitly adapted ports; read exact qualification before claiming a full Hummingbot runtime |
| Native Gateway action | `docs/open-agents/GATEWAY.md` | Exact unsigned preparation import; only the published source-bound profile and lifecycle qualify |
| Condor deterministic routine | `docs/open-agents/CONDOR.md` | Actual upstream routine and journal; model qualification is a separate gate |
| Complete financial lifecycle | `docs/open-agents/README.md` and Gateway guide | Preparation, denial, revised action, shared capital, separate execution, observation, snapshot settlement and replay |

The introductory CLI demo needs none of these optional agent runtimes. Install
only the path being qualified. `ACCEPTANCE.md` records achieved, unsupported and
blocked scope; the guides do not expand financial authority.
