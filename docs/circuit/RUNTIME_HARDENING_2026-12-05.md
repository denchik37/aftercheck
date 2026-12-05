# Circuit runtime hardening — 5 December 2026

The subsequent [F5.1–F5.4 record](F5_1_4_READINESS_2026-12-05.md) accepts
combined source `c3a34bd406a87af398b80a7ef1719781afc7182a` after its complete
push and PR verification passed. This historical engineering record preserves
the earlier pending checkpoints and failures; hosted Circuit operation remains
unqualified.

**Native hosted views, private-session cleanup, durable Paper admission and
restricted container preparation have executed controlled checks. Final combined
CI and actual hosted linking remain unqualified at this recording checkpoint.**

This addendum accompanies local integration base
`a75e3e13f27eda1a6d2bf64c1d5475c100c0b38a`. The source identities below belong to
their actual isolated captures; combining or documenting them does not change
those identities or prequalify a later release. The earlier
[`670e344` acceptance](CONTINUATION_READINESS_2026-12-05.md) and later
[registration/hosting observations](REGISTRATION_AND_HOSTING_2026-12-05.md)
retain their original scope. Genuine usage remains **0/60 authenticated Circuit
requests and 0/2 Paper starts**. Final demo integration remains deferred.

## Native hosted experience and private-session lifecycle

The authenticated `/circuit` route now derives the native Control Tower shell
from an exact retained public release. Only the Circuit mode marker changes;
the derivative has its own manifest and digest at `/circuit-shell.json`.
The public root and release bytes remain unchanged. Circuit observations appear
in Agents, Operations and Activity without requiring an export/import bridge;
the native treasury still shows its separately identified retained evidence.

Private provider data and revision state are cleared when the operator session
expires or changes. Late responses from an earlier session cannot restore that
data. Explicitly imported packages remain labeled retained evidence. Native
navigation reads this service's cached state; it does not synchronize Circuit
or start background provider polling.

At clean source `8999b97be8d4d873ce9fc677e822638dab5fce0f`, the actual Chromium
suite passed **23/23 checks** with a synthetic upstream, zero genuine provider
requests, no browser script errors and no unexpected origins. It exercised the
bound derivative shell, controlled callback, Paper start/activity/stop, native
desktop/mobile views, unchanged treasury evidence, expiry cleanup and a new
session accepting revision zero. The local acceptance JSON has SHA-256
`7aa335c50ebe56507bcd8b7f1b1a84c5b74455f06e315f8f99d61ed98d5c5715`;
it is retained locally, not represented as a public evidence file here.

The later UI follow-up `cee818c9c3b17af0b6942e7953d35c601c1bf8f9` passed
**6/6 focused tests**. Cleanup controls require authentication, Paper identity,
original operator ownership, the server's stop capability and its owner-scoped
`cleanupSessionIds`. A displayed `stopped` status alone cannot hide necessary
cleanup. The 23-check capture predates this follow-up and the durable hold below;
it does not qualify those later changes by itself. A subsequent actual browser
run at clean combined source `a75e3e13f27eda1a6d2bf64c1d5475c100c0b38a` passed
**23/23 checks**, encompassing the follow-up and durable hold. Its locally
retained acceptance JSON has SHA-256
`899e18f3dee43526fa0a2664fcd09d5765237dfabb361eeebcd73958ed2a7edd`.
Both runs are controlled local execution with a synthetic upstream, not
DigitalOcean or genuine Circuit acceptance.

The earlier successful browser command, after `npm run build:public`, was:

```sh
python3 scripts/test-circuit-hosted-browser.py --public-directory build/public \
  --chromium /tmp/chromium --out output/circuit-hosted-browser-ready
```

The browser failures remain part of the record. At
`fb44800144180eae50ae4621acf4d8baff58c87b`, the initial native-shell login
visibility assertion exceeded its default five-second timeout; cleanup then
raised `Event loop is closed` and masked the normal artifact write. That first
failure is retained in the execution transcript only, not an acceptance JSON.
`4eff36f95e657e0661113deefd980a8685c209c4` preserved sanitized failure
output. Its retained run failed at `native_shell`, before any acceptance check,
because the default assertion timeout expired while retained verification was
still running. That local FAIL JSON has SHA-256
`a236f4294c5f2321046a24fcc164f0e020bb51711c2d4d5f51a6afd9cf0353ff`.
`8999b97` then waited for the existing bounded verification before asserting the
native DOM. Neither failure was converted into a provider or hosted PASS.

