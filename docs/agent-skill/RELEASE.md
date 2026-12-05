# Control Tower Agent Skill — qualified local release

**F5 is usable as a local interoperability layer for the existing Control Tower financial engine.** An independently invoked deterministic consumer uses all seven tools, receives real financial denial, requests a compliant preparation, shares capital with existing clients, follows separate execution/settlement and retrieves reproducible evidence. The skill does not gain wallet authority.

[PR #53](https://github.com/denchik37/aftercheck/pull/53) records publication and merge state. This record establishes the qualified source below; it does not assert a public deployment, sponsor acceptance or external competition submission.

## Exact source and CI

| Checkpoint | Source and observed verification |
| --- | --- |
| Inspected existing main | `47b4acdabb78f0dfe6bbcc41ec7fea588767745d`; existing F1–F4 and historical inspector preserved |
| First skill/tool milestone | [`4657192687c9f0fbbb75386463005d3c92181da9`](https://github.com/denchik37/aftercheck/commit/4657192687c9f0fbbb75386463005d3c92181da9); [Verify 47521692647 passed](https://github.com/denchik37/aftercheck/actions/runs/47521692647) |
| Complete qualified implementation | [`f536b36c2f5622f81e8fe056a1cf683ab930d5e5`](https://github.com/denchik37/aftercheck/commit/f536b36c2f5622f81e8fe056a1cf683ab930d5e5), tree `86881cbba3607d05caecf80fa005eefb6cbb7fdf` |
| Complete implementation CI | [Verify 47522329186 passed](https://github.com/denchik37/aftercheck/actions/runs/47522329186): test, browser and outcome-EVM jobs all success; branch-only public delivery skipped. [Retained step record](evidence/2026-12-05/ci-verification.json) |

Every primary local record identifies the exact complete implementation source and a clean working tree before/after qualification. Later evidence/documentation and merge-compatibility changes do not rewrite the recorded execution SHA. Financial/adapter source is unchanged by those publication changes; current branch/main checks remain separately visible in GitHub.

Publication used the existing authorized GitHub connector because the local git client had no GitHub credentials. Created trees were compared to the reviewed local Git tree before moving the feature branch. No credential was requested or added.

The initial main merge's browser run exposed a non-JSON HTTP transport failure after 111 checks. The [post-merge follow-up](TRANSPORT_FOLLOWUP.md) retains that failure, the limits of its diagnosis, an independently reproduced unused-connection defect and its narrowly tested correction. Current exact-source CI and merge results remain separate from the original financial qualification below.

## Actual executed acceptance

| Verification | Observed result |
| --- | --- |
| `npm run verify` | **824 tests passed**, 0 failed, 0 skipped; typecheck and browser/public asset checks passed |
| `npm run test:agent-skill` | **15 tests passed**, 0 failed, 0 skipped; includes 41 distinct adverse/functional adapter CLI processes and the full independent lifecycle/race |
| `npm run demo:agent-skill -- --output output/f5-command-qualification` | Exit **0**, `VERIFIED_CONTROLLED`; separate complete command-reproduction run, 87.0 seconds |
| Focused F5 browser | **100 assertions**, 6 screenshots, 16 actual CLI calls, no page errors or external requests |
| Existing Control Tower browser | **279 assertions**, 11 actual downloads, 22 screenshots; actual execution, restart, settlement and replay passed |
| Public retained-evidence browser | **365 assertions**, 14 actual downloads; independent full replay/browser equality passed, no external browser requests |
| Kernel-denied F5 replay | **4/4** separate processes, exit **0**, actual IPv4/IPv6/Unix socket prohibition before Node; all original findings reproduced |
| Skill format and clean instruction installation | Format validator passed; metadata/reference/byte-identity/overwrite/link tests passed, included in root regression count |

Local versions: **Node 24.22.3, npm 11.19.1, Python 3.12.16, Playwright 1.62.0, Chromium 158.0.8127.0**. Dependencies and pinned official contracts remain in the existing lockfiles/setup. The optional local browser binary came from isolated MIT `@sparticuz/chromium@158.0.0` after a wrapper/download prerequisite failure; standard Playwright flags were used. CI's own steps and results are retained separately.

See the [AS-01–AS-20 matrix](ACCEPTANCE.md) for precise adverse coverage and inherited OB/CF/CR/CT boundaries. No skipped check is counted as a pass.

## Primary financial evidence

All quantities below are 18-decimal **plain local test assets**, with fictional obligations and no monetary value.

| Clock preparation quantity | Exact raw units | Demonstration units |
| --- | ---: | ---: |
| Actual local Quoter output | `398784096490231969549054` | 398,784.096490231969549054 |
| Frozen owner output minimum | `396000000000000000000000` | 396,000 |
| Weak encoded minimum | `388000000000000000000000` | 388,000 |
| Protection gap | `8000000000000000000000` | 8,000 |

The independent consumer receives `F1_PROTECTION_GAP`, records the denied package before refresh and requests a fresh OWNER_FLOOR preparation. The owner-policy digest and minimum remain unchanged. No hold is created for the denied action, and no realized loss is claimed.

The main scenario commits **Clock 400,000 accepted → Echo 350,000 denied (`INSUFFICIENT_CAPITAL`) → Tide 200,000 accepted**, at actual result revisions 9, 11 and 13. Distinct demand is 950,000 against 600,000 capacity; retries do not add demand. A completed retry from a new process remains historical.

Clock then follows the existing durable operator handoff and separately invoked local executor. Actual local transaction:

```text
0x1e273387bb7d24d2a19f79607429e51278de778dd1a2472ee1fad9ba79d1e62f
```

Its result is **MATCH / SUCCEEDED / SUPPORTED / COMPLETE / PASS**, scoped to the qualified exact action and receipt effects. Finality remains **`LOCAL_EVM_NO_CONSENSUS_FINALITY`**. The successful receipt does not release the reservation. Qualified snapshot reconciliation closes Clock and leaves:

| State after settlement | Demonstration units |
| --- | ---: |
| Treasury balance | 600,000 |
| Required reserve | 400,000 |
| Outstanding Tide commitment | 200,000 |
| Advisory availability | 0 |

A separate real barrier-contention session released three independently running clients together. The actual winners were **Echo 350,000 and Tide 200,000**; Clock refreshed after definitive stale responses, then received `INSUFFICIENT_CAPITAL` and waited. Total accepted 550,000 stayed within 600,000, persisted through reopening and independently replayed. That race is not spliced into the main lifecycle.

## Evidence and reproduction

[Primary acceptance](evidence/2026-12-05/acceptance.json) · [Financial manifest](evidence/2026-12-05/financial-manifest.json) · [Reviewed archive and exact replay commands](evidence/2026-12-05/README.md) · [Independent publication review](evidence/2026-12-05/publication-review.json).

The archive contains 56 reviewed files and eight unchanged financial packages across four distinct local timelines. It excludes private session directories and credentials. Three command/log metadata files normalize only the absolute scratch checkout prefix; the manifest records both original and published hashes. Review found no occurrence of 56 actual credential values in the public files.

## Runtime, ecosystem and release limitations

The qualified consumer is **deterministic and standalone**. Actual Codex startup was attempted using the available authenticated CLI but failed before a model turn/tool invocation because its runtime state was read-only. No Codex, OpenClaw, Claude Code, AgentKit, Condor or Circuit execution is implied. Skill packaging follows the documented convention; packaging is not a verified LLM session.

Official Uniswap `dca-bot`, `copy-trade` and `index-bot` workflows were inspected and mapped to Clock/Echo/Tide. The existing pinned `swap-integration` skill was used as development guidance. Official strategy execution delegates to Trading API workflows; this local Quoter path does not claim unchanged official-bot execution. No new Trading API request was made.

Supported F5 scope remains one owner-registered fixed-size local operation and the existing qualified profile. Base, new public-chain execution, arbitrary routes/baskets, public coordinators, marketplace publication, production enforcement, custody, signing and broadcasting are not delivered by this adapter. Full capital evidence remains owner-controlled. The same-OS cooperative trust model is documented.

The ordinary replay command guards common JavaScript network entry points. The separate recorded Linux seccomp qualification provides a verified kernel prohibition; Node permissions alone do not. The failed network-namespace method remains retained independently.

No new public deployment or external submission was performed. The public application remains retained evidence. Competition track, truthful AI/pre-existing-work attribution and the organizer's spec/prompt disclosure requirements need an owner-permitted resolution before submission; clean engineering acceptance is not eligibility or sponsor approval.
