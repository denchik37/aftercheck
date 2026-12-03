# Aftercheck Outcome Contract

Operation: local-reserve-unknown
Evaluator: aftercheck-outcomes/1.0.0
Prepared action binding: **MATCH**
Execution: **SUCCEEDED**
Protocol support: **SUPPORTED**
Evidence: **PARTIAL**
Observation finality: **LOCAL_EVM_NO_CONSENSUS_FINALITY**
Bound outcome verdict: **UNKNOWN**
Separate actual transaction policy: **UNKNOWN**

Policy provenance: RECORDED_PROSPECTIVELY_LOCAL; LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED.
Policy digest: 0x6d9478a8a26fc259d5172245eb295bdf3a20a197f22916bb494d15364acf5b26
Intent digest: 0x10a673c1006a8568f8f542f675c802eb617df002484744b82c22ec6e98150bce
Evidence digest: 0x7f754466cdc0261ff572ccbf4a7a0234d366465d6879306f9e8c2f5bb4893f3f

| Check | Finding | Explanation |
|---|---|---|
| chainId | PASS | Included transaction chain compared with the owner policy. |
| account | PASS | Included direct EOA payer compared with the owner policy. |
| recipient | PASS | Decoded recipient reconciled with pool and token events. |
| tokenPair | PASS | Qualified token identities compared with the owner policy. |
| maxInputRaw | PASS | Exact receipt-emitted input amount compared with the maximum spend. |
| minOutputRaw | PASS | Exact receipt-emitted output amount compared with the original required minimum. |
| operationExpiration | PASS | Captured inclusion block timestamp compared with the operation expiration. |
| reserveFloorRaw | UNKNOWN | Transaction-boundary input-token reserve is unavailable. Block-end balances are not substituted. |
| intentExpiry | PASS | Included block time compared with the frozen proposal expiration. |
| executionQuoteFreshness | PASS | Quote age at the observed execution time compared with the frozen freshness requirement. |

## Limitations

- RPC and local-EVM observations are not independently verified consensus, a state proof, or evidence-source authentication.
- A matching digest establishes integrity, not historical consent. Local timestamps are not external witnesses.
- Only chain, sender, target, native value and exact calldata bind the financial action. Nonce, fee fields, gas limit, transaction type and signature are not identity commitments; unsupported execution types are still rejected.
- Receipt-emitted quantities are scoped to the pinned plain-token runtimes. Transaction-boundary reserves are not established.
- Offline replay recomputes retained observations and does not refresh state or finality.
- This operation ran only in an isolated local EVM with disposable test assets; it is not a public-testnet observation.
- RPC values and retained local-EVM values are observations, not independent consensus or cryptographic state proofs. Integrity digests authenticate neither their source nor the original instructions.
- Receipt-emitted amounts are evaluated only for the qualified plain-token runtime identities. They are not a general ERC-20 balance proof.
- Hash-bound contract code and metadata are block-end observations. Transaction-boundary reserve and allowance state is not reconstructed.
- Finality is a separate captured observation; offline replay cannot refresh canonicality, finality or quote freshness.
- Pool prices and ticks are range-checked. This evaluator does not independently simulate the full AMM price and liquidity transition.
- The supported transaction types are legacy, access-list and EIP-1559 (0, 1, 2). Blob and delegated-code transactions are excluded; their additional cost or execution semantics are not assessed.
