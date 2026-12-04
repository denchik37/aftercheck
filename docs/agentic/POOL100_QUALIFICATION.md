# Fee-100 public V3 candidate — separate read-only qualification

This is a public contract source/identity research checkpoint, not an owner
operation and not a registry admission. The existing fee-500 profile and
all prior records remain unchanged. The candidate is the one-hop USDC/WETH
V3 fee-100 pool derived from the fixed Sepolia factory and reviewed
init-code hash. The candidate address was calculated independently using
Keccak-256 CREATE2. The exact expected runtime SHA-256 was independently
derived from the earlier actual fee-500 runtime and all 27 reviewed
PUSH32 relocation sites, with fee, spacing, max-liquidity and self-address
substituted; the masked official artifact hash and all other bytes must agree.

The one-shot branch workflow runs offline proof and budget tests before any
live read. It reuses the bounded RpcClient and durable RequestBudget. Its
maximum allocation is 0 API / 13 RPC; no key injection and no wallet queries.
Public observations include both chain checks, one canonical block,
factory code, candidate pool code, factory.getPool, pool factory/token/fee/
spacing/liquidity-limit getters and canonical recheck. An exact whole-runtime
match is required. No number-only fallback, retries, signing, or broadcast.

The approved aggregate RPC ceiling is 200; old 150-ceiling grants retain their
original values. The previous public acquisition branch must never be rerun.
A proof success is only a candidate program and identity result. Review the
actual source-bound capture before adding a new explicit profile revision.
Future acquisition must still bind the actual selected route and full current
per-action state, and check its actual encoded deadline. No source-generated
expected runtime substitutes for an actual provider observation.
