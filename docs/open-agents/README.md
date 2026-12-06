# Connect an existing strategy to Control Tower

Control Tower provides **one local financial authority through JSON CLI, MCP,
Python and TypeScript**. Existing strategies keep their decision logic and
request scoped preparation, financial assessment, shared-capital admission and
portable evidence. All paths reuse the existing F1 evaluator, F2 execution
profile and F3 ledger.

The initial supported adoption is one operator-registered fixed-size operation
on the existing disposable local Uniswap environment. It is an engineering
integration for test assets. The public website remains retained-evidence
replay. A reservation is advisory coordination, never signing permission or an
onchain spending restriction.

[First real response](QUICKSTART.md) · [Seven capabilities](CAPABILITIES.md) ·
[Native Gateway path](GATEWAY.md) · [Product and developer walkthroughs](DEMO.md) ·
[Architecture](ARCHITECTURE.md) · [Hummingbot source and adoption](HUMMINGBOT.md) ·
[Condor runtime qualification](CONDOR.md) · [MCP protocol and SDK](MCP.md) ·
[Python SDK](../../sdks/python/README.md) · [TypeScript SDK](../../sdks/typescript/README.md) ·
[Security review](SECURITY.md) · [Compatibility handoff and demonstration](HANDOFF.md)

See the [source-bound acceptance report](ACCEPTANCE.md) for the actual financial
results, gate matrix, CI history and original replayable evidence archives.

## The integration contract

Use the existing request schema `aftercheck.agent-tool-request.v1`, response
`aftercheck.agent-tool-response.v1`, interface `1`. The machine-readable
[schemas](../../src/agent-tools/schemas.json) define the current exact argument
shapes, including conditional native import. The executable parser enforces
those shapes and the independent financial checks; the
[tool contract reference](../../.agents/skills/control-tower/references/tool-contract.md)
explains their use. Extra fields are rejected.

Open **Developers** in the application for the native interactive reference.
It includes four transport paths, canonical schemas and source-bound original
responses. The optional `NATIVE_GATEWAY_V1` proposal mode imports an exact
external preparation within the same owner assignment. Discover the extension
first and follow the Gateway guide's exact supported profile. It creates no
second financial authority and gives no signing or broadcast permission.

| Tool | Purpose | Changes financial workflow state? |
| --- | --- | --- |
| `get_capabilities` | Read assigned scope and supported versions | No |
| `get_mandate` | Read frozen owner policy and shared mandate projection | No |
| `get_capacity` | Observe the actual common lane | No reservation |
| `propose_swap` | Obtain or import a supported exact assigned preparation | Yes |
| `assess_and_reserve` | Request atomic advisory capital admission | Yes |
| `get_operation_status` | Read current findings and own commitment lifecycle | No |
| `get_evidence` | Retrieve the assigned operation's portable F1 evidence | No |

Every client uses the same canonical lane for the actual environment, account
and input contract. A provider controller ID, strategy portfolio or SDK instance
does not create another balance. Exact amounts are canonical raw-unit integer
strings. Symbols, displayed decimals, provider estimates and floats do not
establish financial identity or amounts.

## Operator setup

Use a reviewed clean checkout, Node 24, Python 3.12 and Linux. Install the root
dependencies and existing isolated EVM harness:

```sh
npm ci --ignore-scripts
npm --prefix scripts/outcome-local-evm ci --ignore-scripts
npm --prefix scripts/outcome-local-evm run setup
npm --prefix scripts/outcome-local-evm run compile
```

The setup uses pinned public protocol source. It creates a fresh loopback local
EVM and disposable test identities when the demonstration runs. It does not
connect an owner's wallet or use a public chain.

Installing a thin SDK alone does not install this financial runtime. Complete
the runtime prerequisites before calling tools; startup dependency failures
produce sanitized client errors without current financial data.

For a manually managed session, follow the existing
[Control Tower operator guide](../control-tower/README.md): start the disposable
session, review and activate a mandate, then register the fixed operations. The
operator issues one scoped assignment using the existing command:

