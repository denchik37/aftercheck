> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/MCP.md). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.

# Local MCP financial tools

Control Tower's optional MCP server exposes the established seven-tool financial
contract through local standard input/output. It calls the same
`invokeAgentTool` implementation as `bin/control-tower-agent.mjs`. It contains no
policy evaluator, capital balance, reservation store, signer or executor of its
own. The existing JSON CLI remains usable without the MCP installation.

## Install and connect

Use the reviewed checkout with Node 24 and its existing local financial runtime.
Install the optional, separately locked SDK dependencies from the repository root:

```sh
npm ci --ignore-scripts --prefix integrations/mcp
```

The operator first establishes the treasury, owner mandate and registered
operation using the existing Control Tower workflow, then issues an agent binding:

```sh
npm run tower:bind-agent -- --session /absolute/private/session --agent clock
```

The command returns the private configuration path. Configure a compatible local
host with an **absolute trusted Node executable**, the following argument array,
and the operator-provided binding path. These are host startup settings, never
model-generated tool arguments:

```json
{
  "command": "/absolute/path/to/node",
  "args": [
    "--disable-warning=ExperimentalWarning",
    "--experimental-strip-types",
    "/absolute/path/to/aftercheck/integrations/mcp/server.mjs",
    "--config",
    "/absolute/private/session/agent-clock/binding.json"
  ]
}
```

Use a minimal environment. Do not pass wallet keys, exchange credentials or
operator credentials to the host. The server validates the assigned AGENT
credential and operation before accepting a session. Each server process has one
binding; changing client identity metadata cannot select another assignment.

## Contract and protocol versions

