# Aftercheck Outcome Contract

Operation: sepolia-feasibility-phase-02
Evaluator: aftercheck-outcomes/1.0.0
Prepared action binding: **NOT_PREPARED**
Execution: **UNKNOWN**
Protocol support: **UNSUPPORTED**
Evidence: **PARTIAL**
Observation finality: **NOT_OBSERVED**
Bound outcome verdict: **UNKNOWN**
Separate actual transaction policy: **UNKNOWN**

Policy provenance: RECORDED_PROSPECTIVELY_LOCAL; LOCAL_CLAIM_NOT_EXTERNALLY_WITNESSED.
Policy digest: 0x05800272fa9fe5cebf44bd76b0d17c1f25f82236ffd33d1792bdbde0c27861f1
Intent digest: 0x47c026e679e22bece4748b34cdae4060bdb50fa7f209fe678be2a23b8a979685
Evidence digest: unavailable

| Check | Finding | Explanation |
|---|---|---|

## Limitations

- RPC and local-EVM observations are not independently verified consensus, a state proof, or evidence-source authentication.
- A matching digest establishes integrity, not historical consent. Local timestamps are not external witnesses.
- Only chain, sender, target, native value and exact calldata bind the financial action. Nonce, fee fields, gas limit, transaction type and signature are not identity commitments; unsupported execution types are still rejected.
- Receipt-emitted quantities are scoped to the pinned plain-token runtimes. Transaction-boundary reserves are not established.
- Offline replay recomputes retained observations and does not refresh state or finality.
