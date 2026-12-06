#!/usr/bin/env python3
"""Run the actual pinned Condor routine subsystem against an assigned local MCP.

All command-line values are trusted operator startup configuration. No model,
wallet, exchange account, Telegram bot, web listener or Hummingbot API is used.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import importlib.metadata
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

UPSTREAM_SHA = "2d8f563667eaa1dcadc7ed7848a29a10d095df54"
UPSTREAM_URL = "https://github.com/hummingbot/condor"
UPSTREAM_FILES = [
    "LICENSE", "pyproject.toml", "uv.lock", "condor/routine_store.py",
    "condor/agents/journal.py", "condor/agents/code_trust.py", "condor/runtime/code_guard.py",
    "condor/paths.py", "routines/base.py",
]


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def git(root, *args):
    result = subprocess.run(["git", "-C", str(root), *args], shell=False,
                            capture_output=True, timeout=30, check=True, text=True)
    return result.stdout.strip()


async def execute(args):
    upstream = Path(args.condor_root).resolve(strict=True)
    root = Path(args.aftercheck_root).resolve(strict=True)
    node = Path(args.node).resolve(strict=True)
    binding = Path(args.config).resolve(strict=True)
    output = Path(args.output).absolute()
    if not node.is_file() or not binding.is_file() or not output.parent.is_dir():
        raise ValueError("CONDOR_OPERATOR_CONFIGURATION")
    if git(upstream, "rev-parse", "HEAD") != UPSTREAM_SHA or \
            git(upstream, "status", "--porcelain", "--untracked-files=no"):
        raise ValueError("CONDOR_UPSTREAM_SOURCE_MISMATCH")
    if (upstream / ".env").exists():
        raise ValueError("CONDOR_UPSTREAM_PRIVATE_CONFIGURATION_PRESENT")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}", args.prefix):
        raise ValueError("CONDOR_PREFIX")
    output.mkdir(mode=0o700, exist_ok=False)
    from condor_control_tower import strict_json
    extensions = {name: sha256(Path(__file__).with_name(name))
                  for name in ("routine.py", "condor_control_tower.py")}
    runtime_binding = {"schemaVersion": "aftercheck.condor-runtime-binding.v1",
                       "bindingSha256": sha256(binding), "prefix": args.prefix,
                       "upstreamCommit": UPSTREAM_SHA, "extensionSha256": extensions}
    previous_journal_sha = None
    prior_policy = None
    if args.resume_from:
        if not args.resume:
            raise ValueError("CONDOR_RESUME_MODE_REQUIRED")
        runtime = Path(args.resume_from).resolve(strict=True) / "runtime"
        prior = strict_json((runtime / "aftercheck-binding.json").read_text(encoding="utf-8"))
        if prior.get("binding") != runtime_binding:
            raise ValueError("CONDOR_RESUME_ASSIGNMENT_OR_SOURCE_CHANGED")
        prior_policy = prior.get("policy")
        if not isinstance(prior_policy, dict):
            raise ValueError("CONDOR_RESUME_PRIOR_RUN_INCOMPLETE")
        previous_journal_sha = sha256(runtime / "agents/control_tower/loops/cooperate/sessions" / args.prefix / "journal.md")
    else:
        runtime = output / "runtime"
        runtime.mkdir(mode=0o700)
        (runtime / "aftercheck-binding.json").write_text(json.dumps({"binding": runtime_binding, "policy": None}) + "\n")

    # Keep model/exchange credentials and proxy state out of the upstream
    # component and the child MCP process. This is a cooperative local boundary,
    # not OS-account sandboxing. dotenv loading is explicitly disabled.
    kept = {key: value for key, value in os.environ.items() if key in {"PATH", "LANG", "LC_ALL", "TZ"}}
    os.environ.clear()
    os.environ.update(kept)
    os.environ.update({
        "CONDOR_TELEMETRY": "off", "CONDOR_MODE": "local", "PYTHON_DOTENV_DISABLED": "1",
        "CONDOR_RUNTIME_ROOT": str(runtime), "CONDOR_DATA_DIR": str(runtime / "data"),
        "CONDOR_REPORTS_DIR": str(runtime / "reports"),
        "CONDOR_AGENTS_ROOT": str(runtime / "agents"),
        "CONDOR_STOCK_AGENTS_ROOT": str(runtime / "stock-agents"),
        "AFTERCHECK_ROOT": str(root), "AFTERCHECK_AGENT_CONFIG": str(binding), "AFTERCHECK_NODE": str(node),
    })
    sys.path.insert(0, str(upstream))
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from condor.agents import code_trust
    from condor.routine_store import RoutineStore
    from routines.base import discover_routines_from_path

    routine_dir = runtime / "agents/control_tower/routines"
    routine_dir.mkdir(parents=True, mode=0o700, exist_ok=bool(args.resume_from))
    source = Path(__file__).with_name("routine.py")
    installed = routine_dir / "cooperate.py"
    if args.resume_from:
        if sha256(installed) != sha256(source):
            raise ValueError("CONDOR_RESUME_INSTALLED_SOURCE_CHANGED")
    else:
        shutil.copyfile(source, installed)
    text = installed.read_text(encoding="utf-8")
    # Use Condor's normal content-bound consent path for the exact local
    # extension this qualification command installs and the owner authorized.
    if args.resume_from:
        if not code_trust.is_armed("control_tower") or not code_trust.allowed("control_tower", "cooperate", text):
            raise ValueError("CONDOR_RESUME_SOURCE_NOT_APPROVED")
        allowed_digest = code_trust.digest_of(text)
    else:
        code_trust.arm("control_tower")
        if discover_routines_from_path(routine_dir, agent_slug="control_tower"):
            raise ValueError("CONDOR_CODE_TRUST_NOT_ENFORCED")
        allowed_digest = code_trust.allow("control_tower", "cooperate", text)

    class ScopedRoutineStore(RoutineStore):
        """Narrow discovery to this reviewed extension; execution is upstream."""

        def _resolve_routine(self, name):
            if name != "cooperate":
                raise ValueError("CONDOR_ROUTINE_SCOPE")
            return discover_routines_from_path(routine_dir, agent_slug="control_tower").get(name)

    store = ScopedRoutineStore()
    instance_id = await store.execute("cooperate", {"prefix": args.prefix, "resume": args.resume},
                                      server_name="", user_id=0, agent="control_tower")
    # Await the real task registered by RoutineStore.execute. No replacement
    # executor, mocked journal or synthetic financial response is installed.
    await asyncio.wait_for(store._tasks[instance_id], timeout=330)
    instance = store.get_instance(instance_id)
    result = store.get_result(instance_id)
    if instance is None or instance["status"] != "completed" or result is None:
        raise RuntimeError("CONDOR_RUNTIME_FAILED")
    cooperation = strict_json(result.text)
    policy = {key: cooperation[key] for key in ("policyDigest", "ownerMinimumRaw")}
    if prior_policy is not None and policy != prior_policy:
        raise ValueError("CONDOR_RESUME_OWNER_POLICY_CHANGED")
    (runtime / "aftercheck-binding.json").write_text(json.dumps({"binding": runtime_binding, "policy": policy}) + "\n")
    if args.expect and cooperation["action"] != args.expect:
        raise RuntimeError("CONDOR_UNEXPECTED_FINANCIAL_ACTION")
    journal_path = runtime / "agents/control_tower/loops/cooperate/sessions" / args.prefix / "journal.md"
    journal_text = journal_path.read_text(encoding="utf-8")
    if cooperation["action"] not in journal_text:
        raise RuntimeError("CONDOR_JOURNAL_MISSING_DECISION")
    shutil.copyfile(journal_path, output / "journal.md")
    evidence = {
        "schemaVersion": "aftercheck.condor-cooperation.v1",
        "classification": "VERIFIED_ACTUAL_UPSTREAM_DETERMINISTIC_ROUTINE_COMPONENT",
        "runtime": {"name": "Condor", "repository": UPSTREAM_URL, "commit": UPSTREAM_SHA,
                    "license": "MIT", "components": ["RoutineStore.execute", "JournalManager"],
                    "discoveryAdaptation": "Only the reviewed routine directory is mounted",
                    "modelInvocation": False, "fullAgentTickQualified": False,
                    "nativeTradingToolsMounted": False, "telemetry": "OFF"},
        "processId": os.getpid(), "pythonVersion": sys.version.split()[0],
        "mcpPythonVersion": importlib.metadata.version("mcp"),
        "source": {"aftercheckBaseSha": git(root, "rev-parse", "HEAD"),
                   "aftercheckWorkingTreeDirty": bool(git(root, "status", "--porcelain")),
                   "extensionFiles": {p.name: sha256(p) for p in sorted(Path(__file__).parent.glob("*.py"))},
                   "upstreamFiles": {p: sha256(upstream / p) for p in UPSTREAM_FILES}},
        "codeTrust": {"unapprovedDiscoveryRefused": True if not args.resume_from else None,
                      "priorExactSourceApprovalReused": bool(args.resume_from), "allowedExactSourceSha256": allowed_digest},
        "resume": {"readOnlyRequested": args.resume, "nativeJournalReused": bool(args.resume_from),
                   "previousJournalSha256": previous_journal_sha, "ownerPolicyUnchanged": prior_policy is not None and policy == prior_policy,
                   "financialMutationCalls": sum(row["request"]["tool"] in {"propose_swap", "assess_and_reserve"}
                                                 for row in cooperation["transcript"])},
        "routine": {key: instance.get(key) for key in ["routine_name", "status", "run_count", "last_duration", "error"]},
        "cooperation": cooperation, "journalSha256": sha256(output / "journal.md"),
        "limits": ["No LLM turn", "No native Gateway execution", "Cooperative same-OS trust",
                   "One assigned operation", "No external network or trading credentials configured"],
    }
    encoded = json.dumps(evidence, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if len(encoded.encode()) > 64_000_000:
        raise ValueError("CONDOR_EVIDENCE_LIMIT")
    (output / "condor-run.json").write_text(encoded, encoding="utf-8")
    print(json.dumps({"status": cooperation["status"], "action": cooperation["action"],
                      "upstreamCommit": UPSTREAM_SHA, "modelInvocation": False,
                      "journalSha256": evidence["journalSha256"]}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--condor-root", required=True)
    parser.add_argument("--aftercheck-root", required=True)
    parser.add_argument("--node", required=True)
    parser.add_argument("--config", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--prefix", default="condor")
    parser.add_argument("--resume", action="store_true", help="Read and journal current lifecycle only; never propose or reserve")
    parser.add_argument("--resume-from", help="Reuse the original run's private runtime and native journal; same assignment and prefix required")
    parser.add_argument("--expect", choices=["AWAIT_SEPARATE_OPERATOR_HANDOFF", "WAIT_INSUFFICIENT_CAPITAL",
                                             "WAIT_FOR_CURRENT_STATUS", "WAIT_FOR_OPERATOR_REVIEW",
                                             "WAIT_FOR_OPERATOR_HANDOFF", "WAIT_FOR_EXECUTION_OBSERVATION",
                                             "WAIT_FOR_CANONICAL_SNAPSHOT", "OBSERVED_SETTLEMENT_CLOSED", "OBSERVED_UNUSED_CLOSED"])
    args = parser.parse_args()
    try:
        asyncio.run(execute(args))
    except Exception:
        # A failed run may have committed; never print a private path or retry.
        print(json.dumps({"status": "UNAVAILABLE", "reasonCode": "CONDOR_QUALIFICATION_FAILED",
                          "automaticRetryAllowed": False,
                          "nextActions": ["READ_CURRENT_STATUS", "ASK_OPERATOR_TO_RESOLVE_REQUEST"]}), file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
