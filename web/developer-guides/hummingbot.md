> Downloadable guide adapted from the [repository source](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/HUMMINGBOT.md). Relative links and images point to the current canonical `main` branch. Source and transformed output hashes are recorded separately in `developer-reference-manifest.json`; financial evidence retains the revisions stated below.

# Hummingbot strategy adoption and Gateway feasibility

## F7.1 native preparation and framework extension

The [native Gateway guide](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/GATEWAY.md) describes the additive `NATIVE_GATEWAY_V1` preparation path and current reproduction. Genuine pinned Gateway `UniversalRouterService.getQuote` now reads the actual local V3 pool/Quoter and constructs the complete unsigned transaction. The new [`gateway_consumer.py`](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/gateway_consumer.py) composes that native preparation with the unchanged DEXTrade decision and existing financial feedback/reservation behavior. The [acceptance record](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/ACCEPTANCE.md) binds achieved lifecycle claims to exact source and execution evidence.

A deeper local qualification also built the pinned Hummingbot native extensions and directly imported DEXTrade with its actual Pydantic config, `ScriptStrategyBase`, compiled strategy/time/event bases, native `ConnectorBase` registration and original asynchronous utility. It consumed the actual protection-gap denial, requested a fresh native Gateway action and obtained an advisory 400,000 TEST-IN hold. `examples/hummingbot/native-runtime.json` and `native-requirements.txt` retain source/binary identities and the 122 installed distributions. The connector remains an explicit financial adapter; the interactive client, native exchange connector and native Gateway broadcaster were not started.

The following sections retain the **original F7 checkpoint** and its source investigation. Its missing-extension import result and unsupported native Gateway result are historical evidence, preserved without rewriting the prior delivery. The F7.1 guide and current source-bound acceptance matrix supersede those baseline support rows for the newly implemented scope.

## Original F7 selected integration

The first adoption target is Hummingbot's existing **DEXTrade** strategy, retained from [`scripts/amm_trade_example.py` at v2.12.0](https://github.com/hummingbot/hummingbot/blob/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578/scripts/amm_trade_example.py). Its investment decision is a fixed-size swap when the observed DEX price crosses a configured threshold. The entire original class runs unchanged, including the strict comparison, check interval, in-progress guard and retry behavior after placement failure.

The qualification uses **upstream strategy logic with an adapted local runtime and execution boundary**. It is not a full Hummingbot client installation, a native Gateway execution test, or a model-driven agent. The original source is retained verbatim with its [Apache-2.0 license](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/upstream/LICENSE), immutable revision and SHA-256 in [the provenance manifest](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/provenance.json). The class loader rejects changed source bytes. No external framework prompt, model or exchange credential is needed.

The connector port obtains an assigned operation through the existing Python SDK and JSON contract. F1 supplies the genuine local Quoter observation and financial feedback; F3 supplies atomic admission. Neither the strategy nor this adapter evaluates the owner's financial rules or keeps a second capital balance. A reservation is advisory coordination, never signing permission or an onchain spending restriction.

## Reviewed upstream sources

