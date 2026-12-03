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
    "protection-gap": ("VIOLATION", "MATCH"),
    "protected-positive": ("PASS", "MATCH"),
}
# Independent raw expectations from the retained executions and local arithmetic
# oracle. Do not derive expected comparison values from the feedback under test.
# Order: quoted output, owner minimum, effective encoded minimum, intended output.
COMPARISON_AMOUNTS = {
    "accepted": ("996999005991991025", "990000000000000000", "990000000000000000", "996999005991991025"),
    "violation": ("996997017979937173", "1000000000000000000", "990000000000000000", "996997017979937173"),
    "mismatch": ("996995029973829448", "990000000000000000", "990000000000000000", None),
    "unknown": ("996993041973667825", "990000000000000000", "990000000000000000", "996993041973667825"),
    "protection-gap": ("996997017979937173", "996000000000000000", "990000000000000000", "991059641994297716"),
    "protected-positive": ("996999005991991025", "996000000000000000", "996000000000000000", "996999005991991025"),
}
PROTECTION_SAMPLE_SHA256 = {
    "protection-gap": "4aedebe8017c10fa931d8e397ac401a5acf23936bfd2375eead1830ca940661d",
    "protected-positive": "444e74ab3329b1e7c7a938475553117c385d74d67b90cf218455f34855d1c58b",
}
OUTPUT_FIELDS = {
    "quotedOutput": "output-quote", "ownerMinimum": "output-owner-minimum",
    "effectiveEncodedMinimum": "output-effective-minimum", "observedOutput": "output-observed",
    "ownerMinusEncoded": "output-protection-gap", "ownerMinusObserved": "output-shortfall",
}


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def exact_decimal_18(raw):
    return exact_decimal(raw, 18)


def exact_decimal(raw, decimals):
    if raw.startswith("-"):
        return "-" + exact_decimal(raw[1:], decimals)
    padded = raw.zfill(decimals + 1)
    fraction = padded[-decimals:].rstrip("0")
    return padded[:-decimals] + ("." + fraction if fraction else "")


def reseal_state(record):
    """Independent Python canonical digest for an explicitly altered test input."""
    payload = {key: value for key, value in record["preflightState"].items() if key != "digest"}
    record["preflightState"]["digest"] = "0x" + sha256(canonical(payload).removesuffix("\n").encode())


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


def await_record(page, expected_error=None):
    expect(page.locator("body")).to_have_attribute("data-evaluation-complete", "true", timeout=20_000)
    if expected_error is None:
        expect(page.locator("#operation-error")).to_be_hidden()
    else:
        expect(page.locator("#operation-error")).to_have_text(expected_error)


def expect_cleared(page):
    expect(page.locator("body")).to_have_attribute("data-evaluation-complete", "false")
    expect(page.locator("#outcome-verdict")).to_have_text("NOT EVALUATED")
    for selector in ("#download-package", "#download-operation", "#download-record", "#download-feedback"):
        expect(page.locator(selector)).to_be_disabled()
    expect(page.locator("#comparison-rows")).to_have_text("No valid frozen operation.")
    expect(page.locator("#assessments-json")).to_have_text("No current record.")
    expect(page.locator("#feedback-json")).to_have_text("No current record.")
    for element in OUTPUT_FIELDS.values():
        target = page.locator("#" + element)
        expect(target).to_have_text("Unavailable")
        expect(target).to_have_attribute("data-status", "UNAVAILABLE")
        require(target.get_attribute("data-raw") is None, "Reset retained a comparison quantity: " + element)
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


