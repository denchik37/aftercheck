# Control Tower security and operational limits

## Supported trust boundary

The service is for one trusted local operator on a trusted host and filesystem.
It binds only `127.0.0.1`. It is not a multi-user hosted service, an OS sandbox,
wallet ownership authenticator or defense against another process running as the
same operating-system user. Local Anvil is a disposable execution environment
with test accounts; it must never be treated as a protected wallet service.

F1 remains advisory/read-only. F3 is cooperative atomic accounting: outside
systems can ignore it or spend through another path. A hold is neither custody
nor an onchain lock. A compatible F2 report cannot admit a current operation or
weaken the selected decoder/profile. Missing or conflicting evidence remains
unknown, unavailable or disputed.

## Transport controls

- Random startup access code, timing-safe comparison, bounded failed logins,
  eight expiring local sessions and HttpOnly SameSite=Strict cookies.
- Exact Host and Origin checks; forwarded authority headers, null/cross-origin
  requests and hostname aliases are refused. No CORS allowance.
- Same-origin JSON plus a session-bound CSRF token for every POST. Codes and
  coordinator credentials never enter URLs or browser storage.
- Exact command fields, fixed actors and package kinds, strict UTF-8/JSON,
  duplicate-key rejection, 64 KB commands and bounded 8 MB package input.
- Four concurrent API requests, bounded headers/connections/timeouts, generic
  safe errors, no stack traces or private filesystem paths in responses.
- A fixed public asset allowlist, no source-map/private-session routes, no
  arbitrary filesystem reads, shell endpoint or imported-URL proxy. Session
  storage cannot be placed inside the public web tree.
- CSP restricts scripts, connections and assets to local reviewed resources;
  no framing. The unchanged standalone legacy report viewer has a route-specific
  allowlist of its three exact inline-script SHA-256 hashes and no connection
  permission. Other pages allow only external same-origin scripts. Inline styles
  remain necessary for existing views.

The cookie intentionally lacks `Secure` on the supported loopback HTTP service.
Remote hosting requires TLS and a reviewed authentication/session design; placing
this server behind an unreviewed proxy or tunnel does not create that boundary.

## Private files and publication

The startup session holds credentials, store files, client request files,
submission markers and authoring receipts. On the qualified Linux platform the
directories are private and the JSON files use mode 0600. Paths are checked for
symlinks, file type and permissions. Do not copy a session into public assets,
upload its parent directory or include startup stdout in a demonstration video.

Public evidence is selected explicitly: browser downloads/screenshots, sanitized
assertion summaries, full offline replay results, and reviewed execution evidence
subdirectories. CI artifact paths exclude private sessions, credentials, stores,
requests and operator startup output. The public source, generated assets,
artifact bytes and metadata are inspected before feature-branch publication.
The private account-associated F2 probe capture is not shipped with this app.

## Recovery semantics

Authoring review/activation association is durable and reads active policy truth
from F3. Idempotent application receipts prevent a lost response from becoming a
new command. F3's expected revisions, SQLite transaction and immutable operation
journal remain the final financial boundary. Busy/unavailable storage does not
produce success or zero capacity.

Fresh preparation never silently closes an existing hold. Explicit unused-hold
cancellation is available only before any handoff/attempt/evidence. Once handed
off, a timeout, pending receipt, expiry, browser reload or process restart leaves
exposure counted. The external executor's durable submission marker forbids an
automatic retry when submission status is uncertain.

The receipt-pending regression preserves a matched nonconflicting pending
transaction without prematurely freezing it merely because complete outcome
support is unavailable before its receipt. It still cannot settle or release
capital. Conflicts, mismatches, unsupported terminal outcomes, reversions,
replacement ambiguity and invalidation retain the conservative dispute/freeze
behavior. Current F3 has no automatic reorg reconstruction/unfreeze.

## Evidence limits

The local token, router, pool, account, environment, genesis and block identities
are explicitly qualified. These controlled local observations do not establish
public-chain consensus or owner-wallet consent. Receipt-scoped transfer evidence
is not a complete state proof, and a block-end balance does not establish a
transaction-boundary reserve. F3's accepted snapshot incorporates the observed
debit for its advisory accounting; it does not manufacture that separate F1 proof.

Replay trusts no supplied verdict. Its strict parser and domain recomputation
check source relationships, exact amounts, complete reports and package digests.
Network entry points are guarded and server replay gets no write permission or
coordinator credential. Historical actor/source/time labels remain local producer
claims, not cryptographic proof of consent or independently witnessed chronology.

## Bounded local demonstration

The session is intentionally finite: one lane; the existing F3 64-outstanding and
512-event bounds; bounded client history; one-hour frozen operations; 600-second
freshness windows; 256-header ancestry collection. Real 30-second block
production supports normal human interaction without freezing/backdating clocks.
Very long inactivity or history exhaustion fails closed. Start a new disposable
session while preserving the previous evidence instead of pruning unresolved
exposure. The guided demonstration settles Clock; reconciliation explicitly
targets the selected strategy's eligible hold. Native-token and public-chain
coordination are outside this application profile.

No audit, production protection, deployment, sponsor approval or event eligibility
is established by this local acceptance. The later hosting decision needs a
persistent Node service and authoritative SQLite storage; static replay alone
cannot perform live coordination.
