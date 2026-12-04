# Actual fee-100 candidate program and identity

Source `e663f62996835152d0d6a2af15ef7117ba6bbbf5`; [run 47301175739](https://github.com/denchik37/aftercheck/actions/runs/47301175739), job 144932808475. The offline proof/budget tests passed (8/8); the actual 13 read-only RPC requests succeeded, and separate network-disabled proof replay succeeded. The earlier failed offline assertion remains in attempt-01-offline-failure.log. No requests were made by that failed attempt.

The capture is a public contract-only provider observation. It contains no owner wallet, policy, quote, credentials, approvals or execution. The original source-qualification proof and capture remain intact. Expected and observed complete runtime SHA-256 both equal `0x2c67ad87d2d58a4544fd8e65ab80b0edc4ac86beb4507c9af7c730297e5fd671`. The actual block and exact request parameters/results are retained. The capture bytes were reconstructed from the job's lossless numbered text backup; the digests reported by that run are retained in sha256.json and must be independently rechecked in regression tests.

Aggregate authorized accounting after this capture: 14/25 API and 131/200 RPC consumed; 11 API and 69 RPC remain. This is not a new acquisition or execution grant. No automatic retry.

A new explicit fee-100 registry revision can use this program identity; every new action still needs full current preflight and separate execution evidence. Historical fee-500 captures are not reinterpreted.
