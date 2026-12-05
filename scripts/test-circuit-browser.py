#!/usr/bin/env python3
"""Exercise the real Circuit HTTP service and UI with an explicit synthetic upstream.

No Circuit account, network, passkey, real Paper session or live trade is used.
The provider transport, OAuth verifier, cookies, budget ledger, normalizer,
application UI, browser download and independent replay are production code.
Private startup credentials and authorization URLs are kept only in memory.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import traceback
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
NODE = ["node", "--disable-warning=ExperimentalWarning", "--experimental-strip-types"]


class Fixture:
    def __init__(self, source_sha, public_directory):
        env = dict(os.environ)
        if source_sha:
            env["CIRCUIT_TEST_SOURCE_SHA"] = source_sha
        if public_directory:
            env["CIRCUIT_TEST_PUBLIC_DIRECTORY"] = str(public_directory)
        self.messages = queue.Queue()
        self.sequence = 0
        self.proc = subprocess.Popen(NODE + ["scripts/circuit-browser-fixture.mjs"], cwd=ROOT, env=env,
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                     text=True, bufsize=1)
        def drain():
            for line in self.proc.stdout:
                try:
                    self.messages.put(json.loads(line))
                except json.JSONDecodeError:
                    pass
        threading.Thread(target=drain, daemon=True).start()
        # Never persist arbitrary stderr or startup output.
        threading.Thread(target=lambda: [None for _ in self.proc.stderr], daemon=True).start()
        self.ready = self.messages.get(timeout=20)
        if self.ready.get("type") != "ready":
            raise RuntimeError("CIRCUIT_FIXTURE_NOT_READY")

    def command(self, kind, value=None):
        self.sequence += 1
        self.proc.stdin.write(json.dumps({"id": self.sequence, "kind": kind, "value": value}) + "\n")
        self.proc.stdin.flush()
        result = self.messages.get(timeout=15)
        if result.get("id") != self.sequence:
            raise RuntimeError("CIRCUIT_FIXTURE_IPC_ORDER")
        return result

    def close(self):
        if self.proc.poll() is None:
            self.proc.stdin.write('{"kind":"stop"}\n')
            self.proc.stdin.flush()
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("output/circuit-browser"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    parser.add_argument("--public-directory", type=Path)
    args = parser.parse_args()
    out = args.out.resolve()
    if ROOT in out.parents and ROOT / "output" not in out.parents:
        parser.error("Evidence belongs in ignored output/ or separate scratch")
    out.mkdir(parents=True, exist_ok=True)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    result = {"schemaVersion": "aftercheck.circuit-browser-acceptance.v1", "result": "FAIL",
              "sourceRevision": revision, "workingTreeDirty": dirty, "environment": "CONTROLLED_SYNTHETIC_UPSTREAM",
              "providerAuthenticatedRequests": 0, "genuinePaperSessions": 0,
              "startedAt": datetime.now(timezone.utc).isoformat(), "checks": [], "pageErrors": [],
              "requests": [], "blockedOrigins": [], "screenshots": [], "replays": []}
    fixture = browser = None
    stage = "initialize"

    def check(name, condition, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        result["checks"].append({"name": name, **facts})

    def screenshot(page, name):
        path = out / (name + ".png")
        page.evaluate("() => scrollTo(0, 0)")
        page.screenshot(path=str(path), full_page=True)
        result["screenshots"].append({"path": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})

    def replay(path, expect_success=True):
        spec = importlib.util.spec_from_file_location("public_acceptance", ROOT / "scripts/test-public-control-tower.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        command = [sys.executable, "-c", module.OFFLINE_LAUNCHER, shutil.which("node"),
                   "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "--permission",
                   "--allow-fs-read=" + str(ROOT), "--allow-fs-read=" + str(out), "bin/circuit-replay.mjs", str(path)]
        completed = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True,
                                   timeout=60, close_fds=True, env={"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LANG": "C.UTF-8"})
        check("kernel_network_denied:" + path.name, b"SECCOMP_NETWORK_BLOCKED\n" in completed.stderr and completed.returncode != 125)
        check("independent_replay:" + path.name, (completed.returncode == 0) == expect_success)
        (out / (path.stem + ".replay.json")).write_bytes(completed.stdout)
        (out / (path.stem + ".replay.stderr.txt")).write_bytes(completed.stderr)
        result["replays"].append({"input": path.name, "exitCode": completed.returncode,
                                  "inputSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                                  "kernelNetworkDenied": True, "readOnlyProcess": True})
        return json.loads(completed.stdout) if expect_success else None

    try:
        fixture = Fixture(None if dirty else revision, args.public_directory)
        origin = fixture.ready["url"]
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, **({"executable_path": args.chromium} if args.chromium else {}))
            context = browser.new_context(viewport={"width": 1440, "height": 1100}, accept_downloads=True)
            page = context.new_page()
            authorization = {}
            page.on("pageerror", lambda _error: result["pageErrors"].append("BROWSER_SCRIPT_ERROR"))

            def route(request_route):
                request = request_route.request
                parsed = urlsplit(request.url)
                if parsed.scheme + "://" + parsed.netloc == origin:
                    result["requests"].append({"path": parsed.path, "method": request.method})
                    request_route.continue_()
                elif parsed.netloc == "api.circuit.org" and parsed.path == "/oauth/authorize":
                    authorization.update({k: v[0] for k, v in parse_qs(parsed.query, keep_blank_values=True).items()})
                    request_route.fulfill(status=200, content_type="text/html", body="<title>Controlled provider authorization</title><p>Synthetic test only.</p>")
                else:
                    result["blockedOrigins"].append(parsed.scheme + "://" + parsed.netloc)
                    request_route.abort()
            context.route("**/*", route)
            stage = "private_access"
            integration_url = origin + ("/circuit/#integrations" if args.public_directory else "/circuit")
            page.goto(integration_url)
            if args.public_directory:
                expect(page.locator("#verification-label")).to_have_text("Recomputed in this browser", timeout=50000)
            expect(page.locator("#circuit-access-code")).to_be_visible()
            check("no_provider_requests_before_login", fixture.command("stats")["calls"] == 0)
            page.locator("#circuit-access-code").fill(fixture.ready["accessCode"])
            page.get_by_role("button", name="Open integration", exact=True).click()
            expect(page.get_by_role("button", name="Connect Circuit")).to_be_visible()
            screenshot(page, "desktop-disconnected")
            stage = "oauth_roundtrip"
            page.get_by_role("button", name="Connect Circuit").click()
            page.wait_for_url("https://api.circuit.org/oauth/authorize?**")
            check("authorization_code_pkce_s256", authorization.get("client_id") == "control-tower" and
                  authorization.get("response_type") == "code" and authorization.get("code_challenge_method") == "S256" and
                  authorization.get("scope") == "" and authorization.get("redirect_uri") == origin + "/circuit/linked" and
                  len(authorization.get("state", "")) >= 32)
            fixture.command("challenge", authorization["code_challenge"])
            callback = origin + "/circuit/linked?" + urlencode({"code": "synthetic-code", "state": authorization["state"], "iss": "https://api.circuit.org"})
            page.goto(callback)
            page.wait_for_url(integration_url)
            expect(page.get_by_role("heading", name="Circuit connected", exact=True)).to_be_visible(timeout=15000)
            check("callback_clean_visible_url", page.url == integration_url)
            check("one_token_exchange_and_one_initial_read", fixture.command("stats")["calls"] == 2)
            cookies = context.cookies()
            check("session_http_only_strict_path", len([c for c in cookies if c["name"] == "tower-session" and c["httpOnly"] and c["sameSite"] == "Strict" and c["path"] == "/api"]) == 1)
            check("callback_cookie_consumed", not any(c["name"] == "circuit-link" for c in cookies))
            check("no_browser_credential_storage", page.evaluate("() => localStorage.length === 0 && sessionStorage.length === 0 && document.cookie === ''"))
            expect(page.locator(".circuit-catalog .circuit-agent")).to_have_count(2)
            expect(page.locator("[data-circuit-start]")).to_have_count(1)
            expect(page.locator(".circuit-session")).to_have_count(0)
            check("catalog_is_not_running_sessions", True)
            check("untrusted_provider_html_is_text", page.locator(".circuit-agent img").count() == 0 and "<img src=x" in page.locator(".circuit-agent").first.inner_text())
            check("no_automatic_paper_start", fixture.command("stats")["starts"] == 0)
            stage = "confirmed_start"
            page.locator("[data-circuit-start]").click()
            expect(page.locator("[data-circuit-action=confirm]")).to_be_disabled()
            check("opening_confirmation_does_not_start", fixture.command("stats")["starts"] == 0)
            page.locator("[data-confirm-check]").check()
            page.locator("[data-circuit-action=confirm]").click()
            expect(page.locator(".circuit-session")).to_have_count(1)
            expect(page.locator(".circuit-session")).to_contain_text("Start response")
            check("one_explicit_paper_start", fixture.command("stats")["starts"] == 1)
            page.locator("[data-circuit-session]").click()
            expect(page.locator(".circuit-activity")).to_contain_text("Synthetic Paper fill")
            expect(page.locator(".circuit-activity")).to_contain_text("9007199254740993.000000000000000001")
            check("four_values_unavailable", page.locator(".circuit-four-values strong").all_text_contents() == ["—"] * 4)
            check("success_remains_unknown_policy", "Aftercheck policy verdict: UNKNOWN" in page.locator("[data-circuit-panel]").inner_text())
            screenshot(page, "desktop-activity")
            page.set_viewport_size({"width": 390, "height": 844})
            check("mobile_no_horizontal_overflow", page.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1"))
            screenshot(page, "mobile-activity")
            page.set_viewport_size({"width": 1440, "height": 1100})
            stage = "confirmed_stop"
            page.locator("[data-circuit-stop]").click()
            page.locator("[data-confirm-check]").check()
            page.locator("[data-circuit-action=confirm]").click()
            expect(page.locator(".circuit-session")).to_contain_text("Stop response")
            expect(page.locator(".circuit-session")).to_contain_text("PROVIDER · Stopped")
            check("explicit_terminal_response", fixture.command("stats")["stopped"] is True)
            stage = "actual_download"
            with page.expect_download() as downloaded:
                page.get_by_role("button", name="Download observation package").click()
            package_path = out / "circuit-browser-package.json"
            downloaded.value.save_as(package_path)
            package = json.loads(package_path.read_bytes())
            check("download_provenance", package["snapshot"]["context"]["provenance"] == "SYNTHETIC_FIXTURE")
            check("separate_start_and_stop_receipts", len(package["actions"]) == 2 and package["actions"][1]["session"]["status"] == "stopped")
            check("no_reusable_material_in_export", b"synthetic-permit-" not in package_path.read_bytes() and b"code_verifier" not in package_path.read_bytes())
            check("download_matches_independent_replay", replay(package_path) == package)
            tampered = json.loads(package_path.read_bytes())
            tampered["report"]["financial"]["policyVerdict"] = "PASS"
            tampered_path = out / "tampered-circuit-package.json"
            tampered_path.write_text(json.dumps(tampered))
            replay(tampered_path, False)
            stage = "failure_recovery"
            fixture.command("mode", "slow")
            page.get_by_role("button", name="Refresh observations", exact=True).click()
            expect(page.get_by_role("button", name="Refresh observations", exact=True)).to_be_disabled()
            expect(page.get_by_role("button", name="Refresh observations", exact=True)).to_be_enabled(timeout=10000)
            check("slow_response_blocks_duplicate_controls", True)
            fixture.command("mode", "malformed")
            page.get_by_role("button", name="Refresh observations", exact=True).click()
            expect(page.locator("[data-circuit-message]")).to_contain_text("could not be completed")
            check("malformed_response_is_stale", "stale" in page.locator("[data-circuit-panel]").inner_text())
            fixture.command("mode", "revoked")
            page.get_by_role("button", name="Refresh observations", exact=True).click()
            expect(page.get_by_role("heading", name="Reconnect Circuit", exact=True)).to_be_visible()
            check("revocation_removes_start_controls", page.locator("[data-circuit-start]").count() == 0)
            screenshot(page, "expired-connection")
            stage = "offline_browser_replay"
            before = len(result["requests"])
            context.set_offline(True)
            page.locator("#circuit-package-file").set_input_files(str(package_path))
            page.get_by_role("button", name="Import & replay", exact=True).click()
            expect(page.locator("[data-circuit-message]")).to_contain_text("Recomputed the retained provider package")
            expect(page.locator(".circuit-session")).to_contain_text("Stop response")
            check("offline_replay_does_not_request_network", len(result["requests"]) == before)
            check("offline_replay_preserves_synthetic_scope", "SYNTHETIC FIXTURE" in page.locator("[data-circuit-panel]").inner_text())
            page.locator("#circuit-package-file").set_input_files(str(tampered_path))
            page.get_by_role("button", name="Import & replay", exact=True).click()
            expect(page.locator("[data-circuit-message]")).to_contain_text("package was rejected")
            check("tampered_package_not_displayed", page.locator(".circuit-session").count() == 0)
            context.set_offline(False)
            stage = "isolated_session"
            isolated = browser.new_context()
            isolated_page = isolated.new_page()
            isolated_page.goto(integration_url)
            expect(isolated_page.locator("#circuit-access-code")).to_be_visible()
            check("second_browser_has_no_provider_state", isolated_page.locator(".circuit-session").count() == 0)
            isolated.close()
            check("no_script_errors", not result["pageErrors"])
            check("no_unexpected_external_requests", not result["blockedOrigins"])
            result["controlledBudget"] = fixture.command("stats")["budget"]
            result["result"] = "PASS"
            browser.close()
            browser = None
    except Exception as error:
        # Playwright exceptions can contain query-bearing URLs. Retain the
        # predetermined stage and assertion identity, never an arbitrary trace.
        result["failedStage"] = stage
        result["errorType"] = type(error).__name__
        result["failureFrames"] = [{"file": Path(frame.filename).name, "line": frame.lineno}
                                    for frame in traceback.extract_tb(error.__traceback__)[-4:]]
        print("CIRCUIT_BROWSER_FAILED:" + stage, file=sys.stderr)
    finally:
        if browser:
            browser.close()
        if fixture:
            fixture.close()
        result["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "acceptance.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({"result": result["result"], "checks": len(result["checks"]), "sourceRevision": revision,
                      "workingTreeDirty": dirty, "environment": result["environment"]}))
    return 0 if result["result"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
