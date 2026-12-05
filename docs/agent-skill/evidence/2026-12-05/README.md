# Reviewed F5 qualification evidence — 5 December 2026

The primary run is bound to source **`f536b36c2f5622f81e8fe056a1cf683ab930d5e5`**, tree **`86881cbba3607d05caecf80fa005eefb6cbb7fdf`**, with a clean working tree. These files preserve that source identity even when later documentation or presentation changes land.

- [Primary acceptance](acceptance.json): exact quantities, commitments, local transaction, settlement, replay, actual independent processes and separate race.
- [Financial file manifest](financial-manifest.json): all 13 primary safe JSON files, SHA-256/domain digests and classifications.
- [Browser qualification](browser-qualification.json): actual commands, exit codes, runtime versions and original summary digests.
- [Archive manifest and publication review](artifact-manifest.json): every archived file, digest, original relative path and metadata normalization.
- [Prerequisite attempts](prerequisite-attempts.json): actual blocked/failed methods, kept distinct from successful qualification.
- [Complete safe evidence archive](f536b36-qualification.tar.xz): 56 reviewed files, including original F1/F3 packages, actual tool transcripts, independent replay stdout/stderr, six F5 screenshots and regression records.

Archive SHA-256:

```text
d5ed2b2e5694b4e7251d4caf7215e841341db97eaf77028d2f1aa237a0cf086c
```

## Extract and replay

From the reviewed checkout with Node 24 and normal dependencies already installed:

```bash
mkdir -p output/f5-release-record
tar -xJf docs/agent-skill/evidence/2026-12-05/f536b36-qualification.tar.xz -C output/f5-release-record
npm run tower:replay -- operation output/f5-release-record/primary/evidence/gap-outcome-package.json
npm run tower:replay -- operation output/f5-release-record/primary/evidence/outcome-package.json
npm run tower:replay -- capital output/f5-release-record/primary/evidence/capital-package.json
npm run tower:replay -- capital output/f5-release-record/primary/race/race-capital-package.json
```

The first operation reproduces **DENY / UNKNOWN**, correctly retaining a prospective protection gap without claiming realized loss. The settled operation reproduces **MATCH / PASS** within its supported scope. Historical replay establishes neither current capital nor execution authority.

`primary/`, `primary/race/`, `command-reproduction/` and `command-reproduction/race/` are four distinct genuine local sessions. Do not combine their transaction hashes, operation identities or timestamps into one prospective timeline. The primary local execution is `0x1e273387bb7d24d2a19f79607429e51278de778dd1a2472ee1fad9ba79d1e62f`; the documented-command reproduction has a different transaction and retains its own evidence.

## Independently verified kernel network prohibition

The ordinary replay command guards common JavaScript network entry points. The additional qualification in `verification/kernel-replay.json` uses the existing `OFFLINE_LAUNCHER` from `scripts/test-public-control-tower.py`. It installs a Linux seccomp filter in a distinct process, tests IPv4/IPv6/Unix socket denial, then executes Node with read-only filesystem permissions. All four primary packages reproduced with exit 0 and the actual `SECCOMP_NETWORK_BLOCKED` marker.

To repeat that extra Linux qualification after installing the documented Python browser-test dependencies and `libseccomp.so.2`:

```bash
python3 - <<'PY'
import os, runpy, shutil, subprocess, sys
launcher = runpy.run_path('scripts/test-public-control-tower.py')['OFFLINE_LAUNCHER']
for kind, path in [
    ('operation', 'primary/evidence/gap-outcome-package.json'),
    ('operation', 'primary/evidence/outcome-package.json'),
    ('capital', 'primary/evidence/capital-package.json'),
    ('capital', 'primary/race/race-capital-package.json')]:
    result = subprocess.run([sys.executable, '-c', launcher, shutil.which('node'),
        '--disable-warning=ExperimentalWarning', '--experimental-strip-types',
        '--permission', '--allow-fs-read=' + os.getcwd(),
        'scripts/control-tower/replay.mjs', kind, 'output/f5-release-record/' + path],
        stdin=subprocess.DEVNULL, capture_output=True, timeout=120, close_fds=True)
    assert result.returncode == 0, result.stderr.decode()
    assert b'SECCOMP_NETWORK_BLOCKED\n' in result.stderr
    print(kind, path, 'reproduced with kernel networking prohibited')
PY
```

A separate `unshare --net true` attempt was unavailable. That limitation does not negate the independently successful seccomp method. Node's permission model alone is not claimed to prohibit networking.

## Publication boundaries

Private session directories, actor/operator tokens, binding/configuration files and executor secrets are excluded. Review checked the archive against 56 actual credential values and found no matches. Original operation and capital package bytes are unchanged.

Three command/log metadata files replace the absolute scratch checkout prefix with the literal `$AFTERCHECK_ROOT`. The manifest preserves original and published hashes and names this transformation. This avoids publishing an incidental private workspace location; it does not change any financial evidence or result. Archive ownership fields are neutral, while original file modification times are retained.

This is retained local evidence with plain test assets and fictional obligations. Finality is `LOCAL_EVM_NO_CONSENSUS_FINALITY`. It is not a public-chain execution, production treasury, hosted coordinator, external LLM session or sponsor endorsement.
