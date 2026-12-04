# Operation lineage and extension interfaces

**Additive interface, 3 December 2026.** The original operation, outcome record,
Outcome Package v1 and historical inspector formats retain their existing meaning.
`src/outcome-lineage.ts` adds a separately versioned local operation journal. It
does not add an executor, a reservation service or an authenticated timeline.

## Why an additional journal exists

An Outcome Record holds one current quote, prepared action, evaluation context,
registration list and observation. It is suitable for independently replaying
that snapshot. Replacing the record during quote refresh previously discarded the
superseded action and could erase an unresolved execution association. A current
record alone also cannot represent an external handoff with an unknown submission
result.

The new journal keeps immutable full record snapshots and hash-linked local
events. Each snapshot's assessments and semantic references are recomputed by the
existing evaluator. The browser refuses quote refresh or quote-only replacement
after a transaction is registered; it keeps the original association and evidence
available. Use the local journal for revision history and a durable handoff record.
The browser remains a viewer and editor; it does not persist a shared execution
ledger.

## Stable interfaces

| Concern | Implemented port | Meaning |
|---|---|---|
| Operation and policy | `operationReferences` | Logical operation ID, intent revision, separate policy ID/revision/digest and immutable intent digest |
| Environment | `parseOutcomeEnvironment`, `environmentIdentity` | Explicit public testnet, local instance or fork identity; chain and genesis; required instance ID for local/fork; separate fork origin |
| Account and asset | `accountReference`, `assetReference` | Domain-separated identities including the entire environment; an ERC-20 asset and an account never share a digest domain |
| Profile | `operationReferences().profile` | Router version, profile ID, interpreter/evaluator versions and digest of the selected trusted deployment entry |
| Prepared action | `operationReferences().preparedRef` | Exact legacy prepared digest and transaction fields bound to environment, intent, policy, quote and profile |
| Assessment | `assessmentRef`, `outcomeRef` | Domain-separated references to recomputed reports and their environment/profile context |
| Executable input debit | `maximumExecutableDebit` | Exact decoded input under the complete admitted action and registered token/router semantics, or explicit unavailable/unsupported result |
| Attempt lifecycle | `createOperationJournal`, `captureOperationRecord`, `recordExternalHandoff`, `recordSubmissionUncertain`, `invalidateOperationObservation` | Immutable snapshots, one attempt, current-head comparison, idempotency, possible handoff and unresolved submission |
| Persistence | `readOperationJournalFile`, `writeOperationJournalFile` | Separate Node adapter: local exclusive lock, expected-head check, flushed file and atomic rename |
| Duplicate association | `assertUniqueTransactionAssociations` | Rejects one environment-scoped transaction associated with different operations/revisions in the supplied coordination domain |
| Settlement facts | `settlementFacingFacts` | Binding, observed execution/debit/gas, coverage, finality and invalidation; always `releaseInstruction: NONE` |

### Environment and profile limits

The environment record is an explicit supplied context. Its digest does not prove
the endpoint, authenticate a genesis observation or identify a local machine.
Choose a fresh `instanceId` for every independently created local EVM or fork,
including resets that reuse all addresses, chain IDs and genesis bytes. Record
the public origin and fork block independently for a fork. A fork identity does
not qualify the existing local or public execution profile.

The registry reference hashes the selected complete deployment entry rather than
the whole growing registry. Adding another entry does not change the meaning of
an existing entry. Changing an entry, interpreter or evaluator changes its
reference and must be versioned and reviewed. Replay requires the corresponding
evaluator source; an imported journal cannot supply its own trusted runtime
qualification. Unsupported public candidates remain unsupported.

Public registry selection is opt-in through the new versioned preflight-state or
execution-evidence v2 record and its exact source-owned public `profileRevision`.
The public profile reference retains that revision and the full registry-entry
digest. A legacy v1 or null-state public record continues to
use the original unqualified public meaning. Adding a newly reviewed public entry
therefore cannot silently upgrade an earlier retained v1 package or journal's
profile reference. The same selector is used by the evaluator and these extension
ports; a caller label by itself does not activate the profile.

The current public revision is `sepolia-usdc-weth-500-2026-12-03.v1`. Its interpreter
reference is `aftercheck-ur-2.1.2-single-v3/2-public-metadata`, which admits only the
reviewed API quote-ID trailer after the canonical single-command payload. Local
and legacy references retain `aftercheck-ur-2.1.2-single-v3/1`. The executable debit
port enables the metadata extension only after public v2 revision, registry and
environment selection; it adds no extra-command support. The full prepared bytes
remain hashed and bound. [LIVE_QUALIFICATION.md](LIVE_QUALIFICATION.md) records the
actual live evidence and eligibility limitations separately from this source-level
interface contract.

### Executable debit limits

