# Operator-experience handoff and adoption demonstration

## Compatibility boundary

The interoperability branch extends public main
`a6183dd896b7eca25a5e6b21909c95efb169f3fc`. Main and both accepted/deployed release
refs still pointed to that source at the pre-publication recheck. No public
parallel operator-experience branch or open PR was visible. Compatibility with
an inaccessible candidate is therefore a pending review, not an asserted pass.

The existing seven-tool request/response contract and F1/F2/F3 implementation
remain unchanged. The additions occupy `integrations/mcp/`, `sdks/`,
`examples/hummingbot/`, `examples/condor/`, `scripts/open-agents/`,
`docs/open-agents/`, new strict response/schema files, focused tests and a separate
CI workflow. Root navigation and npm command aliases are additive. No existing
application view, browser asset, financial engine, Circuit implementation or
release automation is modified.

Before a cross-workstream merge, compare the actual candidate trees. Reuse any
already implemented transport rather than retaining two versions. Confirm:

- The operator still creates the real mandate, account identity and assignment.
- The UI consumes existing actual financial state; it creates no separate lane.
- Each activity is labeled with actual consumer and transport provenance.
- Recorded proposal, advisory hold, external handoff, execution observation and
  snapshot settlement remain distinct events.
- A historical duplicate, canceled response or unknown dispatch is not rendered
  as renewed approval or released capacity.
- Portable downloads preserve original bytes and independent replay.
- Model participation is shown only when actual model/tool events exist.

Run the existing Verify workflow, Agent Skill/EVM/browser acceptance and the new
Open agent interoperability workflow on the resulting tree. Merge and public
product deployment remain separate review decisions. The new workflow is a local
qualification job and has read-only repository permissions; it has no deployment
step. This work does not provide a hosted or remote financial coordinator.

## Concise developer demonstration

Run the complete command sequence in [the developer guide](README.md). Use its
actual generated files for the following narrative; do not reconstruct numbers
from screenshots or replace packages with report-only summaries.

| Step | Show | What it establishes |
| --- | --- | --- |
| 1. Independent strategy | Pinned verbatim DEXTrade source and provenance | The strategy decision logic already existed upstream |
| 2. Genuine trigger | No-trigger and positive-run strategy events | Actual quote-threshold behavior; no scripted unconditional placement |
| 3. Meaningful refusal | Original protection-gap package | 396,000 owner floor versus 388,000 encoded minimum; 8,000 gap |
| 4. Constructive cooperation | Fresh preparation and reservation response | Owner floor retained; a 400,000 advisory hold obtained through Python |
| 5. Another runtime | Condor routine transcript and native journal | Actual 350,000 request refused for insufficient capital; recorded wait |
| 6. One authority | TypeScript preparation, MCP hold and lane identity | Remaining 200,000 admitted; no transport-specific balance |
| 7. Separate execution | Actual transaction, observation and reconciliation | Existing external executor consumes 400,000; hold persists until snapshot |
| 8. Independent check | Original package replay and adversarial results | Historical recomputation without network or reservation creation |
| 9. Simultaneous contention | Separate race transcript and capital package | Three independent processes cannot over-admit the same 600,000 capacity |

All display quantities above are 18-decimal TEST-IN units on a disposable EVM.
The ordered demonstration ends at balance 600,000, reserve 400,000, outstanding
200,000 and available zero. The separate simultaneous race has no prescribed
winner and must be shown from its actual result. Its environment and lane differ
from the ordered scenario; their timelines must not be spliced into one account
history.

The upstream Hummingbot class retains its trigger, scheduling and error/retry
logic. Its local runtime/connector ports are adapted, and it does not report a
fake completed order. Condor contributes an actual deterministic routine and
journal; no model-driven turn is established. Native Gateway preparation remains
unsupported. A reservation is cooperative advice, never signing permission or
an onchain spending restriction.

## Next small integration

The ranked [roadmap](ROADMAP.md) recommends one-period Uniswap AI DCA composition
through the same assigned-operation surface. A native Hummingbot/Gateway action
envelope is the next deeper execution seam. Each adoption should establish its
own decision event, immutable action, genuine account/pool identity and feedback
consumption before claiming shared-capital or outcome-bound support.
