#!/usr/bin/env python3
"""Focused actual-browser qualification of F5 participation in Control Tower.

The operator activates/registers through the real UI. A separate deterministic
consumer invokes the public agent CLI, then the UI renders the same committed
state. No response interception, injected financial state or hidden store writes
are used. Only safe assertions and screenshots enter --out. The private session,
startup codes, cookies and actor binding are temporary and never exported.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import importlib.util
import json
import os
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
helper_spec = importlib.util.spec_from_file_location("tower_browser_helpers", ROOT / "scripts/test-control-tower.py")
helper = importlib.util.module_from_spec(helper_spec)
helper_spec.loader.exec_module(helper)
LocalProcess, NODE, raw = helper.LocalProcess, helper.NODE, helper.raw


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("output/agent-skill-browser"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    args = parser.parse_args()
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and ROOT / "output" not in out.parents:
        parser.error("Evidence must be under ignored output/ or an external scratch directory")
    out.mkdir(parents=True, exist_ok=True)
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip())
    summary = {
        "schemaVersion": "aftercheck.agent-skill-browser.v1", "sourceRevision": source,
        "workingTreeDirty": dirty, "startedAt": datetime.now(timezone.utc).isoformat(),
        "result": "FAIL", "checks": [], "screenshots": [], "pageErrorCount": 0,
        "blockedRequestCount": 0, "sameOriginRequestCount": 0,
        "nodeVersion": subprocess.run(["node", "--version"], capture_output=True, text=True, check=True).stdout.strip(),
        "playwrightVersion": importlib.metadata.version("playwright"),
        "runtime": "DETERMINISTIC_STANDALONE_CONSUMER", "stateInjection": False,
        "financialExecution": "NOT_EXERCISED_IN_FOCUSED_UI_TEST",
        "publicRpcRequests": 0, "publicTradingApiRequests": 0,
    }
    stage = "initialize"
    setup = app = browser = playwright = page = None
    private = tempfile.TemporaryDirectory(prefix="aftercheck-f5-browser-")
    session = Path(private.name) / "session"
    origin = ""

    def check(name: str, condition: bool, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        summary["checks"].append({"name": name, **facts})

    def view(name: str):
        page.locator('.main-nav [data-view="' + name + '"]').click()
        page.locator("#view-" + name).wait_for(state="visible")

    def command(selector: str):
        nonlocal stage
        stage = "command:" + selector
        with page.expect_response(lambda response: urlsplit(response.url).path == "/api/command", timeout=150000) as event:
            page.locator(selector).click()
        response = event.value
        check("operator_command:" + selector, response.status == 200)
        expect(page.locator("#refresh-state")).to_be_enabled(timeout=150000)
        return response.json().get("result", response.json())

    def state():
        response = page.context.request.get(origin + "/api/state")
        check("authenticated_state", response.status == 200)
        return response.json()

    def screenshot(name: str):
        dismiss = page.locator("#global-message .dismiss")
        if dismiss.is_visible():
            dismiss.click()
        page.evaluate("() => scrollTo(0, 0)")
        check("no_horizontal_overflow:" + name,
              not page.evaluate("document.documentElement.scrollWidth > innerWidth"))
        check("access_code_cleared:" + name, page.locator("#access-code").input_value() == "")
        target = out / (name + ".png")
        page.screenshot(path=str(target), full_page=True, animations="disabled")
        summary["screenshots"].append({"file": target.name,
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest()})

    def process_json(arguments: list[str], name: str, timeout: int = 150):
        nonlocal stage
        stage = name
        result = subprocess.run(NODE + arguments, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        check(name + ":exit", result.returncode == 0, exitCode=result.returncode)
        check(name + ":bounded_response", len(result.stdout.encode()) <= 8_000_000)
        # Do not log stdout/stderr: binding stdout includes a private path.
        return json.loads(result.stdout)

    def invoke_cli(config_file: str, tool: str, arguments: dict | None = None):
        """Independent public adapter process; no financial modules imported."""
        nonlocal stage
        stage = "prelude:" + tool
        request = {"schemaVersion": "aftercheck.agent-tool-request.v1", "tool": tool,
                   "arguments": arguments or {}}
        started = time.time_ns() // 1_000_000
        child = subprocess.Popen(NODE + ["bin/control-tower-agent.mjs", "--config", config_file],
            cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            stdout, _stderr = child.communicate(json.dumps(request) + "\n", timeout=90)
        except subprocess.TimeoutExpired:
            child.kill()
            child.communicate()
            raise RuntimeError("AGENT_BROWSER_PRELUDE_TIMEOUT")
        completed = time.time_ns() // 1_000_000
        check("prelude_exit:" + tool, child.returncode == 0, exitCode=child.returncode)
        check("prelude_bounded_response:" + tool, len(stdout.encode()) <= 8_000_000)
        response = json.loads(stdout)
        check("prelude_contract:" + tool, response["schemaVersion"] == "aftercheck.agent-tool-response.v1"
              and response["interfaceVersion"] == "1" and response["status"] == "CURRENT"
              and response["tool"] == tool and response["executionAuthorized"] is False)
        return {"request": request, "response": response, "processId": child.pid,
                "startedAtMs": started, "completedAtMs": completed}

    def refresh_invocations(count: int):
        nonlocal stage
        stage = "refresh_real_adapter_activity"
        page.locator("#refresh-state").click()
        expect(page.locator('#agent-cards [data-agent-integration="clock"]')).to_contain_text(
            str(count) + " recorded calls", timeout=60000)
        expect(page.locator("#refresh-state")).to_be_enabled(timeout=60000)
        return state()

    try:
        stage = "start_disposable_setup"
        setup = LocalProcess(["scripts/control-tower/setup.mjs", "--session", str(session)], "TOWER_SESSION_READY")
        setup.ready()
        stage = "start_application"
        app = LocalProcess(["bin/control-tower.mjs", "--session", str(session), "--port", "0"], "TOWER_SERVER_READY")
        ready = app.ready()
        origin = ready["url"]
        stage = "launch_browser"
        playwright = sync_playwright().start()
        browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
        summary["browserVersion"] = browser.version
        context = browser.new_context(viewport={"width": 1440, "height": 1024},
                                      service_workers="block", timezone_id="Europe/Bucharest")

        def gate(route):
            if route.request.url.startswith(origin + "/"):
                summary["sameOriginRequestCount"] += 1
                route.continue_()
            else:
                summary["blockedRequestCount"] += 1
                route.abort()

        context.route("**/*", gate)
        page = context.new_page()
        page.set_default_timeout(30000)

        def page_error(_error):
            summary["pageErrorCount"] += 1

        page.on("pageerror", page_error)
        stage = "authenticate"
        page.goto(origin + "/", wait_until="networkidle")
        page.locator("#access-code").fill(ready.pop("accessCode"))
        page.locator("#login-form button[type=submit]").click()
        page.locator("#app-shell").wait_for(state="visible", timeout=30000)
        page.locator("[data-metric=balance]").wait_for(timeout=30000)
        initial = state()
        check("qualified_local_identity", initial["identity"]["source"] == "LOCAL_EVM"
              and initial["identity"]["chainId"] == 31337
              and initial["identity"]["inputAsset"]["decimals"] == 18)
        check("no_invented_integration_before_invocation", all(a.get("integration") is None for a in initial["agents"]))

        view("mandate")
        page.locator("#obligation-payroll-amount").fill("250000")
        page.locator("#obligation-suppliers-amount").fill("100000")
        page.locator("#buffer-amount").fill("50000")
        page.locator("#max-trade-amount").fill("400000")
        command("#save-draft")
        command("#review-draft")
        check("mandate_activated_through_ui", command("#activate-mandate")["reasonCode"] == "MANDATE_ACTIVE_SNAPSHOT_ACCEPTED")
        view("agents")
        command("#register-operations")
        registered = state()
        mandate = registered["capital"]["mandate"]
        clock_before = next(o for o in registered["operations"] if o["actorId"] == "clock")
        policy_digest = clock_before["feedback"]["references"]["policyDigest"]
        check("initial_exact_capacity", registered["capital"]["capacity"]["advisoryAvailableRaw"] == raw(600000))

        # Preserve a real earlier reference-client denial. Later F5 activity must
        # take precedence without deleting or rewriting this response.
        reference_gap = command("#clock-protection-gap")
        check("earlier_reference_gap_is_real", reference_gap["result"]["preflight"]["decision"] == "DENY"
              and reference_gap["result"]["decision"]["decision"] == "DENIED")
        reference_state = state()
        reference_agent = next(a for a in reference_state["agents"] if a["actorId"] == "clock")
        check("reference_response_retained_without_interface_label", reference_agent["result"] is not None
              and reference_agent.get("integration") is None)

        binding = process_json(["scripts/agent-skill/bind.mjs", "--session", str(session), "--agent", "clock",
                                "--demo-protection-gap"], "owner_local_binding")
        prelude = [invoke_cli(binding["configFile"], "get_operation_status")]
        prior = prelude[-1]["response"]
        prelude.append(invoke_cli(binding["configFile"], "propose_swap", {
            "idempotencyKey": "f5-browser-prelude-gap", "expectedLaneRevision": prior["laneRevision"],
            "expectedJournalHead": prior["journalHead"], "preparation": "DEFAULT"}))
        proposed = prelude[-1]["response"]
        prelude.append(invoke_cli(binding["configFile"], "assess_and_reserve", {
            "idempotencyKey": "f5-browser-prelude-denial", "expectedLaneRevision": proposed["laneRevision"],
            "expectedJournalHead": proposed["journalHead"]}))
        refusal = prelude[-1]["response"]
        comparison = refusal["data"]["feedback"]["comparison"]
        check("real_f5_gap_denial_without_reservation", refusal["data"]["result"]["decision"] == "DENIED"
              and refusal["data"]["result"]["reasonCode"] == "F1_PROTECTION_GAP"
              and refusal["data"]["result"]["reservationId"] is None
              and refusal["data"]["reservationCreated"] is False)
        check("independent_gap_quantities", int(comparison["quotedOutput"]["amountRaw"]) >= 396000 * 10 ** 18
              and comparison["ownerMinimum"]["amountRaw"] == raw(396000)
              and comparison["effectiveEncodedMinimum"]["amountRaw"] == raw(388000)
              and comparison["protectionGap"]["amountRaw"] == raw(8000)
              and comparison["observedOutput"]["amountRaw"] is None)
        gap_state = refresh_invocations(len(prelude))
        gap_agent = next(a for a in gap_state["agents"] if a["actorId"] == "clock")
        gap_operation = next(o for o in gap_state["operations"] if o["actorId"] == "clock")
        check("gap_preserves_frozen_owner_and_capacity", gap_state["capital"]["mandate"] == mandate
              and gap_operation["feedback"]["references"]["policyDigest"] == policy_digest
              and gap_operation["reservation"] is None
              and gap_state["capital"]["capacity"]["outstandingRaw"] == "0"
              and gap_state["capital"]["capacity"]["advisoryAvailableRaw"] == raw(600000))
        check("newer_f5_denial_retains_earlier_reference", gap_agent["result"] == reference_agent["result"]
              and gap_agent["integration"]["latestAssessment"]["completionRevision"] >
                  reference_agent["resultContext"]["completedLaneRevision"]
              and gap_agent["integration"]["latestAssessment"]["reasonCode"] == "F1_PROTECTION_GAP")
        card = page.locator('#agent-cards [data-agent="clock"]')
        expect(card.locator(".badge")).to_have_text("Denied")
        expect(card.locator(".agent-next")).to_contain_text("Request fresh preparation or wait; owner policy unchanged")
        expect(card).not_to_contain_text("Not evaluated")
        expect(card).not_to_contain_text("Waiting for first client evaluation")
        expect(card.locator(".agent-facts div").filter(has_text="Capital decision")).to_contain_text("Denied")
        feedback_row = page.locator('#agent-feedback [data-tool-feedback="clock"]')
        expect(feedback_row).to_contain_text("F1 protection gap")
        expect(feedback_row).to_contain_text("Recorded agent tool invocation")
        check("ui_denial_and_newer_tool_response_visible_without_hold", True)
        feedback_row.locator("[data-detail]").click()
        expect(page.locator("#detail-content")).to_contain_text('"reasonCode": "F1_PROTECTION_GAP"')
        expect(page.locator("#detail-content")).to_contain_text('"capitalDecision": "DENIED"')
        page.locator("#close-detail").click()
        check("ui_exact_structured_gap_reason_inspectable", True)
        screenshot("desktop-gap-denied")
        page.set_viewport_size({"width": 390, "height": 844})
        screenshot("mobile-gap-denied")
        page.set_viewport_size({"width": 1440, "height": 1024})
        summary["protectionGap"] = {"reasonCode": "F1_PROTECTION_GAP", "reservationCreated": False,
            "ownerMinimumRaw": raw(396000), "encodedMinimumRaw": raw(388000), "protectionGapRaw": raw(8000),
            "quotedOutputRaw": comparison["quotedOutput"]["amountRaw"], "outstandingRaw": "0",
            "availableRaw": raw(600000), "previousReferenceRetained": True}

        client = process_json(["scripts/agent-skill/consumer.mjs", "--config", binding["configFile"],
            "--mode", "workflow", "--prefix", "f5-browser-clock"], "independent_consumer", timeout=180)
        check("real_independent_consumer_committed", client["runtime"] == "DETERMINISTIC_STANDALONE_CONSUMER"
              and client["status"] == "COMMITTED" and client["executionAuthorized"] is False
              and client["externalExecutionRequested"] is False)
        check("consumer_responded_to_real_gap", any(a["action"] == "REQUEST_FRESH_OWNER_FLOOR_PREPARATION"
              and a["reasonCode"] == "PROTECTION_GAP" and a["ownerMinimumRaw"] == raw(396000)
              and a["encodedMinimumRaw"] == raw(388000) and a["protectionGapRaw"] == raw(8000)
              for a in client["actions"]))
        transcript = prelude + client["transcript"]
        check("consumer_called_all_core_tools", set(x["request"]["tool"] for x in transcript) == {
            "get_capabilities", "get_mandate", "get_capacity", "get_operation_status", "propose_swap", "assess_and_reserve", "get_evidence"})
        check("separate_adapter_processes", len({x["processId"] for x in transcript}) == len(transcript)
              and client["processId"] not in {x["processId"] for x in transcript})

        current = refresh_invocations(len(transcript))
        agent = next(a for a in current["agents"] if a["actorId"] == "clock")
        clock = next(o for o in current["operations"] if o["actorId"] == "clock")
        check("same_frozen_mandate", current["capital"]["mandate"] == mandate)
        check("same_frozen_operation_policy", clock["feedback"]["references"]["policyDigest"] == policy_digest
              and client["policyDigest"] == policy_digest and client["ownerMinimumChanged"] is False
              and clock["feedback"]["comparison"]["ownerMinimum"]["amountRaw"] == raw(396000))
        check("actual_current_hold", clock["reservation"]["state"] == "HELD_UNHANDED"
              and clock["reservation"]["requestedDebitRaw"] == raw(400000)
              and current["capital"]["capacity"]["outstandingRaw"] == raw(400000)
              and current["capital"]["capacity"]["advisoryAvailableRaw"] == raw(200000))
        check("integration_provenance_exact", agent["integration"]["type"] == "LOCAL_JSON_CLI"
              and agent["integration"]["source"] == "ACTUAL_ADAPTER_INVOCATIONS"
              and agent["integration"]["invocationCount"] == len(transcript))
        check("other_strategies_not_mislabeled", all(a.get("integration") is None for a in current["agents"] if a["actorId"] != "clock"))
        tool_events = [e for e in current["activity"] if e["source"] == "AGENT_TOOL_INVOCATION"]
        check("activity_count_matches_real_calls", len(tool_events) == len(transcript), callCount=len(transcript))
        for invocation in transcript:
            event = next(e for e in tool_events if e["detail"]["processId"] == invocation["processId"])
            check("real_tool_event:" + invocation["request"]["tool"],
                  event["kind"] == invocation["request"]["tool"]
                  and event["actorId"] == "clock" and event["operationId"] == clock["operationId"]
                  and event["revision"] == invocation["response"]["laneRevision"]
                  and invocation["startedAtMs"] // 1000 <= event["occurredAt"] <= invocation["completedAtMs"] // 1000
                  and event["detail"]["executionAuthorized"] is False)
        assessments = [e for e in current["activity"] if e["source"] == "CAPITAL"
                   and e["kind"] == "ASSESS_AND_HOLD" and e["actorId"] == "clock"]
        commits = [e for e in assessments if e["decision"] == "ACCEPTED"]
        denials = [e for e in assessments if e["decision"] == "DENIED"]
        check("all_actual_gap_attempts_remain_denied", len(denials) == 3
              and all(e["reasonCode"] == "F1_PROTECTION_GAP" and e["detail"]["reservationId"] is None for e in denials))
        check("tool_invocation_distinct_from_authoritative_commit", len(commits) == 1
              and commits[0]["decision"] == "ACCEPTED"
              and commits[0]["detail"]["reservationId"] == clock["reservation"]["id"]
              and commits[0]["id"] not in {e["id"] for e in tool_events})
        label = page.locator('#agent-cards [data-agent-integration="clock"]')
        expect(label).to_contain_text("Agent tools · Local CLI")
        expect(label).to_contain_text(str(len(transcript)) + " recorded calls")
        expect(label).to_contain_text("Latest tool: Get evidence")
        card = page.locator('#agent-cards [data-agent="clock"]')
        expect(card).to_contain_text("Held · awaiting handoff")
        expect(card).to_contain_text("Await separately authorized handoff")
        expect(card.locator(".agent-facts div").filter(has_text="Capital decision")).to_contain_text("Accepted")
        expect(page.locator('#agent-feedback [data-tool-feedback="clock"]')).to_contain_text("Capital held")
        check("newer_acceptance_supersedes_earlier_reference_denial", agent["result"] == reference_agent["result"]
              and agent["result"]["decision"]["decision"] == "DENIED"
              and agent["integration"]["latestAssessment"]["capitalDecision"] == "ACCEPTED"
              and agent["integration"]["latestAssessment"]["completionRevision"] >
                  agent["resultContext"]["completedLaneRevision"])
        check("ui_current_hold_and_runtime_label", True)
        screenshot("desktop-agents")

        view("overview")
        check("ui_exact_commitment_metric", page.locator('[data-metric="commitments"]').get_attribute("data-raw") == raw(400000))
        visible_ids = page.locator("#activity-stream [data-event-id]").evaluate_all("rows => rows.map(row => row.dataset.eventId)")
        expected_events = list(reversed(current["activity"]))[:18]
        check("ui_activity_is_exact_real_projection", visible_ids == [e["id"] for e in expected_events])
        for event in expected_events:
            row = page.locator('#activity-stream [data-event-id="' + event["id"] + '"]')
            expect(row.locator(".activity-id")).to_contain_text(event["source"])
            expected_time = datetime.fromtimestamp(event["occurredAt"], timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            check("ui_real_event_timestamp", row.locator("time").get_attribute("datetime") == expected_time)
        check("ui_both_activity_sources_visible", any(e["source"] == "CAPITAL" for e in expected_events)
              and any(e["source"] == "AGENT_TOOL_INVOCATION" for e in expected_events))
        screenshot("desktop-overview")
        page.set_viewport_size({"width": 390, "height": 844})
        screenshot("mobile-overview")
        view("agents")
        expect(page.locator('#agent-cards [data-agent-integration="clock"]')).to_contain_text("Local CLI")
        screenshot("mobile-agents")
        check("no_browser_page_errors", summary["pageErrorCount"] == 0)
        check("no_external_browser_requests", summary["blockedRequestCount"] == 0)
        summary["observed"] = {"operationId": clock["operationId"], "mandateId": mandate["id"],
            "policyDigest": policy_digest, "laneRevision": current["revision"], "callCount": len(transcript),
            "preludeCallCount": len(prelude), "consumerCallCount": len(client["transcript"]), "deniedAttempts": len(denials),
            "reservationState": clock["reservation"]["state"], "outstandingRaw": raw(400000),
            "availableRaw": raw(200000), "financialEventId": commits[0]["id"],
            "consumerProcessId": client["processId"], "adapterProcessIds": [x["processId"] for x in transcript]}
        summary["result"] = "PASS"
    except Exception as error:
        # Exception messages may contain private startup paths or browser state.
        summary["failure"] = {"stage": stage, "type": type(error).__name__}
    finally:
        if browser:
            browser.close()
        if playwright:
            playwright.stop()
        if app:
            app.close()
        if setup:
            setup.close()
        private.cleanup()
        summary["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps({"result": summary["result"], "checks": len(summary["checks"]),
                      "failure": summary.get("failure"), "screenshots": len(summary["screenshots"])}))
    return 0 if summary["result"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
