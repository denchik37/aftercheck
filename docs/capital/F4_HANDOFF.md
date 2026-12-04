# F4 integration handoff

F3 provides the persistent local coordinator, structured views, actual events,
reference clients and historical evidence needed by a later Control Tower.
F4 remains an unimplemented operator application. Its financial values and
decisions must come from these interfaces. Qualification and exact execution
identities are recorded in [the acceptance record](ACCEPTANCE_2026-12-04.md).

## Runtime and trust boundary

The supported arrangement is one authoritative local SQLite store, one configured
environment/account/input-token lane, an operator principal and cooperating agent
principals. A Node process owns the application adapter. Keep database paths and
credentials outside the browser/public build. The current credential check is
application authority inside a trusted filesystem/process deployment; it does
not authenticate wallet ownership or isolate processes sharing an OS user.

`initializeCapitalStore(directory, config, actors)` creates the store and returns
the credentials once. `new CapitalStore(directory, options)` opens it. An
authenticated caller uses `read`, `execute`, `events`, `exportEvidence` and
`close`. The pure engine and replay have no persistence authority. Refer to the
actual [contracts](../../src/capital-contracts.ts), [store](../../src/capital-store.ts),
[engine](../../src/capital-engine.ts) and [security boundary](SECURITY.md).

One common lane includes coordination domain, exact F1 environment, chain,
account and input asset. A policy or agent name cannot create another balance
within that store. F3 does not prove that no unrelated coordinator or wallet
application exists.

## Views and events

```js
import {CapitalStore} from '../../src/capital-store.ts';
import {getCapitalView} from '../../src/capital-engine.ts';

const store = new CapitalStore(privateStoreDirectory);
try {
  const view = await getCapitalView(store.read(operatorToken), evaluatedAt);
  const events = store.events(operatorToken, {afterSequence, limit: 50});
  // Return an explicitly selected display projection, never credentials/paths.
} finally {
  store.close();
}
```

The example variables are adapter inputs, not an already deployed service.
`evaluatedAt` is the current integer Unix time for a current view, or an explicitly
labeled historical evaluation time. `getCapitalView` returns the lane revision,
mandate, snapshot source/block/freshness, exact capacity, commitments, operation
heads and attention items. Missing snapshot capacity is `null`, not zero.
Stale balances may remain useful historical accounting, but must be displayed
together with their freshness and attention. Never show a stale capacity as a
fresh permission to admit or hand off.

`events` reads actual committed events in ascending sequence. It authenticates
before lookup, supports `afterSequence >= 0` and `1 <= limit <= 100`, and returns
detached data. It does not reevaluate an operation or renew a hold. Persist the
last displayed sequence and reject a late response that would replace a newer
lane revision. The event's `commitObservedAt` is a local clock sample before
serialization, not an externally authenticated durable-commit timestamp.

Keep raw quantities as decimal strings through the UI boundary. Format using
exact token decimals and preserve a raw-unit drilldown. Do not convert amounts
to JavaScript `Number` or derive a second budget in the browser. The demo uses
plain 18-decimal local test tokens; its labels establish no dollar value,
customer liability or actual payroll obligation.

## Mutation contract

Every command includes `idempotencyKey` and `expectedLaneRevision`. Calls use
`await store.execute(token, command)`. The schema is a strict union:

| Kind | Additional payload | Integration purpose |
|---|---|---|
| `ACTIVATE_POLICY` | `policy` | Activate an immutable operator-owned shared mandate. All new policy activation/revision is blocked while outstanding holds remain. |
| `REGISTER_OPERATION` | `journal` | Operator registers the initial frozen F1 intent/policy before agent quotation or preparation. |
| `UPDATE_OPERATION` | `journal` | Owning agent or operator appends preparation under the approved immutable intent/policy and journal prefix. |
| `ASSESS_AND_HOLD` | `operationId`, `expectedJournalHead` | Recompute F1 action/preflight and atomically admit its complete maximum debit. |
| `HANDOFF` | `reservationId`, `expectedJournalHead`, `attemptId` | Record the capital transition and F1 external-handoff event in the same commit. |
| `MARK_UNCERTAIN` | `reservationId`, `reasonCode` | Preserve exposure after an uncertain submission response. |
| `OBSERVE_OPERATION` | `journal`, `reservationId` | Operator records the qualified F1 observation; a successful receipt does not close the hold. |
| `RECONCILE_SNAPSHOT` | `snapshot`, `settlementReservationIds` | Atomically adopt the qualified balance and close only the explicitly included eligible commitments. |
| `CANCEL_UNUSED`, `EXPIRE_UNUSED` | `reservationId` | Release only a cooperative hold proven unused before handoff; expiry also requires the actual deadline. |
| `PAUSE`, `RESUME` | None | Operator controls admission/handoff without deleting outstanding exposure. Resume cannot clear a frozen dispute. |
| `INVALIDATE` | `reservationId` or `null`, `reasonCode` | Freeze the affected lane and preserve or restore disputed exposure. |