```sh
npm run tower:bind-agent -- --session /absolute/private/tower-session --agent clock
```

The resulting `configFile` is trusted startup configuration, not a model tool
argument. Share only the intended agent binding through the approved local
environment. Never give an agent the operator credential or the external
executor. Do not copy private session folders into a public artifact directory.

## Select a transport

**JSON CLI** needs no optional package. One bounded canonical request goes to
stdin and one response returns on stdout:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  bin/control-tower-agent.mjs --config /absolute/private/agent-clock/binding.json <<'JSON'
{"schemaVersion":"aftercheck.agent-tool-request.v1","tool":"get_capabilities","arguments":{}}
JSON
```

**Python**: install `sdks/python` locally and construct `aftercheck_client.Client`
with trusted checkout/configuration/Node paths. **TypeScript**: install
`sdks/typescript` locally and construct `Client` with the reviewed checkout and
configuration. Both expose the exact seven names; neither automatically retries
a mutation or interprets a successful process as favorable finance.

**MCP**: install the optional lockfile and configure a local stdio server with
one assigned binding:

```sh
npm --prefix integrations/mcp ci --ignore-scripts
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  integrations/mcp/server.mjs --config /absolute/private/agent-clock/binding.json
```

Use a host's trusted startup configuration, not dynamically supplied tool paths.
Only the seven financial capabilities are advertised. There is no remote MCP
listener, wallet tool, shell tool or generic HTTP/filesystem operation.

## Path A: let the strategy consume the actual result

This assigned-operation sequence uses `DEFAULT`, followed when needed by a
fresh `OWNER_FLOOR` preparation. For **Path B**, first negotiate native Gateway
support, then submit `NATIVE_GATEWAY_V1` with the complete captured
`externalPreparation` envelope. On a native protection gap, obtain a fresh
compliant Gateway capture under the unchanged owner policy and import that new
envelope; follow [the Gateway guide](GATEWAY.md). The common reservation,
uncertainty, execution and evidence rules below apply to both paths.

1. Read capabilities, mandate, capacity and current status. Validate the assigned
   actor, operation, environment, account, contracts and profile.
2. Keep the strategy's own trigger logic. For an eligible registered operation,
   request `propose_swap` with current `laneRevision`, `journalHead`, a stable
   unique idempotency key and `preparation:"DEFAULT"`.
3. Check `status` and whether the preparation was actually recorded. Then inspect
   `data.feedback.assessment.preflight`, freshness and machine-readable reasons.
   `data.feedback.reports` is retained capture-time history.
4. For a meaningful protection gap, retain the denial evidence. If no commitment
   or unresolved attempt exists, ask for a fresh `OWNER_FLOOR` preparation using
   new current references and a new request key. This preserves the owner's
   minimum; the strategy does not lower policy to fit a quote.
5. Request `assess_and_reserve` for the current preparation. Inspect the actual
   F3 result. An accepted proposal does not reserve anything; a favorable
   preflight alone does not reserve anything.
6. On insufficient capacity, wait for a real authoritative change. Do not split,
   resize or reroute the fixed operation without a new owner assignment. On an
   accepted hold, wait for separate operator handoff. Preserve strategy state.
7. Retrieve own evidence and follow current status through external execution,
   observation and canonical snapshot reconciliation.

| Response or finding | Correct interpretation |
| --- | --- |
| `CURRENT` | Current invocation data; inspect nested financial decision |
| `DENY`, `UNKNOWN`, `UNSUPPORTED` | No favorable financial preflight |
| `INSUFFICIENT_CAPITAL` | Valid financial refusal; wait |
| `HISTORICAL_ONLY` | Earlier completed request, no renewed admission |
| Definitive stale revision/head | Read current references before a new deliberate request |
| Timeout, cancellation, crash, uncertain receipt | Mutation may have committed; no automatic retry |
| Receipt success or F1 `PASS` | Does not itself release a capital commitment |
| `CLOSED_SETTLED` after accepted snapshot | Supported executed effect incorporated without double debit |

## Reproduce the original F7 assigned-operation experiment

The experiment runs the preserved upstream Hummingbot decision logic, actual
Condor routine/journal and independent CLI/Python/TypeScript/MCP processes. The
primary ordered scenario has a separate additional process-barrier contention
experiment; the race does not prescribe a winner.

After the root/EVM/MCP installation above:

```sh
git clone https://github.com/hummingbot/condor.git /tmp/aftercheck-condor
git -C /tmp/aftercheck-condor checkout --detach 2d8f563667eaa1dcadc7ed7848a29a10d095df54
python3 -m venv /tmp/aftercheck-condor-python
/tmp/aftercheck-condor-python/bin/pip install -r examples/condor/requirements.txt
/tmp/aftercheck-condor-python/bin/pip install ./sdks/python
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/harness.mjs \
  --output /tmp/aftercheck-open-agents-run \
  --condor-root /tmp/aftercheck-condor \
  --condor-python /tmp/aftercheck-condor-python/bin/python
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/installed-clients.mjs \
  --python /tmp/aftercheck-condor-python/bin/python \
  --output /tmp/aftercheck-open-agents-run/evidence/installed-clients.json
