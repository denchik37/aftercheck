#!/usr/bin/env python3
"""Accept the real public retained-evidence application through its browser UI.

With no --url, serve the already-built build/public directory on loopback.
With --url, use that actual HTTPS origin from fresh browser contexts. Every
original package is downloaded through its visible link, independently replayed
in a read-only Node process with Linux seccomp denying networking syscalls, and
compared in full with the browser's downloaded recomputation. Browser imports
are additionally exercised offline. This is retained-evidence acceptance, not
an assertion that a hosted coordinator, executor, or shared mutable store exists.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.metadata
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import traceback
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
UNIT = 10 ** 18
MAX_PACKAGE_BYTES = 8_000_000
VIEWS = ("overview", "mandate", "agents", "operations", "evidence")

# A distinct Python process installs this filter before exec'ing Node. No
# inherited socket is passed to the child. This is an actual kernel boundary,
# independent of the product's networking-entry-point guard. The socket probes
# are local syscall attempts; no network endpoint is contacted.
OFFLINE_LAUNCHER = r'''
import ctypes, errno, os, socket, sys
try:
    lib = ctypes.CDLL("libseccomp.so.2", use_errno=True)
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
    lib.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
    lib.seccomp_rule_add.restype = ctypes.c_int
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_load.restype = ctypes.c_int
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    ctx = lib.seccomp_init(0x7fff0000)
    if not ctx:
        raise RuntimeError()
    for name in (b"socket", b"socketpair", b"connect", b"accept", b"accept4",
                 b"bind", b"listen", b"sendto", b"sendmsg", b"sendmmsg",
                 b"io_uring_setup", b"io_uring_enter", b"io_uring_register"):
        call = lib.seccomp_syscall_resolve_name(name)
        if call < 0 or lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, call, 0) != 0:
            raise RuntimeError()
    if lib.seccomp_load(ctx) != 0:
        raise RuntimeError()
    lib.seccomp_release(ctx)
    for family in (socket.AF_INET, socket.AF_INET6, socket.AF_UNIX):
        try:
            socket.socket(family, socket.SOCK_STREAM)
        except PermissionError:
            continue
        raise RuntimeError()
except Exception:
    sys.stderr.write("NETWORK_SANDBOX_UNAVAILABLE\n")
    sys.exit(125)
sys.stderr.write("SECCOMP_NETWORK_BLOCKED\n")
sys.stderr.flush()
os.execv(sys.argv[1], sys.argv[1:])
'''


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canonical(value) -> str:
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def raw(amount: int) -> str:
    return str(amount * UNIT)


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def list_directory(self, _path):
        self.send_error(404)
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Actual public HTTPS origin; omit for build/public on loopback")
    parser.add_argument("--expected-revision", required=True, help="Full verified Git source SHA")
    parser.add_argument("--out", type=Path, default=Path("output/public-control-tower"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.expected_revision):
        parser.error("--expected-revision must be a full lowercase Git SHA")
    if args.url:
        supplied = urlsplit(args.url)
        if supplied.scheme != "https" or not supplied.hostname or supplied.username or supplied.password:
            parser.error("--url must be an HTTPS URL without user information")
        if supplied.query or supplied.fragment or supplied.path not in ("", "/"):
            parser.error("--url must identify the canonical origin, without path, query or fragment")
    out = args.out.resolve()
    ignored = ROOT / "output"
    if (out == ROOT or ROOT in out.parents) and out != ignored and ignored not in out.parents:
        parser.error("Acceptance output must use ignored output/ or a separate scratch directory")
    out.mkdir(parents=True, exist_ok=True)
    downloads = out / "downloads"
    browser_reports = out / "browser-replays"
    node_reports = out / "independent-replays"
    for directory in (downloads, browser_reports, node_reports):
        directory.mkdir(exist_ok=True)
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True,
                            capture_output=True, text=True).stdout.strip()
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, check=True,
                                capture_output=True, text=True).stdout.strip())
    summary = {
        "schemaVersion": "aftercheck.public-control-tower-acceptance.v1",
        "result": "FAIL", "sourceRevision": source,
        "expectedReleaseRevision": args.expected_revision, "workingTreeDirty": dirty,
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "acceptanceScope": "PUBLIC_HTTPS" if args.url else "LOCAL_STATIC_BUILD",
        "mode": "RETAINED_EVIDENCE_BROWSER_VERIFICATION",
        "playwrightVersion": importlib.metadata.version("playwright"),
        "checks": [], "downloads": [], "replays": [], "screenshots": [],
        "requests": [], "blockedRequests": [], "pageErrors": [], "resourceFailures": [],
        "financialExpectations": [], "negativeImports": [], "boundaryProbes": [],
        "controlledDeliveryFaults": [],
        "publicFinancialAcquisition": "NOT_PERFORMED",
        "replayIsolation": "SEPARATE_PROCESS_LINUX_SECCOMP_AND_READ_ONLY_NODE_PERMISSIONS",
        "browserImportIsolation": "BROWSER_OFFLINE_AFTER_MODULE_BOOTSTRAP",
        "runtimeApplicability": {
            "hostedCoordinator": "NOT_APPLICABLE_STATIC_RETAINED_MODE",
            "crossTenantDatabaseMutation": "NOT_APPLICABLE_NO_PUBLIC_DATABASE",
            "sessionAuthenticationAndCSRF": "NOT_APPLICABLE_NO_MUTABLE_SERVER_SESSION",
            "executorAndRpcExposure": "NO_PUBLIC_RUNTIME_COMPONENT",
            "serverSessionRestartAndExpiry": "NOT_APPLICABLE_NO_SERVER_SESSION",
            "browserContextIsolation": "TO_BE_TESTED",
            "importSizeLimit": "TO_BE_TESTED",
        },
    }
    stage = "initialize"
    server = browser = playwright = page = None
    origin = ""
    phase = "online"

    def check(name: str, condition: bool, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        summary["checks"].append({"name": name, **facts})

    def checkpoint(name: str):
        print(json.dumps({"checkpoint": name, "checks": len(summary["checks"])}), flush=True)

    def view(target_page, name: str):
        nonlocal stage
        stage = "navigate:" + name
        target_page.locator('button[data-view="' + name + '"]').first.click()
        expect(target_page.locator("#view-" + name)).to_be_visible(timeout=30000)
        check("navigation:" + name, target_page.locator("#view-" + name).is_visible())

    def choose_stage(target_page, sequence):
        # F6 keeps the original evidence checkpoints in a compact native
        # Recorded history disclosure. Open that actual control when needed;
        # all original raw-unit and replay assertions below remain unchanged.
        button = target_page.locator('button[data-stage="' + str(sequence) + '"]')
        if not button.is_visible():
            target_page.locator('details:has(button[data-stage="' + str(sequence) + '"]) > summary').first.click()
        button.click()

    def metrics(target_page):
        return {key: target_page.locator('[data-metric="' + key + '"]').get_attribute("data-raw")
                for key in ("balance", "reserve", "commitments", "available")}

    def screenshot(name: str):
        page.evaluate("() => scrollTo(0, 0)")
        check("no_horizontal_overflow:" + name,
              page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        path = out / (name + ".png")
        page.screenshot(path=str(path), full_page=True, animations="disabled")
        summary["screenshots"].append({"file": path.name, "sha256": sha256(path.read_bytes())})

    def save_download(selector: str, destination: Path):
        nonlocal stage
        stage = "download:" + destination.name
        with page.expect_download(timeout=60000) as event:
            page.locator(selector).click()
        item = event.value
        item.save_as(destination)
        check("actual_browser_download:" + destination.name,
              destination.is_file() and destination.stat().st_size > 10)
        return destination.read_bytes()

    def offline_replay(kind: str, path: Path, identifier: str, success: bool = True):
        nonlocal stage
        stage = "independent_replay:" + identifier
        node = shutil.which("node")
        check("node_runtime_available", node is not None)
        arguments = [sys.executable, "-c", OFFLINE_LAUNCHER, node,
                     "--disable-warning=ExperimentalWarning", "--experimental-strip-types",
                     "--permission", "--allow-fs-read=" + str(ROOT),
                     "--allow-fs-read=" + str(downloads),
                     "scripts/control-tower/replay.mjs", kind, str(path)]
        completed = subprocess.run(arguments, cwd=ROOT, stdin=subprocess.DEVNULL,
                                   capture_output=True, timeout=120, close_fds=True,
                                   env={"PATH": os.environ.get("PATH", "/usr/bin:/bin"),
                                        "LANG": "C.UTF-8", "TZ": "UTC"})
        kernel_blocked = b"SECCOMP_NETWORK_BLOCKED\n" in completed.stderr and completed.returncode != 125
        output_path = node_reports / (identifier + ".stdout.json")
        error_path = node_reports / (identifier + ".stderr.txt")
        output_path.write_bytes(completed.stdout)
        error_path.write_bytes(completed.stderr)
        metadata = {"id": identifier, "kind": kind, "exitCode": completed.returncode,
                    "inputSha256": sha256(path.read_bytes()), "stdoutSha256": sha256(completed.stdout),
                    "stderrSha256": sha256(completed.stderr),
                    "kernelNetworkProbe": "BLOCKED" if kernel_blocked else "NOT_ESTABLISHED",
                    "readOnlyFilesystem": True, "expectedSuccess": success}
        (node_reports / (identifier + ".process.json")).write_text(json.dumps(metadata, indent=2) + "\n")
        check("kernel_network_filter_exercised:" + identifier, kernel_blocked)
        if not success:
            check("independent_rejects_tamper:" + identifier, completed.returncode != 0)
            return None
        check("independent_replay_exit_zero:" + identifier, completed.returncode == 0)
        result = json.loads(completed.stdout)
        check("historical_replay_grants_no_authority:" + identifier,
              result.get("status") == "REPRODUCED" and result.get("historicalOnly") is True
              and result.get("createsReservation") is False
              and result.get("currentCapacityEstablished") is False
              and result.get("executionAuthorized") is False)
        return result

    def archive_operation(target, identifier):
        target.locator('.main-nav [data-view="evidence"]').click()
        archive = target.locator('details.evidence-archive').first
        if not archive.evaluate("el => el.open"):
            archive.locator('summary').first.click()
        target.locator(f'[data-operation="pkg:{identifier}"]').click()

    def browser_result(identifier: str):
        nonlocal stage
        stage = "browser_replay:" + identifier
        expect(page.locator("#replay-status")).to_have_attribute("data-state", "reproduced", timeout=120000)
        expect(page.locator("#download-replay")).to_be_enabled(timeout=30000)
        data = save_download("#download-replay", browser_reports / (identifier + ".json"))
        result = json.loads(data)
        check("browser_reports_reproduced:" + identifier, result.get("status") == "REPRODUCED")
        return result

    def reject_import(name: str, payload: bytes):
        nonlocal stage
        stage = "reject_import:" + name
        prior_requests = len(summary["requests"]) + len(summary["blockedRequests"])
        started = time.monotonic()
        page.locator("#replay-file").set_input_files(
            {"name": name + ".json", "mimeType": "application/json", "buffer": payload})
        page.locator("#replay-import").click()
        expect(page.locator("#replay-status")).to_have_attribute("data-state", "rejected", timeout=30000)
        expect(page.locator("#replay-import")).to_be_enabled(timeout=30000)
        button = page.locator("#download-replay")
        check("invalid_import_disables_result_download:" + name,
              not button.is_visible() or button.is_disabled())
        rendered = page.locator("#replay-json")
        check("invalid_import_clears_previous_result:" + name,
              rendered.count() == 0 or "REPRODUCED" not in (rendered.text_content() or ""))
        check("invalid_import_has_no_network:" + name,
              len(summary["requests"]) + len(summary["blockedRequests"]) == prior_requests)
        check("invalid_import_no_script_execution:" + name,
              page.locator("#acceptance-injection-marker").count() == 0)
        summary["negativeImports"].append({"name": name, "bytes": len(payload), "sha256": sha256(payload),
                                           "result": "REJECTED", "elapsedSeconds": round(time.monotonic()-started, 3)})

    def attach_context(context):
        def gate(route):
            request = route.request
            parsed = urlsplit(request.url)
            allowed = (phase == "online" and request.method in ("GET", "HEAD")
                       and request.url.startswith(origin + "/") and not parsed.path.startswith("/api/"))
            record = {"method": request.method, "path": parsed.path, "phase": phase,
                      "hasQuery": bool(parsed.query)}
            if allowed:
                summary["requests"].append(record)
                route.continue_()
            else:
                record["sameOrigin"] = request.url.startswith(origin + "/")
                summary["blockedRequests"].append(record)
                route.abort()

        context.route("**/*", gate)
        context.on("page", lambda p: p.on("pageerror", lambda _error:
                   summary["pageErrors"].append({"page": "public-application", "kind": "uncaught"})))
        context.on("response", lambda response: summary["resourceFailures"].append(
            {"status": response.status, "path": urlsplit(response.url).path})
            if response.status >= 400 else None)
        return context

    try:
        check("verifier_source_matches_expected_release", source == args.expected_revision)
        catalog = json.loads((ROOT / "web/demo-evidence/catalog.json").read_text())
        entries = catalog["packages"]
        check("nonempty_reviewed_catalog", isinstance(entries, list) and len(entries) >= 6)
        check("catalog_ids_unique", len({item["id"] for item in entries}) == len(entries))
        for item in entries:
            check("safe_catalog_id", bool(re.fullmatch(r"[a-z][a-z0-9-]{0,80}", item["id"])))
            path = PurePosixPath(item["path"])
            check("safe_catalog_path", not path.is_absolute() and ".." not in path.parts
                  and "\\" not in item["path"] and not urlsplit(item["path"]).scheme)
            check("bounded_catalog_package", 0 < item["bytes"] <= MAX_PACKAGE_BYTES)
            check("reviewed_local_package_hash:" + item["id"],
                  sha256((ROOT / "web" / item["path"]).read_bytes()) == item["sha256"])
        if args.url:
            origin = args.url.rstrip("/")
        else:
            public = ROOT / "build/public"
            check("built_public_directory_exists", (public / "index.html").is_file())
            server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(public)))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            origin = "http://127.0.0.1:" + str(server.server_port)
        summary["publicOrigin"] = origin if args.url else "LOOPBACK_STATIC_SERVER"
        stage = "browser_runtime_launch"
        playwright = sync_playwright().start()
        browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
        summary["browserVersion"] = browser.version
        context = attach_context(browser.new_context(viewport={"width": 1440, "height": 1000},
            accept_downloads=True, service_workers="block", timezone_id="Europe/Bucharest"))
        page = context.new_page()
        stage = "open_public_entry"
        response = page.goto(origin + "/?acceptance=" + args.expected_revision, wait_until="networkidle")
        check("public_entry_http_success", response is not None and response.status == 200)
        if args.url:
            check("public_https_navigation", urlsplit(page.url).scheme == "https")
            details = response.security_details()
            check("tls_certificate_accepted", bool(details and details.get("protocol", "").startswith("TLS")))
            summary["tls"] = details
        expect(page.locator("#release-sha")).to_have_text(args.expected_revision, timeout=30000)
        expect(page.locator('[data-workspace-mode="retained"] > summary')).to_have_text("Evidence details")
        check("clear_public_identity", "Control Tower" in page.title() and "Tomorrow Is Payday" in page.locator("body").inner_text())
        check("public_entry_has_no_authentication_form", page.locator('input[type="password"]').count() == 0)
        csp = response.headers.get("content-security-policy") or page.locator(
            'meta[http-equiv="Content-Security-Policy"]').get_attribute("content")
        check("restrictive_csp_present", bool(csp and "object-src 'none'" in csp
              and "base-uri 'none'" in csp and "'unsafe-eval'" not in csp))
        summary["contentSecurityPolicy"] = csp
        view(page, "overview")
        initial_metrics = metrics(page)
        source = page.locator("details.workspace-source")
        check("scope_stays_available_on_demand", not source.evaluate("el => el.open"))
        source.locator("summary").click()
        check("exact_source_test_units_visible", "TEST-IN" in source.inner_text() and "local EVM" in source.inner_text())
        source.locator("summary").click()
        screenshot("desktop-initial-overview")
        checkpoint("entry_and_identity")

        # All quantities are independent scenario expectations supplied by the
        # approved demonstration, expressed as Python integers rather than floats.
        stage_expectations = {
            "5": (1000000, 400000, 0, 600000),
            "7": (1000000, 400000, 0, 600000),
            "9": (1000000, 400000, 400000, 200000),
            "11": (1000000, 400000, 400000, 200000),
            "13": (1000000, 400000, 600000, 0),
            "14": (1000000, 400000, 600000, 0),
            "15": (1000000, 400000, 600000, 0),
            "16": (600000, 400000, 200000, 0),
        }
        for sequence, quantities in stage_expectations.items():
            choose_stage(page, sequence)
            expected = dict(zip(("balance", "reserve", "commitments", "available"), map(raw, quantities)))
            for key, value in expected.items():
                expect(page.locator('[data-metric="' + key + '"]')).to_have_attribute("data-raw", value, timeout=30000)
            check("canonical_stage_arithmetic:" + sequence,
                  int(expected["balance"]) - int(expected["reserve"]) - int(expected["commitments"]) == int(expected["available"]))
            check("actual_stage_metrics:" + sequence, metrics(page) == expected)
            summary["financialExpectations"].append({"throughSequence": int(sequence), "raw": expected})
        view(page, "mandate")
        mandate_text = page.locator("#view-mandate").inner_text()
        check("fictional_obligations_visible", all(x in mandate_text for x in ("250,000", "100,000", "50,000", "400,000")))
        view(page, "agents")
        agents_text = page.locator("#view-agents").inner_text()
        check("three_reference_clients_visible", all(x in agents_text for x in ("Clock", "Echo", "Tide")))
        view(page, "operations")
        check("operation_inspection_visible", bool(page.locator("#view-operations").inner_text().strip()))
        view(page, "evidence")
        checkpoint("five_views_and_exact_financial_stages")

        archive = page.locator('details.evidence-archive').first
        if not archive.evaluate("el => el.open"):
            archive.locator('summary').first.click()
        results = {}
        package_inputs = {}
        for item in entries:
            identifier, kind = item["id"], item["kind"]
            expect(page.locator('[data-package="' + identifier + '"]')).to_be_visible()
            original = downloads / (identifier + ".json")
            data = save_download('[data-download="' + identifier + '"]', original)
            check("public_download_exact_original:" + identifier,
                  len(data) == item["bytes"] and sha256(data) == item["sha256"])
            summary["downloads"].append({"id": identifier, "kind": kind, "file": original.name,
                                         "bytes": len(data), "sha256": sha256(data)})
            package_inputs[identifier] = json.loads(data)
            node_result = offline_replay(kind, original, identifier)
            page.locator('[data-replay="' + identifier + '"]').click()
            actual = browser_result(identifier)
            check("complete_browser_independent_process_equal:" + identifier, actual == node_result)
            summary["replays"].append({"id": identifier, "kind": kind, "status": "REPRODUCED",
                                      "completeResultEqual": True, "resultSha256": sha256(canonical(actual).encode())})
            results[identifier] = actual
        checkpoint("all_actual_downloads_and_full_replay_equality")

        for identifier, execution, verdict in (("clock-denied", "UNKNOWN", "UNKNOWN"),
                ("clock-settled", "SUCCEEDED", "PASS"), ("adverse", "SUCCEEDED", "VIOLATION"),
                ("positive", "SUCCEEDED", "PASS")):
            outcome = results[identifier]["result"]["outcome"]
            check("independent_outcome_classification:" + identifier,
                  outcome["execution"] == execution and outcome["verdict"] == verdict)
        denied = results["clock-denied"]["result"]
        settled = results["clock-settled"]["result"]
        adverse = results["adverse"]["result"]
        checks = {item["id"]: item for item in denied["preflight"]["checks"]}
        check("favorable_quote_has_inadequate_encoded_floor",
              int(checks["quoteOutput"]["observed"]) >= int(checks["quoteOutput"]["required"])
              and int(checks["encodedOutputProtection"]["required"]) - int(checks["encodedOutputProtection"]["observed"]) == 8000*UNIT
              and denied["preflight"]["decision"] == "DENY")
        check("denied_preparation_has_no_invented_output", denied["outcome"]["effects"] is None)
        check("fresh_preparation_preserves_frozen_owner_policy",
              denied["record"]["operation"]["policyDigest"] == settled["record"]["operation"]["policyDigest"]
              and denied["record"]["prepared"]["digest"] != settled["record"]["prepared"]["digest"])
        effects = adverse["outcome"]["effects"]
        owner_minimum = int(adverse["record"]["operation"]["policy"]["minOutputRaw"])
        check("adverse_success_meets_encoded_minimum_but_violates_owner",
              int(effects["encodedMinimumRaw"]) <= int(effects["amountOutRaw"]) < owner_minimum
              and owner_minimum - int(effects["amountOutRaw"]) == 4940358005702284)
        check("adverse_and_current_clock_are_distinct_operations",
              adverse["outcome"]["operationId"] != settled["outcome"]["operationId"])
        capital = package_inputs["payday-capital"]
        comparisons = 0
        for event in capital["events"]:
            for key in ("capacityBefore", "capacityAfter"):
                capacity = event["result"][key]
                if capacity is None:
                    continue
                signed = int(capacity["balanceRaw"]) - int(capacity["reserveFloorRaw"]) - int(capacity["outstandingRaw"])
                check("raw_capacity_equation:" + str(event["sequence"]) + ":" + key,
                      int(capacity["signedCapacityRaw"]) == signed
                      and int(capacity["advisoryAvailableRaw"]) == max(0, signed)
                      and int(capacity["deficitRaw"]) == max(0, -signed))
                comparisons += 1
        check("independent_capacity_trace_complete", comparisons >= 29)
        summary["independentRawCapacityComparisons"] = comparisons
        checkpoint("independent_financial_findings")

        # Compare the actual rendered raw financial fields with the complete
        # independent process result, including unavailable output after denial.
        view(page, "operations")
        for identifier, sequence in (("clock-denied", "7"), ("clock-settled", "16"), ("adverse", None)):
            if sequence is not None:
                choose_stage(page, sequence)
                expect(page.locator('button[data-stage="' + sequence + '"]')).to_have_attribute("aria-current", "step", timeout=60000)
            else:
                archive_operation(page, "adverse")
            outcome = results[identifier]["result"]["outcome"]
            expect(page.locator('#operation-detail [data-dimension="policy-verdict"] .badge')).to_have_text(
                re.compile("^" + outcome["verdict"] + "$", re.I), timeout=60000)
            comparison = results[identifier]["result"]["feedback"]["comparison"]
            for key in ("quotedOutput", "ownerMinimum", "effectiveEncodedMinimum", "observedOutput", "protectionGap", "observedShortfall"):
                expected_raw = comparison[key]["amountRaw"] if comparison[key]["status"] == "ESTABLISHED" else ""
                field = page.locator('#operation-detail [data-comparison="' + key + '"]')
                expect(field).to_have_attribute("data-raw", expected_raw)
                check("rendered_financial_value:" + identifier + ":" + key,
                      field.get_attribute("data-raw") == expected_raw)
        checkpoint("displayed_financial_fields_match_independent_replay")

        # A controlled response fault in a fresh, isolated context exercises
        # the operation selector's failure path. The provider and originals
        # remain untouched; only this browser request receives altered bytes.
        fault_context = attach_context(browser.new_context(viewport={"width": 1280, "height": 900},
            accept_downloads=True, service_workers="block", timezone_id="Europe/Bucharest"))
        fault_page = fault_context.new_page()
        fault_page.goto(origin + "/?acceptance=" + args.expected_revision, wait_until="networkidle")
        expect(fault_page.locator("#release-sha")).to_have_text(args.expected_revision)
        view(fault_page, "operations")
        picker = fault_page.locator("#operation-select")
        archive_operation(fault_page, "clock-settled")
        verdict_badge = fault_page.locator('#operation-detail [data-dimension="policy-verdict"] .badge')
        expect(verdict_badge).to_have_text(re.compile(r"^PASS$", re.I), timeout=60000)
        fault_entry = next(item for item in entries if item["id"] == "adverse")
        fault_url = origin + "/" + fault_entry["path"]
        fault_package = copy.deepcopy(package_inputs["adverse"])
        fault_package["outcome"]["verdict"] = "PASS"
        fault_body = canonical(fault_package).encode()

        def altered_package_response(route):
            check("controlled_fault_targets_only_expected_get",
                  route.request.url == fault_url and route.request.method == "GET")
            summary["requests"].append({"method": "GET", "path": "/" + fault_entry["path"],
                                        "phase": "online", "hasQuery": False,
                                        "responseSource": "CONTROLLED_LOCAL_HASH_MISMATCH"})
            summary["controlledDeliveryFaults"].append({"id": "adverse", "kind": "HASH_MISMATCH",
                "scope": "ONE_BROWSER_RESPONSE_ONLY", "originalSha256": fault_entry["sha256"],
                "suppliedSha256": sha256(fault_body)})
            route.fulfill(status=200, content_type="application/json", body=fault_body)

        fault_context.route(fault_url, altered_package_response)
        archive_operation(fault_page, "adverse")
        expect(fault_page.locator("#replay-status")).to_have_attribute("data-state", "rejected", timeout=60000)
        expect(fault_page.locator("#replay-status")).to_contain_text("PUBLIC_PACKAGE_HASH_MISMATCH")
        expect(picker).to_have_value("pkg:adverse")
        expect(fault_page.locator("#operation-detail")).to_contain_text(re.compile("unavailable", re.I))
        check("failed_operation_selection_clears_previous_financial_result",
              fault_page.locator("#operation-detail [data-comparison], #operation-detail [data-dimension]").count() == 0)
        check("controlled_delivery_fault_was_exercised", len(summary["controlledDeliveryFaults"]) == 1)
        fault_capture = out / "operation-hash-rejection.png"
        fault_page.screenshot(path=str(fault_capture), full_page=True, animations="disabled")
        summary["screenshots"].append({"file": fault_capture.name, "sha256": sha256(fault_capture.read_bytes())})
        fault_context.unroute(fault_url, altered_package_response)
        archive_operation(fault_page, "clock-settled")
        expect(verdict_badge).to_have_text(re.compile(r"^PASS$", re.I), timeout=60000)
        archive_operation(fault_page, "adverse")
        expect(verdict_badge).to_have_text(re.compile(r"^VIOLATION$", re.I), timeout=60000)
        expect(fault_page.locator("#replay-status")).to_have_attribute("data-state", "reproduced")
        check("operation_selection_recovers_after_delivery_fault", True)
        fault_context.close()
        checkpoint("operation_selector_fails_closed_and_recovers")

        # The healthy pure replay worker remains available after bootstrap.
        # Browser reimport must work with all browser networking disabled;
        # separate Node replay has the stronger OS syscall-denial boundary.
        view(page, "evidence")
        phase = "offline"
        context.set_offline(True)
        page.locator("#replay-file").set_input_files(downloads / "clock-settled.json")
        page.locator("#replay-import").click()
        imported = browser_result("offline-import-clock-settled")
        check("offline_import_full_result_equal", imported == results["clock-settled"])
        tampered = copy.deepcopy(package_inputs["adverse"])
        tampered["outcome"]["verdict"] = "PASS"
        tampered_data = canonical(tampered).encode()
        tampered_path = downloads / "tampered-adverse.json"
        tampered_path.write_bytes(tampered_data)
        offline_replay("operation", tampered_path, "tampered-adverse", success=False)
        reject_import("tampered-adverse", tampered_data)
        reject_import("malformed-json", b'{"schemaVersion":')
        reject_import("duplicate-keys", b'{"schemaVersion":"a","schemaVersion":"b"}')
        reject_import("inert-html", b'{"schemaVersion":"unknown","label":"<img id=acceptance-injection-marker src=x onerror=alert(1)>"}')
        reject_import("oversized-package", b" " * (MAX_PACKAGE_BYTES + 1))
        page.locator("#replay-file").set_input_files(downloads / "clock-settled.json")
        page.locator("#replay-import").click()
        recovered = browser_result("offline-recovery-after-rejection")
        check("offline_worker_recovers_after_rejected_inputs", recovered == results["clock-settled"])
        summary["runtimeApplicability"]["importSizeLimit"] = "EXERCISED_8000001_BYTES_REJECTED"
        phase = "online"
        context.set_offline(False)
        checkpoint("offline_import_and_adversarial_rejection")

        # Two visitors share immutable evidence, not a mutable coordinator.
        # This verifies browser-selection/import isolation without claiming
        # nonexistent server tenancy or authentication has been qualified.
        other_context = attach_context(browser.new_context(viewport={"width": 1280, "height": 900},
            accept_downloads=True, service_workers="block", timezone_id="Europe/Bucharest"))
        other = other_context.new_page()
        other.goto(origin + "/?acceptance=" + args.expected_revision, wait_until="networkidle")
        expect(other.locator("#release-sha")).to_have_text(args.expected_revision)
        view(other, "overview")
        choose_stage(other, 16)
        expect(other.locator('[data-metric="balance"]')).to_have_attribute("data-raw", raw(600000), timeout=30000)
        other_before = metrics(other)
        view(page, "overview")
        choose_stage(page, 5)
        expect(page.locator('[data-metric="balance"]')).to_have_attribute("data-raw", raw(1000000))
        check("visitor_selection_does_not_change_other_context", metrics(other) == other_before)
        page.locator("#reset-view").click()
        view(page, "overview")
        check("reset_restores_initial_browser_selection", metrics(page) == initial_metrics)
        check("reset_does_not_change_other_context", metrics(other) == other_before)
        check("no_authentication_cookie_created", len(context.cookies()) == 0 and len(other_context.cookies()) == 0)
        summary["runtimeApplicability"]["browserContextIsolation"] = "TWO_FRESH_CONTEXTS_SELECTION_AND_RESET_INDEPENDENT"
        other_context.close()
        page.reload(wait_until="networkidle")
        expect(page.locator("#release-sha")).to_have_text(args.expected_revision)
        view(page, "overview")
        check("reload_retains_release_and_initial_history", metrics(page) == initial_metrics)
        checkpoint("isolated_visitor_contexts_and_repeat_use")

        # Responsive Operations screenshots must contain real prepared and
        # observed values, rather than only the empty pre-preparation state.
        choose_stage(page, 16)
        expect(page.locator('button[data-stage="16"]')).to_have_attribute("aria-current", "step", timeout=60000)
        for width, label in ((1440, "desktop"), (390, "mobile"), (320, "narrow")):
            page.set_viewport_size({"width": width, "height": 1000 if width == 1440 else 844})
            for name in VIEWS:
                view(page, name)
                screenshot(label + "-" + name)
            nav = page.locator('button[data-view="overview"]').first
            nav.focus()
            page.keyboard.press("Enter")
            check("keyboard_navigation:" + label, page.locator("#view-overview").is_visible())
        checkpoint("desktop_mobile_and_narrow_layouts")

        # Circuit is native to the public views, but has no live account or
        # provider controls here. Exercise actual import/download across those
        # views while offline, without substituting provider activity for the
        # retained treasury's independent financial evidence.
        page.set_viewport_size({"width": 1440, "height": 1000})
        treasury_before_circuit = metrics(page)
        view(page, "integrations")
        circuit_panel = page.locator("[data-circuit-panel]")
        expect(circuit_panel).to_contain_text("Independent provider evidence")
        check("circuit_public_connection_unavailable", page.locator('[data-circuit-action="connect"]').count() == 0)
        check("circuit_public_empty_state_has_no_live_invitation",
              "Connect and refresh" not in circuit_panel.inner_text()
              and "can be started here" not in circuit_panel.inner_text())
        circuit_input = ROOT / "docs/circuit/evidence/2026-12-05/browser/circuit-browser-package.json"
        expected_circuit = json.loads(circuit_input.read_bytes())
        requests_before_circuit = len(summary["requests"]) + len(summary["blockedRequests"])
        phase = "offline"
        context.set_offline(True)
        page.locator("#circuit-package-file").set_input_files(circuit_input)
        page.locator("[data-circuit-import] button").click()
        expect(page.locator("[data-circuit-message]")).to_contain_text("Recomputed the retained provider package")
        check("circuit_import_keeps_synthetic_provenance", "SYNTHETIC FIXTURE" in circuit_panel.inner_text())
        check("circuit_import_has_no_live_controls",
              page.locator("[data-circuit-start], [data-circuit-stop], [data-circuit-session]").count() == 0)
        circuit_report = json.loads(page.locator("[data-circuit-report]").text_content())
        check("circuit_import_keeps_unknown_policy", circuit_report["financial"]["policyVerdict"] == "UNKNOWN"
              and circuit_report["financial"]["support"] == "UNSUPPORTED"
              and circuit_report["createsReservation"] is False and circuit_report["executionAuthorized"] is False)
        circuit_path = downloads / "circuit-retained.json"
        circuit_bytes = save_download('[data-circuit-action="download-import"]', circuit_path)
        check("circuit_download_preserves_complete_package", json.loads(circuit_bytes) == expected_circuit)
        circuit_replay = subprocess.run([sys.executable, "-c", OFFLINE_LAUNCHER, shutil.which("node"),
            "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "--permission",
            "--allow-fs-read=" + str(ROOT), "--allow-fs-read=" + str(downloads),
            "bin/circuit-replay.mjs", str(circuit_path)], cwd=ROOT, stdin=subprocess.DEVNULL,
            capture_output=True, timeout=60, close_fds=True,
            env={"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LANG": "C.UTF-8"})
        (node_reports / "circuit-retained.stdout.json").write_bytes(circuit_replay.stdout)
        (node_reports / "circuit-retained.stderr.txt").write_bytes(circuit_replay.stderr)
        check("circuit_public_download_replays_with_kernel_network_denial",
              circuit_replay.returncode == 0 and b"SECCOMP_NETWORK_BLOCKED\n" in circuit_replay.stderr)
        check("circuit_public_complete_independent_result_equal", json.loads(circuit_replay.stdout) == expected_circuit)
        view(page, "agents")
        check("circuit_agents_view_preserves_reference_agents",
              all(name in page.locator("#view-agents").inner_text() for name in ("Clock", "Echo", "Tide")))
        check("circuit_agent_provenance_in_integrated_view",
              "SYNTHETIC FIXTURE" in page.locator("[data-circuit-agents]").inner_text())
        view(page, "operations")
        check("circuit_operations_keep_distinct_evidence_scope",
              "SEPARATE PROVIDER EVIDENCE" in page.locator("[data-circuit-operations]").inner_text())
        view(page, "overview")
        check("circuit_import_cannot_change_treasury_capital", metrics(page) == treasury_before_circuit)
        check("circuit_activity_keeps_source_label",
              "SYNTHETIC FIXTURE" in page.locator("[data-circuit-activity]").inner_text())
        view(page, "integrations")
        for width, label in ((1440, "desktop"), (390, "mobile"), (320, "narrow")):
            page.set_viewport_size({"width": width, "height": 1000 if width == 1440 else 844})
            screenshot(label + "-circuit-retained")
        tampered_circuit = copy.deepcopy(expected_circuit)
        tampered_circuit["report"]["financial"]["policyVerdict"] = "PASS"
        tampered_circuit_path = downloads / "tampered-circuit-retained.json"
        tampered_circuit_path.write_text(canonical(tampered_circuit))
        page.locator("#circuit-package-file").set_input_files(tampered_circuit_path)
        page.locator("[data-circuit-import] button").click()
        expect(page.locator("[data-circuit-message]")).to_contain_text("package was rejected")
        check("circuit_public_tamper_clears_previous_result", page.locator(".circuit-session").count() == 0
              and page.locator('[data-circuit-action="download-import"]').count() == 0)
        check("circuit_public_import_and_navigation_make_no_requests",
              requests_before_circuit == len(summary["requests"]) + len(summary["blockedRequests"]))
        summary["circuitPublicEvidence"] = {"provenance": "SYNTHETIC_FIXTURE", "liveProviderRequests": 0,
            "inputSha256": sha256(circuit_input.read_bytes()), "downloadSha256": sha256(circuit_bytes),
            "independentResultSha256": sha256(circuit_replay.stdout), "kernelNetworkDenied": True,
            "completeResultEqual": True, "treasuryUnchanged": True, "tamperedPackageRejected": True}
        phase = "online"
        context.set_offline(False)
        checkpoint("integrated_circuit_public_evidence")

        # Existing independently useful entry points remain operational.
        page.set_viewport_size({"width": 1440, "height": 1000})
        page.goto(origin + "/inspector.html", wait_until="networkidle")
        page.locator("#use-example").click()
        expect(page.locator("#execution")).to_have_text("SUCCEEDED")
        page.locator("#max-input").fill("1")
        page.locator("#min-received").fill("0.999")
        expect(page.locator("#verdict")).to_have_text("PASS")
        check("historical_inspector_remains_functional", page.locator("#error").is_hidden())
        page.goto(origin + "/outcomes.html", wait_until="networkidle")
        expect(page.locator("body")).to_have_attribute("data-ready", "true")
        page.locator("#sample-protection-gap").click()
        expect(page.locator("#outcome-verdict")).to_have_text("VIOLATION")
        expect(page.locator("#execution-binding")).to_have_text("MATCH")
        check("outcome_contract_workspace_remains_functional", page.locator("#operation-error").is_hidden())
        page.goto(origin + "/report-viewer.html", wait_until="networkidle")
        page.locator("#report-file").set_input_files(ROOT / "web/samples/pass.json")
        expect(page.locator("#report")).to_be_visible()
        expect(page.locator("#verdict")).to_have_text("PASS")
        check("saved_report_viewer_remains_functional", page.locator("#report").is_visible())
        checkpoint("preserved_aftercheck_entry_points")

        # Harmless read-only probes for files/endpoints that must not be part
        # of the published static distribution. Never send a mutation request.
        for path in ("/.env", "/session.json", "/capital.sqlite", "/api/state", "/api/session",
                     "/scripts/control-tower/executor.mjs", "/package.json"):
            probe = context.request.get(origin + path, timeout=30000)
            summary["boundaryProbes"].append({"path": path, "method": "GET", "status": probe.status})
            check("private_or_runtime_path_not_published:" + path, probe.status in (403, 404, 405))
        check("no_unexpected_browser_request", not summary["blockedRequests"])
        check("all_application_requests_read_only", all(r["method"] in ("GET", "HEAD") for r in summary["requests"]))
        check("no_browser_page_errors", not summary["pageErrors"])
        check("no_missing_public_assets", not summary["resourceFailures"])
        # Preserve the inherited assertion/download counts above. F6 native
        # workspace acceptance runs independently and keeps its own complete
        # summary, screenshots and three shortcut reproductions (a subset of
        # the fourteen original packages already verified by this suite).
        summary["inheritedResult"] = "PASS"
        summary["inheritedFinishedAt"] = datetime.now(timezone.utc).isoformat()
        stage = "f6_treasury_workspace_acceptance"
        browser.close()
        browser = None
        playwright.stop()
        playwright = None
        if server is not None:
            server.shutdown()
            server.server_close()
            server = None
        workspace_out = out / "workspace"
        workspace_command = [sys.executable, str(ROOT / "scripts/test-treasury-workspace.py"),
            "--expected-revision", args.expected_revision, "--out", str(workspace_out)]
        if args.chromium:
            workspace_command += ["--chromium", args.chromium]
        if args.url:
            workspace_command += ["--url", args.url]
        elif dirty:
            # Existing local development acceptance permits a dirty checkout;
            # pass that scope explicitly. Actual HTTPS acceptance never does.
            workspace_command += ["--allow-dirty"]
        with (out / "workspace.stdout.log").open("wb") as stdout, (out / "workspace.stderr.log").open("wb") as stderr:
            completed = subprocess.run(workspace_command, cwd=ROOT, stdout=stdout, stderr=stderr, timeout=600)
        workspace_summary_path = workspace_out / "summary.json"
        workspace_bytes = workspace_summary_path.read_bytes()
        workspace_summary = json.loads(workspace_bytes)
        summary["workspaceAcceptance"] = {"result": workspace_summary.get("result"),
            "returnCode": completed.returncode, "summary": "workspace/summary.json",
            "summarySha256": hashlib.sha256(workspace_bytes).hexdigest(),
            "sourceRevision": workspace_summary.get("sourceRevision"),
            "checks": len(workspace_summary.get("checks", [])),
            "shortcutDownloads": len(workspace_summary.get("downloads", [])),
            "shortcutReplays": len(workspace_summary.get("replays", [])),
            "countingScope": "Separate F6 assertions; shortcut originals are a subset of the inherited fourteen."}
        if completed.returncode != 0 or workspace_summary.get("result") != "PASS":
            raise RuntimeError("WORKSPACE_ACCEPTANCE_FAILED")
        summary["result"] = "PASS"
        return 0
    except Exception as error:
        code = str(error) if re.fullmatch(r"[A-Z][A-Z0-9_]{2,100}", str(error)) else None
        frames = [frame for frame in traceback.extract_tb(error.__traceback__) if frame.filename == __file__]
        summary["failure"] = {"stage": stage, "type": type(error).__name__, "code": code,
                              "scriptLine": frames[-1].lineno if frames else None}
        if page is not None:
            try:
                if page.locator("#public-mode").count() and page.locator("#public-mode").is_visible():
                    page.screenshot(path=str(out / "failure.png"), full_page=True, animations="disabled")
            except Exception:
                pass
        return 1
    finally:
        if browser is not None:
            browser.close()
        if playwright is not None:
            playwright.stop()
        if server is not None:
            server.shutdown()
            server.server_close()
        summary["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"result": summary["result"], "checks": len(summary["checks"]),
                          "downloads": len(summary["downloads"]), "replays": len(summary["replays"]),
                          "failure": summary.get("failure")}), flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
