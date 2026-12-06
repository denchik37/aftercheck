# F6: one scheduled Clock cycle through the shared treasury

Control Tower can qualify one owner-registered scheduled-purchase cycle through
the existing seven financial tools. The new Clock consumer adds durable
strategy-local period state, independent wake exclusion and explicit waiting
through the owner's execution and reconciliation lifecycle. The established
F1 evaluator and F3 coordinator still determine every financial finding and
commitment.

This is an **Aftercheck adaptation of official Uniswap DCA guidance**, using the
qualified disposable local Uniswap path. It is not an unchanged official
Trading API bot, a hosted agent service, or a claim that an external LLM host
completed the workflow.

## The division of responsibilities

| Responsibility | Actual component |
| --- | --- |
| Strategy guidance and daily-period pattern | Official `dca-bot` 0.2.0 and strategy-state reference, pinned below |
| When a strategy is woken | The caller or external scheduler; this release creates no scheduler |
| One cycle's local state and repeat protection | `scripts/agent-skill/clock-composition.mjs` |
| Structured financial-feedback consumption | Existing independent `scripts/agent-skill/consumer.mjs` |
| Owner assignment, exact policy and seven scoped tools | Existing Control Tower Agent Skill and local JSON CLI |
| Quote/preparation and financial result | Existing qualified local Quoter, complete supported decoder and F1 evaluator |
| Shared treasury balance, reserve and commitments | Existing atomic F3 coordinator; strategy-local state is never a substitute |
| Handoff, actual signing/execution, observation and settlement | Separate owner/operator and disposable executor processes |

The upstream DCA instructions delegate execution to the Trading API and host
signer. This adaptation deliberately uses the already supported local Quoter
and preparation tools and stops at an advisory commitment. It never imports
wallet or signing code into the consumer. That difference is part of the
integration contract, not an omitted step hidden behind an “official bot” label.

## Exact supported scope

The owner first activates the treasury mandate, registers the existing fixed-size
operations and issues Clock's private actor-bound assignment. The new consumer
accepts that existing assignment and a private state-file location. It does not
accept an arbitrary token, amount, policy, account, router, endpoint, chain or
evaluation timestamp.

The supported cadence is explicitly **daily UTC**, with one manual or
host-scheduled wake. Its period key therefore uses the UTC calendar day. Weekly
and monthly scheduling, multi-day autonomous operation, new registrations and
general DCA configuration are outside this release's qualified scope.

The registered Clock operation can only complete once. A later period does not
reset its financial history or authorize another operation. The owner must
create a new approved assignment for another cycle. Deleting strategy state or
request receipts is not a supported way to re-arm an unresolved operation.

## Actual behavior

1. Claim the strategy-local state file exclusively. A simultaneous second
   process returns `CLOCK_RUN_ALREADY_CLAIMED` without issuing financial tools.
   A leftover crash claim also requires operator review; it is not expired or
   silently stolen by a new process.
2. Read capabilities, the owner mandate, current shared capacity and the assigned
   operation using real adapter processes. Require the exact same actor,
   operation, lane and environment, unchanged policy/intent identities, the
   admitted local profile and no signing/approval/broadcast/custody capabilities.
3. If an operation, commitment or attempt already exists, preserve it and follow
   the owner lifecycle. A new day does not free capacity. Missing or stale
   snapshots do not start a financial request.
4. Persist the period and assignment claim before invoking the existing
   deterministic consumer. Its mutating requests use stable keys derived from
   the actual scope and period. The consumer obtains an actual preparation,
   reads structured findings, preserves denial evidence, requests a fresh owner
   floor when allowed, and asks the original coordinator for admission.
5. After an accepted reservation, retain `lastBuyPeriod: null` and wait for the
   separate owner handoff. Receipt observation still does not complete this
   cycle. Unknown request outcomes are retained as uncertain and cannot be
   retried automatically.
6. Only a coherent matching successful supported execution, complete scoped
   evidence and the actual `CLOSED_SETTLED` reservation establish the final
   observed cycle. Record the original period and observed transaction hash.
   The policy verdict remains a separate field: a financially violating
   execution still consumed capital and must not be repeated.

The local state records workflow bookkeeping. It cannot manufacture a financial
PASS. A locally edited `SETTLED` label is not accepted as settlement without the
current authoritative records. The public/static application does not open or
mutate this local state.

## Run a complete disposable qualification

