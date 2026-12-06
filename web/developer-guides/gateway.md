> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/GATEWAY.md). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.

# Import a native Gateway preparation

Control Tower can assess a complete unsigned transaction produced by Hummingbot Gateway's pinned Uniswap preparation component. The scoped path keeps the external strategy, Gateway route construction, financial assessment, shared-capital reservation and external executor as separate participants.

The interface remains seven conceptual capabilities. Native import is an explicit, negotiated `propose_swap` mode: `NATIVE_GATEWAY_V1`. Existing `DEFAULT` and `OWNER_FLOOR` calls retain their behavior. The new mode accepts a bounded immutable preparation envelope; it does not let the caller choose another account, financial policy, capital lane, RPC endpoint or supported profile.

## Qualified scope

| Part | Exact scope |
| --- | --- |
| Strategy | Historical Hummingbot DEXTrade v2.12.0, complete unchanged strategy class; financial connector port. Optional native runtime uses the actual compiled upstream bases and event registration |
| Gateway | 2.18.0, commit `72d3938bd5aee723c9ce607813f572b6444d34d9`; genuine `UniversalRouterService.getQuote`, deployment-resolution and quote-cache components |
| Transaction construction | Pinned Universal Router SDK 5.10.0, native V3 single-hop exact-input command, complete unsigned target/calldata/value |
| Market evidence | Actual disposable local V3 pool and QuoterV2 calls pinned to one canonical block |
| Environment | Isolated loopback Anvil, chain 31337, exact instance/genesis identity, plain TEST-IN and TEST-OUT tokens with 18 decimals |
| Financial authority | Existing Aftercheck F1 interpreter, F2 profile registry and F3 atomic advisory capital coordinator |
| Execution | Existing separate local executor executes the admitted exact call. A distinct controlled qualification also runs the genuine cached `executeQuote` component through a checked local dispatch port and one disclosed deployment-constant patch |

This component integration does not start the full Gateway HTTP service or expose a remote coordinator. The upstream preparation class, cache, deployment module, cached-execution function and Ethereum helper source are retained verbatim with source hashes and Apache-2.0 attribution in `integrations/gateway/upstream/` and `integrations/gateway/source.json`. Execution-only modules are separate from ordinary capture and every financial transport.

The actual supported profile is the existing local Universal Router 2.1.2 deployment. Gateway's pinned SDK has a 2.1.1 command-version option and no 2.1.2 enum. A declared local deployment configuration maps the compatible six-field single-hop V3 exact-input encoding to that independently qualified local runtime. The native output is not rewritten. Existing decoding rejects other command layouts. The clean qualification below imported, independently assessed and actually executed the unchanged supported native output.

### Achieved source and separate execution scopes

The achieved implementation is pinned to source
`1e229a12a95ab87c0242901be6a6666f2aa85ac7`, tree
`1b82b21ba4704679251f6db7259c3cbafe21fa97`. The clean local originals and
independent CI originals retain separate environments, capture identities and
transactions:

