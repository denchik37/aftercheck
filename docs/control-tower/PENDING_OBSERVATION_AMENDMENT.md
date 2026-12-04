# Pending observation lifecycle correction

The F4 application review exercised a real transaction **before its receipt** on
the disposable local EVM, then observed that same transaction after inclusion.
The earlier completed-receipt demonstrations did not establish this path. Three
related defects were found and corrected on the Control Tower feature branch.

1. The application compared the executor's reference to the latest mutable
   journal head. A pending observation appends a journal event, making that head
   different even though the handoff and exact transaction are unchanged. The
   reference now binds the original immutable `HANDOFF_STARTED` event for the
   same attempt and preparation. New captures still compare against the actual
   latest head. Actor, session, environment and transaction checks remain exact.
2. F1 correctly interpreted a matched receipt-missing transaction as `PENDING`,
   with partial evidence, unsupported complete outcome and UNKNOWN financial
   verdict. F3 treated any unsupported execution evidence as a proved dispute.
   Its exception now covers only matched, nonconflicting `PENDING` evidence with
   a null receipt. It retains the full hold and cannot settle. UNKNOWN evidence,
   mismatches, conflicts, reverted/unsupported terminal outcomes, invalidation
   and replacement ambiguity retain the dispute/freeze behavior.
3. F1's journal rejected the transition from no inclusion identity to first
   actual inclusion as a changed block. The exception now requires a real prior
   transaction whose block hash, block number and index are all null, together
   with null receipt, block and canonical block hash. Partial or contradictory
   inclusion identity is excluded. Once a block/receipt has been observed, a
   changed block still requires explicit invalidation.

The original pending snapshot and transaction association remain in the journal.
No owner minimum, quote, prepared action, debit bound or handoff is changed. The
same hold remains counted when pending, after inclusion and after a successful
terminal observation. A qualified canonical snapshot remains necessary for
atomic settlement closure. There is no new force-release or reorg recovery path.

## Verification

`test/outcome-lineage.test.mjs` covers first inclusion, preservation of the old
snapshot, exact transaction association and seven contradictory/partial prior
identity cases. `test/capital-adversarial.test.mjs` verifies retained pending
exposure, no cancellation, later terminal observation/snapshot closure and
continued freeze for mismatched/conflicting/unknown/unsupported terminal cases.
The actual `scripts/control-tower/runtime.test.mjs` regression disables mining
only inside its separately authorized test harness, starts the separate executor,
observes the genuine pending transaction, rejects a changed reference, mines it,
observes the receipt and reconciles. Ordinary application paths acquire no
mining or submission capability. See the evidence index for executed results.

## Historical compatibility

This is a defect correction within the not-yet-merged F3/F4 preview lineage.
The package formats and preview label `aftercheck-capital/1.0.0` remain unchanged.
The previously published accepted F3 demonstration histories did not contain the
incorrect receipt-missing dispute transition and are rerun/replayed as regression
gates. Their original bytes and historical claims are not rewritten.

A package created by an earlier implementation that recorded the buggy disputed
pending transition must be reproduced with its **original pinned source**. This
correction must not be used to relabel that old result or silently migrate a
frozen live store. Exact implementation SHA/tree and evidence identity, not only
the preview evaluator string, define source-bound reproducibility. A later
stable release needs an explicit version/migration policy before supporting
arbitrary mixed-version historical stores.
