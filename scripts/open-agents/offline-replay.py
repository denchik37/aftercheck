#!/usr/bin/env python3
"""Independent kernel-network-disabled replay using the existing tested guard."""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

parser = argparse.ArgumentParser()
parser.add_argument("--node", required=True)
parser.add_argument("--evidence", required=True)
parser.add_argument("--include-gateway-execution", action="store_true",
                    help="Require and replay all four separate Gateway cached-execution and executor-boundary packages in addition to the five primary packages")
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
directory = Path(args.evidence).resolve(strict=True)
node = Path(args.node).resolve(strict=True)
tree = ast.parse((root / "scripts/test-public-control-tower.py").read_text())
launcher = next(ast.literal_eval(item.value) for item in tree.body if isinstance(item, ast.Assign)
                and any(isinstance(target, ast.Name) and target.id == "OFFLINE_LAUNCHER" for target in item.targets))
packages = [("gap-outcome-package.json", "operation"), ("outcome-package.json", "operation"),
            ("capital-package.json", "capital"), ("race-capital-package.json", "capital"),
            ("conformance-capital-package.json", "capital")]
if args.include_gateway_execution:
    packages += [("gateway-cached-outcome-package.json", "operation"),
                 ("gateway-cached-capital-package.json", "capital"),
                 ("gateway-executor-boundary-outcome-package.json", "operation"),
                 ("gateway-executor-boundary-capital-package.json", "capital")]
# Check the complete requested set before launching any replay. An explicitly
# requested execution scope cannot silently fall back to the primary packages.
if any(not (directory / name).is_file() or (directory / name).is_symlink() for name, _ in packages):
    raise SystemExit("OPEN_AGENTS_KERNEL_REPLAY_PACKAGE_MISSING")
results = []
for name, kind in packages:
    package = directory / name
    process = subprocess.run([sys.executable, "-c", launcher, str(node), "--disable-warning=ExperimentalWarning",
                              "--experimental-strip-types", "--permission", "--allow-fs-read=" + str(root),
                              "--allow-fs-read=" + str(directory), str(root / "scripts/control-tower/replay.mjs"), kind, str(package)],
                             shell=False, close_fds=True, capture_output=True, timeout=90,
                             env={"PATH": str(node.parent), "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"})
    if process.returncode != 0 or process.stderr.strip() != b"SECCOMP_NETWORK_BLOCKED":
        raise SystemExit("OPEN_AGENTS_KERNEL_REPLAY_FAILED")
    response = json.loads(process.stdout)
    if response["status"] != "REPRODUCED" or response["executionAuthorized"] is not False:
        raise SystemExit("OPEN_AGENTS_KERNEL_REPLAY_FAILED")
    results.append({"file": name, "kind": kind, "status": "REPRODUCED",
                    "sha256": hashlib.sha256(package.read_bytes()).hexdigest(),
                    "kernelSocketProbes": "IPv4_IPv6_Unix_DENIED", "filesystem": "NODE_READ_ONLY_NO_CHILDREN",
                    "network": "LINUX_SECCOMP_SOCKET_AND_IO_URING_DENIED", "createsReservation": False})
output = {"schemaVersion": "aftercheck.open-agents-kernel-replay.v1", "results": results,
          "launcherSource": "scripts/test-public-control-tower.py:OFFLINE_LAUNCHER",
          "launcherSha256": hashlib.sha256(launcher.encode()).hexdigest()}
(directory / "kernel-replay.json").write_text(json.dumps(output, indent=2) + "\n")
print(json.dumps({"status": "REPRODUCED", "packages": len(results), "network": "KERNEL_DENIED"}))
