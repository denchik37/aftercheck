# Tomorrow Is Payday — operator click-through

Use a fresh session from the [first-run guide](README.md). Every amount below is
in qualified fictional local test assets with 18 decimals, without dollar or
USDC valuation. Due times are demo business records. Quotes are actual local
Quoter results; the exact last digits may vary with the run's source context.

## 1. Review the treasury and activate its mandate

Sign in and open Overview. Confirm **Local EVM**, TEST-IN / TEST-OUT and the
identity drilldown. The initial 1,000,000 TEST-IN is an observed preview; current
admission capacity is unknown until activation accepts a snapshot.

In Mandate, inspect/edit the real records: payroll **250,000**, suppliers
**100,000**, buffer **50,000**, maximum individual debit **400,000**. Keep Clock,
Echo and Tide enabled for this story. Save, review the derived **400,000** reserve
and activate the exact reviewed revision. Overview should then show:

| Accepted balance | Mandate reserve | Outstanding commitments | Available |
| ---: | ---: | ---: | ---: |
| 1,000,000 | 400,000 | 0 | 600,000 |

This is common advisory capacity under the accepted snapshot, not an onchain
spending restriction. Editing a new draft leaves the active mandate unchanged.

## 2. Register the frozen owner policies and reveal Clock's gap

In Agents, **Register owner operations**. Setup already froze these fixed-size
policies before any quote; registration makes their F1/F3 lineage authoritative:

| Client | Reference strategy | Input TEST-IN | Absolute owner minimum TEST-OUT |
| --- | --- | ---: | ---: |
| Clock | Scheduled purchase | 400,000 | 396,000 |
| Echo | Explicit fictional leader event | 350,000 | 346,500 |
| Tide | Deterministic target allocation | 200,000 | 198,000 |

Choose **Check protection gap** for Clock, then inspect its operation. The real
400,000 proposal quotes above 396,000 while its exact prepared protection is
388,000. F1 denies it. The **8,000 TEST-OUT protection gap** is prospective and
not a realized loss. Actual output is unavailable because this current denied
preparation has not executed.

Open the actual client response: it consumed the structured denial without
lowering the owner minimum. Choose **Fresh preparation**. It requests a new local
quote and prepares the same size with encoded floor 396,000 under the unchanged
owner policy. The earlier denied preparation remains inspectable in Operations.
The favorable current assessment obtains Clock's atomic **400,000** hold, leaving
**200,000** available.

For a quick capital-only walkthrough, **Run agents** evaluates all three in the
fixed Clock/Echo/Tide order using owner-floor preparations. It does not show the
first denied preparation and does not execute any transaction. Use the individual
controls above when demonstrating the protection-gap story.

## 3. Let Echo and Tide compete for the remaining capacity

Run Echo, then Tide. Echo's **350,000** request is refused because only 200,000
remains; inspect its actual consumed feedback and wait action. Tide's **200,000**
request is accepted. Overview now shows commitments **600,000** and available
**0**. Proposal demand **950,000** and initial budget **600,000** are shown
separately. Their difference is not "funds saved" or guaranteed payroll coverage.

This ordered presentation is distinct from the existing independent simultaneous
contention test: balance 100, reserve 40, requests 40 and 35 at a process barrier.
Either winner is valid; the accepted total must fit the shared capacity. The
acceptance record preserves the actual winner and restart/replay evidence.

## 4. Inspect the separate adverse execution

In Evidence, open the retained **Protection gap** example. It is an independently
qualified, original **one-token** local experiment with its own operation,
contracts/source identity and separately authorized isolated test override:

| Fact | TEST-OUT |
| --- | ---: |
| Original quoted output | 0.996997017979937173 |
| Owner minimum | 0.996 |
| Effective encoded minimum | 0.990 |
| Supported actual output | 0.991059641994297716 |
| Protection gap | 0.006 |
| Observed shortfall | 0.004940358005702284 |

The exact bound transaction succeeded but violated the wider owner output floor.
The separately retained protected positive control passes its supported output
requirement. Neither example belongs to today's 400,000 Clock timeline. Ordinary
clients never execute a denied preparation. This delivery reruns the original
protection-gap regression on the disposable local EVM as a distinct acceptance
gate.

## 5. Handoff, execute externally, observe, settle

Return to today's Clock operation. Confirm current advisory readiness and choose
**Commit Clock handoff**. Inspect the durable journal/commitment state, then use
Terminal C's explicit `tower:execute` command. This action is separate from the
browser and **Run agents**.

Choose **Observe external execution**. Confirm matched binding, actual successful
execution, supported output and the separately displayed financial verdict,
coverage and finality. Clock remains counted as **400,000** in
`SETTLED_AWAITING_SNAPSHOT`; the old accepted balance is still 1,000,000.

Choose **Reconcile canonical snapshot**. The qualified snapshot adopts the
actual **600,000** input balance and closes only Clock in the same transition:

| Accepted balance | Reserve | Tide outstanding | Available |
| ---: | ---: | ---: | ---: |
| 600,000 | 400,000 | 200,000 | 0 |

The debit is already reflected in that balance and is not subtracted again.
Check that Clock is settled and Tide remains committed. Pause/resume cannot
erase these commitments; a new mandate cannot activate while Tide remains held.

## 6. Export and reproduce

Download Clock's actual operation dossier, the separate coordinator package and
its conformance package. Reimport each through Evidence or use the independent
CLI commands in the first-run guide. Inspect the full replay result and recorded
identities. The UI clearly labels replay as historical, with no created hold,
current capacity or execution authority.

The final Overview is the demonstration's closing screen: actual observed
balance, reserve basis, remaining commitment and real activity. The operator can
inspect every stage without treating receipt success, compatibility, local
provenance and financial policy verdict as a single badge.