python3 scripts/open-agents/offline-replay.py --node "$(command -v node)" \
  --evidence /tmp/aftercheck-open-agents-run/evidence
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/tamper.mjs /tmp/aftercheck-open-agents-run/evidence
node scripts/open-agents/review-evidence.mjs \
  /tmp/aftercheck-open-agents-run/evidence /tmp/aftercheck-open-agents-reviewed
```

Choose a fresh output directory. The harness keeps private bindings/stores in a
separate temporary directory and puts only explicit evidence in the requested
`evidence/` folder. Inspect artifacts before sharing them.

The Hummingbot no-trigger case observes an actual quote but makes no placement
decision. Its positive case preserves the original strategy's threshold and
scheduled exception/retry behavior, consumes a real protection-gap refusal and
obtains a 400,000-unit advisory hold. Condor's separate 350,000 request waits on
the actual insufficient-capital finding. The final 200,000 request fits. The
existing separate executor then performs the accepted first operation, and F3
retains its hold until the canonical snapshot incorporates the debit.

These are 18-decimal TEST-IN/TEST-OUT quantities, not stablecoins or dollars.
The original Hummingbot strategy does not claim it executed an order. The Condor
result is a deterministic upstream component invocation, not an LLM turn. This
retained F7 experiment did not invoke native Gateway. The later exact-action
path has a separate source-bound run and scope in [the Gateway guide](GATEWAY.md)
and the current acceptance report; its results must not be spliced into this
older experiment.

## Independent replay and compatibility checklist

Replay the actual exported financial inputs without the private session:

```sh
npm run tower:replay -- operation /tmp/aftercheck-open-agents-run/evidence/outcome-package.json
npm run tower:replay -- capital /tmp/aftercheck-open-agents-run/evidence/capital-package.json
```

Replay recomputes findings from inputs at retained evaluation time. It does not
create a hold or claim current capacity. The qualification also uses independent
restricted processes and adversarial tampering checks.

| Integration depth | Required evidence | Current scope |
| --- | --- | --- |
| Observed | Clearly classified provider/history observation | Existing separate Circuit path retained |
| Assessment-aware | Assigned supported proposal and actual F1 findings | CLI/MCP/Python/TypeScript; Hummingbot/Condor adapters |
| Capital-cooperating | One actual lane, atomic admission and consumed feedback | Disposable local EVM, actual independent processes |
| Outcome-bound | Exact preparation, durable handoff, external execution, observation and settlement | Existing separate disposable executor; native preparation scope is separately qualified in the Gateway guide |

A future developer should establish a supported account/profile, exact action
evidence, genuine shared spendable pool, feedback consumption and per-action
lifecycle before claiming a deeper integration profile. New accounts, arbitrary
amounts, unreviewed calldata, multi-action executors, remote tenancy and production wallets
require additional interfaces and qualification. See the acceptance record for
the source-bound achieved and blocked gates.
