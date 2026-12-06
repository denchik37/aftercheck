#!/usr/bin/env python3
"""Probe the real pinned Condor Codex ACP startup without a model prompt.

This command never authenticates, mounts financial tools or asks a model to
reason. A successful handshake is readiness only, not OA-16 qualification.
It uses an existing ChatGPT CLI login and supported writable runtime paths;
it never copies credentials, changes HOME/CODEX_HOME or relaxes a sandbox.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import shlex
import subprocess
import sys
import time
from pathlib import Path

from qualify import UPSTREAM_SHA, UPSTREAM_URL, git, sha256

BRIDGE_VERSION = "2.13.0"


def failure_codes(message):
    codes = set()
    for needle, code in (("read-only", "READ_ONLY_RUNTIME_STATE"), ("readonly", "READ_ONLY_RUNTIME_STATE"),
                         ("auth", "AUTHENTICATION_UNAVAILABLE"), ("timed out", "HANDSHAKE_TIMEOUT"),
                         ("timeout", "HANDSHAKE_TIMEOUT"), ("permission", "PERMISSION_REFUSED"),
                         ("connection closed", "CHILD_CONNECTION_CLOSED")):
        if needle in message.lower():
            codes.add(code)
    return sorted(codes) or ["MODEL_RUNTIME_UNAVAILABLE"]


async def probe(args):
    upstream = Path(args.condor_root).resolve(strict=True)
    bridge_root = Path(args.bridge_root).resolve(strict=True)
    codex = Path(args.codex).resolve(strict=True)
    node = Path(args.node).resolve(strict=True)
    output = Path(args.output).absolute()
    if git(upstream, "rev-parse", "HEAD") != UPSTREAM_SHA or \
            git(upstream, "status", "--porcelain", "--untracked-files=no") or (upstream / ".env").exists():
        raise ValueError("CONDOR_MODEL_SOURCE_MISMATCH")
    package = json.loads((bridge_root / "package.json").read_text())
    if package.get("name") != "@agentclientprotocol/codex-acp" or package.get("version") != BRIDGE_VERSION:
        raise ValueError("CONDOR_MODEL_BRIDGE_VERSION")
    output.mkdir(mode=0o700, exist_ok=False)
    private = output / "private-runtime"
    private.mkdir(mode=0o700)
    for part in ("workspace", "sqlite", "logs", "condor"):
        (private / part).mkdir(mode=0o700)

    # Preserve the existing CLI's normal auth location without reading it.
    # Remove model API keys and unrelated application credentials entirely.
    allowed_env = {"PATH", "LANG", "LC_ALL", "TZ", "HOME", "CODEX_HOME", "SSL_CERT_FILE", "SSL_CERT_DIR",
                   "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy"}
    kept = {key: value for key, value in os.environ.items() if key in allowed_env}
    os.environ.clear()
    os.environ.update(kept)
    os.environ.update({"CONDOR_TELEMETRY": "off", "CONDOR_MODE": "local", "PYTHON_DOTENV_DISABLED": "1",
                       "CONDOR_RUNTIME_ROOT": str(private / "condor"), "CONDOR_TIMEOUT_AGENT_HANDSHAKE": "45"})
    version = subprocess.run([str(codex), "--version"], capture_output=True, text=True, timeout=15, check=True).stdout.strip()
    auth = subprocess.run([str(codex), "login", "status"], capture_output=True, text=True, timeout=15)
    existing_chatgpt_login = auth.returncode == 0 and "Logged in using ChatGPT" in auth.stdout + auth.stderr
    if not existing_chatgpt_login:
        raise ValueError("CONDOR_EXISTING_CHATGPT_LOGIN_REQUIRED")
    # CODEX_PATH is a supported bridge setting. The wrapper only adds documented
    # storage options and restricts tools; it does not replace the model or auth.
    wrapper = private / "codex-scoped"
    argv = [str(codex), "-c", "sqlite_home=" + json.dumps(str(private / "sqlite")),
            "-c", "log_dir=" + json.dumps(str(private / "logs")),
            "-c", 'forced_login_method="chatgpt"', "-c", "features.shell_tool=false",
            "-c", "features.view_image=false", "-c", 'web_search="disabled"', "-c", "apps._default.enabled=false"]
    wrapper.write_text("#!" + sys.executable + "\nimport os, sys\nos.execv(" + repr(str(codex)) + ", " + repr(argv) + " + sys.argv[1:])\n")
    wrapper.chmod(0o700)
    sys.path.insert(0, str(upstream))
    from condor.acp.client import ACPClient
    from condor.agents.journal import JournalManager

    async def deny_permission(call, options):
        return {"outcome": {"outcome": "cancelled"}}

    bridge = bridge_root / "dist/index.js"
    client = ACPClient(command=shlex.join([str(node), str(bridge)]), working_dir=str(private / "workspace"),
                       mcp_servers=[], permission_callback=deny_permission,
                       extra_env={"CODEX_PATH": str(wrapper), "NO_BROWSER": "1", "INITIAL_AGENT_MODE": "read-only",
                                  "CODEX_CONFIG": json.dumps({"sandbox_mode": "read-only", "forced_login_method": "chatgpt",
                                      "web_search": "disabled", "features": {"shell_tool": False, "view_image": False},
                                      "apps": {"_default": {"enabled": False}}})})
    journal = JournalManager("control_tower.model_probe_1", session_dir=private / "condor/model-probe")
    started = time.monotonic()
    result = {"schemaVersion": "aftercheck.condor-model-startup.v1", "modelInvocation": False,
              "financialToolCalls": 0, "nativeTradingToolsMounted": False,
              "runtime": {"name": "Condor", "repository": UPSTREAM_URL, "commit": UPSTREAM_SHA,
                          "component": "ACPClient.start", "bridge": "@agentclientprotocol/codex-acp",
                          "bridgeVersion": BRIDGE_VERSION, "codexVersion": version},
              "controls": {"existingChatGPTLogin": existing_chatgpt_login, "noModelApiKeyPassed": True,
                           "readOnlySandboxRequested": True, "permissionsDenied": True, "mcpServers": [],
                           "documentedWritableSqliteAndLogDirectories": True,
                           "authLocationUnchanged": True, "credentialsReadOrCopied": False},
              "source": {"probeSha256": sha256(Path(__file__)), "bridgeSha256": sha256(bridge),
                         "bridgeLicense": package["license"], "condorLicense": "MIT",
                         "condorFiles": {p: sha256(upstream / p) for p in
                            ("condor/acp/client.py", "condor/acp/jsonrpc.py", "condor/runtime/timeouts.py", "condor/agents/journal.py")}},
              "qualification": "STARTUP_PROBE_ONLY_NOT_OA16"}
    try:
        await client.start()
        result.update(status="SESSION_READY_NO_MODEL_TURN", activeModelId=client.active_model_id)
    except Exception as exc:
        result.update(status="BLOCKED_BEFORE_MODEL_INVOCATION", errorType=type(exc).__name__,
                      reasonCodes=failure_codes(str(exc)), errorSha256=hashlib.sha256(str(exc).encode()).hexdigest())
        if "Read-only file system (os error 30)" in str(exc):
            result["observedDiagnostic"] = "Error: Read-only file system (os error 30)"
    finally:
        await client.stop()
    result["elapsedSeconds"] = round(time.monotonic() - started, 3)
    journal.append_action(journal.tick_count + 1, result["status"],
                          json.dumps({"status": result["status"], "reasonCodes": result.get("reasonCodes", []),
                                      "modelInvocation": False}), risk_note="Startup only; no model prompt or financial tool")
    journal.record_tick(result["status"], actions=0)
    journal.close()
    native_journal = private / "condor/model-probe/journal.md"
    (output / "journal.md").write_bytes(native_journal.read_bytes())
    result["journalSha256"] = sha256(output / "journal.md")
    (output / "model-startup.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({key: result[key] for key in ("status", "modelInvocation", "financialToolCalls", "elapsedSeconds")}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--condor-root", required=True)
    parser.add_argument("--bridge-root", required=True)
    parser.add_argument("--codex", required=True)
    parser.add_argument("--node", required=True)
    parser.add_argument("--output", required=True)
    try:
        asyncio.run(probe(parser.parse_args()))
    except Exception:
        print(json.dumps({"status": "UNAVAILABLE", "reasonCode": "CONDOR_MODEL_PROBE_CONFIGURATION_FAILED",
                          "modelInvocation": False}), file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
