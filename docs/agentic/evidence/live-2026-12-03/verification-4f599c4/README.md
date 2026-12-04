# Independent final-source verification

Actual source: `4f599c40955634999b84d8f7b6e813e9a443b607`, tree
`002c1c7fbe811949e298b8e7201bcc01d942ed57`. This was a fresh, clean detached checkout;
548 tracked files remained unchanged. The source-bound summary, original logs,
selected exact outputs and their publication manifest are retained here.

The four `fresh-outcome-packages` are complete exports assembled after the actual
four-case execution, then reproduced in separate offline CLI processes. They are
new captures. `outcome-browser` instead preserves actual downloads of the unchanged
older controlled examples and the genuine phase 04 read-only package. The fresh
execution record and old browser samples must not be conflated.

From the repository root, for example:

```bash
node --import ./scripts/offline-guard.mjs --experimental-strip-types bin/outcome.mjs replay docs/agentic/evidence/live-2026-12-03/verification-4f599c4/fresh-outcome-packages/accepted/outcome-package.json output/replayed-new-controlled
```

Expected exits are 0 / 2 / 3 / 3 for accepted, policy-violation,
execution-mismatch and reserve-unknown. Public phase 04 replay exits 3 and retains
its DENY preflight, unavailable binding and UNKNOWN outcome. Neither replay makes
new observations or grants signing authority.

The original complete artifact manifest lists some outputs that are not duplicated
in this curated selection. Each full package retains its policy, intent, quote,
prepared action, preflight state, registration and execution observations. Exact
independent balance/arithmetic expectations and clock observations are retained
alongside it. No original report or acquisition time is rewritten.

Browser captures use local Chromium 152.0.7977.0. The additional desktop public
results capture has its own source/package/script/image provenance. All application
screens are local, not a deployed Outcome Contracts origin. No public API/RPC
requests were made during these checks. Separate GitHub CI is linked in readiness.