def assert_feedback(page, name, package):
    """Assert additive output attribution and independent exact integer deltas."""
    feedback = json.loads(page.locator("#feedback-json").text_content())
    require(feedback["schemaVersion"] == "aftercheck.operation-feedback.v1", "Unexpected feedback schema")
    require(feedback["reports"] == {"preflight": package["preflight"], "outcome": package["outcome"]}, "Feedback amended historical reports")
    require(feedback["executionAuthority"] == "NONE" and feedback["assessment"]["timeBasis"] == "CAPTURED", "Feedback invented current authority or time")
    quoted, owner, encoded, observed = COMPARISON_AMOUNTS[name]
    values = dict(zip(("quotedOutput", "ownerMinimum", "effectiveEncodedMinimum", "observedOutput"), (quoted, owner, encoded, observed)))
    values["ownerMinusEncoded"] = str(int(owner) - int(encoded))
    values["ownerMinusObserved"] = None if observed is None else str(int(owner) - int(observed))
    values["protectionGap"] = str(max(0, int(owner) - int(encoded)))
    values["observedShortfall"] = None if observed is None else str(max(0, int(owner) - int(observed)))
    comparison = feedback["comparison"]
    for field, raw in values.items():
        amount = comparison[field]
        status = "NOT_COMPARABLE" if raw is None else "ESTABLISHED"
        require(amount["amountRaw"] == raw and amount["status"] == status, name + ": wrong independent feedback amount/status for " + field)
        require(amount["token"] == package["record"]["operation"]["policy"]["tokenOut"], name + ": comparison token changed")
        if field in OUTPUT_FIELDS:
            target = page.locator("#" + OUTPUT_FIELDS[field])
            expect(target).to_have_attribute("data-status", status)
            if raw is None:
                expect(target).to_have_text("Unavailable")
                require(target.get_attribute("data-raw") is None, "Unbound output retained a displayed raw amount")
            else:
                expect(target).to_have_attribute("data-raw", raw)
                expect(target.locator(".cell-value")).to_have_text(raw + " raw")
                expect(target.locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal_18(raw))
    actual_raw = "996995029973829448" if name == "mismatch" else observed
    require(comparison["actualTransactionOutput"]["amountRaw"] == actual_raw and comparison["actualTransactionOutput"]["status"] == "ESTABLISHED", "Separate actual transaction output was lost")
    require(comparison["favorableQuoteProtectionGap"] is (name == "protection-gap"), "Quote-below-owner case was confused with favorable-quote protection gap")
    if name == "mismatch":
        require(comparison["observedOutput"]["reasonCode"] == "EXECUTION_BINDING_MISMATCH", "Mismatch output attribution lost its reason")
        expect(page.locator("#output-observed-note")).to_contain_text("does not bind to the prepared action")
    if name in PROTECTION_SAMPLE_SHA256:
        require(comparison["protection"]["minHopPriceX36"] is None, "Retained protection experiment no longer uses the explicit empty hop array")
        expect(page.locator("#preflight-decision")).to_have_text("DENY" if name == "protection-gap" else "ALLOW ADVISORY")
    if name == "protection-gap":
        require(int(quoted) >= int(owner) > int(encoded) and int(encoded) <= int(observed) < int(owner), "Protection experiment inequalities no longer hold")
        require("PROTECTION_GAP" in feedback["preflightReasonCodes"] and "OBSERVED_OUTPUT_SHORTFALL" in feedback["outcomeReasonCodes"], "Protection feedback omitted actionable reasons")
        expect(page.locator("#output-comparison-context")).to_contain_text("The quote meets the owner minimum")
    return feedback


