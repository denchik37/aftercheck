#!/usr/bin/env python3
"""Actual browser qualification of the retained developer reference.

No financial state is injected and no financial tool is invoked. One explicitly
classified HTTP 503 exercises the asset-load error path. All successful response
examples and downloads come from the reviewed generated reference on disk.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import os
import subprocess
import threading
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
TOOLS = ["get_capabilities", "get_mandate", "get_capacity", "propose_swap",
         "assess_and_reserve", "get_operation_status", "get_evidence"]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *args):
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--site", type=Path, default=ROOT / "web")
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=False)
    site = args.site.resolve()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(site)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = "http://127.0.0.1:" + str(server.server_address[1])
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True,
                            text=True, check=True).stdout.strip()
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT,
                               capture_output=True, text=True, check=True).stdout.strip())
    summary = {"schemaVersion": "aftercheck.developer-browser.v1", "status": "FAIL",
               "sourceRevision": source, "workingTreeDirty": dirty,
               "startedAt": datetime.now(timezone.utc).isoformat(),
               "playwrightVersion": importlib.metadata.version("playwright"),
               "financialToolsInvoked": False, "financialStateInjection": False,
               "referenceClass": "ORIGINAL_RETAINED_F7_VALUES",
               "errorExercise": "ONE_EXPLICIT_HTTP_503_FOR_REFERENCE_ASSET",
               "checks": [], "screenshots": [], "pageErrors": 0,
               "externalRequests": 0, "financialApiRequests": 0}
    stage = "browser_startup"

    def check(name: str, condition: bool, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        summary["checks"].append({"name": name, **facts})

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            summary["browserVersion"] = browser.version
            context = browser.new_context(viewport={"width": 1440, "height": 1080},
                                          permissions=["clipboard-read", "clipboard-write"])
            page = context.new_page()

            def request_seen(request):
                parsed = urlsplit(request.url)
                if request.url.startswith("http") and not request.url.startswith(origin + "/"):
                    summary["externalRequests"] += 1
                if parsed.path.startswith("/api/"):
                    summary["financialApiRequests"] += 1

            page.on("request", request_seen)
            page.on("pageerror", lambda _error: summary.__setitem__("pageErrors", summary["pageErrors"] + 1))

            # Inspect both real static entry links without starting either
            # application's separate financial/session runtime.
            navigation = browser.new_context(java_script_enabled=False)
            entry = navigation.new_page()
            for path, selector in [
                ("control-tower.html", '.login-links a[href="./developers.html"]'),
                ("index.html", '.main-nav a[href="./developers.html"]'),
            ]:
                entry.goto(origin + "/" + path)
                entry.locator(selector).click()
                check("native_navigation:" + path, urlsplit(entry.url).path == "/developers.html")
            navigation.close()

            def screenshot(name: str, full: bool = False):
                check("no_horizontal_overflow:" + name,
                      not page.evaluate("document.documentElement.scrollWidth > innerWidth"))
                path = out / (name + ".png")
                page.screenshot(path=str(path), full_page=full, animations="disabled")
                summary["screenshots"].append({"file": path.name,
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})

            page.goto(origin + "/developers.html", wait_until="networkidle")
            expect(page.locator("#reference")).to_be_visible()
            expect(page.get_by_role("heading", level=1)).to_contain_text("Keep your strategy")
            check("seven_capabilities", page.locator("[data-tool]").count() == 7)
            scope = page.locator("details.developer-boundary")
            check("scope_is_available_on_demand", scope.count() == 1 and not scope.evaluate("el => el.open"))
            scope.locator("summary").click()
            check("scope_label", "No live financial session" in page.inner_text("body"))
            scope.locator("summary").click()
            page.evaluate("window.scrollTo(0, 0)")
            check("no_redundant_environment_banner", page.locator(".environment-bar").count() == 0)
            screenshot("developers-desktop")

            for path in ["cli", "python", "typescript", "mcp"]:
                button = page.locator('[data-path="' + path + '"]')
                button.click()
                expect(button).to_have_attribute("aria-pressed", "true")
                text = page.locator("#path-request").inner_text()
                check("path_example:" + path, len(text) > 40 and "binding.json" in text)
                if path == "mcp":
                    config = json.loads(text)
                    check("mcp_startup_array", isinstance(config["args"], list)
                          and config["command"] == "/absolute/path/to/node")
                page.locator('[data-copy="path-request"]').click()
                expect(page.locator("#copy-status")).to_contain_text("Copied.")
                copied = page.evaluate("navigator.clipboard.readText()")
                check("clipboard:" + path, copied == text)

            for tool in TOOLS:
                page.locator('[data-tool="' + tool + '"]').click()
                page.locator('[data-reference="request"]').click()
                request = json.loads(page.locator("#reference-code").inner_text())
                check("request:" + tool, request["tool"] == tool)
                page.locator('[data-reference="response"]').click()
                response = json.loads(page.locator("#reference-code").inner_text())
                check("retained_response:" + tool, response["tool"] == tool
                      and response["executionAuthorized"] is False)
                check("historical_context:" + tool,
                      "CURRENT means current at capture" in page.locator("#reference-context").inner_text())
                page.locator('[data-reference="schema"]').click()
                schema = json.loads(page.locator("#reference-code").inner_text())
                variants = schema if isinstance(schema, list) else [schema]
                check("canonical_schema:" + tool,
                      all(item["properties"]["tool"]["const"] == tool for item in variants))

            page.locator('[data-case="protectionGap"]').click()
            gap = json.loads(page.locator("#reference-code").inner_text())
            check("actual_gap_denial", gap["data"]["feedback"]["assessment"]["preflight"]["decision"] == "DENY")
            screenshot("developers-protection-gap")
            page.locator('[data-case="insufficientCapital"]').click()
            capital = json.loads(page.locator("#reference-code").inner_text())
            check("actual_capital_refusal", capital["data"]["result"]["reasonCode"] == "INSUFFICIENT_CAPITAL")
            with page.expect_download() as downloaded:
                page.locator("#download-response").click()
            response_file = out / "downloaded-retained-response.json"
            downloaded.value.save_as(response_file)
            check("full_response_download", json.loads(response_file.read_text()) == capital)
            check("source_revision_visible", "7f3415a8bf212e90cedc4dca38956ae4ff65a669" in page.locator("#reference-source").inner_text())

            links = page.locator('a[href^="./"]').evaluate_all("nodes => [...new Set(nodes.map(n => n.getAttribute('href')))]")
            for link in links:
                response = context.request.get(origin + "/" + link[2:])
                check("reference_link:" + link, response.status == 200)
            archive = context.request.get(origin + "/developer-evidence/f7-originals.tar.xz")
            check("original_archive_bytes", hashlib.sha256(archive.body()).hexdigest()
                  == "529b9e4cb94bd7b431d2bf0255741333e2c03c7ca67938e2d9aa18d46753b537")
            schemas = context.request.get(origin + "/developer-schemas.json").body()
            check("canonical_schema_bytes", schemas == (ROOT / "src/agent-tools/schemas.json").read_bytes())

            page.locator('[data-path="python"]').focus()
            page.keyboard.press("Enter")
            expect(page.locator('[data-path="python"]')).to_have_attribute("aria-pressed", "true")
            check("keyboard_path_selection", "Python client" in page.locator("#path-content").inner_text())
            check("button_accessible_names", page.locator("button").evaluate_all(
                "nodes => nodes.every(n => (n.getAttribute('aria-label') || n.textContent).trim().length > 0)"))
            check("main_landmark", page.locator("main").count() == 1 and page.locator("h1").count() == 1)

            for width in [390, 320]:
                page.set_viewport_size({"width": width, "height": 844})
                page.evaluate("scrollTo(0,0)")
                screenshot("developers-mobile-" + str(width), full=True)
                page.locator('[data-tool="get_capabilities"]').click()
                page.locator('[data-reference="request"]').click()
                check("mobile_reference:" + str(width),
                      json.loads(page.locator("#reference-code").inner_text())["tool"] == "get_capabilities")

            page.set_viewport_size({"width": 1440, "height": 1080})
            page.route("**/developer-reference.json", lambda route: route.fulfill(status=503, body="Unavailable"), times=1)
            page.reload(wait_until="networkidle")
            expect(page.locator("#reference-load")).to_contain_text("retained reference is unavailable")
            expect(page.locator("#reference")).to_be_hidden()
            check("failure_is_not_financial_data", page.locator("#evidence-cases").is_hidden())
            page.get_by_role("button", name="Retry reference").click()
            expect(page.locator("#reference")).to_be_visible()
            check("reference_retry", page.locator("[data-tool]").count() == 7)
            check("no_browser_errors", summary["pageErrors"] == 0)
            check("no_external_requests", summary["externalRequests"] == 0)
            check("no_financial_api_calls", summary["financialApiRequests"] == 0)
            browser.close()
            summary["status"] = "PASS"
    except Exception as error:
        summary["failureClass"] = type(error).__name__
        summary["failureStage"] = stage
        summary["failureCode"] = "BROWSER_ASSERTION_FAILED" if isinstance(error, AssertionError) else "BROWSER_AUTOMATION_FAILED"
    finally:
        server.shutdown()
        server.server_close()
        (out / "developer-browser.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps({"status": summary["status"], "checks": len(summary["checks"]),
                      "screenshots": len(summary["screenshots"]), "output": str(out)}))
    return 0 if summary["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