Snapshot acquisition happens before the transaction. The engine revalidates the
raw observation, current lineage, freshness and expected revision under the
write lock. The SDK's `createSharedPolicy` and `createCapitalSnapshot` construct
canonical immutable identities; callers must retain the exact F1 environment
and raw observation context.

### Responses and uncertain commits

Results distinguish `ACCEPTED`, `DENIED` and `UNAVAILABLE`, with `reasonCode`,
lane revision, operation/reservation identity, capacity before/after, exact
references and current reservation state. `executionAuthorized` is always
`false`. A committed hold permits cooperative accounting; a separately
authorized external system retains signing, approvals and submission.

On a stale lane revision, read current state and submit the changed request
with a new idempotency key. A repeated unchanged request uses the same key and
payload. The response has top-level `UNAVAILABLE` and
`IDEMPOTENT_RESULT_HISTORICAL_ONLY`, the original `historicalResult`, and the
current revision/state. Never render its historical acceptance as newly granted
handoff authority. Reusing the key with a changed payload throws
`CAPITAL_IDEMPOTENCY_CONFLICT`.

If the connection is lost around a commit, do not assume failure and create a
second hold. Recover with the identical key/payload and read the authoritative
state. The external executor may be contacted only after the combined handoff
and journal commit has been acknowledged and its exact bytes read. A timeout,
quote expiry or browser reload after handoff never releases the hold or
authorizes automatic retransmission.

## Run real clients

`scripts/capital-agent.mjs` exports `runCapitalAgent(request)` and is independently
runnable as:

```sh
node --experimental-strip-types scripts/capital-agent.mjs --request PRIVATE_REQUEST_FILE
```

The private request supplies actor/operation identity, local credential and
store paths, qualified local harness configuration, an explicit trigger and an
optional output path. `barrier: true` requires the orchestrator's real IPC
preparation barrier. It is not a standalone shell option. Requests and
credentials are never portable evidence.

Clock evaluates a due schedule; Echo evaluates an explicitly labeled demo
leader event; Tide computes an exact excess over a target allocation. Each
consumes an owner-approved frozen intent, acquires a genuine local Quoter
response, prepares through F1, posts its current journal and requests its actual
hold. The completed admission-result path retains trigger provenance, F1
preflight, independent expected values, process ID, decision and next action.
A refusal at that stage returns `WAIT_UNCHANGED_OWNER_POLICY` with
`ownerMinimumChanged: false`.

Earlier `WAITING` returns have a smaller shape. An ineligible trigger returns
`actorId`, `status`, `trigger` and `executionAuthorized`; a refused journal
update also returns `update`. Neither variant supplies the later `decision`,
`nextAction`, `ownerMinimumChanged`, process ID or preflight fields. The optional
`outputFile` is written only on the completed admission-result path; the CLI
still prints its returned result on stdout. F4 must discriminate these variants
and must not reuse a prior file or fabricate absent assessment fields.

`runCapitalDemonstration(outputDirectory)` in `scripts/capital-demo.mjs` actually
launches those clients. It also drives a separately authorized disposable local
executor for acceptance. F4's future **Run agents** action should invoke client
evaluation only; the acceptance orchestrator's external execution step is a
different authority boundary.

## Demonstrated sequence and sample outputs

1. Establish the exact local treasury/environment and initial qualified snapshot.
2. Activate the immutable 400,000-unit reserve on a 1,000,000-unit input balance.
3. Register operator-approved initial Clock, Echo and Tide journals.
4. Run independent clients: Clock holds 400,000; Echo's 350,000 is refused;
   Tide holds 200,000. Echo waits without changing the owner policy.
5. Commit Clock's handoff, reopen the store and read the durable journal before
   the separate executor submits that exact prepared action.
6. Observe matching successful execution. Keep Clock's hold counted.
7. Acquire a qualified canonical snapshot and close Clock atomically with
   adopting balance 600,000. Tide still holds 200,000 and the reserve is 400,000;
   available capacity is zero. Do not subtract Clock's debit a second time.
8. Export both the coordinator package and separate F1 outcome dossier. Replay
   both in separate network-guarded, filesystem-read-only processes.

The acceptance archive contains machine-readable `operator-stages.json`, each
client's actual result, `summary.json`, retained raw execution evidence,
`capital-package.json`, the separate outcome dossier and independent replay
outputs. Their exact identities are listed in the acceptance record. The
separate 100-unit race begins both clients at an IPC barrier and allows either
winner; a later ordered settlement continuation is labeled separately if needed.

## Remaining F4 work

The mandate/obligation editor, graphical activity/drilldown screens, authenticated
application transport, UI race handling, full desktop/mobile Control Tower
acceptance, hosting and deployment are separate work. Existing retrospective and
F1 browser regressions establish preservation of those products only. CT-02/03/
04/06/07/08/09 have F3 component evidence; CT-10, full CT-11 and G6 are not complete.

No public-chain observation adapter, qualified reverted-attempt zero-debit
resolution, automatic reorg reconstruction/unfreeze, multi-host coordination,
third-party strategy service or native Windows execution is established by this
handoff. F2 monitoring remains separate; shared F1 identities and decoder
semantics are unchanged.