The financial request remains `aftercheck.agent-tool-request.v1`, response
`aftercheck.agent-tool-response.v1`, interface version `1`. The common discovery
schemas are in [`schemas.json`](https://github.com/denchik37/aftercheck/blob/main/src/agent-tools/schemas.json). Every mutation
uses the existing idempotency key, expected lane revision and expected journal
head. Proposals preserve the `DEFAULT` and `OWNER_FLOOR` argument shapes.

The additive `NATIVE_GATEWAY_V1` proposal mode also requires one bounded
`externalPreparation` envelope. Negotiate it through
`get_capabilities.data.extensions.nativeGatewayPreparation` and follow the
[Gateway guide](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/GATEWAY.md). The envelope carries the actual unsigned target,
calldata and value plus retained context; the common financial runtime checks
them against the trusted assignment, exact environment and supported action.
An actor, account, lane, endpoint, credential or profile cannot be independently
selected through top-level financial arguments. The ordinary four-argument
proposal contract and the seven tool names remain available unchanged.

| Tool | Effect |
| --- | --- |
| `get_capabilities` | Read assigned scope and supported interface |
| `get_mandate` | Read the frozen owner policy and actor-scoped mandate |
| `get_capacity` | Read the common capital lane; does not reserve |
| `propose_swap` | Record a supported preparation of the assigned operation |
| `assess_and_reserve` | Request atomic advisory admission through F3 |
| `get_operation_status` | Read current own findings and commitment lifecycle |
| `get_evidence` | Retrieve the operation's existing portable evidence |

The protocol adapter is pinned to official TypeScript SDK **2.4.0**, source
[`951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5`](https://github.com/modelcontextprotocol/typescript-sdk/tree/951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5).
It uses the SDK's `serveStdio` entry point to support both:

- **2026-07-28:** current-era discovery and request metadata.
- **2025-11-25:** legacy `initialize`/`initialized` negotiation for existing hosts.

The official independent client has executed both modes in the controlled
qualification. This is protocol integration; a scripted official client is not
a model-driven host invocation. Condor's separately recorded qualification has
its own runtime scope.

The canonical financial response is unchanged in `structuredContent`, with the
same object serialized as canonical JSON in the text content. The underlying
`get_capabilities.data.transport = LOCAL_JSON_CLI` value is preserved for v1
compatibility: it identifies the established service contract. Actual MCP
transport provenance is recorded separately in the qualification transcript.

## Interpret results and recover safely

`CURRENT` means this call produced a current response. It does not mean an
operation is financially acceptable. Inspect the existing nested F1 preflight
and F3 capital decision. A capital refusal or protection-gap denial is a normal
successful MCP tool result with `isError:false`. Malformed or unauthorized
requests return the canonical `REJECTED` response with `isError:true`.

An accepted reservation and `ALLOW_ADVISORY` provide advisory cooperation. They
do not grant signing permission, restrict the wallet or prove execution. The
operator-owned handoff, external executor, observation and settlement remain
separate. No execution tools are advertised.

After timeout, cancellation, connection loss or process death:

1. Retain the exact original request and idempotency key.
2. Read `get_operation_status` and `get_capacity` through a healthy session.
3. If an operator deliberately queries the same completed request, the existing
   service returns `HISTORICAL_ONLY`; this cannot authorize another action.
4. A started request without a completion receipt remains
   `AGENT_COMMIT_UNCERTAIN`, requires operator resolution, and cannot be
   automatically retried or treated as a released commitment.

Cancellation suppresses a protocol response; it does not roll back an already
started financial action. The qualification exercises cancellation after a
durable request starts and verifies that the actual completed preparation is
recovered after restart. A separate hard-kill experiment preserves an ambiguous
started receipt and refuses reacquisition.

## Input and process limits

The optional adapter adds a strict UTF-8/JSON framing gate before the official
SDK. It rejects duplicate keys, unsafe object keys, fractional or unsafe numeric
metadata, malformed JSON, oversized frames, and incomplete final frames. The
SDK's generic stdio parser alone accepts duplicate JSON keys, so it is not used
as the financial trust boundary.

Each wire frame is at most 16,384 bytes. The canonical financial request remains
limited to 8,192 bytes. The financial response remains at most 8 MB; the MCP wire
limit is 24.1 MB because the structured response and its JSON-escaped text
copy share one wire message. A host must accept that bounded envelope size; the
independent official client is configured explicitly for it.
At most four financial calls are active in a server instance. A request lasting
90 seconds terminates the process with a sanitized uncertainty diagnostic.
There is no automatic retry loop. Standard output contains MCP messages only;
diagnostic text and protocol errors contain fixed safe codes.

This is a cooperative local-process trust model. It is not adversarial tenant
isolation between processes running under the same OS account. Remote HTTP,
multi-tenant authentication, hosted coordination and spending-enabled operation
are outside this profile.

## Reproduce the qualification

Prepare the existing disposable local EVM according to the root onboarding
guide, then run:

```sh
npm test --prefix integrations/mcp
npm run test:evm --prefix integrations/mcp
```

The unit gate validates schema alignment, strict framing and sanitized protocol
errors. The EVM gate launches independent official MCP clients and server
processes, discovers tools, compares canonical reads, obtains a real quote,
observes a protection-gap denial, prepares against the unchanged owner floor,
obtains a 400,000 TEST-IN advisory hold, and records the 350,000 TEST-IN
participant's actual insufficient-capital refusal. It also exercises identity
injection, changed idempotency payloads, cancellation, hard process loss, restart,
malformed frames and shutdown. Test quantities are exact 18-decimal raw integers.

Private credentials and session stores stay in an OS temporary directory.
Only sanitized transcripts and qualification summaries are written under
`output/mcp-qualification-*`; review them before publication. A real MCP result
is retained separately from any claim about external strategy or model behavior.

For cross-transport qualification, `scripts/open-agents/mcp-request.mjs` accepts
one existing JSON request on stdin and returns its unchanged response after a
real MCP exchange. `integrations/mcp/client.mjs` provides the official-client
session helper. These are qualification utilities, not additional financial
services.

## Upstream review and licensing

Source review covered the SDK's `serveStdio`, stdio framing, low-level `Server`,
client negotiation, cancellation and result projection. Relevant official sources:

- [Current specification](https://modelcontextprotocol.io/specification/2026-07-28)
- [Protocol-version behavior at the pinned SDK revision](https://github.com/modelcontextprotocol/typescript-sdk/blob/951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5/docs/protocol-versions.md)
- [Stdio serving implementation](https://github.com/modelcontextprotocol/typescript-sdk/blob/951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5/packages/server/src/server/serveStdio.ts)
- [SDK license](https://github.com/modelcontextprotocol/typescript-sdk/blob/951fe5603a7ec0b2dcb6a0b95d92cd86f93ad9e5/LICENSE)

The SDK package metadata is Apache-2.0. Its distributed license preserves the
ongoing Apache-2.0 transition and remaining MIT contributions; documentation
excluding specifications is CC-BY-4.0. Packages are installed unchanged with
their distributed license notices. No SDK source is vendored or relicensed here.
The lockfile pins every transitive package and integrity digest; the dependency
manifest records package-reported licenses without replacing those notices.

## Development findings retained

The first local protocol qualification retained two failures. One test expected
`INSUFFICIENT_CAPACITY`; the existing authoritative reason is
`INSUFFICIENT_CAPITAL`. The other exposed use of the old client call signature:
SDK v2 takes call options as its second argument, so a signal passed as a third
argument did not cancel the request. The client helper now passes options in the
reviewed v2 position. The subsequent complete qualification passed, including
actual cancellation and current-state recovery. Neither correction changed F1,
F3, owner policy or the financial result. Earlier failed summaries/transcripts
remain retained separately from successful evidence.