| Qualification | Achieved result and evidence |
| --- | --- |
| Native preparation and complete primary lifecycle | Actual native Hummingbot strategy/compiled bases with adapted connector, Gateway denial then fresh preparation, shared capital, separate exact execution, independent `MATCH`/`PASS`, snapshot settlement and replay. Primary local transaction: `0x53d50d13f7c47206af7939c9b0a8af5829cc624a925a12442fd75ae4a5fe7fc9`. [Local originals manifest](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/evidence/f71-2026-12-06/local-originals-manifest.json). |
| Independently rebuilt native runtime in CI | [Run 47637383139](https://github.com/denchik37/aftercheck/actions/runs/47637383139) passed at the same clean source, with its own complete primary lifecycle and five kernel-isolated package replays. Its transaction is `0x4514d7843d6e0345b2a9649ddd098e9a937e855b6a95d332ba4a98a8d6b78375`. [CI originals manifest](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/evidence/f71-2026-12-06/ci-native-originals-manifest.json). |
| Adapted upstream native cached execution | Separate clean local `executeQuote` experiment, with the disclosed Permit2 deployment patch and checked dispatch port described below; independent `MATCH`/`PASS`, settlement and operation/capital replay. Transaction: `0xbb76bbbf5d93194302f99e2ded851cb9edfa56b8adcdb0ea6eeae4b8b3b010ba`. `gateway-cached-adoption.json` in the local originals. |
| Installed client forwarding | The clean `installed-clients.json` verifies the installed TypeScript package and isolated Python distribution forwarding genuine captures, preserving exact envelopes/transactions and cross-transport historical duplicates, with no additional hold or swap. |

The [demo ledger](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/DEMO.md#native-gateway-main-demonstration) records exact primary
quantities and identities. Consult the current [acceptance record](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/ACCEPTANCE.md)
for the complete gate assessment and retained failures. These achieved scopes
do not include the full Gateway HTTP service, public-chain execution or a
model-driven Condor turn. A producer commit string alone authenticates neither
the producer nor the outcome.

## Install only the additional native preparation component

Start from an operator-approved, reviewed Aftercheck checkout and the existing [local Control Tower setup](https://github.com/denchik37/aftercheck/blob/main/docs/control-tower/README.md). The Gateway component adds this isolated dependency installation:

```bash
npm --prefix integrations/gateway ci --ignore-scripts --no-audit --no-fund
```

Its direct Uniswap dependencies are pinned to the reviewed Gateway lockfile versions; its own committed npm lockfile binds the complete installed subset. This is a component dependency set, not a claim that every optional Gateway connector was installed. There is no registry-published Aftercheck Gateway package and no need for a wallet key, Trading API key or exchange credential.

For the full local lifecycle, install the existing root and local EVM dependencies and compile the reviewed local contracts using the operator guide. The read-only quickstarts for the CLI, Python, TypeScript and MCP paths remain lighter than this execution qualification.

## Negotiate the additive mode

Use the assigned client and inspect the actual response:

```python
capabilities = client.get_capabilities()
assert capabilities["status"] == "CURRENT"
extension = capabilities["data"].get("extensions", {}).get("nativeGatewayPreparation", {})
assert extension.get("supported") is True
assert extension.get("value") == "NATIVE_GATEWAY_V1"
```

The assignment is created by the operator. Trusted startup configuration contains the reviewed checkout, actor binding and local endpoint. These values never come from a financial tool response or arbitrary agent-supplied path. The default capability result is advisory and does not authorize execution.

`broadcastProvidedByThisTool:false` describes this financial proposal interface:
it imports and assesses preparation, and exposes no broadcaster. The import
response's `broadcastPerformedByImport:false` describes that invocation. These
fields do not deny the separately qualified adapted cached-execution component
described below. Likewise, `nativeGatewayBroadcastPerformedInThisRun:false` in
the primary lifecycle report describes its separate-executor run. Execution
claims must name their actual runtime and source-bound evidence.

## Capture the actual unsigned action

The component runner obtains the already frozen owner mandate through the authenticated agent binding. It validates the local chain/genesis and token decimals, pins all native pool/Quoter reads to one canonical block, then calls the unchanged upstream route and transaction builder. It captures the actual returned method parameters before any financial import.

For an existing registered, activated assignment:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  integrations/gateway/capture-cli.mjs \
  --config "$AFTERCHECK_AGENT_CONFIG" --slippage-bps 300
```

This command returns `{ "envelope": ..., "nativeEvidence": ... }`. The `envelope` is the bounded object accepted by the financial contract. `nativeEvidence` retains the original Gateway method parameters, raw RPC observations, source identity and bounded component logs. It contains no signing material. Do not copy the private binding or session directory into an evidence bundle.

The capture has a generated `captureId`. It is not represented as a public Gateway HTTP quote ID. The actual upstream cache is used and its connector boundary is checked, but that in-memory cache has no TTL or durable evidence guarantee. Deadline, quote freshness, source correspondence and mutation idempotency are checked separately by Control Tower.

## Submit the immutable envelope

The following complete Python example runs the reviewed capture command, saves
and loads its original JSON, then submits the immutable envelope. Run it with
the installed Python client after the operator has activated and registered the
assignment. Replace the literal checkout, Node, binding and output paths with
trusted operator startup configuration; none is selected by a tool response.
The capture/output directory must already exist and be private. Fresh filenames
preserve earlier captures and requests.

```python
import json
import subprocess
from pathlib import Path
from aftercheck_client import Client

root = Path("/absolute/reviewed/aftercheck")
node = "/absolute/path/to/node"
binding = Path("/absolute/private/session/agent-clock/binding.json")
capture_file = Path("/absolute/private/native-gateway-001.json")
request_file = Path("/absolute/private/native-gateway-001-request.json")
client = Client(aftercheck_root=str(root), config_file=str(binding),
                node_executable=node)

capabilities = client.get_capabilities()
if capabilities["status"] != "CURRENT":
    raise RuntimeError("CURRENT_CAPABILITIES_REQUIRED")
extension = capabilities["data"].get("extensions", {}).get("nativeGatewayPreparation", {})
if extension.get("supported") is not True or extension.get("value") != "NATIVE_GATEWAY_V1":
    raise RuntimeError("NATIVE_GATEWAY_NOT_ADVERTISED")

# Fixed argument array, no shell. This only captures unsigned preparation.
completed = subprocess.run([
    node, "--disable-warning=ExperimentalWarning", "--experimental-strip-types",
    str(root / "integrations/gateway/capture-cli.mjs"),
    "--config", str(binding), "--slippage-bps", "50",
], cwd=root, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
   check=True, timeout=120)
if len(completed.stdout) > 1_000_000:
    raise RuntimeError("GATEWAY_CAPTURE_RESPONSE_LIMIT")
with capture_file.open("xb") as output:
    output.write(completed.stdout)  # Keep the original producer response bytes.
capture = json.loads(capture_file.read_text(encoding="utf-8"))

# Current references are read after capture, immediately before the proposal.
status = client.get_operation_status()
if status["status"] != "CURRENT":
    raise RuntimeError("CURRENT_OPERATION_STATUS_REQUIRED")
arguments = {
    "idempotencyKey": "gateway-decision-001-prepare",
    "expectedLaneRevision": status["laneRevision"],
    "expectedJournalHead": status["journalHead"],
    "preparation": "NATIVE_GATEWAY_V1",
    "externalPreparation": capture["envelope"],
}
request = {"schemaVersion": "aftercheck.agent-tool-request.v1",
           "tool": "propose_swap", "arguments": arguments}
with request_file.open("x", encoding="utf-8") as output:
    json.dump(request, output, separators=(",", ":"), allow_nan=False)
    output.write("\n")
proposal = client.call("propose_swap", arguments)
print(json.dumps(proposal, indent=2))
```

The 50 bps request is a fresh preparation under the frozen owner policy; its
financial acceptability still comes from the actual response. Keep each complete
envelope unchanged, including target, calldata and native value. Choose a new
stable idempotency key and fresh filenames for a genuinely new decision. If the
mutation times out or loses its response, retain the saved request/key and
resolve its status before doing anything else; do not generate a new key and
submit automatically. This example proposes only; reservation, handoff,
execution and settlement are separate lifecycle steps below.

The [canonical schema](https://github.com/denchik37/aftercheck/blob/main/src/agent-tools/schemas.json) and [envelope parser](https://github.com/denchik37/aftercheck/blob/main/src/gateway-preparation.ts) specify exact keys, limits, identities and raw-unit fields. The digest is SHA-256 of the existing canonical JSON representation of all envelope fields except `digest`. Hash integrity establishes content correspondence; it does not authenticate the producer or prove capture chronology.

Import validates assignment and intent/policy/environment correspondence, complete bytes, capture freshness and independently observed quote context. The existing financial interpreter decodes the complete action and derives recipient, payer, route, encoded minimum and maximum executable debit. The producer does not submit an authoritative debit limit or verdict.

Recording a preparation is not favorable financial admission. Inspect the returned **current** `feedback.assessment.preflight`, `preflightReasonCodes`, exact `comparison` quantities and `preparedAction`. A favorable quote may accompany a denied preparation.

## A real protection gap and a fresh native correction

The clean primary lifecycle at source `1e229a12a95ab87c0242901be6a6666f2aa85ac7`
used the actual local market with the owner's floor fixed before capture. Its
retained `adoption.json` and original gap/fresh captures establish these values:

| Quantity | TEST-OUT raw units, 18 decimals |
| --- | --- |
| Owner minimum | `396000000000000000000000` |
| Actual Quoter output | `398784096490231969549054` |
| Native encoded minimum at 300 bps | `386820573595525010462582` |
| Actual protection gap | `9179426404474989537418` |
| Native encoded minimum after a fresh 50 bps request | `396790176007780809701308` |
| Independently observed output after exact external execution | `398784096490231969549054` |

These are observations from the complete qualified local lifecycle, not promises
about another pool or later run. The first native minimum is below the owner
floor even though the quote is favorable. The second comes from a new native
Gateway call with a new capture identity. Aftercheck does not edit the first
calldata or lower the owner's floor. The unchanged admitted native bytes were
then executed by the separate executor, independently observed and settled in
the shared lane. Do not derive protection from Gateway's floating-point public
display estimate: the native SDK calculation and decoded command bytes are
authoritative for the action's actual protection.

The unchanged DEXTrade threshold and exception/retry behavior can drive the process:

```bash
python3 examples/hummingbot/gateway_consumer.py \
  --root "$AFTERCHECK_ROOT" --node "$(command -v node)" \
  --config "$AFTERCHECK_AGENT_CONFIG" --prefix native-gateway-strategy
```

The first genuine quote triggers the strategy's original placement decision. A protection-gap denial is consumed through its original exception path. The next eligible tick requests a fresh 50 bps native preparation, imports it under the same frozen policy and requests an atomic advisory reservation. An accepted hold leaves the strategy waiting for separate operator handoff. No fabricated order ID or fill is returned to the upstream strategy.

## Optional native Hummingbot framework

The lightweight command above runs the retained complete strategy class with explicit framework ports. A separately executed deeper qualification directly imported `scripts.amm_trade_example.DEXTrade` from the exact Hummingbot checkout after building its native extensions. Its real `ScriptStrategyBase`, compiled `StrategyPyBase`, `StrategyBase`, `TimeIterator`, `PubSub`, `ConnectorBase`, event registration, Pydantic config and asynchronous utility ran unchanged. The connector subclass delegates only market/preparation and advisory financial calls to the existing adapter.

That native run obtained both actual Gateway preparations, consumed the real protection-gap refusal and reserved the same 400,000 TEST-IN through F3. It retained the upstream wait state with no order ID or claimed execution. This is native strategy and compiled-base participation with an adapted connector. The full interactive Hummingbot application, native exchange connector and native Gateway broadcaster were not started.

To reproduce the optional runtime, use Linux CPython 3.12 and an isolated environment. The committed `examples/hummingbot/native-requirements.txt` pins the 122 distributions actually installed; `native-runtime.json` binds the upstream sources, runtime inheritance and observed binary hashes. Rebuilt native binaries can differ by compiler/environment, so hashes from one build are evidence of that build, not a universal binary distribution.

```bash
git clone https://github.com/hummingbot/hummingbot.git /absolute/path/to/hummingbot
git -C /absolute/path/to/hummingbot checkout --detach \
  1fe83f7e78c380e5a6057d7eeac1e9abeabd8578
python3.12 -m venv --without-pip /absolute/path/to/hummingbot-venv
python3.12 -m pip --python /absolute/path/to/hummingbot-venv/bin/python install \
  --no-deps -r examples/hummingbot/native-requirements.txt
/absolute/path/to/hummingbot-venv/bin/python examples/hummingbot/build_native.py \
  --source /absolute/path/to/hummingbot --workers 2
/absolute/path/to/hummingbot-venv/bin/python examples/hummingbot/gateway_consumer.py \
  --root "$AFTERCHECK_ROOT" --node "$(command -v node)" \
  --config "$AFTERCHECK_AGENT_CONFIG" --prefix native-framework \
  --native-hummingbot-root /absolute/path/to/hummingbot
```

The original build initially failed because this Python installation selected unavailable `clang++`; explicitly selecting installed GCC/G++ resolved it. The first native import with the latest allowed XRPL package failed due to a removed API. Applying the upstream environment's `xrpl-py==4.1.0` and `injective-py==1.12.0` pins resolved that import. Those failures and the successful runtime are retained separately; the original F7 missing-extension result remains historical.

The optional [native-runtime workflow](https://github.com/denchik37/aftercheck/blob/main/.github/workflows/gateway-native-runtime.yml) checks out the exact proposed source revision, rebuilds the pinned upstream framework with two compiler workers and runs the full Gateway financial harness with that native Python environment. It also runs kernel-isolated replay, tamper checks and the unchanged evidence publication reviewer. Its artifact contains only explicitly listed reviewed files. [Run 47637383139](https://github.com/denchik37/aftercheck/actions/runs/47637383139) actually passed this gate at the clean source above; its five-package replay and transaction remain separate from the local and cached-execution experiments. The result qualifies that source and scope, not an arbitrary later revision.

The [observed dependency inventory](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/native-dependencies.json) records all 122 package versions, installed metadata hashes, declared license expressions/classifiers, package/source links and license-file hashes. Regenerate it inside the same isolated environment:

```bash
/absolute/path/to/hummingbot-venv/bin/python examples/hummingbot/native_dependencies.py \
  --output output/hummingbot-native-dependencies.json
```

Four packages in the recorded environment have no machine-readable license declaration in their installed metadata: `commlib-py`, `pandas-ta`, `pytoniq-core-fork` and `TA-Lib`. Their actual installed license files were read in the [separate direct review](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/NATIVE_DEPENDENCY_LICENSES.md): MIT for the first three and BSD-2-Clause for TA-Lib, with original file hashes retained. The metadata inventory remains unchanged; missing machine-readable declarations do not mean absent license files. The repository ships pins, inventory and integration code, not the Python environment, dependency wheels or compiled Hummingbot binaries. This is not a blanket license-compliance claim. Upstream Hummingbot and the retained Gateway source keep their Apache-2.0 attribution.

## Complete the financial lifecycle

Only `assess_and_reserve` establishes actual shared-capital admission. It uses the same canonical lane as Path A agents and the other transports. A capacity read, favorable preflight, cache entry or local strategy state never creates a second budget.

The operator then records durable handoff, the separate executor verifies the exact admitted preparation and submits those bytes on the authorized disposable chain, and the application observes transaction/receipt/block/protocol evidence independently. The commitment remains charged through observation until canonical snapshot settlement includes the matching terminal effect. Receipt success or a financial PASS alone does not release it.

The integrated reproduction entry point is:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/gateway-harness.mjs \
  --output output/my-native-gateway-evidence \
  --condor-root /absolute/path/to/reviewed-condor \
  --condor-python /absolute/path/to/condor-venv/bin/python
```

Use a fresh output directory. The harness composes native Gateway/Hummingbot participation, the already qualified Condor routine, another transport, exact local execution, observation, settlement and evidence. Follow the [Condor guide](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/CONDOR.md) for its pinned source/dependencies. An unavailable optional model credential does not prevent this deterministic financial experiment.

An existing harness output directory is refused before a scenario starts. The [standard interoperability workflow](https://github.com/denchik37/aftercheck/blob/main/.github/workflows/open-agents.yml) retains the original F7 scenario and separately runs this native preparation scenario, cached execution and adversarial executor recovery. It copies only the ten explicitly named execution evidence files, preserves their separate transaction identities and refuses overwrites. Its combined kernel replay uses `--include-gateway-execution` to require all four additional operation/capital packages alongside the five primary packages; a missing package fails the run. The optional compiled-framework workflow retains its own five-package primary scope.

Portable operation packages retain the native envelope and recompute financial findings offline. Full-lane capital packages remain separately operator-controlled. Raw native component observations supplement this evidence; they do not replace the independently observed outcome or capital replay.

## Refusals and recovery

| Response or condition | Correct integration behavior |
| --- | --- |
| `PROTECTION_GAP` | Retain denial evidence; ask the actual producer for a fresh supported action with adequate protection; keep the owner policy unchanged |
| `INSUFFICIENT_CAPITAL` | Wait for authoritative capacity change; do not switch account, split the fixed operation or bypass the lane |
| Unsupported source, bytes, route or token | Preserve the refusal; request a separately qualified integration change |
| Stale quote, deadline or preflight state | Obtain a genuinely new preparation and current assessment only when no commitment/attempt is outstanding |
| Definitive stale revision refusal | Read current references and use a new request identity after confirming the old request did not commit |
| Lost response, request in progress or submission uncertainty | Read status and preserve possible exposure; do not automatically retry with another key or release a hold |
| Missing or conflicting observation | Keep the outcome unresolved and hold charged; never infer PASS from producer success |
| Gateway fresh-quote execution | Treat the new bytes as a new preparation; an earlier assessment cannot authorize them |

## Separate native cached-execution qualification

The primary path executes native Gateway-prepared bytes through the existing separate executor. A second actual experiment goes deeper: it runs the pinned Gateway `executeQuote` function against the **same in-memory native quote and trade objects** retained while canonical tools import, assess and reserve the action and the operator records durable handoff.

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/gateway-cached-qualification.mjs \
  --output output/my-native-cached-execution-evidence
```

This uses the existing local EVM and Gateway component dependencies; it does not require the optional Condor or compiled Hummingbot runtime. Choose a new output directory.

The scoped adaptation is explicit:

1. Retain the entire original `executeQuote.ts`. At load time, change its one hardcoded Permit2 address to the independently qualified local deployment address. Record both source hashes and the exact original/configured address. Do not alter the route, transaction bytes, allowance checks, execution branches or cache lifecycle.
2. Supply a fixed loopback Ethereum/network/account port. Its native allowance checks read the actual token-to-Permit2 and Permit2-to-router approvals. Nonce and gas price come from actual local RPC reads. No extra approval or re-quote runs.
3. Before dispatch, the existing executor rechecks durable handoff, current favorable assessment, reservation, sender and environment. Its bounded `sendExact` port allows one submission and checks the entire admitted target/calldata/native-value identity. Added authorization/access-list actions, changed recipients or call bytes, another account/chain and duplicate submissions are refused.
4. Persist the known transaction hash before Gateway's confirmation logic runs. The original Ethereum confirmation helper bodies consume the actual receipt through a representation adapter. The provider's displayed expected amounts remain estimates, separate from the independent financial outcome.
5. Observe and settle through the existing F1/F3 implementation. The actual native-cached qualification independently established `MATCH`, `PASS`, a 400,000 TEST-IN debit and `398784096490231969549054` TEST-OUT raw output. The other agent's 200,000 TEST-IN hold remained charged, and the final balance/reserve/held/available quantities were 600,000 / 400,000 / 200,000 / 0. Operation and capital replay reproduced the findings.

The precise scope is **adapted upstream native cached execution on the disposable local deployment**. It is not a full Gateway HTTP server, public-network qualification or use of an ordinary funded Gateway wallet. The standalone strategy's `nativeGatewayBroadcast:false` field remains truthful for that separate run; the cached-execution evidence records the deeper run under its own identities. Do not combine the two transaction timelines.

Gateway's `executeSwap` obtains a fresh quote and is still outside this qualification. It cannot inherit an assessment of an earlier action. A cache miss or process restart does not reconstruct a quote or authorize resubmission; the retained handoff/submission state must be resolved through the operator workflow.

A separate adversarial executor scenario runs with one authorized local transaction:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/open-agents/gateway-executor-boundaries.mjs \
  --output output/my-native-executor-boundaries
```

It refuses changed target, calldata, native value, sender and chain, additional authorization/access-list/action properties, excessive gas, an unsafe nonce and unsupported transaction type before broadcast. A second send is also refused. A deliberate component failure immediately after the single real submission tests the durable known-hash marker: restart returns the existing reference without resubmitting, the hold stays charged, and independent observation plus canonical snapshot reconciliation resolve the action. This injected failure is a test of the external component boundary, not a claim that upstream Gateway produced that exception. Its transaction and capital timeline remain separate from the successful native cached-execution scenario.

## Source references

The source-bound [Gateway revision](https://github.com/hummingbot/gateway/tree/72d3938bd5aee723c9ce607813f572b6444d34d9) contains the reviewed [native constructor](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/universal-router.ts), [quote route](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/quoteSwap.ts), [cached execution](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/executeQuote.ts) and [fresh-quote execution](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/executeSwap.ts). Current official [Gateway connector documentation](https://hummingbot.org/gateway/connectors/) describes the unified `/trading/router/quote-swap`, `/trading/router/execute-quote` and `/trading/router/execute-swap` surface; old `/connectors/{dex}/...` paths are historical. The component integration does not claim that those HTTP endpoints exported its envelope.
