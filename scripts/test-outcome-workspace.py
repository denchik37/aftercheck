#!/usr/bin/env python3
"""Exercise the local Outcome Contracts UI, downloads and network-free CLI replay.

Serves only web/ on loopback. Samples are retained actual isolated-EVM executions.
The test calls no API/RPC, signs nothing and broadcasts nothing. Imports, edits,
registration and exports run in an offline browser. The Node offline guard blocks
common network entry points; it is not an OS sandbox.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import threading
import traceback
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CASES = {
    "accepted": ("PASS", "MATCH"),
    "violation": ("VIOLATION", "MATCH"),
    "mismatch": ("UNKNOWN", "MISMATCH"),
    "unknown": ("UNKNOWN", "MATCH"),
}


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def exact_decimal_18(raw):
    padded = raw.zfill(19)
    fraction = padded[-18:].rstrip("0")
    return padded[:-18] + ("." + fraction if fraction else "")


class StaticOnly(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def list_directory(self, _):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


def local_import(page, value, name="operation.json", target="operation-file"):
    payload = value if isinstance(value, bytes) else canonical(value).encode()
    page.locator("#" + target).set_input_files({"name": name, "mimeType": "application/json", "buffer": payload})


def await_record(page):
    expect(page.locator("body")).to_have_attribute("data-evaluation-complete", "true", timeout=20_000)
    expect(page.locator("#operation-error")).to_be_hidden()


def expect_cleared(page):
    expect(page.locator("body")).to_have_attribute("data-evaluation-complete", "false")
    expect(page.locator("#outcome-verdict")).to_have_text("NOT EVALUATED")
    for selector in ("#download-package", "#download-operation", "#download-record"):
        expect(page.locator(selector)).to_be_disabled()
    expect(page.locator("#comparison-rows")).to_have_text("No valid frozen operation.")
    expect(page.locator("#assessments-json")).to_have_text("No current record.")
    expect(page.locator(".cell-display")).to_have_count(0)


def downloaded(page, out, name, selector="#download-package"):
    with page.expect_download() as info:
        page.locator(selector).click()
    item = info.value
    require(item.failure() is None, "Browser download failed")
    path = out / name
    item.save_as(path)
    return path


def replay(path, out, expected):
    package = json.loads(path.read_text())
    require(package["outcome"]["verdict"] == expected, "Downloaded package outcome changed")
    destination = out / (path.stem + "-replay")
    env = dict(os.environ)
    env["NODE_OPTIONS"] = "--import=" + str(ROOT / "scripts/offline-guard.mjs")
    completed = subprocess.run(
        ["node", "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "bin/outcome.mjs", "replay", str(path), str(destination)],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=40,
    )
    (out / (path.stem + "-cli.log")).write_text(completed.stdout + completed.stderr)
    require(completed.returncode == {"PASS": 0, "VIOLATION": 2, "UNKNOWN": 3}[expected], "Unexpected replay CLI exit: " + completed.stderr)
    for key in ("preflight", "outcome"):
        body = (destination / (key + ".json")).read_text()
        require(body == canonical(package[key]), "Browser/CLI canonical " + key + " bytes differ")
    require((destination / "operation.json").read_text() == canonical(package["record"]["operation"]), "Frozen operation changed in CLI replay")
    replay_package = json.loads((destination / "outcome-package.json").read_text())
    require(replay_package == package, "Complete browser/CLI package differs")
    return {"file": path.name, "sha256": sha256(path.read_bytes()), "outcome": expected,
            "preflight": package["preflight"]["decision"], "binding": package["outcome"]["binding"],
            "exitCode": completed.returncode, "canonicalReportParity": True, "completePackageParity": True,
            "networkControl": "Node offline guard; common fetch/HTTP/HTTPS/net/DNS entry points disabled"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", action="store_true", help="Explicit loopback mode; no deployed site is accessed")
    parser.add_argument("--out", type=Path, default=ROOT / "output/outcome-browser")
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and out != ROOT / "output" and ROOT / "output" not in out.parents:
        parser.error("Write test artifacts in ignored output/ or outside this repository")
    out.mkdir(parents=True, exist_ok=True)
    summary = {"schemaVersion": "aftercheck.outcome-browser-test.v1", "result": "FAIL",
               "mode": "LOCAL_HTTP", "startedAt": datetime.now(timezone.utc).isoformat(),
               "checks": [], "requests": [], "offlineRequests": [], "pageErrors": [],
               "dialogs": [], "screenshots": [], "replays": []}
    browser = playwright = server = page = None
    device = "startup"

    def checked(case):
        summary["checks"].append({"device": device, "case": case, "result": "PASS"})

    try:
        summary["sourceRevision"] = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        summary["workingTreeHasChanges"] = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True))
        summary["harnessSha256"] = sha256(Path(__file__).read_bytes())
        manifest = json.loads((WEB / "assets/browser-build.json").read_text())
        summary["browserSourceDigest"] = manifest["sourceDigest"]
        fixtures = {}
        for name, (verdict, binding) in CASES.items():
            package = json.loads((WEB / f"evidence/outcome-{name}.json").read_text())
            require(package["schemaVersion"] == "aftercheck.outcome-package.v1", "Samples must be complete, verified packages")
            require(package["outcome"]["verdict"] == verdict and package["outcome"]["binding"] == binding, "Wrong controlled scenario: " + name)
            require(package["outcome"]["execution"] == "SUCCEEDED", "Scenario must retain an actual successful local execution")
            require(package["record"]["quote"]["source"] == "LOCAL_EVM_SIMULATION", "Scenario mislabels quote source")
            require(package["record"]["executionEvidence"]["environment"] == "LOCAL_EVM", "Scenario mislabels execution environment")
            require(package["record"]["operation"]["intent"]["chainId"] == 31337, "Controlled scenario is not isolated local chain")
            fixtures[name] = package
        checked("four controlled samples identify real local execution and local simulation quote")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticOnly, directory=str(WEB)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}/"
        url = urljoin(origin, "outcomes.html")
        allowed = {urljoin(origin, file) for file in ["outcomes.html", "workspace.css", "outcomes.css", *[asset["path"] for asset in manifest["assets"]], *[f"evidence/outcome-{name}.json" for name in CASES]]}
        summary["url"] = url
        playwright = sync_playwright().start()
        browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
        summary["browserVersion"] = browser.version
        for device, width, height in [("desktop", 1360, 960), ("mobile", 390, 844), ("narrow", 320, 844)]:
            context = browser.new_context(viewport={"width": width, "height": height}, accept_downloads=True,
                                          is_mobile=device != "desktop", has_touch=device != "desktop", service_workers="block")
            phase = {"name": "assets"}
            unexpected = []

            def gate(route):
                request = route.request
                event = {"device": device, "phase": phase["name"], "url": request.url, "method": request.method}
                summary["requests"].append(event)
                if phase["name"] == "offline":
                    summary["offlineRequests"].append(event)
                    route.abort()
                elif request.url not in allowed or request.method != "GET":
                    unexpected.append(event)
                    route.abort()
                else:
                    route.continue_()

            context.route("**/*", gate)
            page = context.new_page()
            page.on("pageerror", lambda error: summary["pageErrors"].append({"device": device, "message": str(error)}))
            page.on("dialog", lambda dialog: (summary["dialogs"].append({"device": device, "message": dialog.message}), dialog.dismiss()))
            page.goto(url, wait_until="networkidle")
            expect(page.locator("body")).to_have_attribute("data-ready", "true")
            expect(page.locator(".workflow-nav a[aria-current=page]")).to_have_text("Evaluate an agent operation")
            expect_cleared(page)
            for stage in ("intent", "quote", "preflight", "prepared", "execution", "outcome", "evidence"):
                expect(page.locator(f'[data-stage="{stage}"]')).to_be_disabled()
            checked("initial workflow has no fabricated evaluation and disables future stages")
            for name, (verdict, binding) in CASES.items():
                phase["name"] = "sample"
                context.set_offline(False)
                page.locator("#sample-" + name).click()
                expect(page.locator("#sample-" + name)).to_have_attribute("aria-pressed", "true", timeout=20_000)
                await_record(page)
                expect(page.locator("#outcome-verdict")).to_have_text(verdict)
                expect(page.locator("#execution-binding")).to_have_text(binding)
                expect(page.locator("#execution-status")).to_have_text("SUCCEEDED")
                expect(page.locator("#mode-label")).to_contain_text("ISOLATED LOCAL EVM")
                expect(page.locator("#mode-label")).to_contain_text("LOCAL QUOTER SIMULATION")
                package = fixtures[name]
                actual = package["outcome"]["effects"]
                require(actual is not None, "Controlled sample lacks effects")
                expect(page.locator('[data-condition="input"] td').nth(4)).to_contain_text(actual["amountInRaw"])
                expect(page.locator('[data-condition="output"] td').nth(4)).to_contain_text(actual["amountOutRaw"])
                expect(page.locator('[data-condition="input"] td').nth(4).locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal_18(actual["amountInRaw"]))
                expect(page.locator('[data-condition="output"] td').nth(4).locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal_18(actual["amountOutRaw"]))
                expect(page.locator('[data-condition="input"] td').nth(1).locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal_18(package["record"]["operation"]["policy"]["maxInputRaw"]))
                expect(page.locator('[data-condition="output"] td').nth(3).locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal_18(actual["encodedMinimumRaw"]))
                expect(page.locator("#precision-provenance")).to_contain_text("18 decimals")
                expect(page.locator("#precision-provenance")).to_contain_text("matched runtime observations")
                recomputed = json.loads(page.locator("#assessments-json").text_content())
                require(recomputed == {"preflight": package["preflight"], "outcome": package["outcome"]}, "UI reports do not match independently replayed package")
                if name == "mismatch":
                    expect(page.locator("#binding-warning")).to_be_visible()
                    expect(page.locator("#binding-warning")).to_contain_text("Actual transaction policy = " + package["outcome"]["actualPolicyVerdict"])
                if name == "unknown":
                    expect(page.locator('[data-condition="reserve"] .badge')).to_have_text("UNKNOWN")
                    expect(page.locator('#outcome-checks [data-check="reserveFloorRaw"]')).to_contain_text("UNKNOWN")
                require(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Page overflow at " + device + "/" + name)
                checked(name + ": recomputed verdict, independent binding, raw values, source-qualified exact token units and contained table")
                phase["name"] = "offline"
                context.set_offline(True)
                if device == "desktop" or name == "accepted":
                    path = downloaded(page, out, device + "-" + name + ".json")
                    summary["replays"].append(replay(path, out, verdict))
                    checked(name + ": actual browser download reproduces full canonical CLI package without network")
                if name == "accepted":
                    page.evaluate("window.scrollTo(0, 0)")
                    screenshot = out / (device + "-overview.png")
                    page.screenshot(path=screenshot)
                    summary["screenshots"].append(screenshot.name)
                    page.locator("#operation-results").evaluate("(node) => node.scrollIntoView({block: 'start'})")
                    screenshot = out / (device + "-results.png")
                    page.screenshot(path=screenshot)
                    summary["screenshots"].append(screenshot.name)
                    page.locator("#comparison-section").evaluate("(node) => node.scrollIntoView({block: 'start'})")
                    if device != "desktop":
                        page.locator(".comparison-scroll").evaluate("(node) => { node.scrollLeft = node.scrollWidth; }")
                    screenshot = out / (device + "-comparison.png")
                    page.screenshot(path=screenshot)
                    summary["screenshots"].append(screenshot.name)

            # All remaining work stays offline, including imports and downloads.
            local_import(page, fixtures["accepted"])
            await_record(page)
            page.locator("#authoring > summary").click()
            proposed = str(int(fixtures["accepted"]["record"]["operation"]["policy"]["maxInputRaw"]) + 1)
            page.locator("#proposed-input").fill(proposed)
            expect_cleared(page)
            expect(page.locator("#revision-label")).to_contain_text("DRAFT")
            page.locator("#operation-purpose").fill('</pre><img src="https://invalid.example/" onerror="alert(1)">')
            page.locator("#freeze-operation").click()
            await_record(page)
            expect(page.locator("#preflight-decision")).to_have_text("DENY")
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            expect(page.locator('[data-stage="quote"]')).to_be_disabled()
            expect(page.locator('[data-stage="execution"]')).to_be_disabled()
            expect(page.locator('[data-stage="evidence"]')).to_be_disabled()
            require(page.locator("#operation-json img").count() == 0, "Untrusted purpose became HTML")
            draft = json.loads(page.locator("#operation-json").text_content())
            require(draft["intent"]["amountInRaw"] == proposed, "Proposal silently snapped to policy cap")
            require(draft["policy"]["revision"] > fixtures["accepted"]["record"]["operation"]["policy"]["revision"], "Edited operation did not increase revision")
            checked("policy edits clear assessments; new revision retains violating proposal and inert purpose")

            for label, payload in [("malformed", b'{"schemaVersion":'), ("duplicate-key", b'{"a":1,"a":2}'),
                                   ("wrong-schema", b'{"schemaVersion":"not-supported"}')]:
                local_import(page, fixtures["accepted"])
                await_record(page)
                local_import(page, payload, label + ".json")
                expect(page.locator("#operation-error")).to_be_visible()
                expect_cleared(page)
            checked("malformed, duplicate-key and unsupported imports remove prior findings and export")

            local_import(page, fixtures["accepted"])
            await_record(page)
            page.locator("#refresh-quote").click()
            await_record(page)
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            expect(page.locator("#refresh-quote")).to_be_disabled()
            expect(page.locator("#prepare-action")).to_be_disabled()
            expect(page.locator('[data-stage="quote"]')).to_be_disabled()
            expect(page.locator('[data-stage="execution"]')).to_be_disabled()
            refreshed_path = downloaded(page, out, device + "-refreshed-record.json", "#download-record")
            refreshed = json.loads(refreshed_path.read_text())
            require(all(refreshed[key] is None for key in ("quote", "prepared", "preflightState", "executionEvidence")) and refreshed["registrations"] == [], "Refresh retained stale dependent artifacts")
            require(refreshed["operation"] == fixtures["accepted"]["record"]["operation"], "Refresh changed frozen instructions")
            checked("quote refresh preserves owner instructions and clears every dependent action and observation")

            unprepared = json.loads(json.dumps(fixtures["accepted"]["record"]))
            unprepared.update(prepared=None, preflightState=None, registrations=[], executionEvidence=None)
            local_import(page, unprepared)
            await_record(page)
            expect(page.locator(".cell-display")).to_have_count(0)
            expect(page.locator("#precision-provenance")).to_contain_text("unverified")
            expect(page.locator("#prepare-action")).to_be_enabled()
            page.locator("#prepare-action").click()
            await_record(page)
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            expect(page.locator('[data-stage="execution"]')).to_be_disabled()
            prepared = json.loads(page.locator("#prepared-json").text_content())
            require(prepared["transaction"] == fixtures["accepted"]["record"]["prepared"]["transaction"], "UI preparation changed the exact quoted transaction")
            require(prepared["quoteDigest"] == unprepared["quote"]["digest"], "UI preparation was not bound to retained quote")
            checked("unobserved token identities remain raw; preparation retains exact financial action without implying execution")

            pending_record = json.loads(json.dumps(fixtures["accepted"]["record"]))
            pending_record["executionEvidence"] = None
            local_import(page, pending_record)
            await_record(page)
            expect(page.locator("#execution-status")).to_have_text("PENDING")
            local_import(page, fixtures["accepted"]["record"]["executionEvidence"], "execution-evidence.json", "execution-file")
            await_record(page)
            expect(page.locator("#outcome-verdict")).to_have_text("PASS")
            local_import(page, fixtures["unknown"], "wrong-operation-evidence.json", "execution-file")
            expect(page.locator("#operation-error")).to_be_visible()
            expect(page.locator("#operation-error")).to_contain_text("OUTCOME_EXECUTION_IMPORT_BINDING_MISMATCH")
            expect_cleared(page)
            checked("execution evidence import binds to the registered operation and rejects another policy")

            local_import(page, fixtures["accepted"])
            await_record(page)
            new_hash = "0x" + "ab" * 32
            page.locator("#external-tx-hash").fill(new_hash)
            page.locator("#replacement-hash").check()
            page.locator("#register-transaction").click()
            await_record(page)
            expect(page.locator("#execution-status")).to_have_text("PENDING")
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            expect(page.locator('[data-stage="outcome"]')).to_be_disabled()
            registered_path = downloaded(page, out, device + "-registered-record.json", "#download-record")
            registered = json.loads(registered_path.read_text())
            require(registered["registrations"][-1]["transactionHash"] == new_hash and registered["registrations"][-1]["replaces"] == fixtures["accepted"]["record"]["registrations"][-1]["transactionHash"], "Replacement registration lost history")
            require(registered["executionEvidence"] is None, "Replacement reused old execution evidence")
            checked("explicit external-hash replacement records history and invalidates prior observation")

            # Delay one file read to exercise the asynchronous sequence guard.
            page.evaluate("""() => {
                const original = File.prototype.text;
                File.prototype.text = function() {
                    if (this.name !== 'deferred.json') return original.call(this);
                    return new Promise(resolve => { window.releaseDeferredOutcome = async () => resolve(await original.call(this)); });
                };
            }""")
            local_import(page, fixtures["accepted"], "deferred.json")
            expect_cleared(page)
            local_import(page, fixtures["unknown"], "latest.json")
            await_record(page)
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            page.evaluate("() => window.releaseDeferredOutcome()")
            page.wait_for_timeout(100)
            expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
            expect(page.locator('[data-condition="reserve"] .badge')).to_have_text("UNKNOWN")
            checked("late asynchronous file completion cannot restore superseded PASS")
            require(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Page overflows after interactive changes")
            require(not unexpected, "Unexpected network requests: " + str(unexpected))
            require(not summary["offlineRequests"], "Local evaluation attempted network requests")
            require(not summary["dialogs"], "Untrusted imported text executed")
            require(not summary["pageErrors"], "Browser runtime errors")
            checked("zero requests during offline edits, imports, registration and exports; zero runtime errors")
            context.close()

        summary["result"] = "PASS"
        print(f"PASS: {len(summary['checks'])} browser checks; {len(summary['replays'])} complete CLI replay comparisons; zero offline requests")
        return 0
    except Exception as error:
        summary["error"] = str(error)
        summary["traceback"] = traceback.format_exc()
        if page and not page.is_closed():
            try:
                page.screenshot(path=out / "failure.png")
                summary["screenshots"].append("failure.png")
                summary["visibleInputError"] = page.locator("#operation-error").text_content()
            except Exception:
                pass
        print("FAIL: " + str(error))
        return 1
    finally:
        summary["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
        if browser:
            browser.close()
        if playwright:
            playwright.stop()
        if server:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    raise SystemExit(main())
