# Aftercheck Outcome Contract

Operation: local-accepted
Evaluator: aftercheck-outcomes/1.0.0
Prepared action binding: **MATCH**
Execution: **SUCCEEDED**
Protocol support: **SUPPORTED**
Evidence: **COMPLETE**
Observation finality: **LOCAL_EVM_NO_CONSENSUS_FINALITY**
Bound outcome verdict: **PASS**
Separate actual transaction policy: **PASS**

Policy provenance: RECORDED_PROSPECTIVELY_LOCAL; LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED.
Policy digest: 0xccde74eef99fd2deb676e17e622e97d8333c94ae14dd86f199e600ee929895a2
Intent digest: 0xb974defb6feaa11b86d8d5db9e0fb3375b0182a96e6b12fe0f470927aa447812
Evidence digest: 0x24f7c2ebd7d49c745a7ab4274b7400088b89342e6522b42b80c7c0fd264e1342

| Check | Finding | Explanation |
|---|---|---|
| chainId | PASS | Included transaction chain compared with the owner policy. |
| account | PASS | Included direct EOA payer compared with the owner policy. |
| recipient | PASS | Decoded recipient reconciled with pool and token events. |
| tokenPair | PASS | Qualified token identities compared with the owner policy. |
| maxInputRaw | PASS | Exact receipt-emitted input amount compared with the maximum spend. |
| minOutputRaw | PASS | Exact receipt-emitted output amount compared with the original required minimum. |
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
