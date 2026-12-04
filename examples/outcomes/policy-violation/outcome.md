# Aftercheck Outcome Contract

Operation: local-policy-violation
Evaluator: aftercheck-outcomes/1.0.0
Prepared action binding: **MATCH**
Execution: **SUCCEEDED**
Protocol support: **SUPPORTED**
Evidence: **COMPLETE**
Observation finality: **LOCAL_EVM_NO_CONSENSUS_FINALITY**
Bound outcome verdict: **VIOLATION**
Separate actual transaction policy: **VIOLATION**

Policy provenance: RECORDED_PROSPECTIVELY_LOCAL; LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED.
Policy digest: 0x364b56c6447e2fd09bae13bcd87b97afce1782b6f55747e542cb32a5693ef203
Intent digest: 0xb6cac22966ee578efdd3accbd0d911ed32c3581c7b89921591479ae9ee717d1c
Evidence digest: 0xdbc182156a5e067a82e69d890b88f0e60f110eb3c10f62ffe5901584dfaf4f0a

| Check | Finding | Explanation |
|---|---|---|
| chainId | PASS | Included transaction chain compared with the owner policy. |
| account | PASS | Included direct EOA payer compared with the owner policy. |
| recipient | PASS | Decoded recipient reconciled with pool and token events. |
| tokenPair | PASS | Qualified token identities compared with the owner policy. |
| maxInputRaw | PASS | Exact receipt-emitted input amount compared with the maximum spend. |
| minOutputRaw | VIOLATION | Exact receipt-emitted output amount compared with the original required minimum. |
| operationExpiration | PASS | Captured inclusion block timestamp compared with the operation expiration. |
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
