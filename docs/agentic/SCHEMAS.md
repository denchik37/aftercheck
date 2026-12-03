# Outcome Contract data contracts

All schemas are additive. The historical inspector's v1 evidence, policy and
report are unchanged. Source: [`outcome-contracts.ts`](../../src/outcome-contracts.ts).

## Frozen instructions

`aftercheck.outcome-policy.v1` contains `policyId`, integer `revision`, provenance,
chain, account, recipient, input/output token addresses, positive `maxInputRaw`,
`minOutputRaw`, allowed `profileId`/router, `quoteMaxAgeSeconds`, and Unix-second
`createdAt`/`expiresAt`. Optional `reserveFloorRaw`, `maxGasCostWei` and
`approvalRequirement: EXISTING_PERMIT2_ALLOWANCE` are requirements, not hints.
They stay present when the available evidence cannot establish them.

`aftercheck.agent-intent.v1` contains operation ID/revision, agent label, decision
origin (`autonomous`, `human_mediated`, `deterministic_simulator`), chain/account,
recipient, token pair, exact positive `amountInRaw`, times and optional purpose.
`createIntent(policy, proposal)` assigns the policy ID/digest. A caller cannot
inject a different policy binding. The proposal is deliberately allowed to
violate a policy so the evaluator can explain a denial.

`aftercheck.operation.v1` binds both normalized records and their separate
SHA-256 digests. Normalization lowercases addresses and retains canonical
decimal raw amounts. Financial arithmetic uses bigint; unsafe JSON numbers,
negative values, exponent-form amounts and uint256 overflow are invalid.
Unknown fields and schema versions fail closed. JSON input rejects duplicate
or unsafe object keys. Public async entry points detach their inputs before
yielding and return deeply frozen records.

Changes create a different policy/intent digest and a new operation revision.
The original policy is not replaced in an existing evidence package. Revision
numbers and local times do not authenticate consent or independently establish
chronology. `RECORDED_PROSPECTIVELY_LOCAL` and `SUPPLIED_RETROSPECTIVE` are
explicitly distinct, and neither is a principal signature.

## Acquisition and preparation

`aftercheck.quote-evidence.v1` binds operation, policy, intent, quote revision,
acquisition time, source, router version and exact request/response JSON text.
Sources distinguish `UNISWAP_TRADING_API`, `LOCAL_EVM_SIMULATION`, and
`SYNTHETIC_FIXTURE`. Optional approval inspection retains separate exact bodies.
The API parser accepts finite decimal *metadata* such as price-impact estimates;
checked financial amounts must still be canonical raw strings. Raw JSON text
preserves unknown response fields without giving them financial meaning.

`aftercheck.prepared-execution.v1` commits to the quote digest, exact chain,
sender, target, native value, calldata and calldata SHA-256, profile/version,
evaluator identity and preparation time. Optional `/swap` acquisition bodies
must reference the unchanged quote and return the exact prepared transaction.
The supported command cannot carry an embedded permit signature. Credentials
and reusable spending signatures are rejected from retained acquisition data.

Nonce, gas limit, transaction type, fees and signature are outside the
financial-action identity. They may change without changing the action. That
does not make arbitrary transaction types supported: delegated/account-abstraction
execution remains rejected. Actual gas, when required, is separately evaluated
from receipt gas used and effective gas price.

`aftercheck.preflight-state.v1` retains an identified block and canonical recheck,
hash-bound code, input balance, token allowance to Permit2 and Permit2 allowance
to the router. Its digest does not authenticate the RPC provider. Future state
can change after observation, and reserve/actual-gas requirements remain unknown
before execution.

## Execution and replay

`aftercheck.execution-reference.v1` binds an externally supplied transaction hash
to the operation and prepared digest. Registration is idempotent for the same
association. A replacement must identify the current preceding reference;
duplicate/conflicting associations are rejected within the supplied history.
This is a caller-owned append-only history, not a global reservation database.

`aftercheck.execution-evidence.v1` retains actual transaction, receipt, block,
canonical recheck, optional finality observation, hash-bound state reads and
collection errors. Public-testnet, local-EVM and synthetic environments are
distinct. The evaluator's committed runtime registry controls qualification;
an imported package cannot qualify its own contracts.

`aftercheck.preflight.v1` contains per-check findings and one advisory decision:
ALLOW_ADVISORY, DENY, UNKNOWN, UNSUPPORTED or AWAITING_REQUIRED_INPUT.
`aftercheck.agent-outcome.v1` keeps intent provenance, binding, execution,
protocol support, evidence completeness, observation finality and financial
verdict separate. A mismatched transaction may have separately useful actual
policy findings, but the bound operation verdict remains UNKNOWN.

`aftercheck.outcome-package.v1` is one self-contained JSON artifact with the
whole record, manifest, supplied reports and integrity digest. CLI exports also
extract convenient individual JSON/Markdown files. Replay verifies the hashes,
recomputes every supported finding from inputs and rejects supplied reports that
differ even if their package hashes were recomputed. It uses the captured
evaluation time and never refreshes quote validity or chain finality.

All timestamps are Unix seconds, checked as bounded safe integers. They are
metadata, not financial quantities. Byte strings, arrays, depth and input sizes
are bounded. Package JSON is limited to 8 MB; raw API bodies to 1 MB each.
