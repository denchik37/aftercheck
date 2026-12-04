#!/usr/bin/env python3
"""Exercise the isolated local Compatibility report and its actual downloads.

Only existing public retained evidence and explicitly synthetic mutations enter
this harness. Private owner evidence must never be supplied to public CI.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import threading
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run_node(args: list[str], timeout: int = 120) -> subprocess.CompletedProcess:
    result = subprocess.run(["node", "--import", "./scripts/offline-guard.mjs", *args], cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(result.stdout + result.stderr)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("output/conformance-browser"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and ROOT / "output" not in out.parents:
        parser.error("Evidence must be under ignored output/ or an external scratch directory")
    out.mkdir(parents=True, exist_ok=True)
    demo = out / "reports"
    generated = run_node(["scripts/conformance-demo.mjs", str(demo)])
    (out / "generation.log").write_text(generated.stdout + generated.stderr, encoding="utf-8")
    cases = json.loads((demo / "summary.json").read_text())["cases"]
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip())
    summary = {"schemaVersion": "aftercheck.conformance-browser.v1", "sourceRevision": source, "workingTreeDirty": dirty,
               "startedAt": datetime.now(timezone.utc).isoformat(), "result": "FAIL", "cases": [], "requests": [], "blockedRequests": [], "pageErrors": [], "downloadsReplayed": 0}

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *values, **kwargs):
            super().__init__(*values, directory=str(demo), **kwargs)

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
            summary["browserVersion"] = browser.version
            for case in cases:
                context = browser.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True, service_workers="block")
                allowed = {f"/{case['name']}/compatibility.html", f"/{case['name']}/conformance-package.json"}

                def gate(route):
                    request = route.request
                    path = urlsplit(request.url).path
                    if request.method == "GET" and request.url.startswith(origin + "/") and path in allowed:
                        summary["requests"].append(path)
                        route.continue_()
                    else:
                        summary["blockedRequests"].append({"method": request.method, "url": request.url})
                        route.abort()

                context.route("**/*", gate)
                page = context.new_page()
                page.on("pageerror", lambda error: summary["pageErrors"].append(str(error)))
                response = page.goto(origin + f"/{case['name']}/compatibility.html", wait_until="networkidle")
                assert response and response.status == 200
                report = json.loads((demo / case["name"] / "conformance.json").read_text())
                expected = {"transport": report["transport"]["status"], "acquisition": report["acquisition"]["status"], "semantics": report["semantic"]["status"],
                            "baseline-comparison": report["comparison"]["status"], "freshness": report["freshness"]["status"], "evidence-coverage": report["evidenceScope"]["coverage"]}
                for dimension, value in expected.items():
                    assert page.get_by_test_id("dimension-" + dimension).inner_text() == value
                assert page.get_by_test_id("f1-preflight").inner_text() == report["f1"]["preflight"]["decision"]
                assert page.get_by_test_id("f1-verdict").inner_text() == report["f1"]["outcome"]["verdict"]
                assert page.get_by_test_id("f1-finality").inner_text() == report["f1"]["outcome"]["observationFinality"]
                assert page.locator("script,iframe,img,form").count() == 0
                assert page.locator("article.finding").count() == len(report["findings"])
                assert "Every later operation" in page.get_by_test_id("authority").inner_text()
                with page.expect_download() as downloaded:
                    page.get_by_role("link", name="Download the complete replay package").click()
                download = downloaded.value
                path = out / (case["name"] + "-download.json")
                download.save_as(path)
                assert path.read_bytes() == (demo / case["name"] / "conformance-package.json").read_bytes()
                replay = run_node(["--input-type=module", "-e", "import{readFileSync}from'node:fs';import{replayConformance}from'./src/conformance-package.ts';const p=await replayConformance(readFileSync(process.argv[1],'utf8'));console.log(p.digest);", str(path)])
                assert replay.stdout.strip() == case["packageDigest"]
                summary["downloadsReplayed"] += 1
                context.set_offline(True)
                desktop_overflow = page.evaluate("document.documentElement.scrollWidth > innerWidth")
                assert not desktop_overflow
                page.screenshot(path=str(out / (case["name"] + "-desktop.png")), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
                assert page.get_by_test_id("dimension-semantics").inner_text() == report["semantic"]["status"]
                page.screenshot(path=str(out / (case["name"] + "-mobile.png")), full_page=True)
                summary["cases"].append({"name": case["name"], "dimensions": expected, "findings": len(report["findings"]), "offlineDesktopAndMobile": True,
                                         "downloadSha256": hashlib.sha256(path.read_bytes()).hexdigest(), "replayDigest": replay.stdout.strip()})
                context.close()
            browser.close()
        assert not summary["blockedRequests"] and not summary["pageErrors"], summary
        summary["result"] = "PASS"
        return 0
    finally:
        server.shutdown()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"result": summary["result"], "cases": len(summary["cases"]), "downloadsReplayed": summary["downloadsReplayed"], "blockedRequests": len(summary["blockedRequests"])}))


if __name__ == "__main__":
    raise SystemExit(main())