The owner maximum, proposed amount, prepared executable debit and observed debit
are distinct. `maximumExecutableDebit` runs the existing complete strict decoder
and checks the registered target, token pair, fee, payer and zero native value.
For the admitted single wallet-funded V3 exact-input command, the bound is the
decoded exact input. Extra commands, nonzero value, unqualified targets, different
assets or a different payer have no established bound. The function never copies
the owner's cap or proposal into the result as a substitute for decoding.

This is a bound under the registered runtime semantics, not an observation that
the current router/token code matches those semantics. Actual current eligibility
still depends on the existing preflight's retained, block-bound observations.
The bound does not establish gas cost, balances, approvals, spend authorization
or a financial outcome.

## Lifecycle and persistence

Create the journal from the frozen operation before acquiring its quote. If an
existing quoted or executed record is attached later, its first event is
`RECORD_IMPORTED` with an explicit reason that earlier chronology was not
reconstructed. Local event order and file timestamps are not independent proof
of consent or when a public transaction was prepared.

Each mutation supplies the current `expectedHead` and a scoped idempotency key.
An identical retry adds no event. A changed request under the same key rejects.
A stale expected head rejects. Quote revisions must increase even after a failed
refresh, and older snapshots remain in the journal. Changed policy content needs
a higher policy revision; changed intent content needs a higher intent revision.
An event cannot precede the acquisition times of any retained quote, approval,
preflight-state or execution observation. These consistency checks do not turn
local timestamps into independently witnessed chronology.

`recordExternalHandoff` recomputes preflight at the supplied current handoff time.
It requires an exact preparation, current advisory allow and an established debit
bound. It records only the client's intention to contact an external executor.
Save this event successfully before making that external request:

```ts
import {recordExternalHandoff} from './src/outcome-lineage.ts';
import {readOperationJournalFile, writeOperationJournalFile}
  from './src/outcome-journal-file.ts';

const journal = await readOperationJournalFile(journalPath);
const next = await recordExternalHandoff(journal, 'attempt-1', {
  expectedHead: journal.head,
  idempotencyKey: 'handoff-1',
  recordedAt: currentUnixSeconds
});
await writeOperationJournalFile(journalPath, next, {expectedHead: journal.head});
// Only the separately authorized external executor can proceed after this save.
```

A possible handoff, uncertain submission or registered hash freezes that
attempt's intent, quote and prepared action. Expiry, missing transaction hash or
an external timeout cannot reopen it for silent re-preparation. F1 deliberately
admits one attempt per logical operation; a second attempt requires a separately
designed recovery/coordination workflow. Registration without a previously known
handoff is still accepted as an external observation, including denied actions.
It does not retroactively grant advisory permission.

The existing registration list records candidate replacement hashes. All hashes
remain retained. A caller's `replaces` field does not prove nonce replacement;
multiple candidates make the settlement-facing exposure unresolved. The
`submissionUncertain` projection preserves that a submission uncertainty was
recorded; a later independently bound observation is reported separately.

An invalidation retains the old observation and its historical report but makes
current settlement-facing coverage conflicted, financial verdict unknown and
observed debit unavailable. A new coherent observation can be captured without
deleting the original. A policy violation can still expose a matched observed
debit. No PASS, success receipt or expiry becomes a capital release instruction,
and later balance-snapshot incorporation is always `NOT_ESTABLISHED` here.

### Local storage boundaries

The file adapter uses a sibling lock directory, a revision check and a temporary
file in the destination directory. It flushes the file before rename; on POSIX it
also flushes the containing directory. It refuses to overwrite an unrelated,
truncated, malformed or non-append journal. A leftover crash lock is not stolen
automatically. Inspect local process state and the retained journal before any
explicit recovery; the absence of a completed write is not evidence that an
external request was never sent.

This supports a bounded local append history. It is not a distributed lock,
transactional balance ledger, shared-capital coordinator or guarantee against
manual file changes. The association scan sees only journals supplied by the
caller. Future coordination must enforce domain-wide uniqueness atomically.

## Operator commands

The journal CLI accepts an explicit environment JSON file, an existing frozen
operation or record, a local journal filename, a caller-defined coordination
domain and stable idempotency keys. A public testnet environment has
`instanceId: null` and `forkOrigin: null`; a local EVM needs its own instance ID.
Supply the actually observed genesis hash. Environment identity remains a recorded
context, so do not substitute a made-up public genesis or reuse a local instance
ID for another chain process.

