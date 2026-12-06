#!/usr/bin/env python3
"""Accept native hosted Circuit views with the real service and synthetic upstream.

No provider network, genuine account, wallet or Paper session is used. The
browser logs in, follows controlled OAuth, observes cached provider data across
the native views without exporting/importing, and survives real server-session
expiry in a fixture process. Secrets and authorization URLs are never retained.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public-directory", required=True, type=Path)
    parser.add_argument("--out", type=Path, default=Path("output/circuit-hosted-browser"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    if ROOT in out.parents and ROOT / "output" not in out.parents:
        parser.error("Evidence belongs in ignored output/ or separate scratch")
    out.mkdir(parents=True, exist_ok=True)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    release_path = args.public_directory.resolve() / "release.json"
    release = json.loads(release_path.read_bytes())
    if dirty or release.get("uncommittedCandidate") or release.get("sourceSha") != revision:
        parser.error("The browser qualification requires a clean source and its matching public release")
    module_spec = importlib.util.spec_from_file_location("controlled_circuit_browser", ROOT / "scripts/test-circuit-browser.py")
    module = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(module)
    result = {"schemaVersion": "aftercheck.circuit-hosted-browser-acceptance.v1", "result": "FAIL",
              "sourceRevision": revision, "workingTreeDirty": dirty,
              "environment": "CONTROLLED_SYNTHETIC_UPSTREAM", "providerAuthenticatedRequests": 0,
              "genuinePaperSessions": 0, "publicReleaseSha256": hashlib.sha256(release_path.read_bytes()).hexdigest(),
              "startedAt": datetime.now(timezone.utc).isoformat(), "checks": [], "requests": [],
              "pageErrors": [], "blockedOrigins": [], "screenshots": []}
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
        page.screenshot(path=str(path), full_page=True)
        result["screenshots"].append({"path": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})

    try:
        fixture = module.Fixture(revision, args.public_directory.resolve())
        origin = fixture.ready["url"]
        integration_url = origin + "/circuit/#integrations"
        def clean_integration_url(value):
            parsed = urlsplit(str(value))
            view, separator, context = parsed.fragment.partition("?")
            if (parsed.scheme + "://" + parsed.netloc != origin or parsed.path != "/circuit/"
                    or parsed.query or view != "integrations"):
                return False
            if not separator:
                return True
            try:
                parameters = parse_qs(context, keep_blank_values=True, strict_parsing=True)
            except ValueError:
                return False
            # The retained shell may finish restoring its default context
            # before the connected provider panel finishes rendering.
            return parameters == {"at": ["5"], "op": ["op:clock"]}
        authorization = {}
        root_assets = {"/" + entry["path"] for entry in release["files"]} | {"/release.json"}
        root_mismatch = {"enabled": True, "paths": []}
        incompatible_asset = 'throw new Error("CONTROLLED_ROOT_RELEASE_MISMATCH");\n'
        session_gate = {"armed": False, "pending": None}
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, **({"executable_path": args.chromium} if args.chromium else {}))
            context = browser.new_context(viewport={"width": 1440, "height": 1100})
            page = context.new_page()
            page.on("pageerror", lambda _error: result["pageErrors"].append("BROWSER_SCRIPT_ERROR"))

            def route(request_route):
                parsed = urlsplit(request_route.request.url)
                if parsed.scheme + "://" + parsed.netloc == origin:
                    result["requests"].append({"path": parsed.path, "method": request_route.request.method})
                    if session_gate["armed"] and parsed.path == "/api/session":
                        session_gate["armed"] = False
                        session_gate["pending"] = request_route
                    elif root_mismatch["enabled"] and parsed.path in root_assets:
                        root_mismatch["paths"].append(parsed.path)
                        request_route.fulfill(status=200, content_type="text/javascript", body=incompatible_asset)
                    else:
                        request_route.continue_()
                elif parsed.netloc == "api.circuit.org" and parsed.path == "/oauth/authorize":
                    authorization.clear()
                    authorization.update({k: v[0] for k, v in parse_qs(parsed.query, keep_blank_values=True).items()})
                    request_route.fulfill(status=200, content_type="text/html", body="<title>Controlled provider authorization</title>")
                else:
                    result["blockedOrigins"].append(parsed.scheme + "://" + parsed.netloc)
                    request_route.abort()
            context.route("**/*", route)

            def navigate(view):
                page.locator('.main-nav [data-view="' + view + '"]').click()
                expect(page.locator("#view-" + view)).to_be_visible()

            def login():
                page.locator("#circuit-access-code").fill(fixture.ready["accessCode"])
                page.get_by_role("button", name="Open integration", exact=True).click()
                expect(page.get_by_role("button", name="Connect Circuit", exact=True)).to_be_visible()

            def link():
                page.get_by_role("button", name="Connect Circuit", exact=True).click()
                page.wait_for_url("https://api.circuit.org/oauth/authorize?**")
                check("controlled_pkce_empty_scope", authorization.get("code_challenge_method") == "S256" and
                      authorization.get("scope") == "" and authorization.get("redirect_uri") == origin + "/circuit/linked")
                fixture.command("challenge", authorization["code_challenge"])
                callback = origin + "/circuit/linked?" + urlencode({"code": "synthetic-code", "state": authorization["state"], "iss": "https://api.circuit.org"})
                page.goto(callback)
                page.wait_for_url(clean_integration_url)
                expect(page.get_by_role("heading", name="Circuit connected", exact=True)).to_be_visible(timeout=50000)

            stage = "native_shell"
            page.goto(origin + "/circuit#integrations")
            page.wait_for_url(clean_integration_url)
            expect(page.locator("#verification-label")).to_have_text("Recomputed in this browser", timeout=50000)
            expect(page.locator("#circuit-access-code")).to_be_visible()
            binding = page.request.get(origin + "/circuit/circuit-shell.json").json()
            shell = page.request.get(origin + "/circuit/").body()
            check("separately_bound_hosted_shell", hashlib.sha256(shell).hexdigest() == binding["sha256"] and
                  binding["sourceReleaseSha256"] == result["publicReleaseSha256"] and
                  binding["route"] == "/circuit/" and binding["callbackReturnPath"] == "/circuit/#integrations")
            result["hostedShell"] = binding
            probe = page.evaluate("async () => (await fetch('/public-demo.js', {credentials:'omit',cache:'no-store'})).text()")
            check("incompatible_root_asset_control_is_active", probe == incompatible_asset)
            check("no_provider_requests_before_login", fixture.command("stats")["calls"] == 0)
            login()
            link()
            check("clean_callback_and_two_controlled_upstream_requests",
                  clean_integration_url(page.url) and fixture.command("stats")["calls"] == 2)

            stage = "bounded_controlled_paper"
            page.locator("[data-circuit-start]").click()
            page.locator("[data-confirm-check]").check()
            page.locator("[data-circuit-action=confirm]").click()
            expect(page.locator(".circuit-session")).to_have_count(1)
            page.locator("[data-circuit-session]").click()
            expect(page.locator(".circuit-activity")).to_contain_text("Synthetic Paper fill")
            check("four_values_remain_unavailable", page.locator(".circuit-four-values strong").all_text_contents() == ["—"] * 4)
            check("unknown_financial_projection", "Aftercheck policy verdict: UNKNOWN" in page.locator("[data-circuit-panel]").inner_text())
            count = fixture.command("stats")["calls"]

            stage = "native_connected_views"
            navigate("agents")
            expect(page.locator("[data-circuit-agents]")).to_contain_text("Controlled paper observer")
            expect(page.locator("[data-circuit-agents]")).to_contain_text("SYNTHETIC FIXTURE")
            expect(page.locator("#agents-detail")).to_contain_text("Clock")
            check("native_agents_without_file_import", not page.locator("#circuit-package-file").input_value())
            screenshot(page, "connected-native-agents")
            navigate("operations")
            expect(page.locator("[data-circuit-operations]")).to_contain_text("External activity has its own evidence scope")
            expect(page.locator("[data-circuit-operations]")).to_contain_text("SYNTHETIC FIXTURE")
            check("native_operation_keeps_financial_boundary", "Provider success does not replace an F1 assessment" in page.locator("[data-circuit-operations]").inner_text())
            navigate("overview")
            expect(page.locator("[data-circuit-activity]")).to_be_visible()
            expect(page.locator("[data-circuit-activity]")).to_contain_text("Transaction")
            expect(page.locator("[data-circuit-activity]")).to_contain_text("Paper context")
            check("recorded_treasury_preserved", page.locator('[data-metric="balance"]').get_attribute("data-raw") == str(1_000_000 * 10**18))
            check("native_navigation_acquires_no_provider_data", fixture.command("stats")["calls"] == count)
            check("no_download_import_bridge", not any(r["path"] == "/api/circuit/export" for r in result["requests"]))
            screenshot(page, "connected-native-activity")
            page.set_viewport_size({"width": 390, "height": 844})
            navigate("agents")
            expect(page.locator("[data-circuit-agents]")).to_contain_text("Controlled paper observer")
            check("mobile_no_horizontal_overflow", page.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1"))
            screenshot(page, "mobile-native-agents")
            page.set_viewport_size({"width": 1440, "height": 1100})

            stage = "safe_controlled_stop"
            navigate("integrations")
            page.locator("[data-circuit-stop]").click()
            page.locator("[data-confirm-check]").check()
            page.locator("[data-circuit-action=confirm]").click()
            expect(page.locator(".circuit-session")).to_contain_text("Stop response")
            check("controlled_terminal_stop", fixture.command("stats")["stopped"] is True)
            count = fixture.command("stats")["calls"]

            stage = "server_session_expiry"
            fixture.command("expire-operator")
            navigate("agents")
            expect(page.locator("[data-circuit-agents]")).not_to_contain_text("Controlled paper observer")
            expect(page.locator("[data-circuit-operations]")).to_be_empty()
            expect(page.locator("[data-circuit-activity]")).to_be_empty()
            expect(page.locator("[data-circuit-activity]")).to_be_hidden()
            check("expiry_clears_all_private_native_slots", True)
            stage = "operator_session_recovery_controls"
            session_gate["armed"] = True
            navigate("integrations")
            try:
                expect(page.locator("[data-circuit-panel]")).to_have_attribute("aria-busy", "true")
                expect(page.locator("#circuit-access-code")).to_be_disabled()
                expect(page.get_by_role("button", name="Open integration", exact=True)).to_be_disabled()
                check("recovery_login_waits_for_pending_session_read", session_gate["pending"] is not None and
                      sum(r["path"] == "/api/login" and r["method"] == "POST" for r in result["requests"]) == 1)
            finally:
                if session_gate["pending"] is not None:
                    session_gate["pending"].continue_()
                    session_gate["pending"] = None
            expect(page.locator("#circuit-access-code")).to_be_enabled()
            expect(page.get_by_role("button", name="Open integration", exact=True)).to_be_enabled()
            check("recovery_login_becomes_usable_after_session_read", True)
            expect(page.locator("#circuit-access-code")).to_be_visible()
            expect(page.locator(".circuit-session")).to_have_count(0)
            check("expired_private_activity_not_retained_as_current", "Synthetic Paper fill" not in page.locator("[data-circuit-panel]").inner_text())
            stage = "operator_session_recovery_login"
            login()
            check("recovery_login_submitted_exactly_once", sum(r["path"] == "/api/login" and r["method"] == "POST" for r in result["requests"]) == 2)
            new_state = page.request.get(origin + "/api/circuit/status").json()
            check("fresh_session_revision_zero_accepted", new_state["revision"] == 0 and new_state["status"] == "DISCONNECTED" and new_state["snapshot"] is None)
            check("session_recovery_acquires_no_provider_data", fixture.command("stats")["calls"] == count)
            check("no_browser_credential_storage", page.evaluate("() => localStorage.length === 0 && sessionStorage.length === 0 && document.cookie === ''"))
            screenshot(page, "native-session-recovered")

            check("hosted_graph_ignores_different_root_assets", root_mismatch["paths"] == ["/public-demo.js"])
            result["rootAssetIsolation"] = {"environment": "CONTROLLED_DIFFERENT_ROOT_ASSETS",
                "probePath": "/public-demo.js", "probeSha256": hashlib.sha256(probe.encode()).hexdigest(),
                "unexpectedRootAssetRequests": 0}

            stage = "public_root_unchanged"
            root_mismatch["enabled"] = False
            public = context.new_page()
            public.goto(origin + "/#agents")
            expect(public.locator("#verification-label")).to_have_text("Recomputed in this browser", timeout=50000)
            check("public_root_remains_replay_only", public.locator("[data-circuit-panel]").get_attribute("data-circuit-mode") == "replay")
            expect(public.locator("[data-circuit-agents]")).not_to_contain_text("Controlled paper observer")
            check("public_index_digest_unchanged", hashlib.sha256(public.request.get(origin + "/").body()).hexdigest() == binding["sourceIndex"]["sha256"])
            check("no_mutable_financial_endpoint", all(r["path"] not in ("/api/command", "/api/state", "/api/execute") for r in result["requests"]))
            check("no_unexpected_browser_origins", not result["blockedOrigins"])
            check("no_browser_script_errors", not result["pageErrors"])
            result["controlledBudget"] = fixture.command("stats")["budget"]
            result["result"] = "PASS"
            browser.close()
            browser = None
    except Exception as error:
        result["failedStage"] = stage
        result["errorType"] = type(error).__name__
        result["failureFrames"] = [{"file": Path(frame.filename).name, "line": frame.lineno}
                                    for frame in traceback.extract_tb(error.__traceback__)[-4:]]
        result["testFailureFrames"] = [{"file": Path(frame.filename).name, "line": frame.lineno}
                                      for frame in traceback.extract_tb(error.__traceback__)
                                      if Path(frame.filename).resolve() == Path(__file__).resolve()]
        print("CIRCUIT_HOSTED_BROWSER_FAILED:" + stage, file=sys.stderr)
    finally:
        if browser:
            try:
                browser.close()
            except Exception:
                # The Playwright context may already be stopped after a test
                # failure. Cleanup must not hide the sanitized failure record.
                pass
        if fixture:
            fixture.close()
        result["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "acceptance.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({"result": result["result"], "checks": len(result["checks"]), "sourceRevision": revision,
                      "environment": result["environment"]}))
    return 0 if result["result"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