## Durable outstanding-Paper hold

The [sanitized red/green finding](evidence/2026-12-05-continuation/outstanding-paper-hold-finding.json)
records exact commands, expectations, results and evidence digests. Its SHA-256 is
`9256dae18a67a423591fee920d358673fcf84ec082384ce5a81215962419e1fa`.
Full local logs and database fixture inputs are not published.

| Capture | Actual result |
| --- | --- |
| Red source `d8d378aed7cdaf56e9491a2acc24e7fd7594aba0` | Five independent regressions failed against unchanged production code. One of three SQLite processes admitted a second start while a previous successful Paper session remained outstanding. Another operator also received `paperStart=true`. |
| Final fix `8e202f8d409290fbb0e6b6dece9325e49d1aac05` | `npm run test:circuit`: **122/122 passed**, zero failures/skips. `npm run typecheck`: passed. |
| Native PostgreSQL source `a5daef5f765d3c0e76d82f11d8b2df6ee230e38d` | **13/13 passed** on disposable PostgreSQL 17.12, including independent processes, restart and TLS. The supplied test CA was accepted and an untrusted certificate refused. Ledger and PostgreSQL test files are unchanged at the final fix source. |

Both ledger adapters now reject another start inside their existing atomic
admission transaction while any known started Paper session lacks confirmed
durable cleanup. The browser receives a global count, not another operator's
session IDs. Current-owner cleanup IDs remain separate from provider observations
and portable package formats. The grant remains at most 60 authenticated request
attempts and two start attempts, with its cleanup reserve unchanged. The two
registration contexts share this same authority.

A second red regression established that a terminal GET could disable the
original owner's stop control before cleanup was durable. The fix preserves
that explicit owner-confirmed stop. An empty session list, nonterminal stop,
stop with a provider error, relink or restart cannot silently release the hold.
The split-registration budget regression now stops the first session before the
second and still exercises the exact shared 60/2 limits.

The first targeted verification in the new worktree also encountered a missing
`pg` dependency before the locked dependencies were installed. The existing lock
was installed offline with lifecycle scripts disabled and the affected checks
then passed; the setup failure remains in the finding record.

**Loss of the original operator session can leave the hold indefinite.** A new
login does not inherit stop authority. Provider-side cleanup and a separately
qualified ledger-recovery procedure are then required. Such recovery is not
implemented by this change; deleting the grant, restoring an older ledger or
assuming list absence is not recovery. See [ledger operations](LEDGER_OPERATIONS.md).

## Restricted container preparation

At source `822eb13492da91d7d74bd10cfcd937ec351090cd`, the container, hosted-build
and hosted-shell suites passed **17/17 checks**, zero failures/skips:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test \
  test/circuit-container.test.mjs test/circuit-hosted-build.test.mjs \
  test/circuit-hosted-shell.test.mjs
```

The local test log SHA-256 is
`269cc394bcedb033b99f4d4e9d926598b65e6db42d66504fa0ccc24537ede727`.
The prepared context digest is
`46ac811f8026b5ea4fe46dfbf9a5c85bfd4e38b36317912cb78324cbaaa2089b`;
its local `circuit-container.json` SHA-256 is
`bfe64d695e650dbadb8c8e60c3596e626ad5badb6fcdeaf0aae13595959eca1c`.
These are context identities, not an image digest or deployment identity.

The executable recipe uses a pinned Node image, an allowlisted source/assets
context, a production dependency lock with installation scripts disabled,
root-owned application files and runtime UID 1000. Copied `node_modules` cannot
overwrite that separate locked install. The entry point fixes the app, origin
and PostgreSQL runtime, requires explicit trust/secret inputs and defaults
linking to held. No signer, disposable EVM, initializer or mutable treasury
runtime is packaged. The additive DigitalOcean candidate is deliberately
nondeployable until real resource, ingress, privacy and release gates are met.

No container test failed. A mistyped source-SHA invocation was correctly rejected
with `CIRCUIT_CONTAINER_SOURCE` before output was written; correcting it to the
observed clean HEAD succeeded without a code change. Docker was unavailable
locally: no image build, registry push or hosted service is claimed by this
preparation. See [hosted preparation](HOSTED_PREPARATION.md).

## Combined acceptance still required

After the `a75e3e1` browser capture, review identified a remaining release
boundary: the authenticated shell could request assets at root-level paths,
where an independent static release could advance while the backend stayed
pinned. A separate hosted asset namespace and canonical route are being prepared;
the registered `/circuit/linked` callback remains unchanged. This isolation fix
and its regression have not been qualified by the earlier captures in this
record. The final source must prove that hosted assets stay bound to the backend
without changing the public replay or relying on a weakened CSP.

### Subsequent namespace qualification

Source `e58d6b52e694a801eff48378af83fd64ed3fec7d` closes that coupling in the
implementation: `/circuit` redirects to `/circuit/`, and the shell loads every
script, worker, stylesheet and retained evidence file from the verified backend
artifact in that namespace. Metadata is at `/circuit/circuit-shell.json`.
The exact registered callback remains `/circuit/linked`; its clean return is
`/circuit/#integrations`. Neither the public root nor CSP/base restrictions change.

