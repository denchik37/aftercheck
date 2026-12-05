# Circuit integration architecture

## Implemented profile

F5 adds an optional Circuit integration panel to Control Tower. The supported
implementation links a Paper-only account, reads provider agent/session/activity
projections, offers explicitly confirmed Paper start/stop, and exports a
deterministically replayable evidence-coverage report. Genuine account and
provider acceptance remain separate from controlled test success.

The integration creates no F1 financial PASS, capital hold, signing authority or
treasury balance. Existing F1–F4 workflows and the retrospective inspector retain
their own profiles and evidence. The absence of required Circuit call evidence
is reported, rather than filled with invented F1 inputs.

## Component responsibilities

| Component | Responsibility |
| --- | --- |
| [`oauth.ts`](../../src/circuit/oauth.ts) | Exact return URL, random state, PKCE S256, one-use callback, issuer validation and operator-session binding |
| [`transport.ts`](../../src/circuit/transport.ts) | Fixed provider origin, strict bounded responses, token exchange, reads, narrow Paper controls, durable budgets and retry cooldown |
| [`service.mjs`](../../src/circuit/service.mjs) | In-memory session-scoped permits, empty-wallet admission, stale-result protection, explicit control confirmation and per-session ownership |
| [`http.mjs`](../../src/circuit/http.mjs) | Fixed authenticated application routes and clean callback redirect |
| [`server.mjs`](../../src/circuit/server.mjs) | Circuit-only server with no treasury mutation or execution-harness imports; exact assets and optional verified public release |
| [`circuit-contracts.ts`](../../src/circuit-contracts.ts) | Bounded allowlisted provider projections, exact string amounts, environment and identity validation |
| [`circuit-package.ts`](../../src/circuit-package.ts) | Coverage findings, integrity digests, export and independent recomputation |
| [`circuit-panel.js`](../../web/circuit-panel.js) | Integrated operator view and clearly distinguished offline replay |

The same service mounts optionally in the existing authenticated loopback Control
Tower. It does not broaden that server's bind address. The separate Circuit-only
server is available for a reviewed HTTPS topology; its existence does not prove
DigitalOcean deployment readiness.

## Account and HTTP boundaries

An authenticated operator starts linking. State and verifier stay on the server.
A short-lived HttpOnly `SameSite=Lax` cookie is scoped solely to the callback
path; it binds a cross-site return to the original live operator session. Normal
API authentication retains its HttpOnly `SameSite=Strict` cookie, origin checks
and CSRF token. Callback state is consumed synchronously before token exchange.

The provider permit exists only in process memory. It never goes to the browser,
export package, SQLite ledger or logs. Logout, local disconnect, invalidation,
expiry and process restart remove access locally. Circuit-side revocation is a
separate user action, and a local disconnect does not stop provider agents.
Returned provider text is untrusted; raw errors, arbitrary external URLs and
unknown fields are excluded from the retained projection. No generic upstream
proxy or arbitrary callback redirect is exposed.

New links replace the previous local credential epoch. Late requests cannot
restore a disconnected or replaced connection. A current connection requires an
empty returned wallet list. Explicit Paper session identity is required for
controls; a missing field or unknown environment cannot silently become Paper.
Unknown bounded provider statuses remain unknown, while a validated Paper
session identity is retained so an operator can request cleanup.

## Requests, attempts and restart behavior

The single private qualification ledger uses SQLite transactions. Every outbound
attempt is recorded before dispatch, including token exchanges and failures.
The fixed limit is 60 requests and two dispatched Paper starts. Ordinary requests
stop at 58, retaining two slots for explicit stop attempts. No automatic retry or
background polling exists. Observed `Retry-After` cooldown applies to all callers
and survives restart.

The ledger retains request kind, timing, safe request ID/status, idempotency key,
target identity, known Paper session IDs and uncertain attempts. It contains no
permit, OAuth code, verifier or raw provider response. It must remain on one
authoritative persistent filesystem, in a private directory outside public
source/build paths. The ignored `output/` tree is allowed locally. Relinking or
restarting must not reset a consumed budget.

A lost start response blocks new starts across restart. An explicit identical
retry uses the original idempotency key and target; it consumes another request
and start-attempt allowance. A successful response resolves the retained
uncertainty without erasing the earlier failure. No new key is automatically
created. A stop response establishes only the returned provider process status;
positions may remain open. Local permits and user ownership records do not
survive process restart, so unresolved provider sessions may require direct
inspection and stopping in Circuit.

## Evidence and financial interpretation

`aftercheck.circuit-package.v1` contains the selected snapshot, permitted
start/stop observations, a recomputed report, manifest and domain-separated
SHA-256 digests. It retains source SHA and observation/evaluation context when
available. Provider decimal strings are not converted into raw token units or
treated as exact spendable balances. Error text and omitted fields retain an
explicit coverage limitation.

The report keeps financial support `UNSUPPORTED`, policy verdict `UNKNOWN`,
prepared-call binding `UNAVAILABLE`, finality and coordination unestablished.
This is an evidence-availability assessment, not a second financial evaluator.
The existing F1 engine is never invoked with manufactured policy, call or
transaction inputs.

Activity lacks a stable provider event ID. The package preserves each observed
position and derives a scoped content digest; it does not merge equal entries
into a claimed unique event or assert complete history. Reading an older page
does not turn a partial capture into a full account ledger.

Browser replay runs in its bounded worker; CLI replay installs network guards and
recomputes the same package. Imported verdicts and digests do not bypass semantic
validation. Successful replay establishes reproducibility of retained inputs,
not provider honesty, wallet ownership, consent, chronology or current access.

```sh
npm run circuit:replay -- path/to/circuit-package.json
```

## Proposed deeper interface — not an existing API

A future cooperating agent would need a stable proposal/attempt ID, pinned
environment/account/token identities, exact prepared call and protections, an
immutable owner-policy reference, and a request/response path for F1/F3 advisory
findings. It must consume denial/unknown outcomes, preserve reservation and
handoff identities, and later report submission uncertainty and execution
references with idempotent semantics. Only independently qualified execution
and snapshots could close a real F3 commitment.

Circuit's partner contract does not presently establish that protocol.
Implementing an owner-controlled SDK agent which calls an external service is a
possible experiment, not evidence that imported agents obey Control Tower.
Paper accounts cannot be pooled into the local treasury to simulate that claim.
