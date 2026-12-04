# F1 checks reused by F2

Baseline inspected: `d59a3534a26c7711f9750ccdf9f4084af2316f10` on
4 December 2026. This maps actual implemented checks to their source and existing
regressions. A check's presence is not a claim that every external observation is
complete, current, or publicly releasable. F2 adds observation/comparison/reporting
around these interfaces; it does not introduce another financial evaluator.

## Per-operation admission map

| Required invariant | Shared implementation | Existing regression evidence |
| --- | --- | --- |
| Exact policy/intent identities, raw integers, revisions and bounded times | [outcome-contracts.ts](../../src/outcome-contracts.ts): `parseOperation`, immutable records and domain identities; [outcome-engine.ts](../../src/outcome-engine.ts): intent checks | [outcome-contracts.test.mjs](../../test/outcome-contracts.test.mjs): independent SHA-256 oracle, amounts above 2^53, mutation/revision rejection, strict JSON |
| Request/quote account, chain, recipient, assets and exact input agree | [outcome-quote.ts](../../src/outcome-quote.ts): `inspectQuote`; engine quote checks | [outcome-engine.test.mjs](../../test/outcome-engine.test.mjs): request/quote identity mismatches, unsupported routing, fees and multiple recipients |
| Actual route is one admitted V3 hop | `inspectQuote` validates the complete route shape; [outcome-deployments.ts](../../src/outcome-deployments.ts) supplies reviewed pool/fee/token identity | Engine split/multihop/non-V3 cases; [outcome-live-integration.test.mjs](../../test/outcome-live-integration.test.mjs): actual fee-100 selection and no fallback-pool state reads |
| Explicit release profile and runtime identity | `qualifiedOutcomeDeployment`, `parsePreflightState`, `assessPreflightState` in [outcome-preflight-state.ts](../../src/outcome-preflight-state.ts) | [outcome-public-boundary.test.mjs](../../test/outcome-public-boundary.test.mjs): immutable revision, legacy isolation, runtime/implementation drift, separate fee-100 entry |
| Complete version-specific entry point, commands and ABI | [outcome-router.ts](../../src/outcome-router.ts): `decodeOutcomeRouter`, canonical re-encoding | [outcome-router.test.mjs](../../test/outcome-router.test.mjs): old five-field ABI, unknown commands/flags, extra inputs, aliases, offsets, padding, path lengths and trailing bytes |
| Exact payer, recipient and native value | Shared decoder resolves sender sentinel and requires user funding; engine binds sender/target/chain and zero native value | Router alias/payment tests; engine wrong sender/router/recipient and nonzero native-value tests |
| Separate prepared action corresponds to the retained quote | `validatePreparedAcquisition`, `preparationSimulationRequested` and engine `quotePreparedCorrespondence` | Live-integration provenance, unsigned-inspection, separate simulated preparation and retained-byte tests |
| Metadata is explicitly qualified, exact and associated with the quote | Decoder public metadata opt-in plus engine `quoteMetadata` | Router wrong/short/extended/duplicated metadata cases; live-integration exact quote-ID correspondence |
| Owner minimum, actual encoded protection, quote and input bounds remain distinct | Engine financial checks; additive `effectiveOutcomeOutputProtection` in shared router module | [outcome-output-protection.test.mjs](../../test/outcome-output-protection.test.mjs): independent integer predicates, upward rounding and overflow boundaries; engine favorable-quote/insufficient-protection case |
| Freshness and actual deadline use captured time | Engine `quoteFreshness`, `operationExpiry`, `deadline`; preflight state chronology/freshness | Engine captured-time cases; live-integration actual returned deadline/headroom regressions |
| Account, allowance, token and proxy assumptions are observed separately | `assessPreflightState`; [outcome-token-boundary.ts](../../src/outcome-token-boundary.ts): proxy/code, transfer eligibility and boundary observations | Public-boundary missing proxy inputs, malformed booleans, implementation/library drift, decimals and same-block upgrade cases |
| Maximum executable debit derives from the admitted full action | Shared decoder's positive uint160-bounded exact input; [outcome-action-ports.ts](../../src/outcome-action-ports.ts) consumes evaluated semantics | [outcome-action-ports.test.mjs](../../test/outcome-action-ports.test.mjs): immutable scoped debit, expired/superseded assessments, uncertain attempt and conservative settlement facts |
| Acquisition has fixed endpoints, safe errors and finite resource limits | [outcome-trading-api.ts](../../src/outcome-trading-api.ts); [outcome-request-budget.ts](../../src/outcome-request-budget.ts) | [outcome-trading-api.test.mjs](../../test/outcome-trading-api.test.mjs): fixed origin/version, redirects, byte/time bounds, credentials, signatures and budget concurrency; request-budget/live-integration durable dispatch tests |
| Offline evaluation recomputes findings and rejects imported qualification | [outcome-package.ts](../../src/outcome-package.ts); [outcome-lineage.ts](../../src/outcome-lineage.ts) | [outcome-package.test.mjs](../../test/outcome-package.test.mjs): resealed tampering, forged supplied reports/registry, strict import and child-process network blocking; lineage revision/attempt tests |

