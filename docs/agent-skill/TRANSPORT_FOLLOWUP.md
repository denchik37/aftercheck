# Post-merge transport verification — 5 December 2026

The first F5 merge, `18ae270e0e5fbb0cb2019369ec57de2b2608def8`, had the same file tree as the successfully verified branch and pull-request revision. Its [main Verify run 47525109037](https://github.com/denchik37/aftercheck/actions/runs/47525109037) nevertheless failed in the existing complete Control Tower browser test. The root regression, public browser and 15 F5 tests passed; the later focused F5 browser step was skipped after that failure and is not counted as passed.

## Original observation

The browser completed 111 checks, then received a non-JSON HTTP 400 on the second Resume command after the delayed-state/duplicate-click exercise. The screenshot showed `HTTP_400` and the paused lane. The test parsed JSON before retaining the failed response metadata. Its last recorded successful `MANDATE_RESUMED` response belongs to the earlier Resume, not the failed request. The original `clientError` subtype was not captured and remains unproved.

Two bounded diagnostic runs of the unchanged source passed 279 assertions, 11 downloads and 22 screenshots each, with zero observed `clientError` events. They used Chromium 158. CI used Chromium 151; the matching local Playwright download was blocked by HTTP 403, and the alternative binary package had no 151 release. These successful runs do not establish the original failure's cause.

## Independently reproduced defect and narrow correction

An actual unused TCP connection to the unchanged application timed out after 30 seconds. Node emitted `ERR_HTTP_REQUEST_TIMEOUT` with zero request bytes and no HTTP/application dispatch. The existing generic error handler nevertheless sent an unsolicited 47-byte HTTP 400 response.

The correction destroys an expired connection only when the error is `ERR_HTTP_REQUEST_TIMEOUT` **and** `socket.bytesRead === 0`. No HTTP request has reached that connection. Header/request timeouts, keep-alive limits, maximum connections, per-socket request limits, authentication, idempotency and financial semantics remain unchanged. No mutation retry is introduced.

The browser acceptance helper now records bounded status, content classification, response byte count/hash and hashed request identity before JSON decoding. Pause and Resume responses are matched by POST and command kind. Unexpected non-JSON responses still fail; cookies, CSRF, raw packets and response text are not retained.

## Actual verification

| Check | Observed result |
| --- | --- |
| New real-TCP regression against unchanged server | Expected failure: 47 unsolicited bytes versus the independently specified zero |
| Complete transport suite after correction | 10 passed, 0 failed, 0 skipped; exit 0 |
| Actual default-timer regression after correction | About 30 seconds; real timeout, zero request bytes, zero HTTP/application dispatch, zero response bytes, successful fresh session request |
| Complete browser workflow on the candidate patch | 279 assertions, 11 downloads, 22 screenshots; exit 0, no page errors or external requests |
| Separate focused review | No security or test-validity blocker; original CI subtype qualification retained |

The [machine-readable follow-up](evidence/2026-12-05-transport.json) preserves the original failed summary, source identities, diagnostic limitations, regression logs, actual commands, code hashes and complete candidate browser summary. Candidate local tests are labeled as modified files on base revision `18ae270`; exact committed-source CI and merge results are recorded in GitHub. They are not retroactively attributed to a later SHA.

Reproduce the transport regression with the documented Node 24 runtime:

```bash
node --disable-warning=ExperimentalWarning --experimental-strip-types \
  --test test/control-tower-transport.test.mjs
```

The test waits for the real default timeout and does not inject an error or shorten a timer. The full actual operator browser command remains in the developer runbook. The original financial qualification at `f536b36` and its eight financial packages remain unchanged. This follow-up does not establish a public deployment or extend supported execution scope.
