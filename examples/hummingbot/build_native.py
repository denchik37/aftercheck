#!/usr/bin/env python3
"""Build the exact optional upstream native Hummingbot runtime in a source checkout.

Run with the isolated Python environment containing native-requirements.txt. The
source checkout is trusted operator configuration. This never starts a strategy,
network client, wallet or exchange, and never modifies a tracked upstream file.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    if not 1 <= args.workers <= 4:
        raise ValueError("HUMMINGBOT_BUILD_WORKERS")
    root = Path(args.source).resolve(strict=True)
    manifest = json.loads((Path(__file__).parent / "native-runtime.json").read_text())
    revision = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    diff = subprocess.check_output(["git", "-C", str(root), "diff", "--name-only", "HEAD", "--"], text=True).strip()
    if revision != manifest["revision"] or diff:
        raise ValueError("HUMMINGBOT_BUILD_SOURCE_CHANGED")
    for path, digest in manifest["sourceSha256"].items():
        if hashlib.sha256((root / path).read_bytes()).hexdigest() != digest:
            raise ValueError("HUMMINGBOT_BUILD_SOURCE_CHANGED")
    # Upstream derives both Cython and compiler parallelism from os.cpu_count().
    # Limit only that build configuration so a host's large logical CPU count
    # cannot launch an unbounded compiler fleet. Runtime source is unchanged.
    os.cpu_count = lambda: args.workers
    os.environ.setdefault("CC", "gcc")
    os.environ.setdefault("CXX", "g++")
    os.environ["WITHOUT_CYTHON_OPTIMIZATIONS"] = "1"
    os.chdir(root)
    sys.argv = ["setup.py", "build_ext", "--inplace"]
    runpy.run_path("setup.py", run_name="__main__")


if __name__ == "__main__":
    main()
