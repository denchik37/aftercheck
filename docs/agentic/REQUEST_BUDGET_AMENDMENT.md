# Bounded request accounting amendment

4 December 2026. A separately owner-authorized aggregate read-only qualification
ceiling of 25 Trading API / 250 public RPC requests is admitted. This is a
maximum supported ceiling, not a new grant, automatic retry permission, or
spending authority. Every actual grant must carry its authorized ceiling,
previously consumed counts and bounded allocation; old 150- and 200-ceiling
grants and their ledgers remain immutable. No existing public qualification
plan is changed or rerun. The endpoint/method allowlists, durable reservation,
failure accounting, and exact-grant checks are unchanged.

Prior [pool qualification and delivery](POOL100_INTEGRATION.md) is preserved as
a dated checkpoint. Subsequent owner-local acquisition has consumed a separate
3 API / 25 RPC allocation. Its account-associated capture and handoff remain
private pending review. Aggregate recorded consumption is 17 API / 156 RPC;
the remaining 8 API / 94 RPC is not itself a dispatch grant. Any new private
prerequisite reads, acquisition or collection need disjoint allocations and
must account for failures and interruptions. Reserve at least 31 RPC for the
one complete outcome collection. No automatic retries or new credentials.

Regression coverage checks the new hard limit, smaller historical ceilings,
exhaustion across restarts, invalid over-allocation, and refusal to reopen an
old grant by changing its ceiling. No browser financial logic, public profile,
historical capture, owner policy, signing, approval, or submission is changed.
