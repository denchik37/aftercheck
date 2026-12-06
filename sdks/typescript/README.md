# Control Tower local TypeScript client

This package calls the existing seven scoped JSON CLI tools. It has no financial
engine, ledger, signer or network service. Install from a reviewed checkout:

```sh
npm install /absolute/aftercheck/sdks/typescript
```

Use Node 24 on Linux. Native Windows process isolation is not supported by this
release; use the qualified Linux environment. The package requires the reviewed
Aftercheck checkout at runtime. It imports the canonical request/response
validators from that checkout and executes its fixed CLI, so changing the
checkout is a software upgrade requiring review.

```ts
import {Client, ClientError, rawUnits} from '@aftercheck/local-client';

const client = new Client({
  aftercheckRoot: '/absolute/reviewed/aftercheck',
  configFile: '/absolute/private/session/agent-clock/binding.json',
});
const capabilities = await client.get_capabilities();
const mandate = await client.get_mandate();
const capacity = await client.get_capacity();
const status = await client.get_operation_status();
if (status.status === 'CURRENT') {
  const proposal = await client.propose_swap({
    idempotencyKey: 'strategy-decision-001-prepare',
    expectedLaneRevision: status.laneRevision,
    expectedJournalHead: status.journalHead,
    preparation: 'DEFAULT',
  });
  // Recording a proposal is not capital admission. Inspect current feedback.
  if (proposal.status === 'CURRENT' &&
      proposal.data.feedback?.assessment.preflight.decision === 'ALLOW_ADVISORY') {
    const current = await client.get_operation_status();
    if (current.status === 'CURRENT') {
      const admission = await client.assess_and_reserve({
        idempotencyKey: 'strategy-decision-001-reserve',
        expectedLaneRevision: current.laneRevision,
        expectedJournalHead: current.journalHead,
      });
      // Check admission.status and admission.data.result. An accepted advisory
      // hold means wait for separate operator handoff. It never authorizes spend.
    }
  }
}
```

For native Gateway import, the same `client.propose_swap()` method accepts
`preparation: 'NATIVE_GATEWAY_V1'` and `externalPreparation: envelope`, where
`envelope` is the complete captured `GatewayPreparation` object. The exported
`ProposalArguments` type separates this variant from `DEFAULT` and `OWNER_FLOOR`.
First negotiate the advertised extension and read current lane and journal
references, as shown in the [native Gateway guide](../../docs/open-agents/GATEWAY.md).
The thin package contains no Gateway runtime or operator assignment. The optional
`installed-clients.mjs --native-gateway` qualification installs an actual local
tarball into a separate project, forwards real captures, and checks an exact
historical duplicate through the installed Python client without a new hold or swap.

Constructor paths and timeouts are trusted operator configuration; never put
them in model tool arguments. Tool arguments cannot select another actor, lane,
policy, amount, endpoint or command. `rawUnits('1000000000000000000')` returns
exact bigint; numbers, exponent notation, leading zeros and overflow are rejected.

`ClientError` has a sanitized code, `mutationMayHaveCommitted`,
`automaticRetryAllowed:false` and recovery actions. Timeout, invalid response,
termination or lost output after dispatch preserves mutation uncertainty.
Subprocesses use argument arrays, a minimal environment, bounded streams and a
bounded timeout with process-group cleanup. No mutation is retried automatically.
Keep the original request/key, read current operation status and ask the
operator to resolve an uncertain receipt. A completed duplicate is
`HISTORICAL_ONLY`, not renewed admission.

Financial denials are ordinary canonical responses. Neither `CURRENT`, successful
transport nor a successful receipt means policy PASS. Full evidence is verified
by the existing offline replay command, not by this client's structural parser.
See [the integration guide](../../docs/open-agents/README.md) for all statuses,
actual qualification and operator setup. npm registry publication is not part of
this release.
