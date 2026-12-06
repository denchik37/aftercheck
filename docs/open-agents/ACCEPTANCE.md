# F7.1 acceptance — native Gateway financial coordination

**The scoped native Gateway and deterministic runtime profile is accepted at the pinned functional source; OA-16 remains blocked.**

Functional source: `1e229a12a95ab87c0242901be6a6666f2aa85ac7`; tree `1b82b21ba4704679251f6db7259c3cbafe21fa97`. The primary, cached and recovery runs explicitly recorded a clean checkout. Main `a6183dd896b7eca25a5e6b21909c95efb169f3fc` and the existing Control Tower are the owner-identified compatibility baseline; actual operator-feature ancestry is recorded in the matrix.

## Actual independent timelines

| Scope | Transaction | Result |
| --- | --- | --- |
| Principal native Gateway preparation, compiled Hummingbot, Condor and shared capital | `0x53d50d13f7c47206af7939c9b0a8af5829cc624a925a12442fd75ae4a5fe7fc9` | Exact imported bytes; MATCH/PASS; snapshot settles Clock and retains Tide's 200,000 TEST-IN hold |
| Adapted native cached executeQuote | `0xbb76bbbf5d93194302f99e2ded851cb9edfa56b8adcdb0ea6eeae4b8b3b010ba` | Same native cache/action, disclosed local Permit2 patch, independent MATCH/PASS and settlement |
| Injected post-send component failure with fresh executor process | `0xadc68656939160fbadaf1f136a2d12d737b9716e1f377517b3c330adec2ebdba` | 12 rejected dispatch attempts, one send, same known hash/attempt/preparation on recovery, no second nonce |

The principal and cached scenarios debit 400,000 TEST-IN and observe `398784096490231969549054` raw TEST-OUT. Their final balance/reserve/held/available are 600,000 / 400,000 / 200,000 / 0. The independent single-participant recovery closes its hold and leaves 200,000 available. These histories must remain separate.

The real native first action encoded `386820573595525010462582` raw minimum, producing a `9179426404474989537418` raw gap below the unchanged `396000000000000000000000` owner floor. A fresh Gateway action encodes `396790176007780809701308` and closes the protection gap without changing policy. These are native F7.1 values, not the historical F7 Path A example.

## Verification and CI

Nine original financial packages reproduce with kernel sockets/io_uring denied; six tamper cases pass their rejection expectations. Installed Python/TypeScript native imports and four-read onboarding have clean-source evidence. Developer browser CI reports 74 checks, no page errors and four inspected screenshots. The root verification count of 1010 total / 1009 pass / one platform skip belongs to the identical precommit staged tree; completed exact-source CI is recorded separately below.

| CI scope | Run | Observed state |
| --- | --- | --- |
| Verify — push | [47637382873](https://github.com/denchik37/aftercheck/actions/runs/47637382873) | completed / success |
| Open agent interoperability — push | [47637382904](https://github.com/denchik37/aftercheck/actions/runs/47637382904) | completed / success |
| Native Gateway and Hummingbot runtime — push | [47637383139](https://github.com/denchik37/aftercheck/actions/runs/47637383139) | completed / success |
| Verify — PR | [47637387146](https://github.com/denchik37/aftercheck/actions/runs/47637387146) | completed / success |
| Open agent interoperability — PR | [47637387106](https://github.com/denchik37/aftercheck/actions/runs/47637387106) | completed / success |
| Native Gateway and Hummingbot runtime — PR | [47637387209](https://github.com/denchik37/aftercheck/actions/runs/47637387209) | completed / success |
| Optional CRE — PR | [47637387084](https://github.com/denchik37/aftercheck/actions/runs/47637387084) | completed / success |
| Developer browser job (same interoperability run) | [47637387106](https://github.com/denchik37/aftercheck/actions/runs/47637387106) | completed / success |

## Scope, model and release limits

The actual prior Condor ACP/Codex startup failed with read-only runtime state before model/session/tool evidence. OA-16 is blocked. Deterministic RoutineStore/JournalManager continuation is qualified separately. The full HTTP Gateway server, ordinary funded wallet, native pending/replacement/unknown-submission hard-kill recovery and host power-loss fault injection are not established.

The local native inventory contains 122 pinned distributions and four missing machine declarations, whose actual license files have a separate direct MIT/BSD review. The native CI inventory observes those 122 plus the project's own installed SDK; it does not invent an upstream dependency. No wheels, environment or compiled Hummingbot binaries are redistributed.

The seven financial tools retain interface 1 and advisory authority. Public delivery remains disabled by `.do/release-policy.json`; source merge is separate from product deployment and release-ref promotion. Original F7 and dirty development histories remain unchanged.

## Original evidence

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| [local-originals.tar.xz](evidence/f71-2026-12-06/local-originals.tar.xz) | 169396 | `c04f4fbc0601abb7259153be94719a9d7f0e93d482479a89bd0ec7d83da54b48` |
| [developer-browser-originals.tar.xz](evidence/f71-2026-12-06/developer-browser-originals.tar.xz) | 1066632 | `16fd52b5df15afcc933dcbb272ebbd6dfcd85cfbc62987ffd00e90996d3805a2` |
| [ci-native-originals.tar.xz](evidence/f71-2026-12-06/ci-native-originals.tar.xz) | 128704 | `3772fcd1a4bfb1c58e18b0758104b5f77cfc6ffa595a91c251e2c6be467388db` |
| [ci-interoperability-originals.tar.xz](evidence/f71-2026-12-06/ci-interoperability-originals.tar.xz) | 185580 | `a1b344e6a878bf96c20e40c033db17374ab736920ceaa105ffb377c7e6cf4383` |

The [machine matrix](evidence/f71-2026-12-06/acceptance.json) is the detailed acceptance record. It retains the existing schema and OA-01–OA-22 identities, with exact source, commands, expectations, original byte references and limitations. This is an immutable functional acceptance snapshot. The later evidence/documentation commit cannot embed its own SHA. Exact final delivery, merge and main CI are recorded in [PR 58](https://github.com/denchik37/aftercheck/pull/58), without changing the functional attribution above.

## Delivery and developer entry points

See [F71_DELIVERY.md](F71_DELIVERY.md) for runtime depth, compatibility,
autonomous decisions, preserved failures and the release hold.
[PR #58](https://github.com/denchik37/aftercheck/pull/58) records the exact final
delivery head, its CI, merge and main-CI results separately from this immutable
functional snapshot. Source merge does not update a deployed release.

Start with [QUICKSTART.md](QUICKSTART.md), explore the
[seven capabilities](CAPABILITIES.md), follow the
[native Gateway guide](GATEWAY.md), or use the
[recording-ready demo](DEMO.md). Original F7 support and failures remain in the
[unchanged historical acceptance](F7_ACCEPTANCE_2026-12-06.md).
