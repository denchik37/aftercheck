#!/usr/bin/env python3
"""Independent acceptance of the F6 retained treasury workspace.

Use the real native application controls, original packages and shared worker.
Financial expectations are fixed raw integers, not values generated from the
renderer under test. The complete inherited public suite remains separate.
The three shortcut downloads below are a subset of its fourteen originals.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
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
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
UNIT = 10 ** 18
VIEWS = ("overview", "mandate", "agents", "operations", "evidence")
EXPECTED = {
    5: (1_000_000, 400_000, 0, 600_000),
    7: (1_000_000, 400_000, 0, 600_000),
    9: (1_000_000, 400_000, 400_000, 200_000),
    11: (1_000_000, 400_000, 400_000, 200_000),
    13: (1_000_000, 400_000, 600_000, 0),
    14: (1_000_000, 400_000, 600_000, 0),
    15: (1_000_000, 400_000, 600_000, 0),
    16: (600_000, 400_000, 200_000, 0),
}

# Only a declared checkpoint error is injected. Every successful result still
# comes from the unchanged real worker. This wrapper exists solely inside a
# fresh isolated acceptance browser and is never part of the public app.
WORKER_FAULT = """(() => {
 const NativeWorker = window.Worker;
 window.__workspaceFault = {armed:false, exercised:0};
 window.Worker = class extends NativeWorker {
   postMessage(message, transfer) {
     if(window.__workspaceFault.armed && message?.task === 'checkpoint') {
       window.__workspaceFault.armed = false;
       window.__workspaceFault.exercised++;
       setTimeout(() => this.dispatchEvent(new MessageEvent('message', {
         data:{id:message.id, ok:false, error:'CONTROLLED_CHECKPOINT_FAILURE'}
       })), 0);
       return;
     }
     return super.postMessage(message, transfer);
   }
 };
})();"""

# Hold one genuine worker reply for a declared interval. The real evaluator's
# complete data is delivered unchanged; no financial result is manufactured.
WORKER_DELAY = """(() => {
 const NativeWorker = window.Worker;
 window.__workspaceDelay = {armed:false, holding:false, exercised:0, actualReplyOk:null, delayMs:1000};
 window.Worker = class extends NativeWorker {
   constructor(...args) {
     super(...args);
     this.addEventListener('message', event => {
       if(this.__heldId === undefined || this.__heldId !== event.data?.id || this.__replyReleased)return;
       event.stopImmediatePropagation();
       const data=event.data;
       window.__workspaceDelay.holding=true;
       window.__workspaceDelay.exercised++;
       window.__workspaceDelay.actualReplyOk=data.ok;
       setTimeout(() => {
         this.__replyReleased=true;
         window.__workspaceDelay.holding=false;
         this.dispatchEvent(new MessageEvent('message',{data}));
       },window.__workspaceDelay.delayMs);
     });
   }
   postMessage(message, transfer) {
     if(window.__workspaceDelay.armed && message?.task === 'checkpoint') {
       window.__workspaceDelay.armed=false;
       this.__heldId=message.id;
     }
     return super.postMessage(message, transfer);
   }
 };
})();"""


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def raw(amount):
    return str(amount * UNIT)


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def list_directory(self, _):
        self.send_error(404)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-revision", required=True)
    parser.add_argument("--out", type=Path, default=Path("output/treasury-workspace"))
    parser.add_argument("--chromium", default=os.environ.get("AFTERCHECK_CHROMIUM_EXECUTABLE"))
    parser.add_argument("--url", help="Actual HTTPS origin; omit for local build/public")
    parser.add_argument("--allow-dirty", action="store_true", help="Explicit interim development run; never release acceptance")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.expected_revision):
        parser.error("--expected-revision must be a full Git SHA")
    if args.url:
        u = urlsplit(args.url)
        if u.scheme != "https" or not u.hostname or u.username or u.password or u.query or u.fragment or u.path not in ("", "/"):
            parser.error("--url must be an HTTPS origin")
    out = args.out.resolve()
    if (out == ROOT or ROOT in out.parents) and ROOT / "output" not in out.parents:
        parser.error("Use ignored output/ or a separate scratch output directory")
    out.mkdir(parents=True, exist_ok=True)
    downloads = out / "downloads"
    downloads.mkdir(exist_ok=True)
    source = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    summary = {
        "schemaVersion": "aftercheck.f6-treasury-workspace-browser.v1", "result": "FAIL",
        "sourceRevision": source, "expectedReleaseRevision": args.expected_revision,
        "workingTreeDirty": dirty, "interimDevelopmentRun": args.allow_dirty,
        "testScriptSha256": sha256(Path(__file__).read_bytes()),
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "acceptanceScope": "PUBLIC_HTTPS" if args.url else "LOCAL_STATIC_BUILD",
        "operatingMode": "RETAINED_EVIDENCE_BROWSER_VERIFICATION",
        "checks": [], "financialExpectations": [], "screenshots": [], "downloads": [], "replays": [],
        "requests": [], "blockedRequests": [], "pageErrors": [], "resourceFailures": [], "controlledFaults": [],
        "criticalTextContrast": [],
        "liveFinancialAcquisition": False, "createsReservations": False, "executionPerformed": False,
        "inheritedSuite": "scripts/test-public-control-tower.py; separately executed, not duplicated in this count",
    }
    stage = "initialize"
    server = browser = context = page = None
    origin = args.url.rstrip("/") if args.url else ""
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("public_acceptance_helpers", ROOT / "scripts/test-public-control-tower.py")
    public = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(public)

    def check(name, condition, **facts):
        nonlocal stage
        stage = name
        if not condition:
            raise AssertionError(name)
        summary["checks"].append({"name": name, **facts})

    def progress(name):
        print(json.dumps({"checkpoint": name, "checks": len(summary["checks"])}), flush=True)

    def history_button(target, sequence):
        button = target.locator(f'button[data-stage="{sequence}"]')
        if not button.is_visible():
            target.locator(f'details:has(button[data-stage="{sequence}"]) > summary').first.click()
        return button

    def checkpoint(target, sequence):
        nonlocal stage
        stage = "checkpoint:" + str(sequence)
        button = history_button(target, sequence)
        button.click()
        expect(button).to_have_attribute("aria-current", "step", timeout=60000)
        expect(button).to_be_enabled(timeout=60000)

    def wait_ready(target, sequence):
        target.wait_for_function("""seq => {
            const button = document.querySelector(`[data-stage="${seq}"]`);
            return button?.getAttribute('aria-current') === 'step' && !button.disabled
                && document.querySelector('[data-metric="balance"]')?.dataset.raw;
        }""", arg=sequence, timeout=60000)

    def route_state(target):
        fragment = urlsplit(target.url).fragment
        view, _, query = fragment.partition("?")
        return {"view": view, **{k: values[0] for k, values in parse_qs(query).items()}}

    def view(target, name, sequence=None):
        target.locator(f'.main-nav [data-view="{name}"]').click()
        expect(target.locator("#view-" + name)).to_be_visible()
        check("native_destination:" + name, route_state(target)["view"] == name)
        if sequence is not None:
            check("destination_preserves_checkpoint:" + name, route_state(target).get("at") == str(sequence))
        expect(target.locator('[data-workspace-summary]')).to_be_visible()

    def archive_operation(target, identifier):
        target.locator('.main-nav [data-view="evidence"]').click()
        archive = target.locator('details.evidence-archive').first
        if not archive.evaluate("el => el.open"):
            archive.locator('summary').first.click()
        target.locator(f'[data-operation="pkg:{identifier}"]').click()

    def metrics(target, sequence, name):
        actual = {}
        for key, amount in zip(("balance", "reserve", "commitments", "available"), EXPECTED[sequence]):
            item = target.locator(f'[data-metric="{key}"]')
            check(name + ":single_metric:" + key, item.count() == 1)
            check(name + ":persistent_metric:" + key, item.locator('xpath=ancestor::*[@data-workspace-summary]').count() == 1)
            actual[key] = item.get_attribute("data-raw")
            check(name + ":exact_" + key, actual[key] == raw(amount), expectedRaw=raw(amount))
        summary["financialExpectations"].append({"checkpoint": sequence, "context": name, "actualRaw": actual})
        # Fixed scenario expectations are independent of the renderer's own
        # partition helper. Proposed Echo demand never enters this balance.
        expected_parts = {"reserve": raw(400000), "available": raw(EXPECTED[sequence][3])}
        if sequence in (9, 11, 13, 14, 15):
            expected_parts["clock"] = raw(400000)
        if sequence in (13, 14, 15, 16):
            expected_parts["tide"] = raw(200000)
        actual_parts = target.locator('[data-workspace-segment]').evaluate_all(
            "items => Object.fromEntries(items.map(el => [el.dataset.workspaceSegment, el.dataset.raw]))")
        check(name + ":independent_exact_balance_partition", actual_parts == expected_parts,
              expectedRaw=expected_parts)
        check(name + ":partition_sums_to_accepted_balance",
              sum(int(value) for value in actual_parts.values()) == int(actual["balance"]))
        rects = target.locator('.workspace-capital-bar rect').evaluate_all(
            "items => items.map(el => ({x: Number(el.getAttribute('x')), width: Number(el.getAttribute('width'))}))")
        check(name + ":capital_graph_exact_contiguous_extent", bool(rects) and rects[0]["x"] == 0
              and all(r["width"] > 0 for r in rects)
              and all(a["x"] + a["width"] == b["x"] for a, b in zip(rects, rects[1:]))
              and rects[-1]["x"] + rects[-1]["width"] == 10000)
        check(name + ":readiness_matches_qualified_checkpoint",
              target.locator('[data-workspace-ready]').count() == (1 if sequence == 16 else 0))
        return actual

    def attention_action(target, action, expected_view, expected_sequence):
        target.locator(f'[data-workspace-action="{action}"]').click()
        wait_ready(target, expected_sequence)
        expect(target.locator("#view-" + expected_view)).to_be_visible()
        check("attention_routes_to_native_context:" + action,
              route_state(target)["view"] == expected_view and route_state(target).get("at") == str(expected_sequence))
        metrics(target, expected_sequence, "attention-" + action)

    def capture(target, name):
        target.evaluate("scrollTo(0, 0)")
        check("no_horizontal_overflow:" + name, target.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        check("topbar_wrapping_stays_inside_its_surface:" + name, target.locator('.topbar').evaluate("""el => {
          const box=el.getBoundingClientRect();return Array.from(el.children).every(child=>{
            const r=child.getBoundingClientRect();return !child.getClientRects().length || (r.top>=box.top-1 && r.bottom<=box.bottom+1);
          });
        }"""))
        path = out / (name + ".png")
        target.screenshot(path=str(path), full_page=True, animations="disabled")
        summary["screenshots"].append({"file": path.name, "sha256": sha256(path.read_bytes()), "viewport": target.viewport_size})
        if name in {"desktop-opening", "desktop-primary-agents", "desktop-primary-protection-gap",
                    "desktop-reconciled-overview", "desktop-1440-overview", "desktop-1440-agents",
                    "mobile-overview", "mobile-agents", "narrow-overview", "narrow-agents",
                    "controlled-pending-checkpoint"}:
            viewport_path = out / (name + "-viewport.png")
            target.screenshot(path=str(viewport_path), full_page=False, animations="disabled")
            summary["screenshots"].append({"file": viewport_path.name, "sha256": sha256(viewport_path.read_bytes()),
                "viewport": target.viewport_size, "captureKind": "ACTUAL_VIEWPORT"})

    def contrast(target, name):
        # A scoped computed-color check for the financial/navigation surfaces,
        # not a claim of a complete accessibility certification.
        selectors = ['[data-metric="balance"] .metric-label', '[data-metric="balance"] .metric-value',
            '[data-metric="available"] .metric-label', '[data-workspace-context]',
            '.workspace-attention h2', '.workspace-attention p', '.workspace-attention .primary',
            '.main-nav [aria-current="page"]']
        # The concise workspace keeps exact source/context in a native disclosure.
        # Open it for the original contrast measurement; restore the initial state.
        source_disclosure = target.locator("details.workspace-source")
        was_open = source_disclosure.evaluate("el => el.open")
        if not was_open:
            source_disclosure.locator("summary").click()
        expect(target.locator("[data-workspace-context]")).to_be_visible()
        # Measure the actual settled design colors. A native navigation action
        # can briefly be midway through the existing finite color transition.
        target.evaluate("""async selectors => {
          const animations=selectors.flatMap(selector => Array.from(document.querySelectorAll(selector)))
            .flatMap(el => el.getAnimations()).filter(a => a.effect?.getTiming().iterations !== Infinity);
          await Promise.allSettled(animations.map(a => a.finished));
        }""", selectors)
        records = target.evaluate("""selectors => {
          const color = value => {
            const parts = value.match(/[\\d.]+/g).map(Number);
            return [parts[0]/255, parts[1]/255, parts[2]/255, parts.length > 3 ? parts[3] : 1];
          };
          const over = (front, back) => front.slice(0,3).map((v,i) => v*front[3]+back[i]*(1-front[3]));
          const lum = rgb => rgb.map(v => v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4)
            .reduce((n,v,i) => n+v*[0.2126,0.7152,0.0722][i],0);
          return selectors.map(selector => {
            const el=document.querySelector(selector); if(!el || !el.getClientRects().length)return null;
            const chain=[]; for(let n=el;n;n=n.parentElement)chain.push(n);
            let bg=[1,1,1]; for(const n of chain.reverse())bg=over(color(getComputedStyle(n).backgroundColor),bg);
            const css=getComputedStyle(el),fg=over(color(css.color),bg),a=lum(fg),b=lum(bg);
            return {selector,color:css.color,backgroundRGB:bg,ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)};
          }).filter(Boolean);
        }""", selectors)
        if not was_open:
            source_disclosure.locator("summary").click()
        check("context_disclosure_state_restored:" + name, source_disclosure.evaluate("el => el.open") == was_open)
        summary["criticalTextContrast"].append({"context": name, "afterFiniteTransitions": True, "records": records})
        check("critical_financial_and_navigation_text_contrast:" + name,
              len(records) == len(selectors) and all(record["ratio"] >= 4.5 for record in records))

    def attach(target_context):
        def gate(route):
            request = route.request
            parsed = urlsplit(request.url)
            record = {"method": request.method, "path": parsed.path}
            if request.url.startswith(origin + "/"):
                summary["requests"].append(record)
                route.continue_()
            else:
                summary["blockedRequests"].append({**record, "host": parsed.hostname})
                route.abort()
        target_context.route("**/*", gate)
        target_context.on("page", lambda p: p.on("pageerror", lambda e: summary["pageErrors"].append(str(e)[:500])))
        target_context.on("response", lambda r: summary["resourceFailures"].append(
            {"status": r.status, "path": urlsplit(r.url).path}) if r.status >= 400 else None)

    def offline_replay(entry, original, browser_result):
        node = shutil.which("node")
        check("independent_node_runtime", node is not None)
        arguments = [sys.executable, "-c", public.OFFLINE_LAUNCHER, node,
            "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "--permission",
            "--allow-fs-read=" + str(ROOT), "--allow-fs-read=" + str(downloads),
            "scripts/control-tower/replay.mjs", entry["kind"], str(original)]
        result = subprocess.run(arguments, cwd=ROOT, capture_output=True, timeout=120, close_fds=True,
            env={"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LANG": "C.UTF-8", "TZ": "UTC"}, stdin=subprocess.DEVNULL)
        (out / (entry["id"] + "-independent.stdout.json")).write_bytes(result.stdout)
        (out / (entry["id"] + "-independent.stderr.txt")).write_bytes(result.stderr)
        check("independent_network_syscalls_denied:" + entry["id"], b"SECCOMP_NETWORK_BLOCKED\n" in result.stderr)
        check("independent_process_success:" + entry["id"], result.returncode == 0)
        independently = json.loads(result.stdout)
        check("complete_browser_cli_equality:" + entry["id"], independently == browser_result)
        check("reproduction_grants_no_current_authority:" + entry["id"], independently["historicalOnly"] is True
              and independently["executionAuthorized"] is False and independently["createsReservation"] is False
              and independently["currentCapacityEstablished"] is False)
        summary["replays"].append({"id": entry["id"], "kind": entry["kind"],
            "inputSha256": sha256(original.read_bytes()), "stdoutSha256": sha256(result.stdout),
            "completeEquality": True, "networkIsolation": "LINUX_SECCOMP", "readOnlyNodePermissions": True})

    try:
        check("exact_source_checkout", source == args.expected_revision)
        check("source_clean_or_explicit_interim", not dirty or args.allow_dirty)
        if not args.url:
            build = ROOT / "build/public"
            server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(build)))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            origin = f"http://127.0.0.1:{server.server_port}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=args.chromium)
            summary["browserVersion"] = browser.version
            context = browser.new_context(viewport={"width": 1920, "height": 1080}, accept_downloads=True,
                                          service_workers="block", timezone_id="Europe/Bucharest")
            attach(context)
            page = context.new_page()
            page.set_default_timeout(30000)
            page.goto(origin + "/", wait_until="domcontentloaded")
            wait_ready(page, 5)
            release_bytes = page.request.get(origin + "/release.json").body()
            release = json.loads(release_bytes)
            summary["buildManifestSha256"] = sha256(release_bytes)
            check("served_exact_source", release["sourceSha"] == args.expected_revision)
            check("served_private_interim_scope_explicit", not release["uncommittedCandidate"] or args.allow_dirty)
            check("persistent_retained_mode", page.locator('.workspace-context-line [data-workspace-mode="retained"]').is_visible())
            check("opens_in_native_overview", page.locator("#view-overview").is_visible())
            check("treasury_responsibility_visible_without_names", "Alex" not in page.locator("body").inner_text()
                  and "payday" in page.locator("body").inner_text().lower())
            check("one_product_shell", page.locator("#experience").count() == 0)
            expect(page.locator('[data-workspace-attention]')).to_be_visible()
            metrics(page, 5, "opening")
            check("fictional_obligations_visible", all(x in page.locator("#view-overview").inner_text() for x in ["250,000", "100,000", "50,000"]))
            capture(page, "desktop-opening")
            contrast(page, "opening")
            for name in VIEWS:
                view(page, name, 5)
                metrics(page, 5, "initial-" + name)
            progress("persistent_native_workspace")

            # The primary operator path uses native contextual calls to action;
            # the recorded-history disclosure is not required for this journey.
            view(page, "overview", 5)
            attention_action(page, "review-mandate", "mandate", 5)
            attention_action(page, "strategies", "agents", 5)
            check("recorded_registration_scope_explicit",
                  page.locator("[data-workspace-onboarding]").count() == 1
                  and "950,000" in page.locator('[data-workspace-requests]').inner_text())
            attention_action(page, "gap", "operations", 7)
            contrast(page, "protection-gap")
            capture(page, "desktop-primary-protection-gap")
            attention_action(page, "fresh", "operations", 9)
            attention_action(page, "echo", "agents", 11)
            attention_action(page, "tide", "agents", 13)
            capture(page, "desktop-primary-agents")
            check("primary_journey_contains_only_treasury_operations",
                  page.locator('[data-workspace-action="adverse"]').count() == 0
                  and page.locator('#operation-select option[value^="pkg:"]').count() == 0)
            attention_action(page, "handoff", "operations", 14)
            attention_action(page, "observe", "operations", 15)
            attention_action(page, "reconcile", "overview", 16)
            contrast(page, "qualified-ready")
            attention_action(page, "verify", "evidence", 16)
            checkpoint(page, 5)
            progress("primary_contextual_workspace_journey")

            # Native recorded history remains accessible without inventing
            # commands that mutate the public application.
            for sequence in (7, 9, 11, 13, 14, 15, 16):
                checkpoint(page, sequence)
                metrics(page, sequence, "history-" + str(sequence))
                check("history_route_records_selected_checkpoint:" + str(sequence), route_state(page).get("at") == str(sequence))
            view(page, "overview", 16)
            check("qualified_ready_explained", "Payday ready" in page.locator("body").inner_text())
            capture(page, "desktop-reconciled-overview")
            final_url = page.url
            page.reload(wait_until="domcontentloaded")
            wait_ready(page, 16)
            check("refresh_restores_exact_route", page.url == final_url)
            metrics(page, 16, "refresh-reconciled")
            view(page, "agents", 16)
            agents_url = page.url
            view(page, "mandate", 16)
            mandate_url = page.url
            page.go_back()
            expect(page.locator("#view-agents")).to_be_visible()
            check("browser_back_restores_native_context", page.url == agents_url)
            metrics(page, 16, "browser-back")
            page.go_forward()
            expect(page.locator("#view-mandate")).to_be_visible()
            check("browser_forward_restores_native_context", page.url == mandate_url)
            progress("history_refresh_and_browser_navigation")

            view(page, "operations", 16)
            checkpoint(page, 7)
            for key, expected in [("quotedOutput", "398784096490231969549054"),
                                  ("ownerMinimum", raw(396000)), ("effectiveEncodedMinimum", raw(388000)),
                                  ("observedOutput", ""), ("protectionGap", raw(8000))]:
                item = page.locator(f'#operation-detail [data-comparison="{key}"]')
                check("denied_exact_comparison:" + key, item.get_attribute("data-raw") == expected)
            capture(page, "desktop-protection-gap")
            detail = page.locator('#operation-detail [data-detail="financial-findings"]')
            detail.click()
            expect(page.locator("#detail-dialog")).to_be_visible()
            check("detail_is_same_treasury_context", page.locator('[data-workspace-summary]').is_visible())
            page.keyboard.press("Escape")
            expect(page.locator("#detail-dialog")).to_be_hidden()
            check("detail_restores_keyboard_focus", detail.evaluate("el => el === document.activeElement"))
            checkpoint(page, 9)
            check("fresh_keeps_owner_minimum", page.locator('#operation-detail [data-comparison="ownerMinimum"]').get_attribute("data-raw") == raw(396000))
            check("fresh_has_correct_encoded_minimum", page.locator('#operation-detail [data-comparison="effectiveEncodedMinimum"]').get_attribute("data-raw") == raw(396000))
            check("fresh_preserves_original_denial", "388,000" in page.locator("#operation-detail").inner_text())
            capture(page, "desktop-fresh-preparation")
            view(page, "agents", 9)
            checkpoint(page, 11)
            capture(page, "desktop-echo-refused")
            checkpoint(page, 13)
            capture(page, "desktop-tide-admitted")
            metrics(page, 13, "admitted-agents")
            check("ordered_demand_is_not_counted_hold", "950,000" in page.locator("#view-agents").inner_text()
                  and page.locator('[data-metric="commitments"]').get_attribute("data-raw") == raw(600000))
            progress("protection_and_shared_capital")

            view(page, "operations", 13)
            before_adverse = metrics(page, 13, "before-adverse")
            archive_operation(page, "adverse")
            expect(page.locator("#operation-detail")).to_contain_text(re.compile("VIOLATION", re.I), timeout=60000)
            check("separate_adverse_identity", "SEPARATE" in page.locator("#operation-detail").inner_text().upper())
            for key, expected in [("quotedOutput", "996997017979937173"), ("ownerMinimum", "996000000000000000"),
                                  ("effectiveEncodedMinimum", "990000000000000000"), ("observedOutput", "991059641994297716")]:
                check("adverse_exact_comparison:" + key,
                      page.locator(f'#operation-detail [data-comparison="{key}"]').get_attribute("data-raw") == expected)
            check("adverse_selection_in_route", route_state(page).get("op") == "pkg:adverse")
            metrics(page, 13, "adverse-keeps-treasury")
            capture(page, "desktop-separate-adverse")
            page.reload(wait_until="domcontentloaded")
            wait_ready(page, 13)
            expect(page.locator("#operation-detail")).to_contain_text(re.compile("VIOLATION", re.I), timeout=60000)
            check("refresh_restores_adverse_selection", page.locator("#operation-select").input_value() == "pkg:adverse")
            metrics(page, 13, "adverse-refresh-keeps-treasury")
            page.locator("#operation-select").select_option("op:clock")
            checkpoint(page, 15)
            metrics(page, 15, "receipt-held")
            check("receipt_waits_for_snapshot", "snapshot" in page.locator("#operation-detail").inner_text().lower())
            capture(page, "desktop-outcome-held")
            checkpoint(page, 16)
            metrics(page, 16, "qualified-reconciliation")
            capture(page, "desktop-settled-operation")
            progress("separate_adverse_receipt_and_reconciliation")

            view(page, "evidence", 16)
            catalog = page.request.get(origin + "/demo-evidence/catalog.json").json()
            for identifier in ("clock-settled", "payday-capital", "clock-conformance"):
                entry = next(p for p in catalog["packages"] if p["id"] == identifier)
                replay = page.locator(f'[data-workspace-replay="{identifier}"]')
                download = page.locator(f'[data-workspace-download="{identifier}"]')
                check("operator_verification_shortcut:" + identifier, replay.count() == 1 and download.count() == 1)
                with page.expect_download() as downloaded:
                    download.click()
                original = downloads / (identifier + "-original.json")
                downloaded.value.save_as(original)
                check("shortcut_original_exact_bytes:" + identifier,
                      len(original.read_bytes()) == entry["bytes"] and sha256(original.read_bytes()) == entry["sha256"])
                replay.click()
                expect(page.locator("#replay-status")).to_have_attribute("data-state", "reproduced", timeout=60000)
                with page.expect_download() as downloaded:
                    page.locator("#download-replay").click()
                report_path = downloads / (identifier + "-browser-report.json")
                downloaded.value.save_as(report_path)
                result = json.loads(report_path.read_bytes())
                offline_replay(entry, original, result)
                summary["downloads"].append({"id": identifier, "originalSha256": sha256(original.read_bytes()),
                    "browserReportSha256": sha256(report_path.read_bytes())})
            capture(page, "desktop-evidence-reproduced")
            progress("actual_operator_shortcut_downloads_and_replay")

            # Reset affects viewing only. No public POST, registration, hold,
            # financial acquisition or execution request is permitted.
            page.locator("#reset-view").click()
            wait_ready(page, 5)
            metrics(page, 5, "viewing-reset")
            check("reset_restores_overview", page.locator("#view-overview").is_visible())
            check("reset_clears_previous_replay_download", page.locator("#download-replay").is_disabled())
            check("reset_has_no_financial_command", all(r["method"] == "GET" for r in summary["requests"]))
            page.locator('.main-nav [data-view="mandate"]').focus()
            page.keyboard.press("Tab")
            check("keyboard_focus_visible", page.locator('.main-nav [data-view="agents"]').evaluate("el => { const s=getComputedStyle(el); return el === document.activeElement && (s.outlineStyle !== 'none' || s.boxShadow !== 'none'); }"))
            page.keyboard.press("Enter")
            expect(page.locator("#view-agents")).to_be_visible()
            for label, dimensions in [("desktop-1440", {"width":1440,"height":1000}),
                                      ("mobile", {"width":390,"height":844}),
                                      ("narrow", {"width":320,"height":844})]:
                page.set_viewport_size(dimensions)
                for name in VIEWS:
                    view(page, name, 5)
                    capture(page, label + "-" + name)
            page.emulate_media(reduced_motion="reduce")
            view(page, "agents", 5)
            check("reduced_motion_navigation_functional", page.locator("#view-agents").is_visible())
            progress("responsive_keyboard_and_viewing_reset")

            # Visiting a favorable route before the original input arrives
            # cannot establish a financial result. Release the actual held
            # request and let the genuine worker complete its work afterward.
            delayed = browser.new_context(viewport={"width":1440,"height":1000}, service_workers="block")
            attach(delayed)
            capital = next(p for p in catalog["packages"] if p["id"] == "payday-capital")
            capital_url = origin + "/" + capital["path"]
            held = []
            delayed.route(capital_url, lambda route: held.append(route))
            delayed_page = delayed.new_page()
            delayed_page.goto(origin + "/#overview?at=16&op=op%3Aclock", wait_until="domcontentloaded")
            for _ in range(100):
                if held:
                    break
                delayed_page.wait_for_timeout(20)
            check("delayed_original_request_exercised", len(held) == 1)
            check("loading_route_has_no_favorable_headline", "payday ready" not in delayed_page.locator('[data-workspace-attention]').inner_text().lower())
            check("loading_route_has_no_fabricated_financial_values",
                  delayed_page.locator('#capital-metrics [data-raw]').count() == 0)
            held[0].continue_()
            wait_ready(delayed_page, 16)
            metrics(delayed_page, 16, "delayed-original-recovery")
            summary["controlledFaults"].append({"kind":"DELAYED_ORIGINAL_CAPITAL_RESPONSE","scope":"ISOLATED_BROWSER_ROUTE","recovery":"PASS"})
            delayed.close()

            # A formerly qualified Ready result cannot remain a favorable
            # conclusion while the next actual worker result is pending.
            pending = browser.new_context(viewport={"width":1440,"height":1000}, service_workers="block")
            attach(pending)
            pending.add_init_script(WORKER_DELAY)
            pending_page = pending.new_page()
            pending_page.goto(origin + "/#overview?at=16&op=op%3Aclock", wait_until="domcontentloaded")
            wait_ready(pending_page, 16)
            metrics(pending_page, 16, "before-delayed-real-reply")
            pending_page.evaluate("__workspaceDelay.armed = true")
            history_button(pending_page, 7).click()
            pending_page.wait_for_function("() => __workspaceDelay.holding === true", timeout=60000)
            check("genuine_checkpoint_reply_is_held", pending_page.evaluate(
                  "__workspaceDelay.exercised === 1 && __workspaceDelay.actualReplyOk === true"))
            attention = pending_page.locator('[data-workspace-attention]')
            check("pending_real_reply_clears_all_favorable_attention",
                  pending_page.locator('[data-workspace-ready]').count() == 0
                  and pending_page.locator('.workspace-attention.pass').count() == 0
                  and "payday ready" not in attention.inner_text().lower())
            check("pending_real_reply_explains_checking", "Checking" in attention.inner_text()
                  and attention.get_attribute("data-pending") == "true")
            check("pending_context_retains_explicit_last_accepted_position",
                  pending_page.locator('[data-metric="balance"]').get_attribute("data-raw") == raw(600000)
                  and "last accepted" in attention.inner_text().lower())
            capture(pending_page, "controlled-pending-checkpoint")
            wait_ready(pending_page, 7)
            metrics(pending_page, 7, "after-delayed-real-reply")
            check("actual_reply_restores_normal_attention", attention.get_attribute("data-pending") is None)
            checkpoint(pending_page, 16)
            metrics(pending_page, 16, "qualified-state-after-delivery-recovery")
            summary["controlledFaults"].append({"kind":"GENUINE_WORKER_REPLY_DELAY", "delayMs":1000,
                "scope":"ISOLATED_TEST_WRAPPER_WITH_UNCHANGED_ACTUAL_REPLY", "recovery":"PASS"})
            pending.close()

            # A failed recomputation following qualified readiness clears all
            # stale favorable summary/findings. It must not be rescued by the
            # selected route name or a prior successful report download.
            failed = browser.new_context(viewport={"width":1440,"height":1000}, service_workers="block")
            failed.add_init_script(WORKER_FAULT)
            attach(failed)
            failed_page = failed.new_page()
            failed_page.goto(origin + "/#overview?at=16&op=op%3Aclock", wait_until="domcontentloaded")
            wait_ready(failed_page, 16)
            failed_page.evaluate("__workspaceFault.armed = true")
            history_button(failed_page, 7).click()
            expect(failed_page.locator("#global-message")).to_contain_text("CONTROLLED_CHECKPOINT_FAILURE", timeout=60000)
            check("worker_failure_actually_exercised", failed_page.evaluate("__workspaceFault.exercised") == 1)
            check("failed_checkpoint_clears_ready_headline", "payday ready" not in failed_page.locator('[data-workspace-attention]').inner_text().lower())
            check("failed_checkpoint_clears_stale_metrics", failed_page.locator('#capital-metrics [data-raw]').count() == 0)
            check("failed_checkpoint_disables_stale_report", failed_page.locator("#download-replay").is_disabled())
            view(failed_page, "operations")
            check("failed_checkpoint_clears_canonical_operation", failed_page.locator('#operation-detail [data-comparison]').count() == 0)
            capture(failed_page, "controlled-checkpoint-failure")
            checkpoint(failed_page, 7)
            metrics(failed_page, 7, "checkpoint-failure-recovery")
            summary["controlledFaults"].append({"kind":"DECLARED_WORKER_CHECKPOINT_ERROR","scope":"ISOLATED_TEST_WRAPPER","recovery":"PASS"})
            failed.close()

            # Corrupt only the separately selected original response in this
            # context. The accepted treasury remains scoped to its own record;
            # no previous financial result substitutes for the rejected case.
            tampered = browser.new_context(viewport={"width":1440,"height":1000}, service_workers="block")
            attach(tampered)
            adverse_entry = next(p for p in catalog["packages"] if p["id"] == "adverse")
            adverse_url = origin + "/" + adverse_entry["path"]
            fault_count = []
            def corrupt(route):
                fault_count.append(True)
                route.fulfill(status=200, content_type="application/json", body=b'{"tampered":true}')
            tampered.route(adverse_url, corrupt)
            tampered_page = tampered.new_page()
            tampered_page.goto(origin + "/#operations?at=16&op=op%3Aclock", wait_until="domcontentloaded")
            wait_ready(tampered_page, 16)
            archive_operation(tampered_page, "adverse")
            expect(tampered_page.locator("#operation-detail")).to_contain_text("Selected operation unavailable", timeout=60000)
            check("tampered_case_response_exercised", len(fault_count) == 1)
            check("tampered_case_clears_previous_result", tampered_page.locator('#operation-detail [data-comparison]').count() == 0)
            check("tampered_case_disables_report_download", tampered_page.locator("#download-replay").is_disabled())
            metrics(tampered_page, 16, "tampered-case-keeps-separate-treasury")
            capture(tampered_page, "tampered-adverse-case-rejected")
            tampered.unroute(adverse_url, corrupt)
            tampered_page.locator("#operation-select").select_option("op:clock")
            archive_operation(tampered_page, "adverse")
            expect(tampered_page.locator("#operation-detail")).to_contain_text(re.compile("VIOLATION", re.I), timeout=60000)
            summary["controlledFaults"].append({"kind":"ORIGINAL_ADVERSE_PACKAGE_HASH_MISMATCH","scope":"ISOLATED_BROWSER_RESPONSE","recovery":"PASS"})
            tampered.close()
            progress("loading_rejection_stale_clearing_and_recovery")

            check("no_uncaught_page_errors", not summary["pageErrors"])
            check("no_unexpected_browser_requests", not summary["blockedRequests"])
            check("no_missing_workspace_assets", not summary["resourceFailures"])
            check("public_requests_read_only", all(r["method"] == "GET" for r in summary["requests"]))
            check("served_build_unchanged_during_acceptance", page.request.get(origin + "/release.json").body() == release_bytes)
            check("test_script_unchanged_during_acceptance", sha256(Path(__file__).read_bytes()) == summary["testScriptSha256"])
            check("source_identity_unchanged_during_acceptance", subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip() == source)
            summary["result"] = "PASS"
            browser.close()
            browser = None
    except Exception as error:
        summary["failure"] = {"stage": stage, "type": type(error).__name__,
            "code": str(error) if re.fullmatch(r"[A-Z_]{3,100}", str(error)) else None,
            "message": str(error)[:2000],
            "scriptLine": next((frame.lineno for frame in reversed(traceback.extract_tb(error.__traceback__)) if frame.filename == __file__), None)}
        # A screenshot is public retained UI only; it contains no local auth.
        if page:
            try:
                page.screenshot(path=str(out / "failure.png"), full_page=True)
            except Exception:
                pass
    finally:
        if browser:
            try:
                browser.close()
            except Exception:
                pass
        if server:
            server.shutdown()
            server.server_close()
        summary["finishedAt"] = datetime.now(timezone.utc).isoformat()
        (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps({"result": summary["result"], "checks": len(summary["checks"]),
        "downloads": len(summary["downloads"]), "replays": len(summary["replays"]),
        "failure": summary.get("failure")}))
    return 0 if summary["result"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
