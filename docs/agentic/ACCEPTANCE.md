# Outcome Contracts acceptance

**Product upgrade dated 3 December 2026.** This record separates implemented
behavior, executed checks, real controlled observations and unqualified public
integration. Final source/run links are maintained in [READINESS.md](READINESS.md).

## Executed foundation and regression checks

The authenticated baseline was main
`0f837b3188ac9c888cb38f50939cf351653753dc`. Fresh installation, baseline verification
and the retained historical demo passed: **346 tests, 346 pass, zero failures or
skips**. The baseline GitHub Verify and Optional CRE runs are linked in readiness.

The complete functional source checkpoint is
`f7f91857ae4e0c912d29f6959262f04ee04c7164`, tree
`1241753a9d19079a90d7fc5c50a8773497157bdf`. Its working-source verification completed
**513 tests, 513 pass, zero failures or skips** with Node 24.22.3. TypeScript and
deterministic browser-asset reproduction also passed. The retained complete
controlled replay passed for all four independent cases. The same revision then
passed fresh-install verification and actual EVM execution from a detached clean
checkout. After refreshing all retained packages, clean checkpoint
`ded5bf1c0a2084da25f54aed074c2fa135a43ce4` passed 513/513 again; its
[actual log](evidence/final-records-verify.txt) is retained. Exact-source GitHub CI
is separate evidence, not inferred from those local runs.

| New focused suite | Executed tests | Material coverage |
|---|---:|---|
| Router command decoder | 24 | Independent encoding, all 2.1.2 fields, canonical layout, flags, extra commands, payer/recipient/path constraints, exact arithmetic. |
| Trading API transport/parser | 20 | Official-contract fixtures, fractional metadata, malformed/duplicate JSON, auth/rate errors, deadlines, cancellation, bounded streaming, attempts, credentials/signatures. |
| Immutable contracts | 19 | Raw uint256 boundaries, schemas, identities, digest binding, async snapshots, revisions, replacement/idempotency and stale preparation. |
| Preflight and outcome engine | 31 | Stronger owner minimum versus encoded floor, unsupported/missing/conflicting data, expiry, chronological consistency, quote/state identity and policy verdicts. |
| Outcome collection | 17 | Read-only budget, independent transaction fetch, hash-bound state, RPC errors, chain/canonical rechecks and attempt ledger. |
| Receipt reconciliation | 35 | Runtime and pool binding, exact transfer/Swap semantics, ordering, revert/pending/conflict, finality, fee/type coherence and reserve uncertainty. |
| Portable package | 15 | Retained inputs, manifest/report recomputation, tampering, oversized/malicious input and separate offline process replay. |
| Agent interface and CLI | 6 | Acquisition/preparation connection, unresolved permits, four actual CLI replays, reference-agent refusal and unavailable observation clearing stale PASS. |
| **Added tests** | **167** | Existing 346 regression tests remain in the full 513-test command. |

These are executable contract-shaped API tests. **No valid live Trading API
response was acquired**, so live response compatibility, Sepolia route shape and
credential-specific provider behavior remain unverified.

## Actual controlled execution

The isolated harness deploys pinned public contracts on a fresh loopback Anvil,
chain 31337. It freezes each policy and intent before its own real QuoterV2
simulation, retains the exact prepared transaction and preflight before sending,
then independently collects the transaction/receipt/state observations.

| Case | Expected raw output, independently calculated | Actual controlled behavior |
|---|---:|---|
| Accepted | 996999005991991025 | ALLOW_ADVISORY; exact action MATCH; SUCCEEDED; PASS. |
| Owner minimum violation | 996997017979937173 | DENY before execution; explicit negative-test override; MATCH and SUCCEEDED; VIOLATION against owner minimum 1000000000000000000. |
| Changed recipient | 996995029973829448 | Original advisory ALLOW; external test transaction changes calldata; MISMATCH; bound outcome UNKNOWN; separate actual-policy VIOLATION. |
| Required reserve | 996993041973667825 | Reserve requirement frozen before execution; UNKNOWN advisory with explicit test override; MATCH and SUCCEEDED; reserve UNKNOWN and PARTIAL outcome evidence. |

All four inputs are `1000000000000000000`; their encoded minimum is
`990000000000000000`. The independent oracle uses the pool's actual pre-swap
square-root price/liquidity and exact integer AMM arithmetic, checks no initialized
tick crossing, compares the real Quoter result, and reads actual before/after token
balances. Independent ABI encoding is compared with the prepared bytes. Expected
outputs are not copied from the verifier or derived by changing the owner policy
after a transaction.

The trusted runtime registry pins all six local contracts. Source/runtime
comparison checks compiled bytes and declared immutable substitutions. The V3 npm
artifacts lack compiler immutable-reference metadata; their narrower relocation
comparison is identified explicitly. See [LOCAL_EVM.md](LOCAL_EVM.md), the
[runtime evidence](../../examples/outcomes/runtime-source-comparison.json), and
[independent expectations](../../examples/outcomes/accepted/independent-expectations.json).
Local consensus and arbitrary transaction-boundary account reserves are not proved.

