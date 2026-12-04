# Earlier independent verification

These twelve original files come from the clean detached checkout at
`6c9246c1e20b3dc45c61b72f04702fbcef003c50`, tree
`e78c30de4b18515702417fede7b82429f4298708`. They retain their actual source identities
and bytes. [The publication manifest](publication-manifest.json) identifies this
selection; it is not a claim that every output of that run is copied here.

[The QA summary](qa-summary.json) records 599 passing Node tests, the historical,
controlled and CRE demos, four actual local swaps, and the historical browser's
46 checks and 18 exported-package CLI replays. It also retains the **failed Outcome
browser run**: the harness incorrectly required an expected visible refresh-refusal
alert to be hidden. That failed result is not relabeled as the later corrected run.
See [the final functional verification](../verification-4f599c4/README.md).

The [actual retained-public-runtime comparison](public-runtime-proof.json) passed
24 checks. The [linked-library comparison](public-signature-library-proof.json)
records the explicit metadata exception and source/provider assumptions. The
[fourteen proof tests](runtime-proof-tests.txt) are a separate executable test
suite; passing constructed test inputs alone is not public runtime observation.

The [metadata experiment](metadata-suffix-Q5Xi5J/result.json) submitted canonical
and full 602-byte-format actions to a disposable local EVM from identical initial
state. Both produced the independently expected output `999499001000748499` and
the same three receipt events. Its quote identifier, addresses and tokens belong
to that local experiment. It does not claim that the actual public API transaction
was submitted, and it does not assert equal gas use. All seven original experiment
JSON files are retained together.

No Trading API or public RPC request was made by these verification stages.
Source setup used permitted public dependencies; the actual runtime comparison
and replay stages used retained inputs. Relevant unchanged sources are recorded
separately by the final verification, without claiming this earlier local run
occurred at a later commit.
