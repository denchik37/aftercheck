# F1.1 fee-100 continuation acceptance

The complete previous acceptance record is archived verbatim in
[ACCEPTANCE_PROTECTION_GAP_2026-12-04.md](ACCEPTANCE_PROTECTION_GAP_2026-12-04.md).

## Executed evidence

- Baseline PR #47 head `267121709236aa6602d81fb9148d693cb4000fce` had successful final push and PR Verify runs.
- Public proof attempt 01 failed in offline tests because of null-prototype
  object comparison; live read step was skipped. Original failure retained.
- Public proof source `e663f62996835152d0d6a2af15ef7117ba6bbbf5`,
  run [47301175739](https://github.com/denchik37/aftercheck/actions/runs/47301175739):
  8/8 focused tests, 13 actual public RPC responses, complete candidate
  program/factory/metadata comparison, separate offline proof replay.
  No API request, private input, signing, or execution.
- Integration source `7db5baf4a1e0b849db47131d0fbaa0f5f58af2fa`,
  [candidate build 47302019071](https://github.com/denchik37/aftercheck/actions/runs/47302019071):
  pinned compiler generated 25 browser assets (319363 bytes), reproducibility
  check and all 652 Node tests passed with freshly generated assets.
  This is staged-source verification, not clean delivery-tree CI.
  [Standard Verify 47302019026](https://github.com/denchik37/aftercheck/actions/runs/47302019026)
  correctly rejected stale checked-in browser assets before their publication;
  its original log is preserved. No tests were removed.
- [Evidence and artifact hashes](evidence/pool100-2026-12-04/) preserve exact
  public captures, separate failed attempts, and source/build identities.
  Tests distinguish candidate proof from synthetic preflight/receipt fixtures.

## Required delivery gate

The actual generated files are committed without changing their source.
The original complete Verify workflow must pass both push and PR events at
the exact delivery head (Node, browser, actual isolated EVM).
Read final statuses against that SHA and the matching PR test-merge tree;
do not infer them from the staging build. The optional CRE build is separate.
No credential-based CRE simulation or hosted acceptance is inferred.

## Remaining acceptance

G0/G1 and controlled lifecycle remain in their documented scope. New public
per-action acquisition and exact owner-authorized execution/collection must
be evidenced before prospective public Level 3 acceptance. A source-qualified
pool does not establish a current quote, sufficient liquidity, execution,
settlement, finality or a policy PASS. Preserve the private denied original
capture and separately record any new owner instruction. F3/F4 and additional
F2 monitoring are not implemented here.