## Browser and independent replay

Actual Chromium tests exercise all four sample packages at desktop, 390 px and
320 px. They verify complete financial values and verdict dimensions, edits and
new revisions, quote refresh, invalid imports, inert imported text, replacement
history, stale asynchronous races and actual downloads. Downloaded packages are
recomputed by a separate Node process and compared as full canonical reports and
complete package objects.

The first local Outcome run passed **46 checks and six actual downloaded-package
replays**. The historical transaction-workspace regression passed **46 checks and
18 actual downloaded ZIP replays**. Both recorded zero offline-interaction
requests, runtime errors and dialogs. Desktop/mobile screenshots were opened and
visually inspected. [BROWSER_ACCEPTANCE.md](BROWSER_ACCEPTANCE.md) records exact
versions, source digests, the normal-browser download failure and the working
pinned npm Chromium fallback. The final clean rerun after fixture/precision updates
also passed **46 checks, six downloaded-package replays, zero offline requests,
errors or dialogs**, with nine actual screenshots. Its source is the clean
`ded5bf1c` checkpoint above; [the complete summary](evidence/browser-final-summary.json)
and [screenshots](BROWSER_ACCEPTANCE.md#final-clean-acceptance--3-december-2026)
are committed for review.

The new browser uses fixed same-origin sample URLs and no live API key. After
loading assets/samples, the browser harness disables network access for evaluation,
imports and exports. Node replay disables fetch and common HTTP/HTTPS/net/DNS entry
points through `offline-guard.mjs`. This guard is not an operating-system sandbox.
No live quote, public RPC, signing or broadcasting is required for retained replay.

## Adversarial review and observed repairs

The implementation was reviewed across strict schema boundaries, immutable
snapshots, prepared identity, trusted runtime qualification, receipt reconstruction,
chronology, finality, fee envelopes, transport, DOM handling and exports. It is an
engineering review, not an independent security audit.

Two final transport probes reproduced privacy gaps with fake material: a key
echoed in a JSON property name could be retained, and a plural signature field
could escape the original request filter. Both were fixed before publication.
Regressions cover escaped key names, nested arrays, plural aliases, pre-transmission
rejection, response refusal and sanitized attempt logs; the focused API suite
passed 20/20 afterward.

Development failures were preserved in the session logs and resolved where
applicable:

- A direct V3 factory byte comparison failed because the published artifact has
  a constructor-set self-address. The final explicit relocation comparison checks
  allowed immutable values and all remaining bytes; it does not pretend the npm
  artifact contains missing compiler metadata.
- After evaluator hardening, old supplied fixture reports correctly failed semantic
  replay. The capture/export script regenerated them from retained actual inputs;
  no report-validation check was relaxed.
- The old static publication allowlist rejected the added application assets.
  It now explicitly admits the new modules and four byte-identical example packages
  while preserving checks on the historical capture and standalone viewer.
- The combined two-workflow generated assets exceeded the earlier single-workflow
  budget. The reviewed combined cap is now 320,000 bytes; each page loads its own
  graph. Static publication retains an explicit allowlist and 3 MiB cap.
- The normal Playwright Chromium download returned HTTP 403. The local browser
  run used pinned `@sparticuz/chromium@152.0.0`, observed Chromium 152.0.7977.0,
  in an isolated test directory. No browser dependency was added to the app.

## Confidentiality, dependency and provenance review

The reviewed public delta contains original Aftercheck implementation, neutral
terminology and attributed public dependencies. The final engineering scan found
no protected references, real credential patterns or personal workspace paths in
the intended publication. Deliberately fake credential/provider inputs remain
identified negative test fixtures. The API key never enters browser modules or
outcome exports. The local harness does not print private keys or accept a public
endpoint. New CI has read-only repository permission and no wallet/API secrets.

The verification core adds no runtime npm dependency. The optional local execution
toolchain has its own pinned lockfile and preserved upstream GPL/AGPL/BUSL/MIT
notices; 125 compiler-imported source entries record hashes and available SPDX
labels. The V2 interface's repository license is documented separately because
that file has no SPDX line. Two trailing spaces in verbatim upstream license
copies are preserved; the code/document whitespace check excludes those copies.
See [third-party notices](../../scripts/outcome-local-evm/THIRD_PARTY_NOTICES.md) and
[AI assistance disclosure](../../AI_USAGE.md).

## Release limits

Engineering foundation and the complete controlled lifecycle are supported by
their executed evidence. Public-testnet demonstration and hosted release are
separate gates. The remaining work is a genuine bounded Trading API quote,
qualified public pair/runtime/route, separately authorized external test execution,
and a separately authorized deployment with exact-source public acceptance.
Nothing here establishes an audit, custody, prevention or assurance for real funds.
