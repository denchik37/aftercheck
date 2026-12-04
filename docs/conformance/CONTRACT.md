# F2 library and downstream contract

F2 is additive to the pinned F1 candidate. Its imports reuse F1 parsing,
canonicalization, registry, Trading API request building, prepared-action decoding,
preflight and reconciliation. No F1 contract, digest, journal event, financial
decoder, debit bound or settlement port changes in this feature.

## Module ownership

| Module | Responsibility |
| --- | --- |
| `conformance-contracts.ts` | Versioned F2-only schema/types and status dimensions |
| `conformance-baseline.ts` | Release-derived baseline, strict local qualification and F2 digest domains |
| `conformance-observation.ts` | Original F1 input validation, provenance, transport consistency and strict observation identity |
| `conformance-compare.ts` | Pure deterministic comparison and diagnosis; calls F1 `evaluateRecord` and `decodeOutcomeRouter` |
| `conformance-package.ts` | Canonical export, full recomputation and manifest verification |
| `conformance-presentation.ts` | Typed view adapter, Markdown and inert self-contained HTML |
| `conformance-probe.ts` | Explicit bounded acquisition, grant and durable request accounting |
| `conformance-io.ts` | Bounded local regular-file import and new-directory export |
| `bin/conformance.mjs` | On-demand operator workflow; only `probe` imports acquisition |

All paths above are under `src/` unless stated otherwise. The core package graph
contains no database, scheduler, wallet, coordinator or browser gateway.

## Entry points

```ts
createConformanceBaseline(profileRevision: string): Promise<ConformanceBaseline>
observeOutcome(originalF1Input: unknown, options: ObserveOptions): Promise<ConformanceObservation>
compareConformance(baseline: unknown, observation: unknown, previousObservation?: unknown): Promise<ConformanceReport>
exportConformancePackage(baseline: unknown, observation: unknown, previousObservation?: unknown): Promise<ConformancePackage>
replayConformance(artifact: unknown): Promise<ConformancePackage>
conformancePackageFiles(artifact: unknown): Promise<Record<string, string>>
compatibilityView(report: ConformanceReport): CompatibilityView
probeConformance(profileRevision, requestTemplate, limits, context): Promise<ConformanceProbeResult>
```

`compare` and `probe` are aliases of their corresponding named functions.
See the actual exported TypeScript signatures for precise option shapes.
`ObserveOptions` requires an ID, provenance, explicit comparison Unix seconds and
maximum age. It may retain source SHA, attempts, safe error projections and a
superseding observation identity. The source remains an unchanged original F1
package or record. Supplied F1 packages are replay-verified before F2 use.

Provenance is one of `RETAINED_TRADING_API`, `FRESH_TRADING_API`, `CONTROLLED_EVM`
or `SYNTHETIC_FIXTURE`. Chain/source consistency is enforced. An injected test
transport must be synthetic. Provenance and local timestamps are still producer
claims, not cryptographic source authentication or proof of owner consent.

`probeConformance` requires a context containing the private API key, exact F2
grant and durable ledger path. The default template is normal simulated
preparation, no approval query and 50 bps requested slippage. Resolved limits
default to two API calls, zero RPC, a 10-second per-request timeout and the existing
F1 API response bound. A grant must state all resolved fields explicitly. Slippage
and the requested deadline are request parameters; the shared F1 interpreter
checks the actual returned preparation against frozen intent and policy.

## Identities and replay

Every F2 artifact uses a versioned schema. The evaluator is
`aftercheck-conformance/1.0.0`. New identities hash canonical JSON using SHA-256
with the domain `aftercheck.conformance.<kind>.v1`. The baseline also includes the
unchanged F1 registry-entry digest and original F1 qualification source
`d59a3534a26c7711f9750ccdf9f4084af2316f10`.

Replay validates the exact locally generated baseline, observation identity,
source package, manifest and every supplied report field. It recomputes both F1
and F2 results rather than trusting a producer's verdict. Updating every outer
digest cannot make a fabricated report authentic. Hashes detect content changes;
they do not independently authenticate the API, RPC provider or local chronology.

Derived Markdown renders upstream values as literal text, including image/link
and code-fence control characters. HTML separately escapes its values and forbids
remote resources. Original source strings and canonical JSON reports/packages
remain unchanged. Reproduce convenience-file bytes with their named source
revision; a presentation safety fix is not a new financial interpretation.

The F2 report records the original F1 preflight and outcome without changing
their historical evaluation context. Its separate `outcomeAcquiredAt` prevents a
later receipt from being described as available at preflight time. A requested
comparison before any retained acquisition is explicitly conflicted. Receipt gas
cost, finality and outcome findings are only attributed at a coherent later
comparison time. The old F1 report itself is retained for historical inspection.

## F1/F2 boundary

F1 remains the sole admission and financial authority. F2 always reports:

```json
{"executionAuthority":"NONE","currentOperationAdmission":"NEVER_FROM_MONITOR"}
```

An affected new action encounters F1's own router, runtime, proxy, metadata,
identity and state checks. Monitor incompatibility does not write a global ban
list or mutate admission. A new reviewed registry revision requires an explicit
source change and its own qualification/tests. Imported evidence cannot do this.

The comparator distinguishes a preparation that violates the exact frozen input
from a correctly decoded action that merely violates an owner financial bound.
The former is an identity incompatibility; the latter retains its original F1
policy denial without inventing a protocol regression. Recovery from runtime or
version drift is an observed semantic change, not ordinary market variation.

The supported fee-100 and fee-500 pool identities stay separate. A coherent
observation of the other reviewed pool is expected variation. A historical quote
paired with state explicitly pinned to the wrong pool is a conflict, even if a
later release added the quoted pool.

## F3 and F4 handoff

F3 consumers should use the existing F1 operation, assessment, exact prepared
identity, maximum debit and settlement facts. F2 does not create, renew, release
or settle capital reservations. A monitoring report cannot become a fresh F1
assessment, replace a matching execution or close an uncertain attempt.

F4 may consume `compatibilityView(report)` or its serialized
`compatibility-view.json`. Keep the six dimensions, explicit selected and observed
profile, provenance, time context, original F1 result, finding actions and both
authority fields visible. Never compress them into a single green status. The
isolated `compatibility.html` provides a tested current presentation; integrating
it into a common application shell is separate F4 work.

F1 historical exports remain replayable in the existing browser and CLI. F2
exports contain original evidence and must receive its privacy classification.
Do not upload account-associated packages to a public F4 deployment merely to
populate a screen.

## Deliberate scope choices

- A bounded JSON portable artifact avoids a second archive parser and imported
  executable resources. Deterministic human views are derived from that package.
- The standalone Compatibility view preserves the existing shared shell and
  browser asset budget. It is not a new hosted application.
- Bodyless HTTP failures retain ambiguous diagnoses; only bounded documented
  error fields justify narrower classifications.
- The first meaningful fresh probe can acquire a quote and preparation with
  zero RPC. It cannot establish current runtime continuity, and no favorable
  current F1 handoff is implied. A stronger runtime claim requires a separate
  complete authorized collection.
- There is no continuous polling, automatic migration, hidden recovery, new
  backend or dependency added to the core runtime.
- File export uses an exclusive new-directory claim and an incomplete-publication
  marker, rather than a directory rename that can replace an intervening empty
  target on POSIX. Complete staging survives a publication failure. This design
  prioritizes truthful completion and non-replacement over all-files atomicity.

These choices are reflected in the schemas, acceptance tests and readiness
claims. They do not broaden F1's qualified financial semantics.