def replay_feedback(package_path, feedback_path, out, expected):
    """Recompute an actual browser feedback download in a separate offline process."""
    payload = feedback_path.read_text()
    require(payload == canonical(expected), "Downloaded feedback differs from current UI canonical feedback")
    destination = out / (feedback_path.stem + "-replay")
    env = dict(os.environ)
    env["NODE_OPTIONS"] = "--import=" + str(ROOT / "scripts/offline-guard.mjs")
    completed = subprocess.run(
        ["node", "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "bin/outcome.mjs", "feedback", str(package_path), str(destination)],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=40,
    )
    (out / (feedback_path.stem + "-cli.log")).write_text(completed.stdout + completed.stderr)
    require(completed.returncode == 0, "Feedback CLI export failed: " + completed.stderr)
    require((destination / "operation-feedback.json").read_text() == payload, "Browser/CLI canonical feedback bytes differ")
    package = json.loads(package_path.read_text())
    require((destination / "outcome-record.json").read_text() == canonical(package["record"]), "Feedback export changed the retained complete record")
    return {"file": feedback_path.name, "sha256": sha256(feedback_path.read_bytes()), "package": package_path.name,
            "exitCode": completed.returncode, "canonicalFeedbackParity": True, "unchangedRecord": True,
            "timeBasis": expected["assessment"]["timeBasis"], "executionAuthority": expected["executionAuthority"],
            "networkControl": "Node offline guard; common fetch/HTTP/HTTPS/net/DNS entry points disabled"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", action="store_true", help="Explicit loopback mode; no deployed site is accessed")
    parser.add_argument("--out", type=Path, default=ROOT / "output/outcome-browser")
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    parser.add_argument("--live-package", type=Path, help="Retained public unsigned-inspection package to import offline; never performs acquisition")
    args = parser.parse_args()
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and out != ROOT / "output" and ROOT / "output" not in out.parents:
        parser.error("Write test artifacts in ignored output/ or outside this repository")
    out.mkdir(parents=True, exist_ok=True)
    summary = {"schemaVersion": "aftercheck.outcome-browser-test.v1", "result": "FAIL",
               "mode": "LOCAL_HTTP", "startedAt": datetime.now(timezone.utc).isoformat(),
               "checks": [], "requests": [], "offlineRequests": [], "pageErrors": [],
               "dialogs": [], "screenshots": [], "replays": [], "feedbackReplays": [], "samples": {}}
    browser = playwright = server = page = None
    device = "startup"

    def checked(case):
        summary["checks"].append({"device": device, "case": case, "result": "PASS"})

    try:
        summary["sourceRevision"] = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        summary["sourceTree"] = subprocess.check_output(["git", "rev-parse", "HEAD^{tree}"], cwd=ROOT, text=True).strip()
        summary["workingTreeHasChanges"] = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True))
        summary["harnessSha256"] = sha256(Path(__file__).read_bytes())
        manifest = json.loads((WEB / "assets/browser-build.json").read_text())
        summary["browserSourceDigest"] = manifest["sourceDigest"]
        fixtures = {}
        live_package = None
        live_package_bytes = None
        if args.live_package:
            live_package_bytes = args.live_package.resolve().read_bytes()
            require(len(live_package_bytes) <= 8_000_000, "Retained public package exceeds test import limit")
            live_package = json.loads(live_package_bytes)
            live_record = live_package["record"]
            require(live_package["schemaVersion"] == "aftercheck.outcome-package.v1", "Public import must be a complete outcome package")
            require(live_record["operation"]["intent"]["chainId"] == 11155111, "Public package chain differs from Sepolia")
            require(live_record["quote"]["source"] == "UNISWAP_TRADING_API", "Public package lacks retained API provenance")
            require(live_record["preflightState"]["schemaVersion"] == "aftercheck.preflight-state.v2", "Public import must exercise current v2 preflight state")
            require(live_record["preflightState"]["profileRevision"] == "sepolia-usdc-weth-500-2026-12-03.v1", "Public import uses another source profile revision")
            require(live_record["executionEvidence"] is None and live_record["registrations"] == [], "Unsigned inspection must not claim public execution")
            require(live_package["outcome"]["verdict"] == "UNKNOWN", "Unsigned inspection cannot have a settled financial verdict")
            require(live_package["preflight"]["decision"] in ("UNKNOWN", "AWAITING_REQUIRED_INPUT", "DENY", "UNSUPPORTED"), "Unsigned inspection cannot authorize handoff")
            transaction = live_record["prepared"]["transaction"]
            require((len(transaction["data"]) - 2) // 2 == 602, "Public package must retain the full 602-byte observed API action")
            retained_quote = json.loads(live_record["quote"]["responseText"])["quote"]
            expected_suffix = "756e69780000" + retained_quote["quoteId"].replace("-", "").lower()
            require(transaction["data"].endswith(expected_suffix), "Public prepared bytes lost their quote-ID metadata")
            acquisition = live_record["prepared"]["acquisition"]
            require(json.loads(acquisition["requestText"])["simulateTransaction"] is False, "Public import must retain unsigned inspection mode")
            require(json.loads(acquisition["responseText"])["swap"]["data"] == transaction["data"], "Prepared action differs from exact retained API response bytes")
            summary["retainedPublicPackage"] = {"file": args.live_package.name, "sha256": sha256(live_package_bytes),
                "preflight": live_package["preflight"]["decision"], "preparedBytes": 602, "profileRevision": live_record["preflightState"]["profileRevision"], "execution": "NOT_OBSERVED"}
        for name, (verdict, binding) in CASES.items():
            sample_bytes = (WEB / f"evidence/outcome-{name}.json").read_bytes()
            package = json.loads(sample_bytes)
            if name in PROTECTION_SAMPLE_SHA256:
                require(sha256(sample_bytes) == PROTECTION_SAMPLE_SHA256[name], "Protection sample is not the exact retained package: " + name)
            require(package["schemaVersion"] == "aftercheck.outcome-package.v1", "Samples must be complete, verified packages")
            require(package["outcome"]["verdict"] == verdict and package["outcome"]["binding"] == binding, "Wrong controlled scenario: " + name)
            require(package["outcome"]["execution"] == "SUCCEEDED", "Scenario must retain an actual successful local execution")
            require(package["record"]["quote"]["source"] == "LOCAL_EVM_SIMULATION", "Scenario mislabels quote source")
            require(package["record"]["executionEvidence"]["environment"] == "LOCAL_EVM", "Scenario mislabels execution environment")
            require(package["record"]["operation"]["intent"]["chainId"] == 31337, "Controlled scenario is not isolated local chain")
            quoted, owner, encoded, observed = COMPARISON_AMOUNTS[name]
            require(json.loads(package["record"]["quote"]["responseText"])["amountOutRaw"] == quoted, "Independent quoted-output expectation changed: " + name)
            require(package["record"]["operation"]["policy"]["minOutputRaw"] == owner, "Frozen owner requirement changed: " + name)
            require(package["outcome"]["effects"]["encodedMinimumRaw"] == encoded, "Retained encoded floor changed: " + name)
            if observed is not None:
                require(package["outcome"]["effects"]["amountOutRaw"] == observed, "Independent observed-output expectation changed: " + name)
            fixtures[name] = package
            summary["samples"][name] = {"file": f"outcome-{name}.json", "sha256": sha256(sample_bytes),
                "quoteSource": package["record"]["quote"]["source"], "executionEnvironment": package["record"]["executionEvidence"]["environment"],
                "quotedOutput": quoted, "ownerMinimum": owner, "effectiveEncodedMinimum": encoded, "intendedObservedOutput": observed}
        checked("six controlled samples retain exact local execution packages and independent raw comparison expectations")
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
                feedback = assert_feedback(page, name, package)
                checked(name + ": four independent raw quantities, signed owner differences, clamped gap/shortfall and separate actual-transaction attribution")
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
                if device == "desktop" or name in ("accepted", "protection-gap", "protected-positive"):
                    path = downloaded(page, out, device + "-" + name + ".json")
                    summary["replays"].append(replay(path, out, verdict))
                    feedback_path = downloaded(page, out, device + "-" + name + "-feedback.json", "#download-feedback")
                    summary["feedbackReplays"].append(replay_feedback(path, feedback_path, out, feedback))
                    checked(name + ": actual browser download reproduces full canonical CLI package without network")
                    checked(name + ": actual feedback download equals separate-process offline canonical feedback and preserves the record")
                if name == "protection-gap":
                    screenshot = out / (device + "-protection-gap-comparison.png")
                    # Capture the complete responsive comparison element, so the
                    # narrow single-column view retains all four values/deltas.
                    page.locator("#comparison-section").screenshot(path=screenshot)
                    summary["screenshots"].append(screenshot.name)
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
            expect(page.locator("#refresh-quote")).to_be_disabled()
            local_import(page, fixtures["accepted"]["record"]["quote"], "forbidden-refresh.json")
            expect(page.locator("#operation-error")).to_contain_text("OUTCOME_EXECUTION_REFRESH_FORBIDDEN")
            await_record(page, "OUTCOME_EXECUTION_REFRESH_FORBIDDEN. This execution remains bound to its original quote and prepared action.")
            expect(page.locator("#outcome-verdict")).to_have_text("PASS")
            preserved_path = downloaded(page, out, device + "-preserved-execution.json", "#download-record")
            preserved = json.loads(preserved_path.read_text())
            require(preserved == fixtures["accepted"]["record"], "Rejected quote refresh changed the original complete record")
            require(preserved["registrations"] == fixtures["accepted"]["record"]["registrations"] and preserved["executionEvidence"] == fixtures["accepted"]["record"]["executionEvidence"], "Rejected quote refresh erased execution evidence")
            checked("registered execution blocks quote refresh and keeps original association and evidence")
            before_execution = json.loads(json.dumps(fixtures["accepted"]["record"]))
            before_execution.update(registrations=[], executionEvidence=None)
            local_import(page, before_execution)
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
            checked("pre-execution quote refresh preserves instructions and removes stale active preparation")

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

            if live_package is not None and device in ("desktop", "mobile"):
                local_import(page, live_package_bytes, "retained-public-inspection.json")
                await_record(page)
                expect(page.locator("#mode-label")).to_have_text("RETAINED UNISWAP TRADING API QUOTE")
                expect(page.locator("#preflight-decision")).to_have_text(live_package["preflight"]["decision"].replace("_", " "))
                expect(page.locator("#outcome-verdict")).to_have_text("UNKNOWN")
                expect(page.locator("#execution-status")).to_have_text("UNKNOWN")
                expect(page.locator("#execution-binding")).to_have_text("UNAVAILABLE")
                imported_prepared = json.loads(page.locator("#prepared-json").text_content())
                require(imported_prepared == live_package["record"]["prepared"], "Browser changed the complete public preparation or exact calldata")
                imported_reports = json.loads(page.locator("#assessments-json").text_content())
                require(imported_reports == {"preflight": live_package["preflight"], "outcome": live_package["outcome"]}, "Browser public reports differ from retained package recomputation")
                expect(page.locator("#precision-provenance")).to_contain_text("Token units use captured preflight precision: USDC 6 decimals; WETH 18 decimals.")
                for condition, raw, decimals, symbol in [
                    ("input", live_package["record"]["operation"]["policy"]["maxInputRaw"], 6, "USDC"),
                    ("output", live_package["record"]["operation"]["policy"]["minOutputRaw"], 18, "WETH")]:
                    value_cell = page.locator(f'[data-condition="{condition}"] td').nth(1)
                    expect(value_cell.locator(".cell-value")).to_have_text(raw)
                    expect(value_cell.locator(".cell-display")).to_have_attribute("data-decimal", exact_decimal(raw, decimals))
                    expect(value_cell.locator(".cell-display")).to_have_text(exact_decimal(raw, decimals) + " " + symbol)
                imported_path = downloaded(page, out, device + "-public-inspection.json")
                require(json.loads(imported_path.read_text()) == live_package, "Public browser export changed the retained complete package")
                summary["replays"].append(replay(imported_path, out, "UNKNOWN"))
                public_feedback = json.loads(page.locator("#feedback-json").text_content())
                require(public_feedback["comparison"]["observedOutput"]["amountRaw"] is None and public_feedback["executionAuthority"] == "NONE", "Unsigned public inspection fabricated an observed output or authority")
                expect(page.locator("#output-observed")).to_have_text("Unavailable")
                require(page.locator("#output-observed").get_attribute("data-raw") is None, "Unsigned public inspection displays an observed raw amount")
                public_feedback_path = downloaded(page, out, device + "-public-inspection-feedback.json", "#download-feedback")
                summary["feedbackReplays"].append(replay_feedback(imported_path, public_feedback_path, out, public_feedback))
                page.evaluate("window.scrollTo(0, 0)")
                screenshot = out / (device + "-public-inspection.png")
                page.screenshot(path=screenshot)
                summary["screenshots"].append(screenshot.name)
                checked("retained public v2 unsigned inspection imports offline, preserves all 602 calldata bytes and exact reports, displays captured USDC/WETH precision with raw values, downloads and replays identically without claiming execution")
                checked("retained public unsigned feedback downloads and recomputes identically offline with observed output unavailable")

                # Deliberately altered negative inputs are tests, never new live
                # provider observations. They are not exported as public evidence.
                for mutation in ("missing-state", "missing-decimals", "stale-state", "runtime-conflict"):
                    altered = json.loads(json.dumps(live_package["record"]))
                    if mutation == "missing-state":
                        altered["preflightState"] = None
                    elif mutation == "missing-decimals":
                        altered["preflightState"]["state"] = [item for item in altered["preflightState"]["state"] if item["key"] != "tokenIn.decimals"]
                        reseal_state(altered)
                    elif mutation == "stale-state":
                        altered["evaluatedAt"] = altered["preflightState"]["acquiredAt"] + altered["operation"]["policy"]["quoteMaxAgeSeconds"] + 1
                    else:
                        for item in altered["preflightState"]["state"]:
                            if item["key"] == "tokenIn.code":
                                item.pop("error", None)
                                item["result"] = "0x6000"
                        reseal_state(altered)
                    local_import(page, altered, "negative-test-" + mutation + ".json")
                    await_record(page)
                    expect(page.locator(".cell-display")).to_have_count(0)
                    expect(page.locator("#precision-provenance")).to_contain_text("unverified")
                    require(page.locator("#preflight-decision").text_content() != "ALLOW ADVISORY", "Negative public state mutation retained advisory allowance")
                    checked("explicit public test mutation " + mutation + " falls back to exact raw-only values and cannot authorize handoff")
            require(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Page overflows after interactive changes")
            require(not unexpected, "Unexpected network requests: " + str(unexpected))
            require(not summary["offlineRequests"], "Local evaluation attempted network requests")
            require(not summary["dialogs"], "Untrusted imported text executed")
            require(not summary["pageErrors"], "Browser runtime errors")
            checked("zero requests during offline edits, imports, registration and exports; zero runtime errors")
            context.close()

        summary["result"] = "PASS"
        print(f"PASS: {len(summary['checks'])} browser checks; {len(summary['replays'])} complete CLI replay comparisons; {len(summary['feedbackReplays'])} canonical feedback comparisons; zero offline requests")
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
