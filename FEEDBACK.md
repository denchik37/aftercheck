# Uniswap developer feedback

Prepared 5 November 2026 from Aftercheck's implementation work. **Submission update (7 November 2026 IST):** The owner submitted the Uniswap Developer Feedback Form and supplied its on-screen success confirmation, “Thanks for sharing your feedback.” No response ID was supplied. This records the form submission, not sponsor qualification.

## Native preparation composition follow-up — 6 December 2026

The subsequent [F7.1 integration](docs/open-agents/GATEWAY.md) exercised pinned
Gateway route construction and Universal Router SDK 5.10.0 against Aftercheck's
existing disposable local V3 profile. The native SDK returned complete unsigned
method parameters, while the actual transaction decoder and independent local
Quoter remained the basis for financial assessment. A 300 bps native preparation
had protection below the unchanged owner floor; a fresh 50 bps preparation
resolved that gap. This is controlled local integration evidence, not a new
Trading API request, public-chain transaction or feedback-form submission.

The pinned SDK exposes a 2.1.1 command-version option, while the existing tested
deployment is Universal Router 2.1.2. The integration therefore records an
explicit local deployment mapping and qualifies only the compatible supported
single-hop exact-input layout through actual execution and offline replay. It
does not infer general compatibility from a version string. A discoverable
matrix connecting SDK command encodings, router bytecode revisions and complete
unsigned transaction fields would make this boundary easier for integrators to
review.

Preserving raw integer quote amounts and complete method parameters separately
from floating-point display estimates also made the financial comparison
reproducible. An integration can retain its strategy and transaction constructor
while consuming external policy and shared-capital decisions, provided it keeps
the exact assessed action through handoff and observes settlement independently.
These are implementation observations and composition suggestions; no upstream
defect, endorsement or new external submission is claimed.

## Agent Skill ecosystem review — 5 December 2026

This section records a focused review of official public skills and documentation
for F5. It does not report a new Trading API request, public-chain transaction,
third-party bot execution or feedback-form submission. Implementation-specific
findings will be added only when supported by the actual F5 acceptance record.
The [dated source register](docs/agent-skill/SOURCES.md) contains exact paths,
versions, licensing and claim boundaries.

### Strategy guidance and financial coordination have different state scopes

At inspected `Uniswap/uniswap-ai` revision
`989dbafd07009769826f8692fe09b2cb2f686a24`, the official `dca-bot`, `copy-trade`
and `index-bot` skills describe host-run strategy workflows and persistent
strategy state. Their common execution model delegates the trade path to the
Trading API and execution integrations. This is useful composition guidance,
but its per-strategy cursor/cadence state does not establish atomic commitments
against several strategies' shared treasury.

**Recommendation:** Document an optional financial-policy/coordinator step
between eligible strategy intent and external submission. Its response should
identify the exact preparation, current policy assessment, capital commitment
and allowed cooperative next actions. The host can then distinguish “prepare
again,” “wait for capital” and “inspect an uncertain submission” without inventing
a permissive retry rule. This is an integration suggestion, not a claim that
the upstream skills promise shared-treasury enforcement.

### Skill discovery does not establish runtime execution

