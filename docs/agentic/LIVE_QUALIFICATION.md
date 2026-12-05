# Live Uniswap qualification — 3 December 2026

This continues the existing Outcome Contracts implementation in PR #47. The
earlier controlled lifecycle remains a separate, retained result. Live quote
acquisition, source-qualified public semantics, current account prerequisites,
public execution and hosted deployment are distinct checkpoints.

## Source-bound live captures

The existing GitHub Actions secret is mapped only into the bounded acquisition
step. The dedicated workflow runs on a reviewed, newly created qualification
branch. It rejects reruns and previously used branches before credential
injection. Permissions are read-only; publication review and offline replay run
in a later step without that secret. There is no recurring trigger, signing,
approval, broadcast, custody or recovery capability.

| Capture | Actual source | Actual API / public RPC attempts | Observed result |
|---|---|---:|---|
| Earlier credential check | [run 47178018659](https://github.com/denchik37/aftercheck/actions/runs/47178018659) | 1 / 0 | Existing successful mainnet quote check, counted conservatively; its original response was not retained |
| Phase 01 | [`c6dd1f64`](https://github.com/denchik37/aftercheck/commit/c6dd1f64a9a1d94911638909d25663acea4e198a), [run](https://github.com/denchik37/aftercheck/actions/runs/47198552715) | 2 / 28 | Genuine Sepolia quote and approval inspection; pending permit prerequisite; block-bound deployment observations |
| Phase 02 | [`4e14a875`](https://github.com/denchik37/aftercheck/commit/4e14a875f106f27a3fa5667684e4eab9725afeed), [run](https://github.com/denchik37/aftercheck/actions/runs/47200732177) | 2 / 17 | Genuine embedded calldata exposed byte-form `0x00` value normalization bug; account and linked-library observations retained |
| Phase 03 | [`fab97551`](https://github.com/denchik37/aftercheck/commit/fab9755140b3eba3a2681aeda60df4d269537b23), [run](https://github.com/denchik37/aftercheck/actions/runs/47201462182) | 3 / 5 | Exact unsigned `/swap` response retained; one V3 command plus API metadata; direct public simulation returned `RPC_REMOTE_ERROR` |
| Phase 04 | [`6c9246c1`](https://github.com/denchik37/aftercheck/commit/6c9246c1e20b3dc45c61b72f04702fbcef003c50), [run](https://github.com/denchik37/aftercheck/actions/runs/47206741362) | 3 / 25 | Genuine quote and full supported action; public-v2 runtime/state checks pass; original deadline violation produces DENY |

Confirmed cumulative use is **11 of 25 API requests** and **75 of 150 public
RPC requests**. Remaining capacity is **14 API / 75 RPC**. All ten retained API
requests returned HTTP 200; the earlier one-request credential check is counted
separately. Of the 75 public RPC attempts, 74 succeeded and one phase 03 call returned
an explicit RPC error. See the [reconciled accounting](evidence/live-2026-12-03/request-accounting.json).
No public transaction or approval was submitted and no additional provider
expenditure was authorized.

The original downloadable artifact bytes and per-file publication manifests are
preserved under [live evidence](evidence/live-2026-12-03/archive-index.json).
Each ledger reserves a request before dispatch. HTTP failures, RPC errors,
timeouts and interrupted reserved attempts consume budget. Separate grants must
account for previous use; changing a process or output directory does not create
additional authorization. The workflow's single-use branch rule and disjoint
grant accounting complement the local file lock. Neither is a general distributed
quota service.

## Actual route and preparation

The public documentation account `0xd8da6bf26964af9d7eed9e03e53415d37aa96045`
was used only as a read-only feasibility input. It is not represented as an
Aftercheck or owner-controlled account. The policy minimum of one output raw
unit is explicitly illustrative; it is not an owner-approved financial floor.

| Identity | Observed and reviewed value |
|---|---|
| Network | Ethereum Sepolia, chain `11155111` |
| Router | Universal Router `2.1.2`, `0x7e4f6c5e954da5c61b3423d81e2277431ac043f3` |
| Input | Test USDC, `0x1c7d4b196cb0c7b01d743fbc6116a902379c7238` |
| Output | WETH, `0xfff9976782d46cc05630d1f6ebab18b2324d6b14` |
| Pool | `0x3289680dd4d6c10bb19b899729cda5eef58aeff1`, fee `500` (0.05%) |
| Input amount | `1000000` raw; observed USDC precision 6 |
| Phase 01–03 quoted output | `21125952288670` raw; observed WETH precision 18 |
| Phase 04 quoted output | `21125897313699` raw = `0.000021125897313699` WETH |
| Phase 01–03 API minimum | `21020322527226` raw |
| Phase 04 API minimum | `21020267827130` raw = `0.000021020267827130` WETH |
| Route | CLASSIC, one V3 pool, wallet payer, zero native value |

The quote request pins the router header and V3 protocol, exact input, recipient
and wallet funding. The [official quote reference](https://developers.uniswap.org/docs/api-reference/aggregator_quote)
does not guarantee one command merely from protocol filtering. Phase 02's
embedded transaction actually contained `0x0004`: V3 swap and native sweep.
That complete action remains outside this profile.

Phase 03 used the [official `/swap` construction endpoint](https://developers.uniswap.org/docs/api-reference/create_swap_transaction)
with the exact retained quote, simulation disabled for inspection, and no optional
SAFE sweep. It returned one `0x00` command and a six-field V3 input: exact input,
recipient, minimum, 43-byte path, `payerIsUser=true`, and an empty hop-price array.
The complete 602-byte calldata includes a 22-byte outer trailer: `756e69780000`
plus the 16 bytes of the retained quote ID. The public profile explicitly parses
this observed format, checks its quote identity in preflight, and retains the
entire original data in the prepared digest and external transaction binding.
It never removes or rewrites returned bytes. There is no claim of a formal API
guarantee that every future response will use this trailer.

The original Phase 03 evaluator rejected that trailer. The revised parser is
enabled only by the explicit versioned public capability. Its default legacy
behavior remains unchanged. A separately executed controlled EVM experiment
compares canonical data and the complete tagged data from identical initial
state; both exact token effects and all three receipt events must agree. Gas
cost equality is not claimed. See [source review](PUBLIC_PROFILE_SOURCES.md).

The Phase 03 API returned a deadline one second later than requested. Five seconds
of request headroom were added, but the actual Phase 04 response still did not honor
the requested boundary: request `1796335026`, encoded deadline `1796335032`, original
policy expiry `1796335031`. The retained preflight therefore returns **DENY**.
The [official field documentation](https://developers.uniswap.org/docs/api-reference/create_swap_transaction)
describes an absolute Unix deadline; this capture is evidence of a mismatch with
that requested behavior, not a basis for claiming the cause inside the service.
A future shorter owner validity window may remain incompatible. The adapter does
not change policy expiry or rewrite the returned transaction. No additional public
request was made just to obtain a favorable result.

## Latest exact public preflight

Phase 04 froze its illustrative operation before quote acquisition and retained the
original twenty artifact files plus publication manifest. Source and artifact
identity are in the archive index; the action's prepared digest is
`0x6c57cd74242cbeab538f60fb950cc0c41a95de828d47a408aba32e80bf4a046e` and full calldata
digest is `0x7887a8f83eaa46b9cd25ec0130f86de5a38c1d57403c4134b9e9db4bf2e3a99c`.
The canonical observed block is `12265421` (`0xbb27cd`), hash
`0xbed8ee11171cf8fdff4fa36a3caec5e02600db15ac8192995c9e9766de7c33e7`.

All 25 reads completed. Current sender code, six core runtimes, USDC implementation
and linked library, proxy caller/admin restriction, pause/blacklist conditions,
input balance and USDC 6/WETH 18 precision checks passed. Input balance was
`2818215990` raw; both allowance layers were zero. There was no simulation request
in this unsigned inspection and no transaction registration or receipt.

The complete original action is decoder-supported. Its deadline check is VIOLATION;
its simulation, permit/allowance prerequisites and stronger transaction-boundary
approval policy remain UNKNOWN. The coherent policy violation survives those
unknowns, so preflight is DENY. The execution outcome remains unavailable/unknown
and partial because no execution occurred. These are separate conclusions.

## Public runtime and token qualification

The corrected [runtime comparison](evidence/live-2026-12-03/proofs/public-runtime-qualified.json)
passed 24/24 offline checks against the unchanged Phase 01 observations. The
[initial failed Permit2 comparison](evidence/live-2026-12-03/proofs/public-runtime-initial-failed.json)
is retained. Recompiling the exact public verified compiler input resolved that
mismatch; executable differences were not ignored. The separately compiled
[USDC linked-library comparison](evidence/live-2026-12-03/proofs/public-signature-library-qualified.json)
matches Phase 02's actual code.

Qualification pins complete deployed runtime hashes. Compiler-declared
immutables are checked explicitly. Published factory/pool artifacts have a
documented relocation comparison, and USDC/library source reproduction retains
documented metadata-only exceptions. These limitations are part of the proof,
not hidden exclusions in the runtime pins used during financial evaluation.

PublicNode supported the required EIP-1898 code, call and storage selectors,
canonical rechecks, a finalized-header observation and a hash-scoped proxy
upgrade-log query at the observed recent blocks. This does not establish archive
availability at arbitrary older blocks, consensus, source authenticity or future
provider availability. No historical failure falls back to `latest`.

The public revision `sepolia-usdc-weth-500-2026-12-03.v1` is available only through
explicit v2 preflight/evidence records. Legacy v1/null records keep the earlier
registry view. The complete [token-boundary contract](PUBLIC_TOKEN_BOUNDARY.md)
requires parent and containing-block implementation/library pins and an empty
complete block-scoped upgrade query. An upgrade-and-restore in the block remains
unsupported. This is a conservative source/provider continuity argument, not a
cryptographic state proof or arbitrary balance attribution.

## Compatibility, replay and current limits

The four original controlled v1 packages and original live Phase 01/03/04 packages
replay unchanged with the new registry gates. Phase 02 is an explicit exception:
its original malformed-quote report requires acquisition source `4e14a875` after
the actual `0x00` parser bug was corrected. Current replay rejects a supplied
report that differs from recomputation; original bytes remain untouched.

```bash
npm ci --ignore-scripts
npm run verify
npm run demo:outcomes
node --import ./scripts/offline-guard.mjs --experimental-strip-types bin/outcome.mjs replay docs/agentic/evidence/live-2026-12-03/phase-04/outcome-package.json output/live-replay
```

The last command returns exit 3 for the retained incomplete result. PowerShell
uses the same `node` command and `npm.cmd` for npm. Replay performs no acquisition.
For the original Phase 02 report, use a separate checkout at its exact source and
run that checkout's CLI with an absolute path to the unchanged phase 02 package
in this later evidence archive. That archive path did not yet exist at the
acquisition revision; alternatively, copy the package without modifying it.
Do not edit the supplied report to make it pass.

Durable [lineage and settlement ports](LINEAGE.md), the
[owner-input generator](TESTNET_PREPARATION.md), and the actual
[browser/CLI guide](OUTCOME_CONTRACTS.md) are implemented. The reference account
had zero token-to-Permit2 and Permit2-to-router allowances in Phase 02. An API
approval suggestion is not an observed approval, and its unlimited ERC-20 amount
is not adopted as a recommended spending limit.

The remaining prospective operation requires an explicitly selected externally
controlled test account, original owner policy, freshly acquired action and
separately authorized external prerequisites/execution. No feasibility package
is ready-to-broadcast owner calldata. Public execution and deployed application
acceptance are not established by these read-only or controlled-local results.

## Source and execution-review failures retained

The earlier phase 03 Verify CI run
[47201462006](https://github.com/denchik37/aftercheck/actions/runs/47201462006)
passed its Node and browser jobs but failed the controlled EVM job: an actual
Anvil inclusion timestamp was one second earlier than the host-recorded preparation.
The verifier correctly rejected that chronology. The harness correction explicitly
schedules the next real local block after the frozen times; it does not rewrite
observations or relax the verifier. A separate actual Anvil negative control
reproduces the skew before verifying corrected inclusion.

The phase 04 Outcome browser run exposed a contradictory harness assertion: it
expected a visible refresh-refusal alert and then required that alert to be hidden.
The corrected assertion requires the exact visible error and equality of the
entire original bound record. These failures and final correction results remain
separate source-bound records. They consume no additional public request budget.

## Final engineering acceptance

The later correction source `4f599c40955634999b84d8f7b6e813e9a443b607` passed
[complete Verify CI](https://github.com/denchik37/aftercheck/actions/runs/47208404405) and independent clean local acceptance: 602 Node tests,
one actual clock regression, four actual controlled swaps, four fresh complete
package replays, and 59 browser checks/eight downloaded-package replays. All public
capture bytes and financial evaluator semantics remained unchanged by the harness
repair. The [full acceptance record](ACCEPTANCE.md) separates earlier source-proof
and historical-browser runs from final-source checks. No extra public request
was consumed by verification.