```bash
npm run outcome:journal -- init environment.json output/draft/outcome-record.json local/operation-journal.json local-development intent-1
npm run outcome:journal -- capture local/operation-journal.json output/quoted/outcome-record.json 0xCURRENT_HEAD quote-1
npm run outcome:journal -- handoff local/operation-journal.json attempt-1 0xCURRENT_HEAD handoff-1
npm run outcome:journal -- uncertain local/operation-journal.json 0xCURRENT_HEAD timeout-1 EXTERNAL_RESPONSE_TIMEOUT
npm run outcome:journal -- capture local/operation-journal.json output/observed/outcome-record.json 0xCURRENT_HEAD observed-1
npm run outcome:journal -- invalidate local/operation-journal.json 0xCURRENT_HEAD reorg-1 CANONICAL_BLOCK_CHANGED
npm run outcome:journal -- replay local/operation-journal.json output/journal-replay
```

These are separate conditional steps. `uncertain` records an actual unknown
external response; `invalidate` records an actual invalidation, rather than being
mandatory steps in every operation. Use each command's newly displayed
`journalHead` for the next mutation. Reusing an identical key returns the existing
effect without renewing permission; changed content with that key rejects. If a
quote request fails, capture the resulting incomplete record with
`--reason TRADING_QUOTE_UNAVAILABLE`; earlier snapshots remain retained. A later
quote must use a higher revision than the highest previously captured quote for
the active intent, including quotes retained before the failure.

PowerShell obtains the current head from the journal directly:

```powershell
npm.cmd run outcome:journal -- init environment.json output/draft/outcome-record.json local/operation-journal.json local-development intent-1
$journalHead = (Get-Content local/operation-journal.json -Raw | ConvertFrom-Json).head
npm.cmd run outcome:journal -- capture local/operation-journal.json output/quoted/outcome-record.json $journalHead quote-1
$journalHead = (Get-Content local/operation-journal.json -Raw | ConvertFrom-Json).head
npm.cmd run outcome:journal -- handoff local/operation-journal.json attempt-1 $journalHead handoff-1
npm.cmd run outcome:journal -- replay local/operation-journal.json output/journal-replay
```

`handoff` records no chain submission. The external wallet still requires its
separate authorization. An expired or denied assessment stops the command before
saving a handoff. The ordinary `outcome quote` command also refuses any record
with an existing registered execution before it reads credentials or attempts a
network request. For operations with a possible handoff but no hash, use the
journal's frozen attempt as the controlling local workflow record.

Both `replay` and `facts` export the complete journal, `journal-facts.json`, the
active record and `historical-outcome-package.json` to a separate directory with a
strict file allowlist. The historical package remains an exact v1 replay of its
retained snapshot. An invalidated journal can therefore contain a historical PASS
while its current facts correctly say `UNKNOWN`, `UNRESOLVED` and no release
instruction. The CLI reports those current facts and never presents the retained
historical PASS as a new authorization. Successful journal commands exit zero;
that status denotes successful persistence or recomputation, not financial PASS.

## Replay and compatibility

The journal is bounded to 64 events, at most 64 unique snapshots, the shared
strict JSON complexity limits and 8,000,000 bytes. It rejects extra fields,
duplicate JSON keys, dangling/duplicate/unreferenced snapshots, mismatched hashes,
invalid event transitions and supplied references that differ from independent
recomputation. Hashes establish content consistency, not source authentication.

`parseOperationJournal` replays the history without network calls. Original
Controlled Outcome Package v1 files remain independently readable and reproduce
their original reports. The live phase 02 malformed-quote report requires its exact
acquisition source `4e14a875` after the parser correction; see the explicit
[compatibility exception](LIVE_QUALIFICATION.md). Exporting only a current v1 package omits the journal's earlier
snapshots; retain the separate journal when that history matters. Neither an
import nor a re-export fabricates missing handoff or chronology evidence.

Executable checks in `test/outcome-lineage.test.mjs` cover exact large quantities,
unqualified/extra-command debit refusal, public v2/metadata opt-in isolation,
preflight-state acquisition chronology, cross-instance separation, stale and
denied handoffs, failed refresh history, immutable attempts, duplicate association,
replacement ambiguity, reorg invalidation, forged references/events, original
v1 replay, process restart, exclusive locks and independent writer contention.
These are engineering checks, not an external audit or public-chain execution.

## Release correction — 4 December 2026

Integration review promoted the narrow pending-to-first-inclusion correction
from the qualified Control Tower preview (`05bfd19b9fd94e0f3814cbe4396c7c6e6269de80`)
before merging Outcome Contracts. A prior actual transaction with null block
hash, block number and transaction index, together with a null receipt, block
and canonical block hash, can acquire its first inclusion without a fictitious
invalidation. The original pending snapshot and transaction association remain
in the journal. Missing, partial or contradictory prior inclusion does not qualify;
changing an already observed block still requires explicit invalidation.

The focused regressions retain the pending snapshot, verify the same attempt
after inclusion and reject seven partial/conflicting prior identities. No
prepared action, owner policy, observation finality or package format changes.
Earlier source-bound acceptance records remain historical; this correction is
verified again on the integration candidate and resulting main.