No missing essential check was identified merely because the implementation uses
different names from a design interface. F2 must reuse these checks and maintain
their historical version boundaries. An incompatible action must encounter the
same F1 rejection/unknown/unsupported finding during a new per-operation check;
a monitor report cannot grant admission or alter the trusted registry.

## Boundaries that must remain visible

**Compatibility and financial policy are different results.** A decoded action
can fit the release's protocol semantics while its output floor violates the
owner's minimum. Conversely, unavailable runtime/identity evidence cannot be
replaced with a price comparison or a previous compatible observation. F1's
required unknown, unsupported and conflict findings cannot become a favorable
preflight through F2.

**Legacy report values retain their meaning.** Existing v1
`encodedOutputProtection` and `effects.encodedMinimumRaw` refer to their original
ABI-field comparison. The additive effective-protection interface includes the
hop-price constraint. F2 must not retroactively upgrade an earlier denial using
that stronger additive interpretation. See
[the source review](../agentic/UNISWAP_SOURCE_REGISTER.md).

**A quote and its embedded transaction have separate support.** An otherwise
supported one-hop quote may contain a SAFE sweep in its embedded transaction.
A separately retained `/swap` preparation can be supported without changing the
earlier response bytes. No extra command may be removed to manufacture support.
The actual metadata, deadline, payer, target and native value remain checked.

**Approval and simulation are prerequisites, not execution evidence.** Current
hash-bound allowance observations, returned approval advice, permit requirements
and a simulation request are separate facts. Signing and approval execution stay
outside the verifier. Missing observations remain explicit. Actual gas cost is
distinct from an API estimate; no absent owner gas cap may be invented.

**Transport ambiguity must not be overclassified.** The inherited adapter's
bodyless HTTP 404 code establishes that no quote was returned, not the exact
upstream cause. HTTP 422 cannot distinguish construction failure from simulation
failure without additional safe evidence. See [external references](EXTERNAL_REFERENCES.md).

**Profile and environment identities remain separate.** The public fee-500 and
fee-100 revisions retain different pool pins. The local controlled profile is
not public-testnet evidence. Imported evidence cannot add a deployment or select
the latest interpretation for an older record. A supported alternate route is
reported explicitly rather than silently substituted for the chosen baseline.

**Historical replay does not refresh anything.** F1 evaluation receives explicit
captured times and retained state. F2 should reproduce those findings, then show
observation age/supersession as separate context. It cannot replace current F1
checks, authorize handoff, settle a reservation, or change an outcome's finality.
The original preflight evaluation and later execution-evidence acquisition can
have different times. A report that includes receipt, actual-gas, or finality
observations must retain that distinction. Source acquisitions later than the
chosen F2 comparison time are a chronology conflict, not fresh compatible proof.

## Focused reproduction

The following command exercises the mapped financial, profile, provenance,
package and extension-port boundaries using repository-controlled inputs. It
does not acquire quotes or send public-chain transactions:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test \
  test/outcome-contracts.test.mjs test/outcome-router.test.mjs \
  test/outcome-engine.test.mjs test/outcome-live-integration.test.mjs \
  test/outcome-public-boundary.test.mjs test/outcome-package.test.mjs \
  test/outcome-action-ports.test.mjs
```

The consolidated F2 readiness record identifies its final source, complete
regression/CI results and remaining fresh-observation gate. This focused mapping
does not replace those gates or claim hosted deployment.
