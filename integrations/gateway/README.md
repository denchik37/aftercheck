# Pinned Gateway preparation component

This optional module executes the genuine Hummingbot Gateway 2.18.0 `UniversalRouterService.getQuote` against the explicitly configured disposable local market. The entire upstream constructor, route search, Quoter reads, SDK transaction construction, deployment resolver and cache are retained byte-for-byte. See `source.json` and the retained Apache-2.0 license.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Use the [integration guide](../../docs/open-agents/GATEWAY.md) for assignment, capture, import, native Hummingbot participation and lifecycle reproduction.

`captureGatewayPreparation(configuration, operation, {slippageBps})` returns `{envelope, nativeEvidence}`. Configuration and the frozen operation are trusted operator values. The envelope is untrusted producer input when submitted to Control Tower. `NATIVE_GATEWAY_V1` imports it through the same authoritative F1/F2/F3 engine as existing clients. No provider verdict, profile declaration or claimed debit is accepted as financial authority.

The local adapter adds the known chain-31337 deployment to the retained Gateway table and SDK's deployment map, selects the SDK's native 2.1.1 six-field command encoding compatible with the narrow qualified 2.1.2 action, supplies bounded logs, and rejects access to the unused execution-only Ethereum service. It never rewrites calldata. All calls to the loopback RPC are limited to read methods; native pool and Quoter calls use one EIP-1898 block context. The original method parameters and every RPC observation are retained separately from the compact canonical envelope.

This is a component runtime with a local configuration adaptation. It is not a full HTTP Gateway deployment. Ordinary capture has no wallet, approval, signing, transaction submission or reservation operation. A separate explicitly authorized execution-only module qualifies adapted native cached execution, as described below. The public quote route's floating-point displays are not used as authoritative raw quantities.

The package lock pins this installed component subset. Direct Uniswap versions match the reviewed upstream lock; unrelated Gateway connectors and full-server dependencies are intentionally absent. The native source loader verifies retained hashes before compiling TypeScript with the pinned compiler. Only listed dependencies and fixed configuration ports can be loaded; request content is never evaluated as code.

## Separate native cached execution

`cached-executor.mjs` and `execution-runtime.mjs` are execution-only modules. They are never imported by the ordinary capture CLI, financial runtime, SDKs, MCP server, browser or replay. `scripts/open-agents/gateway-cached-qualification.mjs` runs their independent controlled scenario.

The original Gateway `executeQuote` function runs against the same native quote/trade/cache objects across import, reservation and durable handoff. Its sole source patch changes the hardcoded canonical Permit2 address to the already qualified disposable local deployment. The original source remains retained; original/patched hashes and the exact configuration change are recorded. Fixed local network/wallet ports retain real allowance, nonce and fee reads. The existing external executor's `sendExact` boundary checks the admitted complete call, forbids additional actions and permits one submission. It writes the transaction reference before native confirmation processing.

The two original Ethereum confirmation helper bodies run unchanged with a representation adapter for the actual ethers receipt. Gateway's expected amounts remain provider estimates. Existing independent observation and snapshot settlement determine financial outcome. The actual controlled cached-execution run established a matching successful swap and financial PASS, retained the other agent's hold and reproduced operation/capital replay.

The scope is `ADAPTED_UPSTREAM_NATIVE_CACHED_EXECUTE_QUOTE`, not a full Gateway HTTP server or public funded wallet. Cache state does not survive process restart and is never reconstructed as a retry. The ordinary preparation path and this deeper execution experiment retain separate identities and evidence.

`scripts/open-agents/gateway-executor-boundaries.mjs` independently exercises 12 negative dispatch checks and a deliberately injected post-send component failure with one real local transaction. It proves durable reference retention, restart without resubmission, continued exposure, authentic observation and snapshot settlement. It does not label the injected failure as an upstream defect.
