# Local tool contract v1

The public process entry point is `bin/control-tower-agent.mjs --config OWNER_PROVIDED_PRIVATE_PATH`. Startup configuration is trusted operator input; tool arguments never contain paths, credentials, actor identities, URLs or RPC endpoints. Use Node 24 and the documented pinned local dependencies.

One request, maximum 8,192 UTF-8 bytes, arrives on stdin. One response, maximum 8 MB, leaves stdout. Duplicate JSON keys, unknown fields/tools, unsafe keys, invalid UTF-8 and malformed revisions/heads are rejected. Tool errors are sanitized codes. Process timeout, termination or loss of a response is ambiguous for a mutation. No automatic retry is authorized.

Request envelope:

```json
{"schemaVersion":"aftercheck.agent-tool-request.v1","tool":"get_capacity","arguments":{}}
```

| Tool | Exact arguments | Existing authority used |
| --- | --- | --- |
| `get_capabilities` | `{}` | Assigned local scope and versions |
| `get_mandate` | `{}` | Active F3 policy projection and registered F1 policy/intent |
| `get_capacity` | `{}` | `getCapitalView`, current time, shared lane |
| `propose_swap` | `idempotencyKey`, `expectedLaneRevision`, `expectedJournalHead`, `preparation` | Actual local Quoter, existing preparation/F1 evaluation, F3 `UPDATE_OPERATION` |
| `assess_and_reserve` | `idempotencyKey`, `expectedLaneRevision`, `expectedJournalHead` | Atomic F3 `ASSESS_AND_HOLD` |
| `get_operation_status` | `{}` | Current F1 feedback and own F3 commitments |
| `get_evidence` | `{}` | Existing portable F1 package, own active record only |

`preparation` is `DEFAULT` or `OWNER_FLOOR`. Both preserve the frozen input amount and policy. DEFAULT uses operator-selected local acquisition behavior; the controlled protection-gap demo is explicitly configured by the operator. OWNER_FLOOR prepares a new quote/action using the existing owner minimum. No arbitrary calldata is accepted.

`idempotencyKey` is 1–64 ASCII alphanumeric/underscore/hyphen characters, starting alphanumeric. The revision is a nonnegative safe integer below `Number.MAX_SAFE_INTEGER`. The journal head is its exact lowercase `0x` hash. Obtain both from a current response; do not guess.

Response envelope: `schemaVersion:aftercheck.agent-tool-response.v1`, `interfaceVersion:1`, `tool`, `status`, authenticated actor/operation/lane/environment, actual `laneRevision`, `journalHead`, `evaluatedAt`, `executionAuthorized:false`, `data`. Initial validation/authentication failures omit unestablished identities.

Statuses are deliberately separate:

- `CURRENT`: data from this invocation, **not a favorable financial verdict**. Inspect nested F3 decision, current F1 assessment and freshness.
- `HISTORICAL_ONLY`: duplicate completed request; `data.historicalResponse` is the original response and `data.current` provides current own-operation information. Never promote the old result to a new commitment.
- `UNAVAILABLE`: no usable admission response, including explicit stale references or uncertain commit. Read the actual reason.
- `REJECTED`: invalid schema, authorization, conflict or prohibited action.

For proposal/reservation tools, `data.result` is the unmodified existing F3 result with actual `ACCEPTED`, `DENIED` or `UNAVAILABLE`, reason, committed revision, before/after capacity, references and reservation identity/state. A proposal's accepted UPDATE only records a preparation. It never grants a reservation. F1 uses `ALLOW_ADVISORY`, `DENY`, `UNKNOWN`, `UNSUPPORTED` and `AWAITING_REQUIRED_INPUT` according to its established contract; retain the exact values, do not rename them.

`data.feedback.assessment.preflight` is assessed at current application time. `reports.preflight` and retrieved packages retain captured time. All financial quantities are exact raw-unit strings; 18-decimal local test amounts are not USDC. The underlying result carries support, coverage, binding, execution and finality separately.

The adapter authenticates an AGENT token and compares the actual principal with the private binding. It never loads an operator credential. It returns only the assigned operation and shared capacity projection. The projected shared policy omits other permitted actors and is labeled `ASSIGNED_ACTOR_ONLY`; its preserved `id` references the full owner policy, not a newly hashed policy.

Durable private request receipts claim each mutation key before acquisition. Same key/different request conflicts. An unresolved STARTED receipt remains unavailable across process restarts. These receipts are transport bookkeeping; the existing SQLite coordinator remains the sole capital ledger. Maximum 512 receipts per binding; the operator starts a fresh qualified session when exhausted, never deletes unresolved receipts to force retries.

No signing, approvals, wallet access, handoff, execution, observation, reconciliation, cancellation or arbitrary CapitalStore command is exposed. Operator/executor workflows remain separate.
