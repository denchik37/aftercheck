# Control Tower implementation checkpoints

Control Tower is the local operator application over the existing Aftercheck
financial interfaces. This record describes the incremental delivery started on
4 December 2026. It is not a production or hosted-release attestation.

## Combined baseline

The integration preserves F1 `d59a3534a26c7711f9750ccdf9f4084af2316f10`, F2
`9afc37dd1a628e851e776644568340c0932a8922`, and F3
`bbd0be9194503686eeeb543662ac488026735692`. The merge tree is
`9d68b1d8ee43305669f3c72c2cf9a42951381160`, published as
`4020771c095e2eb01fe46073e8f0627e846ee232` in [PR #50](https://github.com/denchik37/aftercheck/pull/50).
The identical tree was tested in clean detached local checkouts at
`3af7df0a26fac5de1a76b4a40c00f378c93c43e7`. Git Data publication assigned new
account-attributed commit metadata; it did not change source bytes.

The combined baseline passed 768 Node tests, TypeScript and the original
320,000-byte browser asset gate. All six browser suites passed: 40 core parity
cases; historical workspace 46 checks and 18 exports; Outcome workspace 103
checks, 14 full replays and 14 feedback comparisons; inspector 75; conformance
5 cases and 5 downloaded replays; HTTP/privacy 44. The separate pinned local
execution job passed source/runtime comparisons, local-clock and liquidity-gas
regressions, four actual controlled operations, the favorable-quote adverse
experiment and positive control, metadata execution, the million-unit capital
workflow and independent simultaneous contention/restart/replay.

These are baseline results, not tests of later application changes. A missing
Chromium installation and blocked browser download were preserved as environment
failures; the actual browser suites ran successfully using an already available
Chromium binary. New public RPC and Trading API acquisition requests: zero.

## Ownership and integration map

| Domain | Existing authority consumed by F4 |
| --- | --- |
| Financial instructions and interpretation | F1 immutable operation journals, `operationFeedback`, prepared-call decoder and outcome package replay |
| Shared capital | F3 `CapitalStore`, `getCapitalView`, committed events, explicit snapshot reconciliation |
| Compatibility | F2 `compatibilityView` and conformance package replay; never current operation admission |
| Operator authoring | F4 exact obligation projection, immutable draft/review association and recoverable activation records |
| Local transport | F4 authenticated loopback service, fixed commands, bounded inputs and safe display projections |
| Execution | Separately invoked disposable local executor, after acknowledged durable F1/F3 handoff |

F4 adds no second balance ledger, decoder, policy verdict engine, price oracle,
hosted database or spending authority. The F2 later quote-only acceptance is
recorded in the [scoped amendment](../conformance/ACCEPTANCE_AMENDMENT_2026-12-04.md).
Its private capture is not part of this application or its public examples.

## Milestones and acceptance mapping

| Checkpoint | Delivery | Acceptance focus |
| --- | --- | --- |
| M0 | Combined baseline and interface mapping | G0/G1 dependencies, OB-12, IN-01/08 |
| M1 | Authenticated local transport and durable authoring | CT-02/03/11, OB-11, CR-17, IN-09 |
| M2 | Overview, obligation editing, review, immutable activation and pause | CT-01/02/03/10, CR-02/05/06 |
| M3 | Three independent reference clients, structured feedback and operation detail | CT-04/05/06/07/10, OB-04/10, IN-02/03/04 |
| M4 | Separate actual local execution, observation, snapshot settlement and downloaded replay | CT-05/08/09, OB-05/06/07/09, CR-09/11/12/18, IN-05/06/07 |
| M5 | Desktop/mobile, adverse paths, clean reproduction and final-source CI | CT-01–11 in declared local scope, applicable OB/CF/CR/IN regressions |

Every row needs source-bound executed evidence before completion is claimed.
F3 component acceptance alone is not full F4 browser acceptance. Public-testnet
prospective execution and hosted-product acceptance remain distinct gates.

## Completed local delivery

M0–M5 are complete for the declared local profile at published implementation
`2ae2ef4031c45c04772c6a4b12a421c44fdf5b3c`, tree
`f1d3f632d5da2974ac5ed0c8930b203a01ab4f3a`. The
[source and evidence index](EVIDENCE.md) records two independent fresh checkouts,
795 root tests, the six preserved browser suites, all fourteen runtime steps,
six actual Control Tower app/runtime tests, and 279 Control Tower browser
checks with eleven downloaded/replayed packages and 22 screenshots. Actual CI
and artifact identities are recorded separately from local results.

The preceding complete candidate's root-only CI failure is preserved, together
with the dependency-isolation correction and deterministic state-read race
regression. Earlier development runs remain explicitly dirty/source-limited.
The final documentation/evidence follow-up changes no implementation source.
The [readiness map](READINESS.md) distinguishes local acceptance from outstanding
public/prospective and hosted release prerequisites; full G6 remains unclaimed.

## Review and eventual merge order

PR #50 is based on the F3 branch and includes F2 as an explicit merge parent.
No existing PR or main branch was merged by this delivery. The proposed later
order is F1 #47, then F2 #49 and F3 #48 with the combined workflow/package/docs
resolutions, then retarget and reverify F4 against that resulting main. Merging
and deployment remain separate owner decisions. History is preserved without
force pushes or rewritten event provenance.
