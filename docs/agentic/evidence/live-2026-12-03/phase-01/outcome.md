# Aftercheck Outcome Contract

Operation: sepolia-feasibility-phase-01
Evaluator: aftercheck-outcomes/1.0.0
Prepared action binding: **NOT_PREPARED**
Execution: **UNKNOWN**
Protocol support: **UNSUPPORTED**
Evidence: **PARTIAL**
Observation finality: **NOT_OBSERVED**
Bound outcome verdict: **UNKNOWN**
Separate actual transaction policy: **UNKNOWN**

Policy provenance: RECORDED_PROSPECTIVELY_LOCAL; LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED.
Policy digest: 0x686035efbce3b2180f57a46f897329fbfd6bcaed3e40b44f25a588ba57bc658b
Intent digest: 0x5c7c3ffcc00a88c852f04793a90bd61c8c5aad102cf4742d5605f1c6308c408c
Evidence digest: unavailable

| Check | Finding | Explanation |
|---|---|---|

## Limitations

- RPC and local-EVM observations are not independently verified consensus, a state proof, or evidence-source authentication.
- A matching digest establishes integrity, not historical consent. Local timestamps are not external witnesses.
- Only chain, sender, target, native value and exact calldata bind the financial action. Nonce, fee fields, gas limit, transaction type and signature are not identity commitments; unsupported execution types are still rejected.
- Receipt-emitted quantities are scoped to the pinned plain-token runtimes. Transaction-boundary reserves are not established.
- Offline replay recomputes retained observations and does not refresh state or finality.
