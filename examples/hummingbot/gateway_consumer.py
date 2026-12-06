#!/usr/bin/env python3
"""Unchanged DEXTrade logic obtaining genuine Gateway unsigned preparations.

This composes the retained strategy port with Gateway's real quote/route builder
and the canonical Python financial client. It is not a full Hummingbot client or
a Gateway signer. All process paths come from trusted owner startup arguments.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from consumer import run


class GatewayPreparationProvider:
    def __init__(self, root, config, node):
        self.root, self.config, self.node = root, config, node
        self.captures = []

    def __call__(self, refresh):
        slippage_bps = 50 if refresh else 300
        command = [str(self.node), "--disable-warning=ExperimentalWarning", "--experimental-strip-types",
                   str(self.root / "integrations/gateway/capture-cli.mjs"), "--config", str(self.config),
                   "--slippage-bps", str(slippage_bps)]
        # Capture code has no child process path and bounds its entire JSON output.
        # No model/API credentials, proxies or ambient runtime flags are inherited.
        result = subprocess.run(command, cwd=self.root, env={"PATH": str(self.node.parent), "LANG": "C.UTF-8"},
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=45, check=False)
        if result.returncode or len(result.stdout) > 1_000_000 or len(result.stderr) > 1000:
            raise RuntimeError("HUMMINGBOT_GATEWAY_CAPTURE_UNAVAILABLE")
        value = json.loads(result.stdout)
        envelope, native = value["envelope"], value["nativeEvidence"]
        if (envelope.get("schemaVersion") != "aftercheck.gateway-preparation.v1" or
                native.get("captureId") != envelope.get("captureId") or
                native.get("producer", {}).get("signingAttempted") is not False or
                native.get("producer", {}).get("nativeGatewayBroadcast") is not False):
            raise ValueError("HUMMINGBOT_GATEWAY_CAPTURE_INVALID")
        self.captures.append(value)
        return {"preparation": "NATIVE_GATEWAY_V1", "external_preparation": envelope}


async def run_gateway(client, *, root, config, node, prefix="hummingbot-gateway", target="1", mode="workflow",
                      native_hummingbot_root=None):
    capabilities = client.get_capabilities()
    extension = capabilities.get("data", {}).get("extensions", {}).get("nativeGatewayPreparation", {})
    if capabilities.get("status") != "CURRENT" or extension.get("supported") is not True:
        raise ValueError("HUMMINGBOT_NATIVE_GATEWAY_NOT_ADVERTISED")
    producer = GatewayPreparationProvider(root, config, node)
    factory, native_manifest = None, None
    if native_hummingbot_root:
        from native_runtime import native_strategy_factory
        factory, native_manifest = native_strategy_factory(native_hummingbot_root)
    result = await run(client, prefix=prefix, target=target, mode=mode, preparation_provider=producer,
                       strategy_factory=factory)
    result.update({"schemaVersion": "aftercheck.hummingbot-gateway-adoption.v1",
                   "gatewayInvoked": bool(producer.captures), "nativeGatewayCaptures": producer.captures,
                   "gatewayRuntime": "PINNED_UPSTREAM_COMPONENT_WITH_LOCAL_CONFIGURATION",
                   "nativeGatewayBroadcast": False, "fullHummingbotClient": False,
                   "compatibilityDepth": "CAPITAL_COOPERATING" if result["status"] == "COMMITTED" else "ASSESSMENT_AWARE"})
    if native_manifest:
        result["runtime"] = native_manifest["scope"]
        result["nativeHummingbotRuntime"] = native_manifest
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--root", required=True)
    parser.add_argument("--node", required=True)
    parser.add_argument("--prefix", default="hummingbot-gateway")
    parser.add_argument("--target", default="1")
    parser.add_argument("--mode", choices=("workflow", "prepare", "inspect"), default="workflow")
    parser.add_argument("--native-hummingbot-root")
    args = parser.parse_args()
    try:
        root, config, node = [Path(p).resolve(strict=True) for p in (args.root, args.config, args.node)]
        sys.path.insert(0, str(root / "sdks/python/src"))
        from aftercheck_client import Client
        client = Client(aftercheck_root=str(root), config_file=str(config), node_executable=str(node))
        result = asyncio.run(run_gateway(client, root=root, config=config, node=node,
                                        prefix=args.prefix, target=args.target, mode=args.mode,
                                        native_hummingbot_root=args.native_hummingbot_root))
        text = json.dumps(result, separators=(",", ":"), ensure_ascii=True)
        if len(text.encode()) > 8_000_000:
            raise ValueError("HUMMINGBOT_GATEWAY_RESPONSE_LIMIT")
        print(text, flush=True)
    except Exception as error:
        message = str(error)
        code = message if re.fullmatch(r"(?:HUMMINGBOT|AGENT)_[A-Z0-9_]{1,95}", message) else "HUMMINGBOT_GATEWAY_UNAVAILABLE"
        print(code, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
