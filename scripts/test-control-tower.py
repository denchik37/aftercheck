#!/usr/bin/env python3
"""Independent browser acceptance of the actual disposable Control Tower.

Setup and the explicitly invoked local executor are separate processes. The
browser can reach only the app's exact loopback origin. Access codes, cookies,
private session files and process output are never written to acceptance logs.
Only reviewed screenshots, actual browser downloads, offline replay results and
the sanitized assertion summary enter --out. No public chain or API is used.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import queue
import re
import sqlite3
import subprocess
import tempfile
import threading
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]
NODE = ["node", "--disable-warning=ExperimentalWarning", "--experimental-strip-types"]
UNIT = 10 ** 18


def raw(amount: int) -> str:
    return str(amount * UNIT)


def canonical(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest(value) -> str:
    return "0x" + hashlib.sha256(canonical(value).encode()).hexdigest()


class LocalProcess:
    """Drain subprocesses without retaining their private startup output."""

    def __init__(self, arguments: list[str], ready_type: str):
        self.ready_type = ready_type
        self.messages: queue.Queue = queue.Queue()
        self.safe_errors: list[str] = []
        self.process = subprocess.Popen(NODE + arguments, cwd=ROOT, stdout=subprocess.PIPE,
                                        stderr=subprocess.PIPE, text=True, bufsize=1)
        threading.Thread(target=self._stdout, daemon=True).start()
        threading.Thread(target=self._stderr, daemon=True).start()

    def _stdout(self):
        for line in self.process.stdout:
            try:
                value = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(value, dict) and value.get("type") == self.ready_type:
                self.messages.put(value)

    def _stderr(self):
        for line in self.process.stderr:
            # Retain only application error codes, never paths or credentials.
            if re.fullmatch(r"(?:TOWER|CAPITAL|OUTCOME)_[A-Z0-9_]+\n?", line):
                self.safe_errors.append(line.strip())
                self.safe_errors[:] = self.safe_errors[-8:]

    def ready(self, seconds: int = 150) -> dict:
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            try:
                return self.messages.get(timeout=0.25)
            except queue.Empty:
                if self.process.poll() is not None:
                    raise RuntimeError(self.safe_errors[-1] if self.safe_errors else "TOWER_PROCESS_EXITED")
        raise RuntimeError("TOWER_PROCESS_READY_TIMEOUT")

    def close(self):
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("output/control-tower-browser"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and ROOT / "output" not in out.parents:
        parser.error("Evidence must be under ignored output/ or an external scratch directory")
    out.mkdir(parents=True, exist_ok=True)
    downloads = out / "downloads"
    downloads.mkdir(exist_ok=True)
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip())
    exercised_sources = ["scripts/test-control-tower.py", "web/control-tower.html", "web/control-tower.js",
        "web/control-tower.css", "web/treasury-workspace.js", "web/treasury-workspace.css",
        "src/control-tower/app.mjs", "src/control-tower/server.mjs"]
    source_hashes = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in exercised_sources}
    summary = {"schemaVersion": "aftercheck.control-tower-browser.v1", "sourceRevision": source,
               "workingTreeDirty": dirty, "startedAt": datetime.now(timezone.utc).isoformat(),
               "exercisedSourceSha256": source_hashes,
               "result": "FAIL", "checks": [], "checkpoints": [], "requests": [], "blockedRequests": [],
               "pageErrors": [], "downloads": [], "screenshots": [], "publicRpcRequests": 0,
               "publicTradingApiRequests": 0, "executionSource": "SEPARATE_EXPLICIT_LOCAL_EXECUTOR",
               "replayMode": "SEPARATE_READ_ONLY_NETWORK_GUARDED_PROCESS"}
    stage = "initialize"
    app = setup = browser = page = playwright = None
    origin = ""
    private = tempfile.TemporaryDirectory(prefix="aftercheck-tower-acceptance-")
    session_dir = Path(private.name) / "session"

    def check(name: str, condition: bool, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        summary["checks"].append({"name": name, **facts})

    def checkpoint(name: str, state: dict):
        workspace(name)
        summary["checkpoints"].append({"name": name, "laneRevision": state["revision"],
            "authoringRevision": state["authoringRevision"], "laneStatus": state["capital"]["status"],
            "capacity": state["capital"].get("capacity"),
            "commitments": [{"actorId": o["actorId"], "state": (o.get("reservation") or {}).get("state")}
                            for o in state["operations"]]})
        print(json.dumps({"checkpoint": name, "checks": len(summary["checks"])}), flush=True)

    def workspace(name: str):
        # F6 changes presentation, not the authority of this authenticated
        # disposable-local runtime. Assert the shared native workspace as part
        # of the actual command lifecycle rather than using a mock local page.
        check("f6_local_operating_mode:" + name,
              page.locator('.workspace-context-line [data-workspace-mode="local"]').is_visible())
        check("f6_persistent_treasury_summary:" + name,
              page.locator('[data-workspace-summary]').is_visible())
        for key in ("balance", "reserve", "commitments", "available"):
            metric = page.locator('[data-metric="' + key + '"]')
            check("f6_one_authoritative_summary:" + name + ":" + key,
                  metric.count() == 1 and metric.locator('xpath=ancestor::*[@data-workspace-summary]').count() == 1)
        check("f6_local_attention_surface:" + name,
              page.locator('[data-workspace-attention]').is_visible())

    def get_state():
        response = page.context.request.get(origin + "/api/state")
        check("authenticated_state_http", response.status == 200)
        return response.json()

    def wait_idle():
        expect(page.locator("#refresh-state")).to_be_enabled(timeout=150000)

    def view(name: str):
        page.locator('.main-nav [data-view="' + name + '"]').click()
        page.locator("#view-" + name).wait_for(state="visible")
        workspace("view-" + name)

    def command(selector: str, success: bool = True):
        nonlocal stage
        stage = "command:" + selector
        expected_kind = {"#pause-mandate": "PAUSE", "#resume-mandate": "RESUME"}.get(selector)

        def matches_response(response):
            if response.request.method != "POST" or urlsplit(response.url).path != "/api/command":
                return False
            request_body = response.request.post_data_json
            return expected_kind is None or (isinstance(request_body, dict) and request_body.get("kind") == expected_kind)

        with page.expect_response(matches_response, timeout=150000) as awaited:
            page.locator(selector).click()
        response = awaited.value
        request_body = response.request.post_data_json
        kind = request_body.get("kind") if isinstance(request_body, dict) else None
        key = request_body.get("idempotencyKey") if isinstance(request_body, dict) else None
        # Record bounded transport facts before decoding. A bare HTTP error must
        # remain a failed check, with enough evidence to distinguish it from an
        # application rejection. Never retain cookies, CSRF or response text.
        transport = {"control": selector, "status": response.status, "method": response.request.method,
            "requestKind": kind if isinstance(kind, str) and re.fullmatch(r"[A-Z_]{1,48}", kind) else "UNRECOGNIZED",
            "requestKeyDigest": hashlib.sha256(key.encode()).hexdigest() if isinstance(key, str) else None,
            "contentType": "JSON" if response.headers.get("content-type", "").split(";")[0] == "application/json" else "NON_JSON"}
        summary["lastCommandTransport"] = transport
        response_bytes = response.body()
        transport.update({"bodyBytes": len(response_bytes), "bodySha256": hashlib.sha256(response_bytes).hexdigest()})
        body = json.loads(response_bytes)
        wait_idle()
        summary["lastCommandResponse"] = {"control": selector, "status": response.status,
            "error": body.get("error"), "reasonCode": body.get("result", body).get("reasonCode")}
        check("command_transport:" + selector, response.status == 200 if success else response.status >= 400,
              status=response.status)
        return body.get("result", body)

    def api_command(kind: str, additions: dict | None = None, expected_status: int | None = None):
        # A real same-origin authenticated request, used for adversarial schema
        # cases that the ordinary UI intentionally cannot manufacture.
        state = get_state()
        body = {"kind": kind, "idempotencyKey": "qa-" + os.urandom(8).hex(),
                "expectedLaneRevision": state["revision"], **(additions or {})}
        response = page.evaluate("""async body => {
          const s=await (await fetch('/api/session')).json();
          const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json','X-Control-Tower-CSRF':s.csrfToken},body:JSON.stringify(body)});
          return {status:r.status,body:await r.json()};
        }""", body)
        if expected_status is not None:
            check("adversarial_command:" + kind, response["status"] == expected_status)
        return response

    def metrics(expected: dict[str, str]):
        for key, value in expected.items():
            check("metric:" + key, page.locator('[data-metric="' + key + '"]').get_attribute("data-raw") == value,
                  expectedRaw=value)

    def allocation(name: str, expected: dict[str, str], balance: str):
        actual = page.locator('[data-workspace-segment]').evaluate_all(
            "items => Object.fromEntries(items.map(el => [el.dataset.workspaceSegment, el.dataset.raw]))")
        check("f6_independent_local_partition:" + name, actual == expected, expectedRaw=expected)
        check("f6_partition_matches_accepted_balance:" + name,
              sum(int(value) for value in actual.values()) == int(balance))

    def screenshot(name: str):
        # Close the ordinary transient toast and reset the real page scroll;
        # full-page captures should not freeze a sticky notice over headings.
        dismiss = page.locator("#global-message .dismiss")
        if dismiss.is_visible():
            dismiss.click()
        page.evaluate("() => scrollTo(0, 0)")
        check("viewport_no_horizontal_overflow:" + name,
              not page.evaluate("document.documentElement.scrollWidth > innerWidth"))
        check("f6_topbar_wrapping_stays_inside_its_surface:" + name, page.locator('.topbar').evaluate("""el => {
          const box=el.getBoundingClientRect();return Array.from(el.children).every(child=>{
            const r=child.getBoundingClientRect();return !child.getClientRects().length || (r.top>=box.top-1 && r.bottom<=box.bottom+1);
          });
        }"""))
        check("access_code_absent_from_screenshot:" + name, page.locator("#access-code").input_value() == "")
        path = out / (name + ".png")
        page.screenshot(path=str(path), full_page=True, animations="disabled")
        summary["screenshots"].append(path.name)
        if name in {"desktop-initial", "desktop-agents", "desktop-qualified-ready-after-reassessment",
                    "desktop-final-overview", "mobile-final-overview", "narrow-final-overview",
                    "mobile-final-agents", "narrow-final-agents"}:
            viewport_path = out / (name + "-viewport.png")
            page.screenshot(path=str(viewport_path), full_page=False, animations="disabled")
            summary["screenshots"].append(viewport_path.name)

    def login(access_code: str):
        page.goto(origin + "/", wait_until="networkidle")
        page.locator("#access-code").fill(access_code)
        page.locator("#login-form button[type=submit]").click()
        page.locator("#app-shell").wait_for(state="visible", timeout=30000)
        page.locator("[data-metric=balance]").wait_for(timeout=30000)
        check("access_code_cleared_after_login", page.locator("#access-code").input_value() == "")

    def guarded_replay(kind: str, path: Path, expected_success: bool = True):
        completed = subprocess.run(NODE + ["--permission", "--allow-fs-read=" + str(ROOT),
            "--allow-fs-read=" + str(downloads), "scripts/control-tower/replay.mjs", kind, str(path)],
            cwd=ROOT, capture_output=True, text=True, timeout=120)
        if expected_success:
            check("independent_guarded_replay:" + path.name, completed.returncode == 0)
            result = json.loads(completed.stdout)
            check("replay_has_no_current_authority:" + path.name,
                  result["status"] == "REPRODUCED" and result["historicalOnly"] is True
                  and result["createsReservation"] is False and result["currentCapacityEstablished"] is False
                  and result["executionAuthorized"] is False)
            (out / (path.stem + "-replay.json")).write_text(json.dumps(result, indent=2) + "\n")
            return result
        check("tampered_replay_rejected:" + path.name, completed.returncode != 0)
        return None

    def download(kind: str, name: str, selector: str | None = None):
        with page.expect_download(timeout=60000) as event:
            page.locator(selector or '#evidence-exports [data-export="' + kind + '"]').click()
        item = event.value
        target = downloads / name
        item.save_as(target)
        check("real_browser_download:" + name, target.is_file() and target.stat().st_size > 100)
        summary["downloads"].append({"kind": kind, "file": name, "bytes": target.stat().st_size,
                                     "sha256": hashlib.sha256(target.read_bytes()).hexdigest()})
        return target

    def reimport(kind: str, path: Path, expected: dict | None):
        page.locator("#replay-kind").select_option(kind)
        page.locator("#replay-file").set_input_files(path)
        with page.expect_response(lambda r: urlsplit(r.url).path == "/api/replay", timeout=150000) as event:
            page.locator("#replay-package").click()
        response = event.value
        expect(page.locator("#replay-package")).to_be_enabled(timeout=150000)
        if expected is not None:
            check("browser_import_http:" + path.name, response.status == 200)
            page.locator("#replay-json").wait_for()
            rendered = json.loads(page.locator("#replay-json").inner_text())
            check("complete_browser_process_replay_equal:" + path.name, rendered == expected)
        else:
            check("browser_import_rejected:" + path.name, response.status >= 400)
            check("invalid_import_has_no_prior_pass:" + path.name, page.locator("[data-testid=replay-complete]").count() == 0)

    try:
        stage = "start_disposable_setup"
        setup = LocalProcess(["scripts/control-tower/setup.mjs", "--session", str(session_dir)], "TOWER_SESSION_READY")
        setup.ready()
        stage = "start_local_application"
        app = LocalProcess(["bin/control-tower.mjs", "--session", str(session_dir), "--port", "0"], "TOWER_SERVER_READY")
        ready = app.ready()
        origin = ready["url"]
        playwright = sync_playwright().start()
        if True:
            browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
            summary["browserVersion"] = browser.version
            context = browser.new_context(viewport={"width": 1440, "height": 1024}, accept_downloads=True,
                                          service_workers="block", timezone_id="Europe/Bucharest")

            def gate(route):
                request = route.request
                parsed = urlsplit(request.url)
                if request.url.startswith(origin + "/"):
                    summary["requests"].append({"method": request.method, "path": parsed.path})
                    route.continue_()
                else:
                    summary["blockedRequests"].append({"method": request.method, "scheme": parsed.scheme,
                                                        "host": parsed.hostname, "path": parsed.path})
                    route.abort()

            context.route("**/*", gate)
            page = context.new_page()
            page.set_default_timeout(30000)
            page.on("pageerror", lambda error: summary["pageErrors"].append(str(error)[:500]))
            login(ready.pop("accessCode"))
            initial = get_state()
            check("initial_local_identity_exact", initial["identity"]["source"] == "LOCAL_EVM"
                  and initial["identity"]["chainId"] == 31337
                  and initial["identity"]["inputAsset"]["decimals"] == 18)
            check("initial_mandate_is_not_activated", initial["capital"].get("mandate") is None)
            workspace("initial-draft")
            metrics({"balance": raw(1000000), "reserve": "", "available": ""})
            screenshot("desktop-initial")

            page.locator('[data-workspace-action="review-mandate"]').click()
            expect(page.locator("#view-mandate")).to_be_visible()
            workspace("attention-review-mandate")
            before_dirty_commands = len([r for r in summary["requests"] if r["path"] == "/api/command"])
            page.locator("#obligation-payroll-amount").fill("250001")
            page.locator('[data-workspace-action="review-draft"]').click()
            expect(page.locator("#global-message")).to_contain_text(re.compile("save or discard", re.I))
            check("f6_unsaved_attention_review_is_explained_without_command",
                  len([r for r in summary["requests"] if r["path"] == "/api/command"]) == before_dirty_commands)
            page.locator("#obligation-payroll-amount").fill("250000")
            initial_draft = initial["authoring"]["draft"]["id"]
            for name, value in [("negative", "-1"), ("excess_precision", "1.0000000000000000001"),
                                ("uint256_overflow", "9" * 79)]:
                page.locator("#obligation-payroll-amount").fill(value)
                command("#save-draft", success=False)
                state = get_state()
                check("invalid_draft_preserves_saved_inputs:" + name, state["authoring"]["draft"]["id"] == initial_draft)
                check("invalid_draft_never_activates:" + name, state["capital"].get("mandate") is None)
            page.locator("#obligation-payroll-amount").fill("250000")
            page.locator("#obligation-suppliers-amount").fill("100000")
            page.locator("#buffer-amount").fill("50000")
            page.locator("#max-trade-amount").fill("400000")
            saved = command("#save-draft")
            check("operator_editor_saves_exact_draft", saved["reasonCode"] == "DRAFT_SAVED")
            draft_state = get_state()
            draft = copy.deepcopy(draft_state["authoring"]["draft"]["input"])
            draft["asset"]["decimals"] = 6
            mismatch = api_command("SAVE_DRAFT", {"expectedAuthoringRevision": draft_state["authoringRevision"], "draft": draft})
            check("mixed_denomination_rejected", mismatch["status"] >= 400)
            unsupported = api_command("EXECUTE_TRANSACTION")
            check("application_has_no_execution_command", unsupported["status"] >= 400)
            command('[data-workspace-action="review-draft"]')
            reviewed = get_state()
            check("review_exact_reserve_independent", reviewed["authoring"]["review"]["policy"]["reserveFloorRaw"] == raw(400000))
            check("review_does_not_activate", reviewed["capital"].get("mandate") is None)
            activated = command('[data-workspace-action="activate-mandate"]')
            check("mandate_activation_snapshot_accepted", activated["reasonCode"] == "MANDATE_ACTIVE_SNAPSHOT_ACCEPTED")
            active = get_state()
            policy_id = active["capital"]["mandate"]["id"]
            metrics({"balance": raw(1000000), "reserve": raw(400000), "commitments": "0", "available": raw(600000)})
            allocation("active", {"reserve": raw(400000), "available": raw(600000)}, raw(1000000))
            screenshot("desktop-mandate")
            checkpoint("mandate_active", active)

            page.locator('[data-workspace-action="strategies"]').click()
            expect(page.locator("#view-agents")).to_be_visible()
            workspace("attention-strategy-registration")
            check("f6_registration_exposes_only_three_supported_actors",
                  page.locator('[data-registration-actor]').evaluate_all("items => items.map(el => el.dataset.registrationActor)") == ["clock", "echo", "tide"])
            check("f6_registration_is_scoped_and_explicit",
                  all(text in page.locator("#strategy-onboarding").inner_text()
                      for text in ["400,000", "396,000", "350,000", "346,500", "200,000", "198,000"]))
            command("#register-operations")
            registered = get_state()
            check("three_prospective_unquoted_operations", len(registered["operations"]) == 3 and
                  all(o["feedback"]["references"]["quoteDigest"] is None for o in registered["operations"]))
            clock_id = next(o["operationId"] for o in registered["operations"] if o["actorId"] == "clock")
            owner_digest = next(o["feedback"]["references"]["policyDigest"] for o in registered["operations"] if o["actorId"] == "clock")
            gap = command("#clock-protection-gap")
            check("real_client_denies_protection_gap", gap["result"]["preflight"]["decision"] == "DENY"
                  and gap["result"]["decision"]["decision"] == "DENIED"
                  and gap["result"]["consumedFeedback"]["action"] == "WAIT_FOR_PROTECTED_PROPOSAL")
            state = get_state()
            gap_feedback = next(o["feedback"] for o in state["operations"] if o["actorId"] == "clock")
            comparisons = gap_feedback["comparison"]
            check("independent_gap_inequalities", int(comparisons["quotedOutput"]["amountRaw"]) >= 396000 * UNIT
                  and comparisons["ownerMinimum"]["amountRaw"] == raw(396000)
                  and comparisons["effectiveEncodedMinimum"]["amountRaw"] == raw(388000)
                  and comparisons["protectionGap"]["amountRaw"] == raw(8000)
                  and comparisons["observedOutput"]["amountRaw"] is None)
            metrics({"commitments": "0", "available": raw(600000)})
            view("operations")
            page.locator("#operation-select").select_option(clock_id)
            for key, amount in [("ownerMinimum", raw(396000)), ("effectiveEncodedMinimum", raw(388000)),
                                ("protectionGap", raw(8000)), ("observedOutput", "")]:
                check("gap_four_value_card:" + key, page.locator('#operation-detail [data-comparison="' + key + '"]').get_attribute("data-raw") == amount)
            screenshot("desktop-current-protection-gap")

            # Scoped inspection returns to the native strategy workspace.
            view("agents")
            origin_agents_url = page.url
            page.locator('#agent-cards [data-agent="clock"] [data-operation]').click()
            expect(page.locator("#view-operations")).to_be_visible()
            check("f6_inspection_retains_selected_operation", page.locator("#operation-select").input_value() == clock_id)
            page.locator('[data-action="return-context"]').click()
            expect(page.locator("#view-agents")).to_be_visible()
            check("f6_inspection_returns_to_origin", page.url == origin_agents_url)

            view("agents")
            clock_result = command('[data-workspace-action="reprepare-agent"][data-workspace-actor="clock"]')
            check("fresh_preparation_actual_clock_hold", clock_result["result"]["decision"]["decision"] == "ACCEPTED")
            state = get_state()
            clock = next(o for o in state["operations"] if o["actorId"] == "clock")
            protected_recorded_at = clock["feedback"]["assessment"]["recordedEvaluatedAt"]
            check("fresh_preparation_preserves_owner_policy", clock["feedback"]["references"]["policyDigest"] == owner_digest
                  and clock["feedback"]["comparison"]["ownerMinimum"]["amountRaw"] == raw(396000)
                  and clock["feedback"]["references"]["quoteRevision"] == 2)
            check("denied_preparation_retained", any(h["quoteRevision"] == 1 and h["feedback"]["reports"]["preflight"]["decision"] == "DENY" for h in clock["history"]))
            metrics({"commitments": raw(400000), "available": raw(200000)})
            repeated_clock = command("#run-clock")
            check("existing_hold_yields_actual_early_waiting", repeated_clock["status"] == "WAITING"
                  and repeated_clock["reasonCode"] == "EXISTING_COMMITMENT_REQUIRES_SEPARATE_RESOLUTION")
            waiting_clock = next(a for a in get_state()["agents"] if a["actorId"] == "clock")["result"]
            check("early_waiting_does_not_reuse_prior_client_fields", waiting_clock["status"] == "WAITING"
                  and all(key not in waiting_clock for key in ["decision", "preflight", "processId"]))
            held_before_refresh = get_state()
            held_clock_id = next(o for o in held_before_refresh["operations"] if o["actorId"] == "clock")["reservation"]["id"]
            fresh_with_hold = api_command("REPREPARE_AGENT", {"actorId": "clock"})
            held_after_refresh = get_state()
            check("repreparation_never_implicitly_releases_old_hold", fresh_with_hold["status"] == 200
                  and fresh_with_hold["body"]["result"].get("decision") != "ACCEPTED"
                  and held_after_refresh["revision"] == held_before_refresh["revision"]
                  and next(o for o in held_after_refresh["operations"] if o["actorId"] == "clock")["reservation"]["id"] == held_clock_id
                  and held_after_refresh["capital"]["capacity"]["outstandingRaw"] == raw(400000))
            echo_result = command("#run-echo")
            check("echo_refusal_uses_actual_capacity", echo_result["result"]["decision"]["decision"] == "DENIED"
                  and echo_result["result"]["decision"]["capacityBefore"]["advisoryAvailableRaw"] == raw(200000)
                  and echo_result["result"]["consumedFeedback"]["action"] == "WAIT_UNCHANGED_OWNER_POLICY"
                  and echo_result["result"]["ownerMinimumChanged"] is False)
            tide_result = command("#run-tide")
            check("tide_actual_hold", tide_result["result"]["decision"]["decision"] == "ACCEPTED")
            process_ids = [r["result"]["processId"] for r in [clock_result, echo_result, tide_result]]
            check("three_independent_strategy_processes", len(set(process_ids)) == 3)
            state = get_state()
            check("distinct_proposal_demand_950000", state["authoring"]["summary"]["proposedDemandRaw"] == raw(950000))
            metrics({"balance": raw(1000000), "reserve": raw(400000), "commitments": raw(600000), "available": "0"})
            screenshot("desktop-agents")
            checkpoint("competing_agents_evaluated", state)

            # A normal refresh and browser history movement preserve the real
            # existing lane and commitments. They are viewing operations, not
            # a local-ledger reset or a new strategy command.
            agents_url = page.url
            pre_refresh_revision = state["revision"]
            page.reload(wait_until="networkidle")
            page.locator("#app-shell").wait_for(state="visible")
            wait_idle()
            check("f6_refresh_preserves_native_destination", page.url == agents_url
                  and page.locator("#view-agents").is_visible())
            check("f6_refresh_preserves_actual_lane", get_state()["revision"] == pre_refresh_revision)
            metrics({"balance": raw(1000000), "reserve": raw(400000), "commitments": raw(600000), "available": "0"})
            view("mandate")
            mandate_url = page.url
            page.go_back()
            expect(page.locator("#view-agents")).to_be_visible()
            check("f6_local_browser_back_restores_context", page.url == agents_url)
            page.go_forward()
            expect(page.locator("#view-mandate")).to_be_visible()
            check("f6_local_browser_forward_restores_context", page.url == mandate_url)
            check("f6_local_navigation_does_not_mutate_lane", get_state()["revision"] == pre_refresh_revision)

            # Changed drafts remain drafts while existing commitments prevent a
            # new activation. Active obligations continue to describe old policy.
            view("mandate")
            page.locator("#buffer-amount").fill("60000")
            command("#save-draft")
            command("#review-draft")
            denied_revision = command("#activate-mandate")
            check("outstanding_holds_block_new_mandate", denied_revision["reasonCode"] == "OUTSTANDING_HOLDS_BLOCK_POLICY_CHANGE")
            state = get_state()
            check("active_mandate_stays_immutable", state["capital"]["mandate"]["id"] == policy_id
                  and state["authoring"]["activeDraft"]["bufferRaw"] == raw(50000))
            metrics({"reserve": raw(400000), "commitments": raw(600000), "available": "0"})

            # A real committed response is discarded in transport. Retrying the
            # exact retained key must return historical only, never reapply.
            lost_bodies = []
            def lose_response(route):
                lost_bodies.append(route.request.post_data_json)
                response = route.fetch()
                check("lost_response_committed_once", response.status == 200)
                route.abort("failed")
            context.route(origin + "/api/command", lose_response, times=1)
            page.locator("#pause-mandate").click()
            page.locator("#uncertain-command").wait_for(state="visible")
            wait_idle()
            paused = get_state()
            check("lost_response_preserves_holds", paused["capital"]["status"] == "PAUSED"
                  and paused["capital"]["capacity"]["outstandingRaw"] == raw(600000))
            with page.expect_request(lambda r: urlsplit(r.url).path == "/api/command") as recovered_request:
                recovered = command("#recover-command")
            check("lost_response_retries_identical_body", recovered_request.value.post_data_json == lost_bodies[0])
            check("recovery_is_historical_only", recovered["reasonCode"] == "IDEMPOTENT_RESULT_HISTORICAL_ONLY"
                  and recovered["executionAuthorized"] is False)
            check("lost_response_no_duplicate_lane_transition", get_state()["revision"] == paused["revision"])
            check("paused_ui_blocks_agents", page.locator("#run-echo").is_disabled())
            paused_attempt = api_command("RUN_AGENT", {"actorId": "echo", "protectionMode": "OWNER_FLOOR"})
            check("paused_agent_api_returns_early_waiting", paused_attempt["status"] == 200
                  and paused_attempt["body"]["result"]["status"] == "WAITING"
                  and paused_attempt["body"]["result"]["reasonCode"] == "LANE_PAUSED")
            paused_echo = next(a for a in get_state()["agents"] if a["actorId"] == "echo")["result"]
            check("paused_waiting_has_no_previous_denial_fields", all(key not in paused_echo for key in ["decision", "preflight", "processId"]))
            command("#resume-mandate")

            old_display = get_state()
            delayed_routes = []
            context.route(origin + "/api/state", lambda route: delayed_routes.append(route), times=1)
            page.locator("#refresh-state").click()
            page.wait_for_timeout(50)
            check("older_display_request_is_actually_delayed", len(delayed_routes) == 1)
            requests_before_duplicate = len([r for r in summary["requests"] if r["path"] == "/api/command"])
            with page.expect_response(lambda r: urlsplit(r.url).path == "/api/command"):
                page.locator("#pause-mandate").evaluate("button => { button.click(); button.click(); }")
            wait_idle()
            check("duplicate_click_emits_one_command", len([r for r in summary["requests"] if r["path"] == "/api/command"]) == requests_before_duplicate + 1)
            delayed_routes[0].fulfill(status=200, json=old_display)
            page.wait_for_timeout(100)
            check("delayed_precommand_response_cannot_restore_active_display", page.locator("#resume-mandate").count() == 1
                  and "Paused" in page.locator("#overview-lane-status").inner_text())
            command("#resume-mandate")
            state = get_state()
            stale = api_command("PAUSE", {"expectedLaneRevision": state["revision"] - 1})
            check("stale_lane_revision_rejected", stale["status"] >= 400)

            # Actual SQLite writer contention. Exposure survives and the error
            # is unavailable/busy; a fabricated zero balance is never rendered.
            before_busy = get_state()
            locked = sqlite3.connect(session_dir / "private-store" / "coordinator.sqlite", timeout=1)
            locked.execute("BEGIN IMMEDIATE")
            try:
                busy = api_command("PAUSE")
            finally:
                locked.rollback()
                locked.close()
            check("actual_sqlite_busy_is_not_admission", busy["status"] >= 400 and busy["body"]["error"] == "CAPITAL_STORAGE_BUSY")
            check("busy_store_preserves_revision", get_state()["revision"] == before_busy["revision"])

            view("operations")
            page.locator("#operation-select").select_option(clock_id)
            command("#handoff-clock")
            handed = get_state()
            check("durable_handoff_keeps_exposure", next(o for o in handed["operations"] if o["actorId"] == "clock")["reservation"]["state"] == "HANDOFF_STARTED"
                  and handed["capital"]["capacity"]["outstandingRaw"] == raw(600000))
            before_external = command("#observe-clock")
            check("observe_before_external_does_not_guess", before_external["reasonCode"] == "AWAITING_SEPARATE_LOCAL_EXECUTION")

            # Restart just the app. Existing chain/store remain; authentication
            # rotates and handoff exposure remains durable.
            original_port = str(urlsplit(origin).port)
            app.close()
            app = LocalProcess(["bin/control-tower.mjs", "--session", str(session_dir), "--port", original_port], "TOWER_SERVER_READY")
            restarted = app.ready()
            check("application_restart_same_origin", restarted["url"] == origin)
            login(restarted.pop("accessCode"))
            restored = get_state()
            handoff_recorded_at = next(o for o in restored["operations"] if o["actorId"] == "clock")["feedback"]["assessment"]["recordedEvaluatedAt"]
            check("handoff_retains_fresh_preflight_chronology", handoff_recorded_at >= protected_recorded_at)
            check("restart_preserves_handoff_and_capital", restored["revision"] == handed["revision"]
                  and restored["capital"]["capacity"]["outstandingRaw"] == raw(600000)
                  and next(o for o in restored["operations"] if o["actorId"] == "clock")["reservation"]["state"] == "HANDOFF_STARTED")
            checkpoint("handoff_survived_restart", restored)

            stage = "separate_local_executor"
            external = subprocess.run(NODE + ["scripts/control-tower/executor.mjs", "--session", str(session_dir), "--agent", "clock"],
                                      cwd=ROOT, capture_output=True, text=True, timeout=60)
            check("separate_executor_executed", external.returncode == 0)
            executed = json.loads(external.stdout)
            check("independent_external_actual_debit", executed["actualInputDebitRaw"] == raw(400000)
                  and int(executed["actualOutputCreditRaw"]) >= 396000 * UNIT)
            view("operations")
            page.locator("#operation-select").select_option(clock_id)
            command("#observe-clock")
            observed = get_state()
            observed_clock = next(o for o in observed["operations"] if o["actorId"] == "clock")
            outcome = observed_clock["feedback"]["reports"]["outcome"]
            check("matching_successful_policy_compliant_outcome", outcome["binding"] == "MATCH" and outcome["execution"] == "SUCCEEDED" and outcome["verdict"] == "PASS")
            check("observation_preserves_handoff_f1_preflight_time", observed_clock["feedback"]["assessment"]["recordedEvaluatedAt"] == handoff_recorded_at)
            current_f2 = next(c["report"] for c in observed["compatibility"] if c["operationId"] == clock_id)
            check("current_f2_uses_supported_observation_chronology", current_f2["semantic"]["status"] == "COMPATIBLE"
                  and all(f["code"] not in ["OBSERVATION_TIME_CONFLICT", "OUTCOME_AFTER_COMPARISON_CONTEXT"] for f in current_f2["findings"]))
            check("observation_not_premature_release", observed_clock["reservation"]["state"] == "SETTLED_AWAITING_SNAPSHOT")
            metrics({"balance": raw(1000000), "commitments": raw(600000), "available": "0"})
            allocation("receipt-held", {"reserve": raw(400000), "clock": raw(400000),
                       "tide": raw(200000), "available": "0"}, raw(1000000))
            check("f6_receipt_does_not_create_favorable_readiness", page.locator('[data-workspace-ready]').count() == 0)
            command("#reconcile-snapshot")
            final = get_state()
            final_clock = next(o for o in final["operations"] if o["actorId"] == "clock")
            check("settlement_closed_by_qualified_fresh_snapshot", final_clock["reservation"]["state"] == "CLOSED_SETTLED")
            metrics({"balance": raw(600000), "reserve": raw(400000), "commitments": raw(200000), "available": "0"})
            allocation("settled", {"reserve": raw(400000), "tide": raw(200000), "available": "0"}, raw(600000))
            check("visible_four_values_after_settlement", page.locator('#operation-detail [data-comparison="ownerMinimum"]').get_attribute("data-raw") == raw(396000)
                  and page.locator('#operation-detail [data-comparison="observedOutput"]').get_attribute("data-raw") == executed["actualOutputCreditRaw"])
            check("f6_early_waiting_echo_never_reuses_old_favorable_readiness",
                  page.locator('[data-workspace-ready]').count() == 0)
            screenshot("desktop-settled-operation")
            view("agents")
            settled_card = page.locator('#agent-cards [data-agent="clock"]')
            check("settled_clock_card_does_not_offer_new_handoff", "Settled" in settled_card.inner_text()
                  and "Await separate operator handoff" not in settled_card.inner_text())
            checkpoint("qualified_settlement_complete", final)

            # The earlier adversarial paused run deliberately replaced Echo's
            # full result with an early WAITING response. Only a fresh actual
            # assessment may restore the missing denial qualification.
            echo_reassessed = command("#run-echo")
            check("f6_actual_echo_reassessment_still_denied",
                  echo_reassessed["result"]["decision"]["decision"] == "DENIED"
                  and echo_reassessed["result"]["decision"]["reasonCode"] == "INSUFFICIENT_CAPITAL")
            final = get_state()
            metrics({"balance": raw(600000), "reserve": raw(400000), "commitments": raw(200000), "available": "0"})
            check("f6_ready_follows_complete_current_actual_context",
                  page.locator('[data-workspace-ready]').count() == 1
                  and "No payments were executed" in page.locator('[data-workspace-attention]').inner_text())
            screenshot("desktop-qualified-ready-after-reassessment")

            view("evidence")
            page.locator("#export-operation").select_option(clock_id)
            page.locator("#export-conformance").select_option(clock_id)
            paths = {kind: download(kind, kind + "-package.json") for kind in ["operation", "capital", "conformance"]}
            replays = {kind: guarded_replay(kind, path) for kind, path in paths.items()}
            operation_package = json.loads(paths["operation"].read_text())
            operation_replay = replays["operation"]["result"]
            check("complete_f1_report_and_input_reproduction", operation_replay["record"] == operation_package["record"]
                  and operation_replay["preflight"] == operation_package["preflight"]
                  and operation_replay["outcome"] == operation_package["outcome"])
            capital_package = json.loads(paths["capital"].read_text())
            capital_replay = replays["capital"]["result"]
            check("complete_f3_state_and_event_reproduction", capital_replay["eventCount"] == len(capital_package["events"])
                  and capital_replay["packageDigest"] == capital_package["digest"]
                  and digest({"domain": "aftercheck.capital-state.v1", "value": capital_replay["state"]}) == capital_package["finalStateDigest"])
            check("f3_replay_preserves_denied_history", any(e["result"]["decision"] == "DENIED" for e in capital_package["events"]))
            check("complete_f2_package_reproduction", replays["conformance"]["result"]["package"] == json.loads(paths["conformance"].read_text()))
            for kind, path in paths.items():
                reimport(kind, path, replays[kind])
            check("package_imports_do_not_mutate_live_lane", get_state()["revision"] == final["revision"])

            # Rehash both a forged report and its manifest, then reseal the
            # outer package. Replay still must recompute from retained inputs.
            tampered = copy.deepcopy(operation_package)
            tampered["outcome"]["verdict"] = "VIOLATION"
            tampered["manifest"]["artifacts"]["outcome"] = digest(tampered["outcome"])
            tampered.pop("digest")
            tampered["digest"] = digest(tampered)
            tampered_path = downloads / "synthetic-rehashed-tampered-operation.json"
            tampered_path.write_text(canonical(tampered))
            guarded_replay("operation", tampered_path, expected_success=False)
            reimport("operation", tampered_path, None)
            malformed_path = downloads / "synthetic-duplicate-key-package.json"
            malformed_path.write_text('{"schemaVersion":"invalid","schemaVersion":"duplicate"}')
            reimport("operation", malformed_path, None)
            oversized_path = Path(private.name) / "oversized.json"
            oversized_path.write_bytes(b" " * 8_000_001)
            prior_requests = len([r for r in summary["requests"] if r["path"] == "/api/replay"])
            page.locator("#replay-file").set_input_files(oversized_path)
            page.locator("#replay-package").click()
            check("oversized_import_rejected_before_transport", "8 MB" in page.locator("#global-message").inner_text()
                  and len([r for r in summary["requests"] if r["path"] == "/api/replay"]) == prior_requests)

            samples = {
                "protection-gap": ("operation", "VIOLATION"), "protected-positive": ("operation", "PASS"),
                "compatible": ("conformance", "COMPATIBLE"), "stale": ("conformance", "COMPATIBLE"),
                "unsupported": ("conformance", "UNSUPPORTED"), "incompatible": ("conformance", "INCOMPATIBLE"),
                "prerequisite": ("conformance", "UNKNOWN"), "unavailable": ("conformance", "UNKNOWN")}
            for sample_id, (kind, expected_verdict) in samples.items():
                stage = "retained_sample:" + sample_id
                page.locator("#sample-select").select_option(sample_id)
                # Exercise the actual polling refresh path between selection
                # and submission; it must not reset to the previous sample.
                with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"):
                    page.locator("#refresh-state").click()
                wait_idle()
                check("f6_pending_sample_selection_survives_refresh:" + sample_id,
                      page.locator("#sample-select").input_value() == sample_id)
                with page.expect_response(lambda r: urlsplit(r.url).path == "/api/sample", timeout=60000) as loaded:
                    page.locator("#open-sample").click()
                check("retained_sample_exact_request:" + sample_id,
                      parse_qs(urlsplit(loaded.value.url).query).get("id") == [sample_id]
                      and loaded.value.status == 200)
                sample = loaded.value.json()
                check("retained_sample_exact_kind:" + sample_id, sample.get("kind") == kind)
                page.locator('#sample-detail [data-export="sample"][data-operation-id="' + sample_id + '"]').wait_for()
                if kind == "operation":
                    check("retained_outcome:" + sample_id, sample["outcome"]["verdict"] == expected_verdict)
                    if sample_id == "protection-gap":
                        c = sample["feedback"]["comparison"]
                        check("retained_adverse_four_value_inequalities", int(c["quotedOutput"]["amountRaw"]) >= int(c["ownerMinimum"]["amountRaw"])
                              > int(c["effectiveEncodedMinimum"]["amountRaw"])
                              and int(c["observedOutput"]["amountRaw"]) < int(c["ownerMinimum"]["amountRaw"])
                              and sample["outcome"]["binding"] == "MATCH" and sample["outcome"]["execution"] == "SUCCEEDED")
                        screenshot("desktop-retained-protection-gap")
                else:
                    check("retained_conformance:" + sample_id, sample["report"]["semantic"]["status"] == expected_verdict)
                    if sample_id == "stale":
                        check("retained_staleness_distinct_from_semantics", sample["report"]["freshness"]["status"] == "STALE")
                    if sample_id == "prerequisite":
                        check("prerequisite_does_not_imply_compatibility", sample["report"]["acquisition"]["status"] == "PREPARATION_REQUIRED")
                retained = download(kind, "retained-" + sample_id + ".json", '#sample-detail [data-export="sample"]')
                replayed = guarded_replay(kind, retained)
                if kind == "operation":
                    check("retained_complete_process_replay:" + sample_id, replayed["result"]["outcome"] == sample["outcome"]
                          and replayed["result"]["preflight"] == sample["preflight"]
                          and replayed["result"]["record"] == sample["record"])
                else:
                    check("retained_complete_process_replay:" + sample_id, replayed["result"]["report"] == sample["report"]
                          and replayed["result"]["package"] == sample["package"])
            check("retained_samples_never_change_live_capacity", get_state()["revision"] == final["revision"])

            # Hostile synthetic display responses are explicitly test-only.
            # They cannot change the real app store or replace the accepted UI.
            view("overview")
            authoritative = get_state()
            for case in ["stale_revision", "changed_environment", "stale_quote_revision"]:
                forged = copy.deepcopy(authoritative)
                forged["capital"]["capacity"]["balanceRaw"] = raw(9999999)
                if case == "stale_revision":
                    forged["revision"] -= 1
                elif case == "changed_environment":
                    forged["identity"]["environmentId"] += "-different"
                    forged["revision"] += 100
                    forged["stateSequence"] += 100
                else:
                    forged["operations"][0]["feedback"]["references"]["quoteRevision"] = 0
                context.route(origin + "/api/state", lambda route: route.fulfill(status=200, json=forged), times=1)
                with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"):
                    page.locator("#refresh-state").click()
                page.wait_for_timeout(100)
                check("refuses_hostile_display_response:" + case, page.locator('[data-metric="balance"]').get_attribute("data-raw") == raw(600000))

            context.route(origin + "/api/state", lambda route: route.fulfill(status=503,
                json={"error": "CAPITAL_STORAGE_UNAVAILABLE", "executionAuthorized": False}), times=1)
            with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"):
                page.locator("#refresh-state").click()
            expect(page.locator("#connection-state")).to_contain_text("Connection unavailable")
            check("unavailable_display_preserves_last_known_exposure", page.locator('[data-metric="commitments"]').get_attribute("data-raw") == raw(200000)
                  and "Existing exposure has not been released" in page.locator("#global-message").inner_text())
            check("f6_unavailable_context_clears_readiness_and_actions",
                  page.locator('[data-workspace-ready]').count() == 0
                  and page.locator('[data-workspace-action]:enabled').count() == 0
                  and "unavailable" in page.locator('[data-workspace-attention]').inner_text().lower())

            # These accepted display fixtures must use each request's actual
            # source identity and evaluatedAt. A previously captured body can
            # correctly be rejected after a newer background refresh. Keep the
            # selected fixture active for its whole assertion scope so a poll
            # cannot consume it or replace it with a different display case.
            # See docs/releases/CI_DISPLAY_FIXTURE_2026-12-05.md.
            summary["displayFaultResponses"] = []

            def fresh_display(route, case, mutate):
                response = route.fetch(max_redirects=0)
                if response.status != 200:
                    raise AssertionError("fresh_display_source_http:" + case)
                display = response.json()
                summary["displayFaultResponses"].append({"case": case, "status": response.status,
                    "revision": display["revision"], "authoringRevision": display["authoringRevision"],
                    "stateSequence": display["stateSequence"], "evaluatedAt": display["evaluatedAt"]})
                mutate(display)
                headers = {key: value for key, value in response.headers.items()
                           if key.lower() not in {"content-length", "content-encoding", "transfer-encoding"}}
                route.fulfill(response=response, json=display,
                              headers={**headers, "x-aftercheck-display-fixture": case})

            def frozen_state(display):
                display["capital"]["status"] = "FROZEN"
                display["capital"]["capacity"].update({"balanceRaw": raw(590000), "signedCapacityRaw": "-" + raw(10000),
                                                       "deficitRaw": raw(10000), "advisoryAvailableRaw": "0"})

            def frozen_route(route):
                fresh_display(route, "frozen", frozen_state)

            context.route(origin + "/api/state", frozen_route)
            try:
                stage = "synthetic_frozen_deficit_delivery"
                with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"
                                          and r.headers.get("x-aftercheck-display-fixture") == "frozen"):
                    page.locator("#refresh-state").click()
                stage = "synthetic_frozen_deficit_visibility"
                expect(page.locator("[data-testid=capital-deficit]")).to_be_visible()
                check("frozen_deficit_display_preserves_outstanding", page.locator('[data-metric="commitments"]').get_attribute("data-raw") == raw(200000)
                      and page.locator('[data-testid="capital-deficit"]').get_attribute("data-raw") == raw(10000)
                      and page.locator("#run-clock").is_disabled() and page.locator("#run-all-agents").is_disabled())
                view("mandate")
                check("frozen_display_offers_no_force_resume", page.locator("#resume-mandate").count() == 0
                      and "separately qualified recovery" in page.locator("#mandate-state-actions").inner_text())
                view("overview")
                screenshot("synthetic-frozen-deficit-display")
                summary["displayFaultInjectionScope"] = "Synthetic transport payloads only; actual busy, pause, response loss and restart were separately exercised. F3 frozen/deficit domain gates remain independent."
            finally:
                context.unroute(origin + "/api/state", frozen_route)

            # A stale snapshot may display its historical amounts, but it must
            # not style them as currently available admission capacity.
            def stale_state(display):
                display["capital"]["snapshot"]["freshness"] = "STALE"

            def stale_route(route):
                fresh_display(route, "stale_snapshot", stale_state)

            context.route(origin + "/api/state", stale_route)
            try:
                stage = "synthetic_stale_snapshot_delivery"
                with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"
                                          and r.headers.get("x-aftercheck-display-fixture") == "stale_snapshot"):
                    page.locator("#refresh-state").click()
                stage = "synthetic_stale_snapshot_visibility"
                expect(page.locator('[data-metric="available"]')).to_contain_text("Historical capacity")
                check("stale_snapshot_is_labeled_historical", "Historical capacity" in page.locator('[data-metric="available"]').inner_text()
                      and "Unavailable for current admission" in page.locator('[data-metric="available"]').inner_text())
            finally:
                context.unroute(origin + "/api/state", stale_route)
            with page.expect_response(lambda r: urlsplit(r.url).path == "/api/state"):
                page.locator("#refresh-state").click()
            page.wait_for_timeout(100)

            for width, label in [(1440, "desktop"), (390, "mobile"), (320, "narrow")]:
                page.set_viewport_size({"width": width, "height": 1000 if width == 1440 else 844})
                for name in ["overview", "mandate", "agents", "operations", "evidence"]:
                    view(name)
                    screenshot(label + "-final-" + name)
                page.locator(".main-nav [data-view=overview]").focus()
                check("navigation_keyboard_focus:" + label, page.evaluate("document.activeElement?.dataset.view") == "overview")
                page.keyboard.press("Enter")
                check("navigation_keyboard_activation:" + label, page.locator("#view-overview").is_visible())

            # Use the actual application server and its CSP/allowlist. Legacy
            # suites on a generic static server alone cannot establish this.
            legacy = context.new_page()
            legacy.on("pageerror", lambda error: summary["pageErrors"].append("legacy: " + str(error)[:450]))
            legacy.goto(origin + "/index.html", wait_until="networkidle")
            legacy.locator("#use-example").click()
            expect(legacy.locator("#execution")).to_have_text("SUCCEEDED")
            legacy.locator("#max-input").fill("1")
            legacy.locator("#min-received").fill("0.999")
            expect(legacy.locator("#verdict")).to_have_text("PASS")
            check("retrospective_inspector_evaluates_through_real_app_csp", legacy.locator("#error").is_hidden())
            legacy.goto(origin + "/outcomes.html", wait_until="networkidle")
            expect(legacy.locator("body")).to_have_attribute("data-ready", "true")
            legacy.locator("#sample-protection-gap").click()
            expect(legacy.locator("#outcome-verdict")).to_have_text("VIOLATION")
            expect(legacy.locator("#execution-binding")).to_have_text("MATCH")
            check("outcome_workspace_evaluates_through_real_app_csp", legacy.locator("#operation-error").is_hidden())
            legacy.goto(origin + "/report-viewer.html", wait_until="networkidle")
            legacy.locator("#report-file").set_input_files(ROOT / "web/samples/pass.json")
            expect(legacy.locator("#report")).to_be_visible()
            expect(legacy.locator("#verdict")).to_have_text("PASS")
            check("saved_report_viewer_executes_reviewed_scripts_through_real_app_csp", legacy.locator("#report").is_visible())
            legacy.close()
            check("no_external_browser_requests", not summary["blockedRequests"])
            check("no_browser_page_errors", not summary["pageErrors"])
            check("final_lane_unchanged_by_import_or_display_tests", get_state()["revision"] == final["revision"])
            check("exercised_sources_unchanged_during_browser_run",
                  source_hashes == {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in exercised_sources})
            summary["finalFinancialExpectation"] = {"balanceRaw": raw(600000), "reserveFloorRaw": raw(400000),
                                                    "outstandingRaw": raw(200000), "advisoryAvailableRaw": "0"}
            summary["result"] = "PASS"
            browser.close()
            browser = None
            return 0
    except Exception as error:
        # Do not serialize arbitrary exception text: Playwright request errors
        # may contain request headers. Check names and safe codes are sufficient.
        code = str(error) if re.fullmatch(r"[A-Z][A-Z0-9_]{2,100}", str(error)) else None
        frames = [frame for frame in traceback.extract_tb(error.__traceback__) if frame.filename == __file__]
        summary["failure"] = {"stage": stage, "type": type(error).__name__, "code": code,
                              "scriptLine": frames[-1].lineno if frames else None}
        if page is not None:
            try:
                if page.locator("#access-code").input_value() == "" and page.locator("#app-shell").is_visible():
                    page.screenshot(path=str(out / "failure.png"), full_page=True, animations="disabled")
                    summary["screenshots"].append("failure.png")
            except Exception:
                pass
        return 1
    finally:
        if browser is not None:
            try:
                browser.close()
            except Exception:
                pass
        if app is not None:
            app.close()
        if setup is not None:
            setup.close()
        if playwright is not None:
            playwright.stop()
        private.cleanup()
        summary["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
        print(json.dumps({"result": summary["result"], "checks": len(summary["checks"]),
                          "downloads": len(summary["downloads"]), "screenshots": len(summary["screenshots"]),
                          "failure": summary.get("failure")}), flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
