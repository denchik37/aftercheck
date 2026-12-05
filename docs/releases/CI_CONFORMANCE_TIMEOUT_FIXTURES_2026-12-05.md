# Conformance timeout fixture correction — 2026-12-05

## Preserved failures

Candidate `e02ee1c901812a31b8215116ff8650d9fc2360fd` failed its core verification gate before the browser and outcome-EVM jobs could run:

| Verify run | Actual checkout | Core tests |
| --- | --- | --- |
| [Push 47499860891](https://github.com/denchik37/aftercheck/actions/runs/47499860891) | `e02ee1c901812a31b8215116ff8650d9fc2360fd` | 819 total; 816 passed; 3 failed |
| [PR 47499865891](https://github.com/denchik37/aftercheck/actions/runs/47499865891) | `acb782dd98139c59aff7dc79b63a7c5ef93d93e5` | 819 total; 817 passed; 2 failed |

The failures were confined to five injected-stall cases in `test/conformance-probe.test.mjs`: the abort-aware timeout, stalled error body, abort-ignoring transport, bounded RPC wall time, and interrupted state capture. The observed failures were `BUDGET_LEDGER_BUSY` or zero dispatches where the fixture expected one. The original runs and logs remain failure evidence; they were not retried or relabeled.

## Scope and reason

Each fixture previously allowed 40 ms for an entire request, including real budget reservation and filesystem synchronization. An expired deadline can correctly forbid dispatch before the injected transport is reached. The bounded bookkeeping wait can also end while the fail-closed budget lock is still held. Code inspection supports this explanation; the precise filesystem/timer ordering in the failed CI runs was not independently traced.

These tests intend to exercise a transport, body read, or cancellation that stalls after dispatch. Their request timeout is now 500 ms, and the two independent RPC wall guards are 5,000 ms. Exact dispatch counts, consumed `RESERVED`/`RESPONDED` accounting, no-retry behavior, incomplete observations, and fail-closed verdict assertions are unchanged. Existing grant-expiry and post-reservation authorization tests remain unchanged. Production code, authorization, budget locks, and public application assets are unchanged.

## Focused verification

One actual focused run on Node `v24.22.3` passed all 24 tests:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test test/conformance-probe.test.mjs
```

The run used base `e02ee1c901812a31b8215116ff8650d9fc2360fd` plus the uncommitted fixture correction. The tested file SHA-256 was `0493d51115efa0beb13d48129ad56b55244be047c296154a6cdd89b7b8087288`; the retained complete log SHA-256 was `1df30c0f13d7ea96c95fedc1b8090fdcda168313434786cb1c5b5a0f12427e6a`. Full verification and CI for the resulting source revision are separate required gates before merge.