The focused HTTP/hosted-shell suite passed **15/15**, and `npm run check:circuit`
passed. The actual clean-source Chromium run passed **25 checks**, with
incompatible root assets substituted throughout the operational flow. A direct
control confirmed the mismatch was active; there were zero unintended root asset
requests, browser errors or unexpected origins. Its acceptance JSON SHA-256 is
`9153355cf63afe43224c3318ef3f9ce7c6f65c80d3d54c531c2b49d58a8d48ed`.
This remains controlled synthetic upstream evidence: six fixture requests, one
fixture start followed by a confirmed stop, and zero genuine provider use.
The companion held DigitalOcean candidate at
`c0eab1d9324bf373036c051d1142c1038bc72deb` preserves the `/circuit/` prefix;
its focused routing test passed. Actual platform routing is still a release gate.

The combined workflow now requires the actual Docker image qualification,
pinned PostgreSQL suite and native hosted-browser suite in addition to existing
verification. Their **combined-source CI results are pending at this checkpoint**.
In particular, the image checks must execute non-root, with networking denied
and a read-only filesystem; a prepared Dockerfile cannot establish those results.

The accepted public static release remains separately evidenced by its served
`release.json` and delivery workflow. No Circuit operational backend or database
was provisioned by this work. Actual ingress/header behavior, upstream callback
log privacy, protected secrets, database authority, rollback, owner approval of
additional cost, genuine linking and bounded Paper qualification remain separate
operational gates. No L4–L6 financial or cooperative claim is added, and no demo
storyboard, recording, partner message or submission was changed.

### Combined CI exposed a session-recovery race

At published source `37a57eba90a02f92227e9bec7eed3d09474045ab`,
[push run 47558494326](https://github.com/denchik37/aftercheck/actions/runs/47558494326)
passed its test and local-EVM jobs. The test job executed 980 root tests,
13 PostgreSQL/TLS checks and nine actual container checks. The browser job
passed 33 controlled Circuit checks and 389 public-distribution checks, but
failed its native hosted step after 16 previously successful checks. The
[original failed acceptance](evidence/2026-12-05-continuation/browser-37a57eb/circuit-hosted-browser/acceptance.json)
is retained unchanged. A successful parallel PR run does not supersede that
failure.

`loadStatus()` set an internal busy flag before awaiting the cached session
response without rendering that state. The visible login form could still
accept an attempt that its submit handler silently declined. The original trace
contains no second login POST. Its recorded failed stage names the previous
successful check; the next assertion location is inferred from the exact source,
error type and trace. The new harness retains its own source call-site frames.

| Source | Independent expectation and actual result |
| --- | --- |
| `292b43ece8b65c3573fcc29709fb2104a933d886` | Test-only change holds the cached session read. Login must be visibly busy and disabled. It failed as expected after 15 prior checks, at the explicit recovery-control assertion. |
| `181c28a1c1df488d92f7f8bac7bcd4a26eecca15` | Product renders busy state immediately before awaiting session checks or login. The same delayed-response browser suite passed all 28 checks; release restores editability and exactly one recovery login is submitted. `npm run check:circuit` also passed. |

The [retention record](evidence/2026-12-05-continuation/session-recovery/retention.json)
includes original capture digests and commands. The fix changes no timeout,
retry, authority, budget, epoch or financial semantics. These isolated results
remain controlled synthetic evidence and do not establish later combined CI,
DigitalOcean routing or genuine Circuit authorization.