The [official catalog](https://developers.uniswap.org/docs/uniswap-ai/skills)
clearly lists strategy and swap-integration skills and their installation path.
Aftercheck already retains the official `swap-integration` skill as engineering
guidance with its MIT notice and source pin. Our DCA/copy/rebalancing reference
strategies remain Aftercheck implementations. A local Quoter workflow does not
exercise the official strategy model's required Trading API path unchanged.

**Recommendation:** Add a composition example that labels instruction loading,
host scheduling, actual tool calls, signing/broadcast authority and observed
execution separately. An explicit machine-readable boundary for unsigned exact
preparation and external financial feedback would help hosts combine skills
without interpreting a quoted estimate or successful installation as financial
approval. These are reviewed documentation observations; no upstream defect or
measured adoption result is asserted.

### Control Tower agent interface implementation observations — 5 December 2026

The new local Agent Skill interface was exercised by an independent deterministic
consumer, not an upstream Uniswap bot or a qualified external LLM runtime. It
used the existing actual local Uniswap Quoter/preparation path, F1 evaluator and
shared Capital Coordinator; this work made no new Trading API request.

Observed: a favorable local quote coexisted with an encoded 388,000-unit minimum
below the fixed 396,000-unit owner floor. Structured `PROTECTION_GAP` feedback
let the independent consumer request a fresh compliant preparation without
changing the owner policy. Its actual reservation competed in the same lane as
the existing reference clients. Denial and final execution packages were
retrieved separately and replayed; complete lane evidence remained owner-only.

Composition recommendation: strategy skills should provide an explicit place to
consult external financial-policy/reservation tools before execution, distinguish
current and historical idempotent responses, preserve exact preparation identity,
and treat uncertain submissions as recovery work. These are integration design
recommendations from the implemented local workflow, not reports of an upstream
API defect or evidence that official strategy execution was run unchanged.

Implementation, exact qualified source and evidence:
[Agent Skill release record](docs/agent-skill/RELEASE.md).

### Scheduled Clock composition — 6 December 2026

F6 adapts the official DCA guidance's daily cadence, idempotency and persistent
strategy state around the existing independent consumer. Two actual independent
wakes compete for one strategy-local claim; the winner consumes the existing
financial tools, including real denial and fresh preparation. An advisory hold
does not increment a completed-buy cursor. Handoff, receipt observation and
qualified snapshot settlement remain distinct, and an unresolved request is
retained for operator review rather than retried as another trade.

The implementation reuses the supported disposable local Uniswap path. It does
not execute the official Trading API workflow unchanged. A new Codex runtime
attempt again failed before a model turn; no model-driven financial integration
is claimed. Echo's leader event remains fictional and Tide remains the fixed
reference allocation operation. See the [complete composition contract,
source attribution and executable qualifier](docs/agent-skill/F6_COMPOSITION.md).
Development-run results are not release acceptance; use the qualifier's actual
source identity and `exactSourceQualified` field for that distinction.

The useful integration lesson is to separate a strategy's scheduling cursor
from an authoritative shared-capital commitment and its eventual settlement.
Official composition examples could expose these lifecycle boundaries directly,
including a safe wait result for uncertain transport or pending execution.
This is engineering feedback from an adapted local workflow, not an upstream
defect report, unchanged official-bot qualification or a new form submission.

## Integration

Aftercheck implements read-only inspection of an existing Ethereum Sepolia transaction that directly calls Uniswap v3 SwapRouter02 `exactInputSingle`. The adapter decodes calldata, checks the official router and factory, binds the selected pool through historical RPC observations, and reconciles its Swap event with the two ERC-20 Transfer events. It compares those receipt-emitted amounts with a separately supplied retrospective policy.

Relevant implementation: [`src/uniswap.ts`](src/uniswap.ts) (`decodeExactInputSingle`, `protocolStateRequests`, `poolStateRequests`, `evaluateReceiptBundle`), [`src/collect.ts`](src/collect.ts), and [`docs/PROTOCOL.md`](docs/PROTOCOL.md). The repository's tests include malformed calldata, wrong deployments, inconsistent pool metadata, unavailable historical state, transfer mismatches and exact arithmetic.

No new transaction was signed for this implementation. The [retained historical example](examples/sepolia/README.md) is a third-party swap from February 2025, captured read-only in November 2026 with independent literal receipt expectations.

## What helped

The [official deployment table](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments) separates Ethereum mainnet and Sepolia addresses and explicitly cautions against assuming identical deployments. The [Router02 interface](https://github.com/Uniswap/swap-router-contracts/blob/main/contracts/interfaces/IV3SwapRouter.sol) and [pool implementation](https://github.com/Uniswap/v3-core/blob/main/contracts/UniswapV3Pool.sol) made the precise call shape and output-transfer/payment-callback/Swap-event order inspectable.

## Friction and concrete suggestions

- **Router versions:** Router02 uses a seven-field `exactInputSingle` tuple; the older router's deadline-bearing ABI has eight fields. A prominent side-by-side ABI and selector example would help readers following older swap tutorials.
- **Factory getter:** The implemented Router02 exposes the inherited `factory()` getter. An explicit deployed-contract read example would reduce confusion with constructor parameters such as `_factoryV3`.
- **Historical evidence:** Deployment documentation identifies contracts, but reproducible transaction inspection also needs a provider that accepts EIP-1898 block-hash state parameters. A small public example showing `getPool`, pool metadata and the exact historical block context would be useful. An unavailable historical call must remain unknown; a latest-state read is a different observation.
- **Receipt scope:** A reference fixture containing calldata, raw Transfer/Swap logs and their exact signed amounts would help integrations distinguish observed event amounts from proof of wallet balances. Aftercheck deliberately does not infer reserves or arbitrary token semantics from those logs.

These are implementation observations and suggestions, not survey ratings, measured onboarding times or a claim of an independent security audit.

## Observed historical capture

Publicnode returned missing receipts in some attempts and a receipt with unavailable historical state in another. Its retained incomplete bundle independently replays as UNKNOWN. dRPC failed the initial chain-ID request, so that attempt produced no evidence bundle or policy verdict. A subsequent [keyless Tenderly capture](https://github.com/denchik37/aftercheck/actions/runs/42068312090) returned the receipt and all twelve required hash-bound observations in nineteen read-only calls. The [retained Publicnode partial bundle](examples/sepolia/evidence-publicnode-partial.json) keeps that incomplete result reproducible. Sanitized errors do not establish whether an individual failure was caused by history retention, parameter support or another provider condition.

## Form handoff

The [Mumbai Uniswap challenge](https://ethglobal.com/events/mumbai/prizes/uniswap-foundation) requires the [Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) and this file's URL. The project owner must submit the form with:

<https://github.com/denchik37/aftercheck/blob/main/FEEDBACK.md>

**Developer Feedback Form:** submitted and confirmed by the owner's success-screen screenshot on 7 November 2026 IST; screenshot retained privately. **Sponsor qualification:** not independently established.

## Outcome Contracts controlled-lifecycle feedback — earlier checkpoint, 3 December 2026

This is new product-development feedback, separate from the earlier submitted
form. No new feedback form or external message was sent during this upgrade.
We reviewed current official documentation/OAS and pinned public source, built
the read-only Trading API integration, and executed official Universal Router
2.1.2, Permit2, V3 pool and QuoterV2 contracts on a disposable local EVM. An API key
and authorized public RPC were unavailable at that earlier checkpoint: **live
Trading API requests 0; public RPC requests 0**. Contract-shaped unit fixtures and
local QuoterV2 results are explicitly not represented as newly observed Trading
API responses.

### Version-specific decoding needs an explicit fail-closed option

The reviewed 2.1.2 `V3_SWAP_EXACT_IN` input includes `minHopPriceX36` after the five
earlier fields. The inspected current SDK release was 5.17.0; the relevant
version-aware support arrived in 5.12.0. A decoder using its older default version
can successfully decode an earlier tuple without preserving the new field. Our
decoder pins 2.1.2, validates canonical complete encoding and tests the per-hop
price arithmetic independently. A public version-to-command-layout matrix and
an option that rejects a missing version or trailing unconsumed fields would
make this failure easier for integrations to prevent.

### A V3 route request is not a one-command execution profile

The official contract allows embedded `swapTransaction` only in appropriate
cases. Documented safety behavior can introduce additional commands, including
output handling. `protocols: ["V3"]` cannot promise a single pool or exactly one
swap command. We inspect the retained actual calldata and keep extra commands
unsupported. A versioned fixture corpus containing complete quote, approval,
prepared transaction, decoded command sequence and receipt would help evidence
and agent integrations establish those semantics without guessing.

### Distinguish gross quote output from recipient output

The current OAS exposes `aggregatedOutputs`, `bps`, fee classifications and minimum
amounts. Integrator fees, multiple recipients and transfer-tax semantics can make
a gross route output different from the owner's received amount. Our initial
normalizer rejects these cases. More explicit examples connecting each output
field to the exact recipient and encoded protection would improve integration
clarity. This is a documentation/schema observation, not a measured live API bug.

### Approval and agent metadata need precise scope labels

Token allowance to Permit2 and Permit2 allowance to Universal Router are distinct.
An unsigned quote/preparation service does not establish that either remains
sufficient at execution. The documented `x-permit2-disabled` proxy is a different
execution profile, not a verifier shortcut. We expose prerequisites without
generating permits or requesting keys. The agent metadata fields
`decision_origin`, `integration_name` and `version` are useful attribution labels;
they do not authenticate a principal or prove a financial instruction existed
before execution.

### What worked in actual local execution

Pinned source and public artifacts made it possible to independently encode and
execute the supported 2.1.2 path, compare compiled and observed runtimes, and check
raw output against both QuoterV2 and a separate exact-in AMM calculation. The
controlled negative experiment succeeded onchain while violating a wider owner
minimum; it had already been denied in advisory preflight, and the isolated test
harness explicitly continued. Uniswap's encoded minimum remained satisfied.

The [dated primary-source register](docs/agentic/UNISWAP_SOURCE_REGISTER.md),
[integration boundaries](docs/agentic/UNISWAP_INTEGRATION.md),
[controlled execution](docs/agentic/LOCAL_EVM.md) and
[acceptance evidence](docs/agentic/ACCEPTANCE.md) support these observations.
At that checkpoint, public Sepolia liquidity, actual API route shape, rate-limit
behavior under a real credential and live prepared-transaction compatibility were
unobserved. The subsequent bounded live work is recorded below; it does not change
the provenance of those earlier local results.

## Genuine Trading API experience — phases 01–03, 3 December 2026

This supplement records actual read-only acquisition using the repository's
existing configured credential. It is separate from the November feedback-form
submission; no new form or external feedback message was sent. The source-bound
[live qualification report](docs/agentic/LIVE_QUALIFICATION.md) and
[retained artifacts](docs/agentic/evidence/live-2026-12-03/README.md) identify exact
request/response bytes, source revisions, attempted requests and publication checks.

| Capture | Actual API / public RPC attempts | Concrete observation |
|---|---:|---|
| [Phase 01](docs/agentic/evidence/live-2026-12-03/phase-01/summary.json), source `c6dd1f64a9a1d94911638909d25663acea4e198a` | 2 / 28 | A genuine Sepolia USDC-to-WETH quote used one V3 pool at fee 500. Approval inspection and block-bound deployment observations were retained; permit prerequisites remained incomplete. |
| [Phase 02](docs/agentic/evidence/live-2026-12-03/phase-02/summary.json), source `4e14a875f106f27a3fa5667684e4eab9725afeed` | 2 / 17 | Embedded transaction data exposed our native-value normalization defect. Its actual command stream was `0x0004`, outside the admitted single-command profile. |
| [Phase 03](docs/agentic/evidence/live-2026-12-03/phase-03/summary.json), source `fab9755140b3eba3a2681aeda60df4d269537b23` | 3 / 5 | A genuine unsigned `/swap` response retained one `0x00` command and the complete 602-byte calldata, including its quote-ID trailer. This was inspection without simulation, not an executable-readiness result. |

These three phases used seven API requests and fifty public RPC requests. Counting
the earlier credential check, confirmed cumulative use through phase 03 was
**8 API / 50 public RPC requests**. At that checkpoint, phase 04 was allocated at
most 3 API / 25 RPC requests; its subsequent actual result is recorded below.
An allocation alone is not consumption.

### Native-value representation: an integration defect caught by a real response

The embedded transaction used the byte-form string `"0x00"` for zero native value.
Our normalizer applied an overly strict quantity spelling rule and reported the
quote malformed. The fix accepts the observed hexadecimal form and normalizes its
value without rewriting the retained response body. This was an Aftercheck parser
defect, not evidence that the upstream transaction was invalid. Complete API
examples covering both raw token amounts and transaction-value encodings would
help integrations avoid conflating their formats.

The original phase 02 failure and bytes remain retained. Its original
malformed-quote report replays with its original acquisition source; the corrected
evaluator rejects a supplied report that no longer matches recomputation. We do
not replace the historical report with a newly favorable result.

### Embedded quote calldata and explicit construction have different shapes

After correcting normalization, the actual embedded transaction contained
`0x00` followed by `0x04`: V3 exact input plus a native sweep. Requesting V3 did
not make the complete command stream conform to our one-command profile. The
extra command remains unsupported; the verifier does not strip it from returned
bytes.

Phase 03 supplied the exact retained quote to `/swap` without the optional SAFE
setting. The API returned one V3 command, a six-field input with an empty
`minHopPriceX36` array, and a 22-byte outer trailer: tag `756e69780000` plus the
16-byte quote ID. The complete result was **602 bytes**, not just the canonical
580-byte execute encoding. The public decoder extension explicitly recognizes
that observed format, checks the quote-ID association and retains every original
byte in prepared-action and transaction binding. Legacy/local decoding stays
strict. See the [reviewed source and metadata experiment](docs/agentic/PUBLIC_PROFILE_SOURCES.md).

A versioned example showing the complete embedded and `/swap` transaction bytes,
their command streams, optional safety behavior and metadata suffix would make
this integration boundary easier to test. These observations do not establish
that every future API response must have the same shape.

### Unsigned inspection is useful, but it does not establish readiness

The phase 03 request explicitly used `simulateTransaction: false`. It allowed
inspection of exact construction while retaining external approval/permit
prerequisites. Aftercheck records a missing-simulation finding and cannot return
`ALLOW_ADVISORY` from this inspection path. An actual direct public simulation
also did not establish success; its sanitized `RPC_REMOTE_ERROR` remains in the
retained observations. Neither an HTTP 200 response nor unsigned calldata proves
the account can execute the swap.

Clear response examples separating successful construction, successful simulation,
required external approvals and observed execution would help agent integrations
avoid treating these stages as equivalent. Aftercheck requested no spending
signature and submitted no public approval or transaction.

### Returned deadline differed by one second

The retained phase 03 `/swap` request specified deadline `1796333257`; the returned
calldata encoded `1796333258`. This is an observed one-second discrepancy, without
a claim about its cause or general frequency. The adapter was changed to request
five seconds of headroom inside the frozen expiry while still independently
checking the actual encoded deadline. **The phase 04 observation below shows that
this headroom did not resolve the problem.** The owner policy was not extended to
fit the response. A documented contract for custom deadlines and exact
request/response examples would help integrations verify the returned bound.

The feasibility account and illustrative one-raw-unit policy minimum in these
captures are not an owner-controlled wallet or owner-approved prospective policy.
The next owner operation requires its own frozen instructions and fresh quote.
No rate-limit guarantee, public execution, hosted release or sponsor endorsement
is inferred from these bounded reads.

## Phase 04 follow-up — actual public v2 preflight, 3 December 2026

[Run 47206741362](https://github.com/denchik37/aftercheck/actions/runs/47206741362)
completed acquisition and artifact review at source
`6c9246c1e20b3dc45c61b72f04702fbcef003c50`, tree
`e78c30de4b18515702417fede7b82429f4298708`. The
[retained summary](docs/agentic/evidence/live-2026-12-03/phase-04/summary.json)
records three actual API requests, each HTTP 200, and twenty-five successful
public RPC reads. Confirmed cumulative use is now **11 API / 75 public RPC
requests**, leaving **14 API / 75 public RPC requests** within the original
ceilings. This is measured consumption, replacing the earlier phase allocation.

The public profile admitted the complete 602-byte action without editing its
bytes. The retained quote-ID association, pinned runtime observations, USDC proxy
implementation and linked library passed their checks. Fresh hash-bound decimal
reads established **6/18** for captured USDC/WETH display precision; USDC precision
was not inferred from its implementation bytecode alone.

**Preflight was DENY.** The actual deadline facts were:

| Field | Unix seconds |
|---|---:|
| Requested `/swap` deadline | `1796335026` |
| Original owner-policy/intent expiry in this feasibility record | `1796335031` |
| Returned encoded deadline | `1796335032` |

The response encoded six seconds beyond the submitted custom deadline and one
second beyond the frozen instruction. Five seconds of requested headroom did
not fix that observed behavior. Aftercheck retained the violation and did not
rewrite calldata, extend the instruction or claim the API honors the requested
deadline. A future owner's explicitly chosen validity window may therefore still
block a newly acquired action; actual returned calldata must be checked each time.

The same record retained `simulateTransaction: false`, zero observed allowance
amounts in both permission layers and UNKNOWN transaction-boundary allowance
provenance under its optional policy requirement. Supporting the action's command
semantics and current runtimes did not establish simulation readiness, external
permissions or execution. No public transaction was registered or observed; the
financial outcome remained UNKNOWN. Full source/CI acceptance is tracked
separately from this successful acquisition workflow.

## F1 protection-gap demonstration — 4 December 2026

A real isolated experiment now separates quote quality from encoded protection.
A genuine local Quoter output satisfies the owner's original minimum while the
prepared transaction permits less output. Aftercheck returns DENY. A documented
isolated harness override executes those exact bytes after a separate actual swap
moves pool state. The resulting successful transaction meets its encoded floor
and misses the owner's original minimum; a separate positive control passes.
This is controlled local evidence, not a new Trading API response or public swap.

The comparison exposes all four exact quantities and stable agent feedback.
Review of pinned Universal Router 2.1.2 source confirms that the hop-price array may
impose a stronger floor than `amountOutMinimum` alone. The shared effective-protection
helper accounts for both and checked arithmetic. A reference consumer actually reads the
new prospective adverse record and chooses `WAIT_FOR_PROTECTED_PROPOSAL` without
changing the owner policy or prepared calldata. See
[F1_PROTECTION_GAP.md](docs/agentic/F1_PROTECTION_GAP.md).

No new owner API response was acquired in this continuation. The earlier returned
deadline mismatch remains unresolved by evidence; request headroom is not treated
as a fix. Every future acquired action must independently satisfy its original
frozen expiry. Readiness and privacy prerequisites are recorded separately from
support for the action's command semantics.

## F3 persistent coordination experience — 4 December 2026

The controlled local treasury demonstration reused F1's complete-action debit,
current assessment, operation journal and settlement projection without adding
another decoder or financial evaluator. Independent Clock, Echo and Tide
processes exercised actual local quotes and one shared SQLite ledger. In the
development run, 400,000 and 200,000 commitments fit a 600,000 strategy budget;
the intervening 350,000 request was refused. Actual Clock execution was still
counted until canonical snapshot incorporation closed its commitment.

The first run exposed a persistence timing defect after actual execution:
re-evaluating a large cryptographic journal until it completed within one wall
second prevented observation recording. The fix consumes F1's existing exact
valid-through bound and checks it before committing. A second-boundary crossing
is allowed; expiration rolls back atomically. The failed run is explicitly
retained, with no fabricated settlement, in the capital development evidence.

Reference clients consume the real refusal and wait without lowering the frozen
owner minimum. A separate simultaneous 100-unit race allows either process to
win. Final source-bound execution, regression and replay results are recorded in
the Capital Coordinator acceptance documentation; this feedback is a development
observation, not a production or deployment claim.

Final CI also exposed timestamp-sensitive gas work during the disposable pool's
first liquidity mint. Replaying the same signed setup transaction from the same
pre-mint state succeeded at the estimate timestamp and exhausted gas one second
later. A traced control established the extra oracle work, and a bounded setup
gas allowance resolved the reproducible failure. The
[actual three-branch regression](scripts/outcome-local-evm/capital-setup-gas.test.mjs)
and [source-bound acceptance](docs/capital/ACCEPTANCE_2026-12-04.md) retain the
failed receipt and correction. This finding concerns local liquidity setup;
F1 financial semantics and coordinator admission were unchanged.

## Integration Conformance — 4 December 2026

F2 now turns retained response and prepared-action evidence into separately
versioned compatibility observations. It uses the same reviewed F1 decoder,
registry, runtime checks and financial reports. [Operator workflow and scope](docs/conformance/README.md).
No new Trading API or public RPC request was made for this implementation.

Review of genuine retained observations confirms that the actual returned
deadline must be decoded and checked against the frozen owner expiry. Earlier
outside-validity denials remain denials. A later preparation within a separately
authorized validity window does not repair earlier evidence or demonstrate that
the API will always honor the requested deadline. F2 records the requested and
returned values and retains the original policy finding.

Actual selection between the independently reviewed fee-100 and fee-500 profiles
is a supported route variation when the quote, preparation and stored state agree.
A historical quote paired with the other profile's state remains conflicted.
Likewise, an unsupported quote-embedded action and a supported separate `/swap`
preparation retain distinct exact bytes; the verifier never removes a sweep or
metadata suffix to manufacture support.

Receipt gas cost is reported in native base units as `gasUsed × effectiveGasPrice`
beside the retained API estimate. A difference is informative, not proof of an
upstream cause, and it does not create an owner gas cap. Financial outcome and
captured finality remain separate. No account-associated amounts, transaction
references or private captures are introduced into this public feedback.

Current official troubleshooting documentation distinguishes source error codes
that HTTP status alone cannot identify. A bodyless 404 is not proven NO_ROUTE;
422 alone is construction-or-simulation rejection. F2 retains only bounded,
allowlisted `errorCode` values linked to the exact failed attempt and excludes
arbitrary provider error text. [Official references and pinned source review](docs/conformance/EXTERNAL_REFERENCES.md).

The useful next external check is a newly authorized two-request quote/preparation
probe with zero RPC. It would establish fresh API provenance while keeping current
runtime continuity UNKNOWN. Retained genuine evidence and injected transport tests
do not close that gate. [Source-bound readiness and remaining authorization](docs/conformance/READINESS.md).

## Control Tower — integrated local application

The operator interface now uses the actual F1/F2/F3 interfaces. Real browser
acceptance caught an authoring commit that succeeded but reported an error while
detaching an undefined return value; result validation now precedes commit.
Early WAITING client responses are persisted explicitly, and current reservation
state takes precedence over a captured client message. Editing a draft no longer
changes the obligation basis displayed for an active immutable mandate.

The same review separated old preflight time from later F2 comparison time,
preserved dirty drafts across stale polling responses, bound retries to identical
requests and made unused-hold cancellation an explicit action before new
preparation. Raw imported text reaches a strict parser without losing duplicate
JSON keys. Independent replay uses bounded fatal UTF-8 input/output and waits for
subprocess streams to finish before parsing complete results.

A real pending-then-included transaction exposed inherited F1/F3 lifecycle
defects hidden by completed-receipt demonstrations. The narrow corrections keep
the original handoff binding and preserve the full hold until qualified snapshot
settlement. Conflicting, reverted, replaced or invalidated exposure retains the
conservative dispute behavior. [Behavior amendment and source/version limits](docs/control-tower/PENDING_OBSERVATION_AMENDMENT.md).

Transport review also found that recursive JSON asset discovery could expose
runtime files if a local session was accidentally created inside the web tree.
Before publishing the new service, it was replaced with an exact reviewed public
asset allowlist; setup/load reject public-tree session locations independently.
Regression tests use inert markers and contain no credentials.

These are source-bound development findings, not an audit or deployment claim.
The [Control Tower acceptance record](docs/control-tower/EVIDENCE.md) distinguishes
development runs, clean-source verification, actual local execution, retained
historical samples and synthetic display-fault tests.

Clean-checkout qualification caught a redundant transport test importing the
application's isolated EVM dependency into the root-only verifier test job. That
import/test was removed; the same real command grammar remains exercised in the
isolated application suite. A separate deterministic read-race test confirms that
a state read begun before a command cannot satisfy the post-commit refresh, and
that late completion of an old read cannot clear a newer in-flight read. The
service now invalidates its coalesced read slot after every completed command,
including an error after partial commit. This does not retroactively diagnose an
earlier development browser failure that lacked enough error detail.

## Circuit source and integration engineering — 5 December 2026

Reviewing current generated partner OpenAPI and direct Markdown exposed material
changes absent from cached rendered documentation: authorization-code PKCE,
read-only wallet scope, paginated session activity and updated permit replacement
behavior. The integration uses that reviewed contract and preserves the exact
source digests in [the capability register](docs/circuit/CAPABILITIES.md).
No authenticated Circuit exchange or genuine Paper run is claimed by this work.

The partner response is useful for agent visibility but insufficient for exact
F1 verification: symbols, decimal summaries and a provider success status do not
supply the intended call, token contracts, recipient, encoded protection or
independent execution evidence. The selected profile therefore recomputes
coverage and keeps financial policy UNKNOWN. It does not reconstruct missing
owner intent or combine isolated Paper balances with F3 treasury capacity.

Controlled transport tests exercised process contention at the final available
request, restart-persistent budgets, two reserved stop calls, lost-start
idempotency, durable rate-limit cooldown and strict response bounds. A concrete
shutdown test also exposed repeated ownership of transport close; close is now
idempotent. Unknown provider statuses retain a validated Paper session identity
for explicit cleanup, while remaining unknown in the financial and status view.

Hosting research confirmed a separate deployment constraint: App Platform local
SQLite files do not survive replacement and cannot be an authoritative durable
qualification ledger. The existing static specification remains distinct from
credential-bearing operation. [Deployment requirements](docs/circuit/DEPLOYMENT.md)
record the unfinished account/topology qualification and the persistent-storage
requirement without claiming a deployed service or incurring a new resource.

Adversarial review found that a request-ID header on the token response could
echo authorization material. The exchange now drops that header regardless of
success or failure. Stop qualification checks the durable original agent as
well as the Paper session, retains nonterminal and errored replies, and allows
only an explicitly confirmed retry of the original request identity. These
checks prevent an ambiguous cleanup response from creating a false stopped
claim or a fresh execution allowance.

Actual controlled browser tests cover the callback, separate browser sessions,
escaped provider text, start/stop confirmation, slow/revoked/malformed responses,
mobile presentation, a real file download and network-denied independent replay.
Separate POST receipts are retained because a subsequent active-session read
cannot prove that a missing session stopped. The [dated acceptance record](docs/circuit/READINESS.md)
preserves the source, failed development checks and corrections, final CI and
the distinction between synthetic qualification and still-unperformed genuine
provider/hosted qualification.

# Circuit continuation: 5 December 2026

The initial public authorization probe accepted `control-tower` with the exact
numeric-loopback callback and returned HTTP 400 `invalid_request` when that same
development ID was paired with the dedicated production callback. A later
source-bound probe established the separate production registration:
`control-tower-prod1` with the exact current hosted callback returned HTTP 302.
Development remains accepted, while both crossed ID/URL pairs are rejected.
Completed linking and hosted acceptance remain separate from registration entry.
The current partner OpenAPI is still API 0.1 with the previously reviewed digest.

The official SDK describes outbound HTTPS, process/event identities and a stop
operation. A bounded, no-money-action evidence-feedback agent is prepared for
type qualification against the actual pinned declarations. Its incomplete
proposal can only consume a bound UNKNOWN/UNSUPPORTED + WAIT response. SDK
process identity has not been equated with a partner session, and no genuine
consumed-feedback claim follows from controlled tests or typechecking.

App Platform's ephemeral filesystem cannot retain the existing qualification
ledger safely. Hosted preparation therefore uses transactional PostgreSQL,
keeps the original global allowance, checks authority before opening the
listener, and rechecks session authorization after asynchronous admission and
before provider dispatch. A restart forgets permits but must preserve consumed
requests and unresolved attempts. Deployment and genuine hosted acceptance
remain explicit gates.

At this checkpoint there have been zero authenticated provider qualification
requests and zero genuine Paper starts in this continuation. Controlled tests
remain labeled synthetic. Final demo integration is deferred.

The published preparation at `670e3445ab77a5e06d02264daef8adcdab397515`
subsequently passed the actual official-declaration entry/client typecheck,
955 root tests and 11 PostgreSQL 17.12 container tests with verified TLS. Its
controlled Circuit browser passed 33 checks; the public distribution passed
389 checks, including actual Circuit evidence import/download/replay across
the native views without changing treasury balances. These results do not
establish a provider account or Paper process. The SDK experiment also exposed
an unresolved ordering dependency between a running process identity and
delivery of its scoped credential. The controller remains unmounted until a
supported bootstrap and the private admission adapters are qualified.

## Circuit operational hardening — 5 December 2026

An actual integrated-browser review found that the hosted Circuit page initially
kept observations in a separate service shell while the native public views
required file import. The hosted page now derives the native Control Tower
layout from its verified release, with a separately bound manifest. Controlled
browser execution proved that Agents, Operations and Activity consume the
authenticated service cache directly, without provider polling or an export/import
bridge. Session expiry clears those private slots, and a fresh login can accept
revision zero without retaining the previous operator's observations. The
combined local source passed 979 root tests and 23 native hosted-browser checks;
these remain controlled results, not genuine Circuit activity.

Independent process tests exposed a second lifecycle issue: a successful Paper
start could remain active after operator-session loss while another start was
admitted. Both durable ledgers now hold new starts until confirmed cleanup, under
the same atomic admission transaction. The original owner can still issue an
explicit stop after a GET reports stopped if the durable cleanup response is
missing. A new login receives an outstanding count and does not inherit another
session's authority. Session-loss recovery remains held until separately qualified;
deleting or restoring an allowance is not recovery. The executed failures and
fixes are preserved in [the runtime hardening record](docs/circuit/RUNTIME_HARDENING_2026-12-05.md).

Deployment inspection established that the dedicated DigitalOcean app currently
contains only its free static component, with no reusable managed database shown.
The proposed fixed service and observed PostgreSQL quote add $20.15/month before
tax or usage; no paid resource was created. Restricted container preparation and
CI image execution keep the operational service separate from the local treasury
executor. A further review identified that root-level browser assets could drift
when the independent static release advances. The hosted page now keeps its
entire browser/evidence graph under a pinned `/circuit/` namespace. A subsequent
25-check browser run substituted incompatible root assets and still completed
the authenticated flow, while leaving the exact callback unchanged. Registration entry is confirmed for
both exact app-ID/callback pairs, while genuine linking and Paper qualification
still require the operational environment and owner approval. Final demo work is
deferred.

## Circuit session recovery — retained CI failure and correction

The combined push CI at `37a57eba90a02f92227e9bec7eed3d09474045ab`
passed 980 root checks, 13 PostgreSQL checks, actual restricted-container checks,
33 controlled Circuit browser checks and 389 public-distribution checks. Its
native hosted-browser step then failed after 16 successful checks: a delayed
cached session read could leave the sign-in form visibly usable while its submit
handler declined the busy request. No second login POST was sent. The parallel
PR run passed, confirming that a timing-dependent pass could miss this defect.
The failed push and original acceptance bytes remain retained.

A test-only source deterministically held the cached session response and
reproduced the enabled-control failure. The product now renders its busy state
immediately, disables password entry and submission until the session check
settles, and renders submission progress immediately. The same controlled
browser run passed 28 checks, including one successful recovery login after
release. No assertion timeout, retry, authorization, provider request or financial
semantics were relaxed. Exact source identities and original red/green captures
are in the [session recovery record](docs/circuit/evidence/2026-12-05-continuation/session-recovery/retention.json).
Final combined CI and hosted provider qualification remain separate gates.

The subsequent combined source `c3a34bd406a87af398b80a7ef1719781afc7182a`
passed its complete push and PR verification: 980 root tests, 13 PostgreSQL/TLS
checks, nine restricted-image checks, 33 Circuit browser checks, 28 native hosted
checks, 389 public-build checks, 279 local-EVM Control Tower browser checks and
100 native external-agent browser checks. Actual downloaded packages replayed
with networking denied, and the tampered package was rejected. The public SDK
type check passed separately. The [F5.1–F5.4 acceptance record](docs/circuit/F5_1_4_READINESS_2026-12-05.md)
binds these results to that exact source and retains the earlier failure. Genuine
Circuit use remains zero, hosted operation remains held, and the later static
release requires its own actual delivery acceptance.

## Public replay usability during Circuit release review

The actual connected browser reported `PUBLIC_REPLAY_TIME_LIMIT` on public
source `084cc9f`, including after a deliberate reload. Financial results remained
unavailable. The earlier successful controlled and public-delivery runs are
preserved; they do not erase this later browser-specific finding.

Bounded profiling found repeated strict parsing of already owned immutable
records within nested replay calls. A narrow private-helper change preserves
validation at every unknown-input boundary and leaves all financial, digest,
chronology and settlement checks intact. The clean reviewed local candidate
`c0d7a12` reduced controlled cold Chromium startup from 9.588 to 7.181 seconds;
its complete Node replay and both checkpoint outputs matched the baseline byte
for byte. Four focused mutation and malformed-input tests passed. A prototype
mismatch in an initial test expectation is retained as a development finding,
not a financial mismatch. The 45-second bound was not increased.
The exact clean candidate subsequently passed `npm run verify`: 984 tests,
zero failures and zero skips, with all type and generated-asset checks passing.

The [source-bound performance record](docs/control-tower/PUBLIC_REPLAY_PERFORMANCE_2026-12-05.md)
separates controlled measurements from the unresolved operator-browser result.
Published-source CI and actual released-browser acceptance remain required.
This changes no Circuit authority or demo narrative, and it establishes no
genuine provider activity. Local qualification remains possible without cloud
spending once the service runs on the operator's own registered loopback host.

## Native Gateway preparation and shared financial coordination

The F7.1 integration at `1e229a12a95ab87c0242901be6a6666f2aa85ac7` exposed
complete unsigned transaction material from pinned Gateway's native preparation
cache. Its ordinary quote response alone did not contain the exact target,
calldata and native value needed for independent complete-action assessment.
The reviewed local adapter preserves those native bytes and submits a bounded,
versioned envelope through the existing proposal capability. Provider hashes,
quote IDs and display estimates do not establish financial support or identity.

The actual first native action quoted
`398784096490231969549054` raw TEST-OUT, above the owner's
`396000000000000000000000` minimum, but encoded only
`386820573595525010462582`. Control Tower reported the
`9179426404474989537418` protection gap. The real strategy consumed that denial
and obtained a fresh native action with a sufficient encoded minimum, while the
owner policy stayed unchanged. Exact external execution, independent observation
and canonical settlement subsequently closed the 400,000 TEST-IN commitment
without releasing another agent's 200,000 TEST-IN hold. These are disposable
local test assets and source-bound observations, not live trading or loss figures.

The compiled upstream Hummingbot strategy, deterministic Condor routine and
independent clients reused one financial authority and capital lane. A separate
adapted native cached-execution experiment also settled successfully; its
transaction and environment remain distinct. The Condor model path stopped at
an actual read-only runtime-state error before a model turn and remains blocked.
The [acceptance report](docs/open-agents/ACCEPTANCE.md),
[Gateway integration guide](docs/open-agents/GATEWAY.md) and
[original evidence](docs/open-agents/evidence/f71-2026-12-06/acceptance.json)
retain exact source, CI, quantities, independent replay, failures and limitations.
Source delivery does not enable public deployment or release-reference promotion.
