# Circuit capability qualification

## Continuation update — 5 December 2026

The `control-tower` authorization entry point was observed accepting the exact
`http://127.0.0.1:4173/circuit/linked` callback at 17:07 UTC: HTTP 302 to a Circuit
origin, while an invalid-client negative control returned HTTP 400
`invalid_client`. This is **Observed live, scoped to the unauthenticated entry
point**. No redirect was followed, no code was exchanged and no authenticated
partner request or genuine Paper start was made. It does not close CI-02 or the
hosted portion of CI-01.

The production registration is separately **`control-tower-prod1`**, display
name **Control Tower Production-1**, with the exact callback
`https://aftercheck-control-tower-p5fhe.ondigitalocean.app/circuit/linked`.
The [source-bound public probe](evidence/2026-12-05-continuation/production-registration.json)
at 18:44 UTC returned HTTP 302 for that production pair and for the unchanged
development pair. Both crossed app-ID/return-URL pairs returned HTTP 400
`invalid_request`; the invalid-client control returned HTTP 400 `invalid_client`.
The earlier production rejection concerned the development ID paired with the
production URL. It is preserved as an earlier observation, not a current
production-registration failure. No approval or token exchange was performed.
The public OpenAPI remained byte-identical at version 0.1. The prepared SDK entry/client
also passed type qualification against the pinned official declarations in
[run 47552547078](https://github.com/denchik37/aftercheck/actions/runs/47552547078),
without a provider upload, account call or agent run.
The [continuation record](CONTINUATION_2026-12-05.md)
contains the executed evidence and the current baseline. The initial source
review below is preserved as an earlier checkpoint; its pending-registration
and historical-host assumptions are superseded by this update.

| Current addition | Classification | Limit |
| --- | --- | --- |
| Exact development and production registration pairs | Observed live, scoped | Public authorization entry only; completed account linking remains unexecuted |
| Split registration implementation | Fixture-tested | Exact pair selection, immutable OAuth identity, token exchange and browser URL validation; same original 60-request/two-start grant |
| Actual DigitalOcean application | Observed live, scoped | Healthy static component on accepted `084cc9f`; no operational Circuit component or reusable database observed |

See [the production-registration and hosting addendum](REGISTRATION_AND_HOSTING_2026-12-05.md)
for the current source, exact probe and remaining hosted boundary. The original
matrix below is explicitly historical and does not override this update.

## Original implementation source review

**Source review: 5 December 2026. Partner API: 0.1.** This record distinguishes
published provider semantics from executed integration acceptance. No successful
authenticated Circuit exchange, account linking or Paper session is established
by this source review. Controlled test responses are explicitly synthetic.

The selected profile is **Paper-only agent visibility and portable provider
evidence**. Exact financial verification and shared-capital admission remain
unavailable from the reviewed partner response fields.

## Qualification status at this checkpoint

| Capability group | Classification | Evidence level |
| --- | --- | --- |
| Application activation and exact redirects | Unavailable pending access | Registration confirmation not observed |
| OAuth/PKCE, agent/session reads and Paper start/stop | Documented | Implemented and controlled-tested; no live provider observation |
| Decimal and identity projection | Supported and qualified within controlled scope | Strict normalization and adversarial fixtures; provider truth unverified |
| Provider balances, fills and success status | Available but not financially qualified | Provider projections cannot establish raw spendable capital or F1 outcomes |
| Exact prepared-action assessment | Unsupported by the selected partner profile | Required call and policy-binding fields absent |
| Native synchronous agent feedback | Unknown beyond reviewed interfaces | No native hook found; SDK outbound HTTP is a possible separate experiment |
| Shared Circuit Paper capital lane | Unsupported | Documented isolated Paper accounts |
| Genuine consumed cooperative decision | Unavailable pending access and a qualified cooperating agent | No compliance or reservation claim |
| Independently verified real execution | Outside authorized qualification | No public-chain operation performed |
| DigitalOcean hosted linking | Unavailable pending deployment qualification | Static source specification; actual compute/storage boundary not established |

No row is classified **Observed live** in this record.

## Source register

Direct current Markdown and the generated OpenAPI were read. Cached rendered
pages differed materially: some omitted the newer read-only scope and session
activity, and an older holdings page described a superseded allocation model.
The hashes identify the reviewed source bytes; documentation may change later.

| ID | Official source | SHA-256 of reviewed bytes |
| --- | --- | --- |
| C1 | [Registration](https://docs.circuit.org/apps.md) | `fb27ff509189615c9c7f24065401651db417b412d411657d8ceb027917902710` |
| C2 | [Partner concepts](https://docs.circuit.org/apps-concepts.md) | `dcf3e5e8a69c36729b1ac8f9920811b8d11cc9cef2b9ba3512ff233fc95d3fab` |
| C3 | [Paper testing](https://docs.circuit.org/apps-testing.md) | `e418aa91f3bf0e747f5b40549459d3ddf69e27672b8791c2c7823edf984ffff1` |
| C4 | [OpenAPI 3.1 contract](https://docs.circuit.org/partner-openapi.gen.json) | `16f238551bb96d0fc807f589f7103c7f28cce4058199346dcd3478e74b3c1746` |
| C5 | [Execution model](https://docs.circuit.org/agent-developers/concepts/execution-model.md) | `f7462aef4ca33fbc79718c57c061364c827427f5c382eaf438ea57f01c01578a` |
| C6 | [Current holdings](https://docs.circuit.org/agent-developers/sdk-reference/holdings.md) | `01e4673cad2017dd896df31ce3335e63458650b92447229ee6b1ebc7053d26e3` |
| C7 | [Swap SDK](https://docs.circuit.org/agent-developers/sdk-reference/swap.md) | `a0c545675d1290bc55b6e0f51f57690c4e1584303a8399225bb8b6f750b4e202` |
| C8 | [Transaction SDK](https://docs.circuit.org/agent-developers/sdk-reference/transactions.md) | `0b883d9f83a7d36ee6582e51e7a60b83722a07c1378c5f511bdd94993f816c74` |
| C9 | [Running strategies](https://docs.circuit.org/agent-users/running-agents.md) | `8fa16db7cafcc02fa47180f726ab562e8b1150e7b1769b2847cd0c07f8e6fba7` |

## A1 — Linking and authorization

| Capability | Provider evidence | Qualified integration treatment |
| --- | --- | --- |
| App registration and exact return URLs | C1–C2 require a registered ID and exact URL | Registration and both selected return URLs remain unconfirmed |
| OAuth code + PKCE S256 | C2 documents authorize, issuer/state validation and token exchange | Implemented for controlled testing; genuine exchange pending |
| Development host | C1–C2 explicitly document HTTP `localhost` | Acceptance of `http://127.0.0.1:4173/circuit/linked` is unknown; no silent hostname substitution |
| Paper-only link | C2–C3: no selected wallets; returned `wallets` is empty | Request no wallet scopes, then reject any nonempty wallet array |
| Read-only wallet scope | Current C2 documents `wallet:read` | Outside this initial no-wallet profile |
| Permit lifetime and replacement | C2; actual expiry supplied by C4 | Keep permit server-side in memory; use returned expiry; relink never restores an old permit |
| Disconnect and revocation | C2 distinguishes local sign-out and provider removal | Local disconnect drops the permit; provider connection removal is a separate Circuit screen |
| Connected username/account ID | No such field in C4 read response | Show authenticated local session and connection scope; do not invent provider identity |

The authorization URL uses `https://api.circuit.org/oauth/authorize`. The callback
contains a one-use code, state and issuer; the token exchange is a form POST to
`https://api.circuit.org/oauth/token`. Exact binding details are implemented in
[`oauth.ts`](../../src/circuit/oauth.ts). The provider connection-management URL
is generated from the same registered return URL. No refresh-token or direct
revocation endpoint is invented.

## A2 — Partner observations and bounded controls

The fixed partner endpoint is `https://api.circuit.org/partner/v0.1`. C4 is the
schema authority for the implementation below. These capabilities are
**documented; not observed live in this qualification**.

| Interface | Available evidence | Integration boundary |
| --- | --- | --- |
| GET link | `permitExpiresAt`, selected `wallets`, active `sessions` | Empty wallets required; missing session `walletId` remains unavailable |
| `include=agents` | Agent IDs, descriptions, ownership category, Paper availability, starting-asset summary | Catalog availability is separate from running-session evidence |
| `sessionId`, optional `cursor` | Up to 50 activity entries, newest first; continuation cursor | Explicit bounded reads; no background polling or complete-history claim |
| `chatId` | Messages and proposed-action summaries | Select permitted proposal fields; omit chat prose and arbitrary errors |
| POST `start` | Returned session | Explicit confirmation, Paper-capable agent, `walletId:null`, `amount:null` |
| POST `stop` | Returned session and possible error | Only the operator's recorded Paper session; stop does not establish financial unwind |
| Other POST kinds | `say`, `execute`, `approve`, `decline` exist in C4 | No corresponding transport method or application route in this profile |
| Rate/error metadata | HTTP status, `Retry-After`, `x-circuit-request-id` | Sanitized errors; durable cooldown; no automatic retries |

Amounts remain provider decimal strings. The reviewed partner contract gives no
numerical requests-per-minute limit; the application's 60-request grant is its
own bounded qualification policy. SDK quote limits are not partner API limits.

## A3 — Financial and cooperative interfaces

| Required evidence or behavior | Result of reviewed contract | Consequence |
| --- | --- | --- |
| Stable agent, session, proposal and chat identity | UUIDs in C4 | Preserve and cross-check identities |
| Stable activity event or operation ID | Absent from `ActivityEntry` | Keep observation positions; a content digest is not a provider event ID |
| Token contract, raw precision, recipient and exact prepared call | Absent from partner proposal/amount projections | F1 prepared-action assessment unsupported; no invented mapping |
| Bound owner minimum, quote and encoded protection | Absent from C4 | All four financial comparison values remain unavailable |
| Independently established transaction effects | Activity has only optional explorer/venue URL | Provider success is not an F1 outcome or evidence of finality |
| External pre-execution veto or structured reservation hook | No interface in C4 | Native cooperative interception is unestablished |
| Custom SDK agent cooperation | C5 permits outbound HTTP(S) during hosted runs | Plausible extension; no consumed advisory decision demonstrated |

C7 separates quote inspection from execution-oriented `create`; C8 describes raw
unsigned transaction requests in the agent SDK. Neither establishes that the
partner API exposes the exact call before autonomous execution. A custom agent's
capabilities must not be attributed to every imported Circuit agent.

## A4 — Environment and capital semantics

| Question | Current source result | Accepted interpretation |
| --- | --- | --- |
| Is Paper real-chain execution? | C3/C5/C9 describe simulation with virtual funds | Never label a Paper fill as a public-chain swap |
| Is every instrument Paper-compatible? | C9 excludes several strategy/action classes; C4 has an explicit per-agent flag | Require `paper:true`; exact instrument support still needs actual observation |
| Are Paper accounts one common treasury? | C5 isolates each Paper account | No F3 aggregation, admission or settlement |
| Can real processes share a wallet? | C5–C6 describe live shared account holdings and overlap | Does not authorize real-wallet linking or establish a qualified F3 lane |
| Can Paper qualify an exact raw transaction? | C5 excludes raw transactions in Paper | Public-chain exact-action qualification is outside this profile |

The public [coding-agent guide](https://docs.circuit.org/agent-developers/getting-started/coding-agents.md)
identifies an official CLI and SDK metadata endpoints. Those metadata downloads
and the reference-client download returned HTTP 403 in this environment; SDK
type-level compatibility is therefore unqualified. The generated partner
OpenAPI and current Markdown were successfully retrieved.

See [architecture](ARCHITECTURE.md), [deployment boundaries](DEPLOYMENT.md), and
[demo decision](DEMO.md). This register is not an audit, provider endorsement or
an attestation of live integration.
