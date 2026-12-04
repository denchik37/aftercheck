# Control Tower architecture and transport

## Domain ownership

| Component | Owns | F4 uses |
| --- | --- | --- |
| F1 | Frozen policy/intent, quote, exact preparation, profile/decoder, advisory preflight, execution binding, scoped outcome | Operation journals, `operationFeedback`, source acquisition and full package replay |
| F3 | Authoritative lane, atomic maximum-debit holds, handoff, uncertainty, snapshot adoption and settlement | `CapitalStore`, `getCapitalView`, committed events and coordinator replay |
| F2 | Release baseline, observation comparison, diagnostics and historical replay | `compatibilityView` plus the complete conformance report |
| F4 | Operator authoring/provenance, fixed local API, interaction and display | No independent admission formula, decoder, balance ledger or policy verdict |
| Separate local executor | Disposable setup and explicitly invoked submission | Reads durable handoff; application cannot invoke its CLI through the API |

`src/control-tower/runtime.mjs` adapts the existing store and launches the
existing Clock/Echo/Tide clients as independent Node processes. Their genuine
local Quoter preparation was extracted into a read-only module shared with the
prior demonstration. The previous full demo orchestrator still exists but is
not wired to **Run agents**. Signing imports remain in the isolated setup and
executor modules.

`app.mjs` combines domain projections and durable authoring. `server.mjs`
provides a small Node HTTP boundary. The three `web/control-tower.*` files are
dependency-free browser assets with a separate 120,000-byte budget. The prior
generated verifier graphs retain their 320,000-byte gate and unchanged build.

## Authoring and activation

`TowerAuthoringStore` is a private SQLite authoring record, not another financial
ledger. It stores exact obligation records, drafts, reviewed policy bindings,
activation attempts, application activity and idempotent command receipts.
Amounts are parsed through the existing exact decimal/raw conversion and
bounded uint256 arithmetic. Asset identity includes environment, chain,
contract and qualified decimals. Unsupported denominations/precision are
rejected before review.

A review binds the immutable draft, derived reserve, intended F3 policy revision
and lane revision. Activation first records a durable association, then asks F3
to activate that exact reviewed policy. The UI identifies ACTIVE/SUPERSEDED from
F3's actual policy list and active ID. A crash after the financial commit but
before authoring acknowledgement is therefore recoverable without a second
activation. The overview reads obligations from that activated review; editing
an unactivated draft does not change the displayed active reserve basis.

The shared mandate, reference strategy parameters and individual owner operation
policies are distinct. Setup freezes the fixed input sizes and absolute output
minimums before quotation. Registration is an operator command. Each client is
limited by F3 actor permissions and debit caps; a browser control is not that
authorization boundary. All new mandate activation/revision is blocked while
outstanding holds remain.

## Commands and state

Every command carries `idempotencyKey` and `expectedLaneRevision`. Authoring
commands additionally carry the expected authoring revision. The API accepts
only exact fields for these commands:

| Commands | Effect |
| --- | --- |
| `SAVE_DRAFT`, `REVIEW_DRAFT`, `ACTIVATE_MANDATE` | Persist inputs/review and request exact F3 activation |
| `REGISTER_OPERATIONS` | Register permitted frozen owner policies before quotation |
| `RUN_AGENT`, `RUN_AGENTS`, `REPREPARE_AGENT` | Run actual reference client evaluation, acquisition and F1/F3 assessment |
| `HANDOFF` | Commit the exact F1 journal handoff and F3 reservation transition |
| `OBSERVE` | Read the separate executor's existing reference and collect local evidence |
| `REFRESH_SNAPSHOT`, `RECONCILE` | Collect actual canonical source observations and request atomic F3 transitions |
| `PAUSE`, `RESUME`, `CANCEL_UNUSED` | Apply existing F3 semantics; no force-release or force-unfreeze |

No command accepts a shell, endpoint, credential, filesystem path, owner-policy
replacement, actor role, caller clock or caller-supplied verdict. The session
path is a startup-only CLI argument. Ordinary GET state refresh performs no
quote, submission or coordinator mutation.

One command runs per application instance. Its durable STARTED record precedes
effects; completion stores the response. A repeated identical request returns
`IDEMPOTENT_RESULT_HISTORICAL_ONLY`, or `REQUEST_UNCERTAIN_RECONCILE_STATE` when
completion is unknown. It never silently repeats execution. F3 separately
serializes mutations across processes and verifies expected lane/journal heads.

State reads pair the F3 view with committed events whose final state digest
matches the read state. A concurrent change triggers a bounded reread or an
unavailable response. Real application activity records fill acquisition/client
gaps; GET polling does not manufacture events. Client output is persisted for
early WAITING responses as well as populated decisions, so missing fields never
inherit an older preflight/acceptance.

The browser rejects changed session/environment/account/asset identity and lower
lane, authoring, overall or operation revisions. Its refreshes are coalesced;
dirty draft edits retain their original authoring revision until explicitly
reloaded. A failed transport reply can retry only the same frozen request/key.
Current reservation state takes precedence over a historical client status.

## Execution and settlement

The application confirms the durable `HANDOFF_STARTED` state before the operator
uses the separate executor. Its submitted reference binds the original handoff
event, attempt, exact preparation, session and environment. Later observations
append against the current journal head, while that immutable reference remains
stable. A conflicting transaction/reference cannot replace the original attempt.

A matching pending observation retains the full commitment. A successful
supported transaction advances to `SETTLED_AWAITING_SNAPSHOT`; it still retains
the full commitment. Only a qualified canonical snapshot containing that
terminal block closes the eligible hold atomically with adopting the new
balance. F4 uses the resulting F3 capacity without subtracting the debit again.
Unknown, conflicted, reverted, replaced or invalidated exposure has no UI bypass.

## Compatibility time and evidence

Each new operation journal head yields a deterministic F2 comparison context
covering its actual captured preflight, registrations and evidence acquisition.
The original F1 preflight time and financial reports remain unchanged. Reading
the screen does not advance that captured comparison time. A separate current
freshness label compares its oldest source acquisition with actual current time.
F2 always retains `executionAuthority: NONE` and
`currentOperationAdmission: NEVER_FROM_MONITOR`.

Exports preserve three independent formats. F1 exports the current operation
record and recomputed reports. F3 exports the committed lifecycle and all source
records necessary for historical coordinator recomputation. F2 exports its
release baseline, observation and comparison. Retained examples have explicit
historical/synthetic labels and never enter today's live prospective timeline.

Replay runs in a fixed separate process with network entry points guarded,
bounded strict JSON, read-only filesystem permissions in the server and no live
store import. It recomputes complete outputs. Its result explicitly denies new
reservations, current capacity and execution authority.
