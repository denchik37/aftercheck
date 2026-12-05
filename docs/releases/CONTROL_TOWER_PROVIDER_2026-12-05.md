# Control Tower provider observation — 5 December 2026

## Observed deployment

The separate [public Control Tower site](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/)
was observed as **Success / Live Deployment** in DigitalOcean. It serves the
retained-evidence browser application from source
[`47b4acdabb78f0dfe6bbcc41ec7fea588767745d`](https://github.com/denchik37/aftercheck/tree/47b4acdabb78f0dfe6bbcc41ec7fea588767745d).
This is a provider deployment observation; full public release acceptance is
still pending at this checkpoint.

| Identity | Observed value |
| --- | --- |
| App | `aftercheck-control-tower` |
| App ID | `39307ee1-94c3-4507-b085-f0919302bcbc` |
| Component | `control-tower`, Static Site |
| Region | `FRA1` |
| Source | `denchik37/aftercheck`, `release/digitalocean` |
| Successful deployment | `9d03e8e8-cc1c-480c-8cd9-4b5e320edd7d` |
| Deployment request time | 2026-12-05 14:09:48 UTC; success was observed subsequently |
| Additional base charge | Owner-approved **USD 3/month**, plus applicable transfer charges |

DigitalOcean's [static-site pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/)
provides a transfer allowance and bills additional outbound transfer at its
published rate. The base estimate is not a guarantee of total usage charges.
No service, worker, database or financial acquisition endpoint was added.

The historical app, ID `2fb584c9-e7fc-4ab9-8565-8c2d84da13c2`, remains at
[its original URL](https://aftercheck-g4nsb.ondigitalocean.app/). Its existing
provider configuration and live deployment were preserved. A browser check of
its retained sample produced `SUCCEEDED / PASS / SUPPORTED / COMPLETE`.
This preserves the original destination without rewriting prior submission
history.

## Build failures and correction

| Deployment | Actual result |
| --- | --- |
| `1ac8d782-3bd3-4aab-8506-c731e8706411` | Failed with `PUBLIC_BUILD_UNCOMMITTED_SOURCE`; no successful deployment claim. |
| `5e59bc60-4592-406b-9155-6468c2cb8c85` | Diagnostic build failed at the same guard. Git status showed only untracked `.buildpack/`, `.heroku/` and `.profile.d/` tooling directories; no tracked-source changes. |
| `9d03e8e8-cc1c-480c-8cd9-4b5e320edd7d` | Clean-worktree build succeeded and became the live deployment. |

The strict builder and its clean-source checks were retained. The successful
provider command builds the exact committed source in a separate clean Git
worktree, then copies only its bounded `build/public` distribution:

```sh
set -eu
aftercheck_build_dir=$(mktemp -d)
test "$PUBLIC_RELEASE_SOURCE_SHA" = "$(git rev-parse HEAD)"
git worktree add --detach "$aftercheck_build_dir" HEAD
node "$aftercheck_build_dir/scripts/build-public-release.mjs"
test ! -L build
test ! -L build/public
test ! -e build/public
mkdir -p build
cp -R "$aftercheck_build_dir/build/public" build/public
```

`PUBLIC_RELEASE_SOURCE_SHA` remains a build-only binding to the provider's full
commit hash. A local qualification using the same three untracked directories
reproduced the exact clean distribution. A dangling-output-symlink negative
case failed without creating the target or replacing previously validated output.

The [provider wrapper](../../scripts/build-public-provider.mjs) is committed and
tested but **not active in this provider configuration**. The reviewed inline
command remains the active command and the launch-spec command while the initial
`47b4acd` release is a rollback candidate. That revision has no wrapper script.
Switching to the wrapper requires both the accepted and previous accepted source
revisions to contain it, so rollback remains buildable.

## Public identity and remaining acceptance

The served [release manifest](https://aftercheck-control-tower-p5fhe.ondigitalocean.app/release.json)
matched the independent clean build. All **83 payload files** matched their
expected bytes and hashes: **10,787,236 payload bytes**, plus `release.json`, for
**84 files**. The manifest's SHA-256 is:

```text
a96c44aae0b16cab90b578ca50df3069f5011f4a6fab2858dae210745e2866fe
```

Limited browser inspection recomputed initial capacity and Clock's actual
8,000 TEST-OUT protection gap with the retained `DENY` result. The public page
continues to identify recorded local EVM evidence, separate experiments and
browser recomputation. It has no financial execution authority or hosted live
capital coordinator.

The source's [Verify run 47502112194](https://github.com/denchik37/aftercheck/actions/runs/47502112194)
passed its required source-verification jobs. Public delivery recorded
`SKIPPED_DISABLED`. The local environment for the complete public browser harness
is blocked; full external browser, actual-download and independent offline-replay
acceptance has not yet completed for this origin.

At this checkpoint, the release policy remains disabled, initial CI bootstrap
acceptance and routine delivery enablement are pending, and no accepted-release
refs or tags are claimed. The next checkpoint is exact-source public acceptance
through the reviewed bootstrap workflow, followed by a separately verified
automatic update. Provider success and the limited smoke checks retain their
stated scope.
