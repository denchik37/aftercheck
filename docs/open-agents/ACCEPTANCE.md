# F7.1 acceptance — native Gateway financial coordination

**Current verdict: implemented and exercised in development; final clean-source
qualification, required CI and publication review are pending.** Native Gateway
exact-action import, compiled native Hummingbot participation, actual Condor
routine continuation, separate adapted cached execution and known-hash recovery
have development evidence. OA-16 remains blocked before a genuine Condor model
turn. No F7.1 deployment or final acceptance is claimed here.

The [F7.1 delivery report](F71_DELIVERY.md) contains the current 22-row OA matrix,
source/status distinctions, execution scopes, reviewed budget decisions and
merge criteria. The [native Gateway guide](GATEWAY.md) provides the executable
integration path. The [security coverage addendum](SECURITY_COVERAGE.md#f71-native-preparation-and-runtime-addendum)
maps its actual, synthetic and inherited assertions.

## Current baseline and qualification scope

| Record | Current meaning |
| --- | --- |
| Main / existing Control Tower baseline | `a6183dd896b7eca25a5e6b21909c95efb169f3fc` |
| Starting F7 delivery / PR head | `7332e9b21cbcf1db0cf9719f44d77e02026acad4`, review PR [#58](https://github.com/denchik37/aftercheck/pull/58) |
| Current F7.1 evidence | Development runs against that base plus recorded working-tree/source hashes; explicitly dirty source |
| Final F7.1 commit/tree and CI | Pending; original F7 CI cannot substitute for them |
| Operating profile | Cooperative local processes on Linux, Node 24 and Python 3.12; disposable chain-31337 test assets and the existing narrow supported action |
| Deployment state | [Release policy](../../.do/release-policy.json) deliberately `enabled: false`; source merge and public delivery remain separate |

The owner identified the repository and existing Control Tower as the current
compatibility candidate. Main is an ancestor of the starting F7 head; the
operator UI and Windows operator-path feature commits are already ancestors of
main. OA-01/OA-20 require the combined source's actual operator/browser/financial
regressions. A separate inaccessible private candidate is not a current blocker.
No unpublished implementation is inferred or reconstructed.

The seven financial tools retain interface version 1 and existing request forms.
The negotiated `NATIVE_GATEWAY_V1` proposal carries a bounded untrusted complete
unsigned action for the existing assignment. Common F1/F2/F3 validation,
execution binding, outcome observation and atomic shared-capital settlement
remain authoritative. Source claims and native display amounts never establish
admission, debit or PASS. Signing, approvals and broadcast stay in the separately
authorized executor; these tools do not gain execution authority.

## Distinct achieved development scopes

The principal scenario uses genuine Gateway-prepared bytes and actual compiled
Hummingbot strategy/runtime components, consumes a protection-gap denial,
re-prepares without changing owner policy, shares capacity with Condor and
TypeScript/MCP participants, and reaches exact-byte external execution,
independent observation and canonical snapshot settlement. Real Condor follow-up
invocations observe held, awaiting-snapshot and closed states in the same journal.

A separate cached-execution scenario invokes retained Gateway `executeQuote`
with the same in-process native quote/cache, an explicit local Permit2 address
patch and original confirmation helpers. A further separate boundary scenario
rejects 12 dispatch attempts around one real send, injects a component exception
after the known hash is durably recorded, and reopens the state in a fresh
executor CLI process without resubmitting. These are separate environments and
transactions, not one stitched demonstration. Full HTTP Gateway, native pending
or replacement recovery, unknown submission after hard kill and host power-loss
fault injection remain outside the established scope.

The actual Condor ACP/Codex startup attempt failed with read-only runtime state
before session/model or financial tool events despite documented writable
SQLite/log configuration. Its [retained evidence](evidence/f71-condor/model-startup.json)
is a blocker record. A deterministic routine, supported bridge or successful
startup alone cannot satisfy OA-16.

## Dependency and publication review

The optional native Hummingbot environment has 122 pinned distributions in the
[observed inventory](../../examples/hummingbot/native-dependencies.json).
Four lack machine-readable installed license declarations; their actual license
files were read separately and are recorded in the
[direct review](../../examples/hummingbot/NATIVE_DEPENDENCY_LICENSES.md): three
MIT packages and TA-Lib under BSD-2-Clause. The original metadata unknowns remain
unchanged. This is a scoped provenance/notice review, not a blanket compliance
claim. The repository ships pins, inventory and integration code, not that
Python environment, dependency wheels or compiled Hummingbot binaries.

A development publication rejection caused by a dependency name used as a
sensitive JSON key was fixed at the producer by using distribution/version rows.
The unchanged reviewer accepted a separately labeled lossless public projection;
original development bytes/hashes were preserved. Final clean qualification must
emit the safe schema directly and retain reviewed original financial packages,
transcripts, source identities and failure history. See [SECURITY.md](SECURITY.md).

The [F7.1 development history](evidence/f71-development/history.json) and
[original development records](evidence/f71-development/originals.tar.xz) retain
the failed/partial runs, dirty-source acceptance metadata, setup failures and
explicit projection records with their byte hashes. Related Condor and Gateway
histories remain linked from that record. These are development evidence, not
final acceptance. The planned final directory is
`docs/open-agents/evidence/f71-2026-12-06/`, retaining the existing
`aftercheck.open-agents-acceptance.v1` schema and OA-01–OA-22 IDs; its clean-source
and CI result is still pending.

## Finalization and merge

Use the concrete criteria in [F71_DELIVERY.md](F71_DELIVERY.md#merge-and-finalization-criteria):
freeze and identify clean source/generated assets; run the applicable full
verification, native/runtime/transport and independent replay gates; record
completed required CI; review actual diffs, notices and original output; then
update the source-bound acceptance result. The owner conditionally authorized
merging good, complete work. OA-16 must remain explicitly blocked unless its real
model evidence is produced; it cannot be silently counted as a pass.

The delivery switch remains disabled. No public deployment, release-ref
promotion, provider endorsement, audit or production-protection claim follows
from a source merge or disposable local success.

## Preserved original F7 history

The [original F7 acceptance document](F7_ACCEPTANCE_2026-12-06.md) is a byte-exact
copy from `7332e9b21cbcf1db0cf9719f44d77e02026acad4`:
SHA-256 `aa40d20381ad2639ec799bc0725f190cb7113b6b08f597b9954528e79ed4c177`.
It preserves the former Path A scope, original unsupported Gateway decision,
missing compiled-runtime result, former F6 blocker and original CI identities.
Those records explain what that source established; they are not current F7.1
support statements.

The original [machine acceptance matrix](evidence/2026-12-06/acceptance.json),
[source manifest](evidence/2026-12-06/source-manifest.json),
[local originals](evidence/2026-12-06/local-originals.tar.xz),
[CI originals](evidence/2026-12-06/ci-originals.tar.xz) and their manifests remain
unchanged. Original bytes, original failures and new development observations
retain their own provenance. Future acceptance updates must add observed F7.1
results without rewriting that history.
