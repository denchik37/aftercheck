# Financial semantics and replay

F5 consumes existing F1 Outcome Contracts, F2 supported profile semantics, F3 atomic advisory reservations and F4 operator lifecycle. It creates no alternate policy, decoder, ledger or executor.

The owner-approved intent and policy precede quote acquisition. Genuine Quoter output is an estimate; the exact encoded minimum is the enforceable protection inside the supported prepared call. Comparing them is different from observing a realized outcome.

In the qualified local example, Clock's frozen input is 400,000 units, owner output minimum 396,000, and intentionally weak preparation minimum 388,000. The protection gap is 8,000 raw-scaled units even when the genuine quote exceeds the owner minimum. The existing engine denies admission. All are plain disposable test assets, with 18 decimals and no monetary value.

The shared lane is pinned to environment/genesis, chain, treasury account, input asset and coordination domain. Using another runtime does not create another balance. A current capacity view is advisory until F3 atomically commits a specific exact-debit reservation. Starting balance 1,000,000 minus reserve 400,000 permits 600,000. The distinct Clock/Echo/Tide requests total 950,000; retries are not new demand.

Outstanding reservations remain counted through handoff, uncertainty, pending execution and terminal observation until a qualified canonical snapshot reconciliation closes them. A receipt is not a complete state proof, block-end balances are not transaction-boundary attribution, and local canonical evidence is not public-chain finality.

Retrieve the denial package before a fresh preparation supersedes it. Retrieve the final active operation package after separate execution and observation. The operator exports the complete capital event package independently; filtering a capital package would destroy full-lane replay semantics.

From the reviewed checkout, with dependencies already installed:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/control-tower/replay.mjs operation /trusted/local/path/outcome-package.json
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/control-tower/replay.mjs capital /trusted/local/path/capital-package.json
```

The replay entry point disables common network entry points and recomputes the original reports. `REPRODUCED` means the retained findings match recomputation, not that they are favorable or current. A pre-execution denial package can correctly reproduce preflight DENY and outcome UNKNOWN. Supplied favorable verdicts cannot override recomputation. Keep distinct local sessions, retained public-chain cases and synthetic fixtures separate.
