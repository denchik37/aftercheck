# Local browser display fixture correction — 2026-12-05

PR [#51](https://github.com/denchik37/aftercheck/pull/51), head
`9fb523916a7fea1016c78add4f6580dcd13b8e37`, had a successful exact-head push
[Verify run 47497675882](https://github.com/denchik37/aftercheck/actions/runs/47497675882).
The PR [Verify run 47497722032](https://github.com/denchik37/aftercheck/actions/runs/47497722032)
failed on synthetic merge source
`f40a384e96e7d6b7414e5683b16ad5bd5d7adaa7` in the `outcome-evm` job's local
Control Tower browser acceptance. The separate public Control Tower browser
acceptance passed.

## Observed failure

The retained summary reports 231 completed checks, 11 downloads and seven
screenshots. Its last completed check is
`unavailable_display_preserves_last_known_exposure`; that assertion passed.
The screenshot shows the expected 200,000 outstanding commitments and storage
unavailable warning. The failure is at script line 640, the following Playwright
expectation that the synthetic frozen deficit becomes visible. The old summary
`stage` still named the preceding successful check, which was misleading.

The original evidence remains in
[artifact 15922774670](https://github.com/denchik37/aftercheck/actions/runs/47497722032/artifacts/15922774670),
`outcome-evm-47497722032-1`. Its downloaded ZIP SHA-256 is
`7ba840aaa626b8d9766637b48fc6caa202b645103d790031f7d34e35d0be6cf5`.
This correction does not turn the failed run into a pass.

## Inference and correction

The accepted frozen and stale-snapshot fixtures reused an earlier `/api/state`
body and intercepted only one request, while the actual application continued
to poll every ten seconds. A newer authoritative response can make that cached
body stale; the application's `acceptsState` guard correctly rejects a lower
`evaluatedAt`. A poll can also consume a one-shot fixture or replace its display.
The failed artifact does not retain those response timestamps, so it cannot
establish which exact ordering occurred. It establishes that the frozen display
did not appear, with earlier financial assertions preserved.

For these two accepted-display cases, the harness now fetches each actual local
response with `route.fetch(max_redirects=0)`, changes only the intended capital
display fields, and retains all source identity, revision and evaluation time
fields. A persistent handler covers each case's assertions and is removed in
`finally`. Response markers distinguish the intended fixture from another
in-flight response. Safe source metadata and an explicit stage are retained for
future diagnosis.

The product code, stale/changed-identity/quote-revision rejection cases, financial
assertions and all `acceptsState` defenses are unchanged. The follow-up source
must pass the complete required CI; local Python syntax/static checks alone do
not establish browser acceptance.