Use the existing [prerequisites and pinned local-contract setup](README.md#install-and-run-the-complete-local-demonstration).
Then, from the reviewed checkout:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/agent-skill/qualify-composition.mjs \
  --output output/f6-clock-composition
```

Choose a new output directory. This is an explicitly local **operator
qualification harness**: it creates a fresh disposable chain, activates the
fixed demonstration mandate, issues Clock's controlled-gap assignment, starts
two independent Clock consumer processes, exercises Echo and Tide, and uses the
existing separate executor after durable handoff. It then observes and
reconciles the actual state. The agent-facing interface gains none of those
owner/executor authorities.

The resulting `evidence/acceptance.json` records the real source SHA, dirty status,
source state at completion, relevant source-file hashes, actual environment,
process IDs, fixed raw-unit expectations, observed quantities, and replay
results. A dirty development run is not exact-source release acceptance;
`exactSourceQualified` must be true for that narrower claim.

Useful retained records include:

| Output under `evidence/` | What it establishes |
| --- | --- |
| `initial-independent-wakes.json` | Both actual initial processes, the exclusive-claim response and the complete accepted consumer's tool transcript |
| `gap-outcome-package.json` | Actual denied preparation before refresh; DENY is a reproduced finding, not realized loss |
| `repeat-before-handoff.json` | A new consumer process waits without a new financial event or recorded buy |
| `shared-clients.json` | Actual Echo refusal and Tide admission in the same capital lane |
| `repeat-after-handoff.json` / `repeat-after-receipt.json` | Handoff and receipt remain distinct from reconciliation |
| `execution.json` | The separate disposable executor's actual input debit and output credit |
| `settled-client-observation.json` | The consumer reads the matching settled outcome and records its original period |
| `outcome-package.json` / `capital-package.json` | Portable original operation and complete shared-capital evidence |
| Files ending `-replay.json` | Complete independently invoked replay outputs |

The private session and strategy directories are not publication inputs. They
contain local credentials/configuration or mutable client state. Export only
reviewed evidence, not the entire qualification output tree.

## Use an existing authenticated local session

Follow the [owner first-run workflow](../control-tower/README.md), activate its
mandate and register its operations. Issue the ordinary Clock binding:

```bash
npm run tower:bind-agent -- --session output/my-live-agent-session --agent clock
```

Then perform one scheduled wake through that assignment:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  scripts/agent-skill/clock-composition.mjs \
  --config output/my-live-agent-session/agent-clock/binding.json \
  --state output/my-live-agent-session/agent-clock/schedule/state.json
```

The state directory is created privately and must not be a symlink. Subsequent
wakes inspect the same assignment; they cannot create a new buy while its
commitment or attempt is unresolved. The ordinary binding prepares the owner
floor. The controlled protection-gap qualification is explicitly selected by
the operator in the separate demonstration harness.

If the output says a prior request or claim needs operator review, inspect the
actual operation, adapter receipts and shared ledger. This client has no
automatic crash-unlock, release, cancellation, retry of uncertain submission or
arbitrary re-registration action.

## Qualification and regression tests

The focused unit/regression suite is part of the normal `test/*.test.mjs` root
suite and can also be run directly:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --test test/agent-strategy-composition.test.mjs
```

It covers UTC period derivation, repeated and concurrent wakes, crash claims,
uncertain transport, policy/assignment changes, stale/missing snapshots,
reservation-versus-buy accounting, receipt-held state, settlement evidence,
policy violations that still spend capital, strict state parsing and symlinks.
These controlled tests complement the actual local-chain process qualification;
they do not substitute for it.

The qualification command independently replays the original packages using
Node read-only filesystem permissions and the existing network entry-point
guard. Those controls are reported precisely and are not called a kernel network
sandbox. Any stronger seccomp replay must be recorded separately with its actual
execution evidence.

## Independent host status

A fresh F6 probe of **Codex CLI 0.172.0-alpha.2** used the existing runtime with
ephemeral/read-only settings and separately writable `sqlite_home` and `log_dir`
locations. It exited before a model turn with an in-process app-server
initialization error on a read-only filesystem. No skill was loaded into that
process and no financial tool was invoked. Existing credentials, global
configuration and `CODEX_HOME` were not copied or changed.

The completed integration path is therefore the independently invoked
**deterministic consumer**. There is no qualified Codex, Claude Code or OpenClaw
model-driven financial workflow in this result. A future host qualification
needs a normally writable, authorized runtime, the actual installed skill,
an owner-issued assignment and a retained real model/tool transcript. It must
demonstrate response consumption, not merely skill installation.

## Official-source provenance and claim levels

The `Uniswap/uniswap-ai` default branch was rechecked on 6 December 2026 and
still resolved to `989dbafd07009769826f8692fe09b2cb2f686a24`. The reviewed source
set is recorded in [SOURCES.md](SOURCES.md), including exact blobs. The
[official catalog](https://developers.uniswap.org/docs/uniswap-ai/skills) and
[Trading Tools announcement](https://blog.uniswap.org/introducing-uniswap-trading-tools)
also distinguish the strategy layer from delegated execution.

| Evidence level | F6 status |
| --- | --- |
| Inspired by official strategy workflows | Established for Clock/Echo/Tide, with the differences below |
| Official skills used as engineering guidance | Established by the pinned source review and this explicit adaptation |
| Official instructions loaded by a qualified external runtime | Not established; Codex startup was blocked |
| Relevant adapted workflow executed through the supported local path | Established by an actual successful composition qualification at its recorded source/environment; use its `exactSourceQualified` flag for source acceptance |
| Unchanged official Trading API workflow executed | Not established by this local composition |
| Independently observed supported public-chain execution | No new public-chain execution in F6; earlier evidence keeps its own scope |

Clock's daily-period state is adapted from the upstream pattern. Echo still uses
an explicitly fictional demonstration leader event, not an observed monitored
wallet. Tide still performs its fixed permitted allocation operation, not a
general weighted portfolio manager. Their state never becomes the shared
treasury's capital ledger. Existing historical/API observations remain separate
from this new local timeline.

The upstream material is MIT-licensed, copyright Uniswap Labs, 2026. This change
links and analyzes that guidance and implements original Aftercheck client
bookkeeping; it does not vendor the strategy packages or remove attribution.
The existing copied swap-integration skill and its license/provenance remain
unchanged. No sponsor endorsement, audited protection, live treasury spending
enforcement or competition eligibility is implied.
