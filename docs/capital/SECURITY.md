# Capital Coordinator security and evidence boundary

This document describes the implemented F3 boundary and its reviewed limits.
It is not an independent audit or production-protection claim. Exact source,
executed tests and artifacts are in [the acceptance record](ACCEPTANCE_2026-12-04.md).

## Authority and isolation

The coordinator is advisory. Production modules, the operator CLI, reference
clients and historical replay do not hold a wallet key, approve a token or
broadcast a transaction. The real local signer exists only in the separate
disposable execution harness used for explicitly labeled controlled acceptance.
The agents' preparation adapter allows bounded read-only RPC calls to loopback.

Application principals are provisioned locally. Random 32-byte tokens are
returned once; SQLite stores only domain-separated SHA-256 token hashes.
Authentication precedes sensitive reads and idempotency lookup. Operator-only
registration freezes the owner policy/intent before an agent can append quote
or preparation. Agent ownership and shared mandate caps are checked again by
the transition engine. Authorized principals can inspect the common lane;
cross-tenant privacy is not a supported deployment model.

The store requires a private directory and regular private database/WAL/SHM
files, rejects symlinks/hardlinks, and uses exclusive initialization. POSIX modes
are checked on Linux. Windows permission behavior and native execution have not
been qualified. Processes sharing the filesystem/OS account are trusted: the
application does not defend against an administrator rewriting files, an
untrusted SQLite library, malicious clock, dishonest provider or another process
reading private credentials. An operator can create an unrelated second store;
this implementation cannot establish global capital exclusivity.

## Persistence and financial invariants

One SQLite transaction owns the current state, normalized identity mirrors,
authoritative F1 journal, hold/attempt, idempotency result and immutable event.
Writes use `BEGIN IMMEDIATE`, WAL and `synchronous=FULL`. Foreign keys, unique
live operation holds and permanent transaction associations supplement the pure
engine. Local durability still depends on the underlying filesystem and runtime.

Source token amounts are strict uint256 decimal strings. They remain TEXT in
SQLite; financial arithmetic uses bigint. Aggregate outstanding exposure and
signed deficits can exceed uint256 without truncation. Capacity is exactly
`accepted input balance - shared uncommitted reserve - outstanding maximum debits`.
Gas, allowance, expected output and another asset never credit this input lane.
The operator sees a deficit instead of a fabricated zero balance or favorable
decision.

Admission and handoff revalidate F1's complete prepared-action debit, exact
journal head, profile, immutable policy/intent, quote, current assessment,
snapshot and lane revision. The store evaluates once under its lock, then
checks the independently derived expiry interval immediately before commit.
Crossing an actual bound rolls back. Clock regression and transactions over
30 seconds fail closed. No mutable external acquisition occurs under that lock.

Successful execution retains the hold. Closure requires supported exact binding,
complete observed debit, unambiguous attempt, qualified terminal inclusion and
a sufficiently fresh accepted snapshot whose canonical lineage incorporates the
effect. Adopting that balance and closing the explicit eligible hold are atomic;
the observed debit is not subtracted again. A supported financial VIOLATION may
consume capital and remains a VIOLATION after settlement.

Expiry releases only a proven unused pre-handoff cooperative hold. Missing
receipts, uncertain submission, conflicting associations, reorg observations and
invalidated terminal evidence preserve exposure. A contradiction freezes the
lane even when the supplied contradictory observation is too old for admission.
Invalidating an earlier closure restores its disputed exposure, including when
invalidation and re-observation arrive together. Automatic reconstruction/unfreeze
and qualified zero-debit resolution of reverted/replaced attempts are unavailable.

## Observation and replay trust

The qualified observation records the exact environment/genesis, chain, account,
token runtime and decimals, canonical block identity, hash-bound balance read,
consecutive parent headers and relevant transaction inclusion. The pure validator
recomputes those fields from retained RPC rows. A producer's derived balance or
favorable label is not sufficient. Synthetic observations occupy an explicitly
different source namespace.

This establishes internally coherent provider-observed local evidence. It is
not a cryptographic state proof, public-chain consensus finality, or arbitrary
transaction-boundary balance attribution. Receipt arithmetic remains scoped to
F1's reviewed token/router profile. The F1 settlement projection still reports
`balanceSnapshotIncorporation: NOT_ESTABLISHED` and `releaseInstruction: NONE`;
F3's accepted snapshot and closure facts are recorded separately.

The versioned coordinator package contains the config, recorded principals and
roles, commands, observations, reference identities, historical results and
hash-linked events. It excludes credentials and active database files. Replay
recomputes transitions, exact amounts, references, temporal bounds and state
digests; fully rehashed semantically inconsistent histories are rejected.
Recorded principal roles, chronology and provider origin are claims within the
retained local evidence, not independent signatures or attestations.

Replay has no active store dependency and cannot create/restore a hold, refresh
finality, establish current balance, confer current admission authority or prove
that other coordinators do not exist. The supplied replay process guards fetch,
TCP, TLS, HTTP and UDP acquisition. The actual demo also invokes Node filesystem
permissions with read access only and uses separate processes for the coordinator
package and F1 dossier.

## Bounds and failure behavior

The configured lane permits at most 64 outstanding commitments. History is
limited to 512 retained events and an 8 MB strict JSON envelope; observations
also have a 2 MB envelope and at most 256 parent headers. SQLite busy waits are
bounded to at most 5 seconds (1.5 seconds by default). Reference child execution,
RPC calls and output capture also have explicit limits. Reaching a bound fails
closed. No unresolved commitment is pruned to regain space.

There is no production migration, compaction, credential-rotation service,
multi-host coordinator, account recovery service or public-chain acquisition
path. Such extensions require separate design and qualification. Restoring a
backup or importing a historical package must not silently become current
financial authority.

## Publication review

F3 adds no runtime package dependency; root and execution-harness lockfiles and
license files remain unchanged. The SQLite runtime is supplied by Node. Pinned
official contract sources retain the existing compiler/source manifests and
attribution. Existing F1 financial modules and browser assets are unchanged
relative to the pinned F1 base `d59a3534a26c7711f9750ccdf9f4084af2316f10`.

The capital CI upload uses an explicit allowlist: source manifests, summary,
capital log and the two public-reviewable scenario `evidence/` directories.
It excludes `private-store`, `private-credentials`, and `private-requests`.
The final selected archive is checked as decompressed bytes against every
generated local credential, unsafe member paths, links, private directories and
secret fields before publication. Recorded source/asset identities and local
test transactions remain labeled local. No owner-associated private transaction
record is needed to run or review this public feature.

Only the authorized Aftercheck feature branch and PR are publication targets.
These records establish no merge, hosted deployment, event submission, sponsor
approval, live public execution, custody protection or independent audit.