The source investigation was performed on 6 December 2026. Branch names are discovery aids; the revisions below bind the reviewed facts. The [source identity manifest](https://github.com/denchik37/aftercheck/blob/main/docs/open-agents/hummingbot-source-manifest.json) retains SHA-256 identities for the selected strategy, reviewed runtime/route files, dependency manifests and licenses.

| Source | Revision | Version and scope |
| --- | --- | --- |
| [Hummingbot current release](https://github.com/hummingbot/hummingbot/tree/3351adad0a09f6a57a202219d3e52fe794672421) | `3351adad0a09f6a57a202219d3e52fe794672421` | v2.18.0, default branch at inspection; commit dated 18 November 2026 |
| [Selected DEXTrade source](https://github.com/hummingbot/hummingbot/tree/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578) | `1fe83f7e78c380e5a6057d7eeac1e9abeabd8578` | v2.12.0, release commit dated 27 January 2026 |
| [Gateway](https://github.com/hummingbot/gateway/tree/72d3938bd5aee723c9ce607813f572b6444d34d9) | `72d3938bd5aee723c9ce607813f572b6444d34d9` | package version 2.18.0, Node >=22, Apache-2.0 |
| [Gateway strategies documentation](https://hummingbot.org/gateway/strategies/) | Current public page read at inspection | Lists AMM Trade, AMM arbitrage, XEMM and Gateway-capable controllers; documentation is not runtime qualification |
| [Current script documentation](https://hummingbot.org/strategies/scripts/examples/) | Current public page read at inspection | Current V2 script inventory and startup commands |

There is a material documentation/source difference: the Gateway strategy page still advertises AMM Trade, but `scripts/amm_trade_example.py` is absent from the inspected v2.18.0 tree and development head `73dc12f6107bc41b6629f2c92201d0bc5a5219af`. The v2.12.0 file is therefore deliberately pinned as a historical released strategy, not presented as the current default script. A current alternative is [`BasicOrderExample`](https://github.com/hummingbot/hummingbot/blob/3351adad0a09f6a57a202219d3e52fe794672421/controllers/generic/examples/basic_order_example.py): it emits a market-order executor when no executor is active and its interval has elapsed. DEXTrade was selected because its explicit one-swap threshold and exception path create the smaller adoption boundary.

## Original F7 source-bound feasibility matrix

“Reviewed source” establishes what the inspected code does, not successful operation of a funded upstream installation. The local financial adoption harness supplies the executed F1/F3 evidence separately.

| Capability | Finding | Qualification |
| --- | --- | --- |
| Existing single-swap DEX strategy | DEXTrade requests a quote, compares it with a threshold and calls its connector only on a strict crossing | Reviewed source; unchanged class behavior tested in the adapted local runtime |
| Uniswap market access | Gateway has router, AMM and CLMM Uniswap routes | Documented and reviewed source; native Gateway execution unqualified here |
| Fixed-size one-action strategy adoption | Assigned TEST-IN amount is represented exactly with Decimal; the original strategy emits the placement decision | Implemented; actual financial qualification is recorded by the local adoption harness |
| Latest order executor and Gateway | v2.18 OrderExecutor explicitly detects GatewayBase and sends swaps; it can widen configured slippage on designated failures | Reviewed source; recurring/retry lifecycle not adopted |
| DCA/TWAP/grid support | Source names alone do not establish compatibility; they have multi-action/position lifecycles | Not qualified by this integration |
| Shared wallet | GatewayBase resolves an actual wallet address, chain and network; multiple controllers may share a connector | Reviewed source; not proof that arbitrary configured controllers share one real account |
| Controller attribution | ExecutorOrchestrator tracks executors, positions and P&L by `controller_id` | Reviewed source; attribution is not a separate spendable asset pool |
| Aggregate risk | V2WithControllers includes per-controller and global drawdown controls, plus manual stopping | Reviewed source; Control Tower does not claim their absence |
| Public quote response supplies exact unsigned transaction | Uniswap router quote returns ID, tokens, numeric estimates and route description; calldata/value/target remain in the process cache | Unsupported as a complete external preparation envelope |
| Retained router preparation | `executeQuote` uses cached target/calldata/value, then adds current nonce and gas and invokes an external signer | Reviewed source; no independent immutable envelope is exposed to Aftercheck |
| Gateway exact-action ingestion into F1 | Router version/route/account and hidden preparation material require additional qualification | Unsupported in this release; Path A is used |
| Full Hummingbot runtime | Source import attempted; compiled connector base absent | Not run; the controlled port scope is explicit |
| Actual financial outcome | Produced by the existing isolated executor, observer and settlement system | Separate from Hummingbot strategy participation; see the F7 acceptance evidence |

## Gateway call chain and the exact-action boundary

The inspected [`GatewayHttpClient`](https://github.com/hummingbot/hummingbot/blob/3351adad0a09f6a57a202219d3e52fe794672421/hummingbot/core/gateway/gateway_http_client.py) exposes quote, direct execute-swap and execute-quote operations. The underlying Uniswap paths have materially different semantics:

1. [`quoteSwap`](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/quoteSwap.ts) chooses exact-input for SELL and exact-output for BUY. It resolves actual token metadata and uses AlphaRouter when available, otherwise the direct Universal Router service. Recipient is the supplied wallet address or a placeholder when none is supplied. It caches the trade, request and method parameters under a UUID. Public amounts are JavaScript numbers, produced with `parseFloat`; those estimates must not become Aftercheck's authoritative raw quantities.
2. [`AlphaRouterService`](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/alpha-router.ts) requests Universal Router `V2_0`, with V2/V3 and where available V4 routing. The [fallback service](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/universal-router.ts) selects a version for the configured network. The code creates slippage-derived protection and a deadline; it does not establish that the emitted command stream matches Aftercheck's narrow qualified profile.
3. [`executeQuote`](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/executeQuote.ts) retrieves cached material and uses the retained `to`, `calldata` and `value`. It does **not** call the router again in this path. Wallet and network arrive as execution arguments; nonce and gas are obtained at execution. It checks token-to-Permit2 and Permit2-to-router allowances, and throws when they are insufficient. Wallet or Ledger signing and broadcast happen inside this external Gateway path. The endpoint does not expose a reviewed immutable preparation envelope to this integration.
4. [`executeSwap`](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/router-routes/executeSwap.ts) obtains a **fresh** quote and immediately executes its ID. It cannot inherit an assessment of an earlier quote. The separate [CLMM execution path](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/clmm-routes/executeSwap.ts) constructs SwapRouter02 parameters at execution and has separate allowance semantics.
5. The [quote cache](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/services/quote-cache.ts) is process memory keyed by quote ID and connector. Its inspected implementation is not an immutable evidence store or a durable idempotency ledger. A cached ID is insufficient to prove prepared-call identity, chronology, completion or a policy PASS.

The [deployment table](https://github.com/hummingbot/gateway/blob/72d3938bd5aee723c9ce607813f572b6444d34d9/src/connectors/uniswap/uniswap.contracts.ts) includes multiple router generations and networks. None is automatically admitted to the current Aftercheck local profile. No Gateway service, wallet, approval route or public RPC was used by the adoption experiment.

A future Path B seam needs an exact raw-unit, account/network-bound, complete unsigned target/calldata/value envelope with retained source and expiry context. The caller must receive its immutable digest before the separate executor commits handoff. F1 must decode the entire command stream and establish the maximum debit and owner minimum under an already reviewed profile. Any execution-time reconstruction needs a new assessment. Exposing a new endpoint by itself would not qualify its financial semantics.

## Existing risk and accounting overlap

Hummingbot already has substantive local risk/accounting functionality. [`V2WithControllers`](https://github.com/hummingbot/hummingbot/blob/3351adad0a09f6a57a202219d3e52fe794672421/scripts/v2_with_controllers.py) checks global and per-controller drawdown and can stop controllers or the strategy. [`ExecutorOrchestrator`](https://github.com/hummingbot/hummingbot/blob/3351adad0a09f6a57a202219d3e52fe794672421/hummingbot/strategy_v2/executors/executor_orchestrator.py) tracks active executors, positions, realized/unrealized results and persistence. [`GatewayBase`](https://github.com/hummingbot/hummingbot/blob/3351adad0a09f6a57a202219d3e52fe794672421/hummingbot/connector/gateway/gateway_base.py) tracks in-flight transactions and includes timeout reconciliation before resubmission. These are reviewed source facts, not an audit of every recovery path.

Control Tower adds a separately defined owner obligation/reserve mandate, one canonical shared-capital lane and independently replayable supported financial findings. A virtual strategy allocation, P&L row or controller identity cannot mint a new lane over the same account. The adoption runner receives its actor, operation, lane and environment from the trusted owner binding; it cannot select them through tool arguments. The ordinary `clock` assignment used in the demonstration denotes the existing registered slot; the runtime evidence explicitly identifies the participant as Hummingbot DEXTrade. It is not a renamed reference strategy.

## Runtime adaptation, provenance and safety

The retained file has SHA-256 `6203da1faf57c57cd4830c0d6d9a54dcbfd0c64435aefd284cf2b0aec95f0faa`. Its license has SHA-256 `f0dd03c14db3dfbce03c166645f88fda96599ad1a5d217fddb49134de8c72a29`.

The [runtime loader](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/upstream_runtime.py) parses that fixed source, selects the entire original DEXTrade class and compiles every class statement/method unchanged. It replaces the framework base with a connector/logging port and the Pydantic config with an immutable dataclass. It uses actual Python Decimal, datetime and asyncio. It never loads an arbitrary script from a tool request. The small runner has no third-party Python dependency beyond the repository-local SDK, which uses the standard library.

The v2.12 framework dependency boundary was inspected, including its [Cython StrategyPyBase](https://github.com/hummingbot/hummingbot/blob/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578/hummingbot/strategy/strategy_py_base.pyx), [script base](https://github.com/hummingbot/hummingbot/blob/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578/hummingbot/strategy/script_strategy_base.py) and [installation dependencies](https://github.com/hummingbot/hummingbot/blob/1fe83f7e78c380e5a6057d7eeac1e9abeabd8578/setup.py). Direct import from the actual source checkout failed with `ModuleNotFoundError: No module named 'hummingbot.connector.connector_base'`. The port implementation avoids claiming those compiled extensions or the full all-connectors runtime were installed. This is a bounded component adoption decision, not a claim that full installation is impossible.

The [connector](https://github.com/denchik37/aftercheck/blob/main/examples/hummingbot/consumer.py) obtains the assigned F1 preparation before the price decision because the strategy needs a real quote. Recording a proposal creates no capital hold. The original threshold branch then invokes placement. On a protection gap, the connector consumes the real denial, retains evidence and raises a bounded deferral through the original exception path. The next original scheduled tick asks for fresh owner-floor preparation. On insufficient capacity, it waits with the policy unchanged. On accepted advisory admission, it pauses for separate operator handoff. It never returns a fabricated order ID, marks the upstream trade executed or emits a fill event. The strategy's unavailable starting output balance remains `null`, rather than a made-up zero.

The exact local profile fixes the two TEST token contracts and 18-decimal token implementation. Decimal prices are only strategy inputs. Raw integer strings and the existing F1/F3 results remain authoritative. Ordinary response text is never interpreted as an instruction. Definitive stale revision refusals may cause a bounded fresh-reference request with a new key; timeouts, uncertain commits, historical replay and arbitrary failures do not cause mutation retries.

## Run and inspect

The primary end-to-end command is provided by the F7 local adoption harness. For an already activated local session, issue a binding through the operator-only bootstrap, then invoke the standalone strategy process:

```bash
npm run tower:bind-agent -- --session output/my-session --agent clock --demo-protection-gap
python3 examples/hummingbot/consumer.py \
  --root "$PWD" \
  --node "$(command -v node)" \
  --config "$PWD/output/my-session/agent-clock/binding.json" \
  --prefix external-threshold --mode workflow --target 1
```

The session must already have its frozen mandate and operations; follow the existing [operator guide](https://github.com/denchik37/aftercheck/blob/main/docs/control-tower/README.md). Startup arguments are trusted operator configuration. The SDK and tools do not accept these paths, credentials, identities or a shell command from an agent request.

The result includes the immutable upstream identity, actual strategy journal and state transitions, qualified quote references, every SDK request/response, denial evidence, reservation result and operation package. `status=COMMITTED` means an advisory capital commitment only. `strategyClaimedExecution=false`, `gatewayInvoked=false` and the separate executor evidence preserve the authority distinction. Preserve only reviewed exported evidence; the binding/session directories contain private local credentials.

To demonstrate a non-triggering decision with the same actual quote, run on a fresh binding/session with `--target 0.5`. The strategy can acquire a proposal, but its original threshold never requests a reservation. Every new attempt uses a new idempotency prefix. `--mode inspect` performs reads only. The optional process barrier is for the controlled contention harness, not a remote service.

Run the independently identified strategy behavior tests:

```bash
python3 -m unittest discover -s examples/hummingbot -p 'test_*.py' -v
```

These tests cover threshold/equality/non-trigger decisions, original scheduling, in-progress/executed guards, quote failures, placement-deferral retry, exact units and retained source identity. Their connector inputs are explicitly fixtures. The separate local-EVM adoption run supplies genuine financial feedback, shared-lane contention, executor, settlement and offline-replay evidence. The two forms of testing are not interchangeable.
