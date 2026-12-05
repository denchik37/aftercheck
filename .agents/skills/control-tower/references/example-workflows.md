# Composition with Uniswap strategy workflows

These are composition instructions, not a claim that upstream trading bots were executed. Official Uniswap `dca-bot`, `copy-trade` and `index-bot` are instruction skills that delegate execution. Their pinned execution model uses the Trading API; our qualified local Quoter path is not a drop-in execution of that entire upstream workflow. The existing repository `swap-integration` skill is retained with its original attribution.

## Clock: scheduled accumulation

The host supplies the schedule and establishes that a purchase is due. Read the assigned mandate, propose the fixed operation and assess/reserve. On actual `PROTECTION_GAP`, save the denial evidence and request a new OWNER_FLOOR preparation or wait. Do not lower the owner floor. A host should retain its own cadence/trigger idempotency independently of the adapter's request idempotency.

## Echo: eligible copy trigger

A real upstream leader monitor would track the last processed event/cursor, filter eligible events and preserve their identities. The local reference client uses an explicitly labeled demonstration leader event. The strategy consults the mandate and proposes its registered 350,000-unit operation. If F3 returns `INSUFFICIENT_CAPITAL`, it waits; using another framework or wallet is not a permitted workaround.

## Tide: allocation adjustment

The local strategy deterministically evaluates current input against a target allocation and proposes its separately registered 200,000-unit operation. A broader upstream basket strategy must restrict each leg to independently supported owner-approved scope; this release does not accept arbitrary baskets or multi-hop/UniswapX plans. If 200,000 remains and all checks pass, F3 can reserve it.

## Runtime status

The independent deterministic consumer uses the same documented CLI contract as a compatible skill runtime. It is a real separate process, not an internal financial-function test. Do not call it verified Codex/OpenClaw/Claude Code execution unless a source-bound record documents an actual invocation from that runtime. Repo-local `.agents/skills/control-tower` packaging follows the Agent Skills convention and current Codex discovery location; packaging conformance is a different claim from a completed LLM session.

Preparation, capital coordination and verification remain in Control Tower. A strategy framework can keep its own scheduler, signal selection and language-model logic. Execution remains in its separately authorized external system after the existing owner-controlled handoff. No founder approval or hosted partner service is needed to run the supported local workflow.
