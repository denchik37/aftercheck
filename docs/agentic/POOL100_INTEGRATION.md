# Fee-100 route continuation

The previously admitted fee-500 public profile is immutable. The new
`sepolia-usdc-weth-100-2026-12-04.v1` profile adds the exact fee-100 pool and observed complete program identity
from [the public contract-only qualification](evidence/pool100-2026-12-04/).
Both use the same reviewed router, factory, Permit2 and token semantics. No
additional pool or route is inferred from a decoded fee. The new acquisition
adapter selects the exact returned route's registered revision; unknown routes
are retained but receive no fallback-pool state capture. Execution collection
uses the stored preflight revision (or existing evidence revision); it never
silently selects a newer profile. Original packages and earlier DENY reports
are replayed under their captured revision.

A request's deadline parameter does not establish the returned action's
deadline. The adapter continues to compare the actual decoded deadline with
both immutable expiry bounds; a response with a default-duration deadline
can be denied even when the quote and output floor satisfy policy. A synthetic
regression checks this discrepancy without publishing any owner capture.
No returned calldata is rewritten. Any owner-authorized change to operation
validity must be a new prospective instruction, never a historical edit.
Freshness, exact handoff, external approvals and execution authority remain
separate. No Level 3 or hosted acceptance is claimed by this change.

RequestBudget admits explicit reviewed grants up to 25 API / 200 RPC. Old
grants remain immutable, including their 150 ceiling, and the spent phase-04
workflow is not rerun. No automatic budget increase or retry is introduced.
