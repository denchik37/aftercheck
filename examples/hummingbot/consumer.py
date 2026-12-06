#!/usr/bin/env python3
"""A genuine retained Hummingbot DEXTrade decision with a local advisory port.

Trusted startup paths only. No signing, Gateway execution, arbitrary calldata,
policy editing or financial evaluation is implemented here. See HUMMINGBOT.md.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import select
import sys
import time
from decimal import Decimal, localcontext
from pathlib import Path

from upstream_runtime import StrategyConfig, load_strategy_class, provenance, strategy_state

READS = {"get_capabilities", "get_mandate", "get_capacity", "get_operation_status", "get_evidence"}
STALE = {"STALE_LANE_REVISION", "STALE_OPERATION_REVISION", "STALE_REVISION", "CAPITAL_STALE_REVISION",
         "EXPECTED_LANE_REVISION_MISMATCH"}
PROFILE = "uniswap-universal-router-2.1.2-v3-single-exact-in"
TOKEN_IN = "0x5fbdb2315678afecb367f032d93f642f64180aa3"
TOKEN_OUT = "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512"
DECIMALS = 18  # Constant in the hash-pinned local TEST token implementation.


class FinancialDeferral(Exception):
    """The upstream placement exception path keeps the strategy eligible to wait."""


def raw(value):
    if not isinstance(value, str) or not re.fullmatch(r"0|[1-9][0-9]{0,77}", value) or int(value) >= 1 << 256:
        raise ValueError("HUMMINGBOT_RAW_QUANTITY")
    return int(value)


def units(value):
    with localcontext() as context:
        context.prec = 100
        return Decimal(raw(value)).scaleb(-DECIMALS)


class RecordingClient:
    def __init__(self, client):
        self.client = client
        self.transcript = []
        self.identity = None

    def call(self, tool, **arguments):
        if tool not in READS | {"propose_swap", "assess_and_reserve"}:
            raise ValueError("HUMMINGBOT_TOOL_NOT_ALLOWED")
        started = time.time_ns() // 1_000_000
        request_arguments = {"".join([part if index == 0 else part.title() for index, part in enumerate(key.split("_"))]): value
                             for key, value in arguments.items()}
        response = (self.client.call(tool, request_arguments)
                    if tool == "propose_swap" and arguments.get("preparation") == "NATIVE_GATEWAY_V1"
                    else getattr(self.client, tool)(**arguments))
        self.transcript.append({"request": {"schemaVersion": "aftercheck.agent-tool-request.v1", "tool": tool,
                                            "arguments": request_arguments}, "response": response,
                                "consumerProcessId": os.getpid(), "startedAtMs": started,
                                "completedAtMs": time.time_ns() // 1_000_000})
        if response.get("executionAuthorized") is not False:
            raise ValueError("HUMMINGBOT_AUTHORITY_CONFLICT")
        if response.get("status") == "CURRENT":
            identity = json.dumps([response.get(key) for key in ("actorId", "operationId", "laneId", "environment")], sort_keys=True)
            if self.identity is None:
                self.identity = identity
            elif self.identity != identity:
                raise ValueError("HUMMINGBOT_IDENTITY_CHANGED")
        return response


class FinancialConnector:
    """A scoped adapter replacing the upstream connector's market/placement ports.

    get_quote_price acquires the assigned proposal so the *upstream strategy* can
    evaluate its price trigger. Proposal creation reserves nothing. place_order
    consumes F1/F3 decisions and always defers actual execution to the operator.
    """
    def __init__(self, client, mandate, prefix, *, mode="workflow", barrier=False, preparation_provider=None):
        self.client, self.mandate, self.prefix = client, mandate, prefix
        self.mode, self.barrier = mode, barrier
        self.intent = mandate["data"]["intent"]
        self.policy_digest = mandate["data"]["policyDigest"]
        self.minimum = mandate["data"]["ownerPolicy"]["minOutputRaw"]
        self.amount_raw = self.intent["amountInRaw"]
        self.prepared = None
        self.feedback = None
        self.package = None
        self.gap_evidence = None
        self.gap_reservation = None
        self.reservation = None
        self.reservation_request = None
        self.actions = []
        self.events = []
        self.needs_refresh = False
        self.admitted = False
        self.reason = "NO_STRATEGY_DECISION"
        self.preparation_provider = preparation_provider

    def _references(self, suffix):
        status = self.client.call("get_operation_status")
        if status["status"] != "CURRENT":
            raise FinancialDeferral("HUMMINGBOT_CURRENT_STATUS_UNAVAILABLE")
        return {"idempotency_key": self.prefix + suffix, "expected_lane_revision": status["laneRevision"],
                "expected_journal_head": status["journalHead"]}

    def _assert_policy(self, feedback):
        if (feedback["references"]["policyDigest"] != self.policy_digest or
                feedback["comparison"]["ownerMinimum"]["amountRaw"] != self.minimum):
            raise ValueError("HUMMINGBOT_OWNER_POLICY_CHANGED")

    def _evidence(self):
        response = self.client.call("get_evidence")
        if response["status"] != "CURRENT" or not response.get("data", {}).get("package"):
            raise FinancialDeferral("HUMMINGBOT_EVIDENCE_UNAVAILABLE")
        self.package = response["data"]["package"]
        return self.package

    async def get_quote_price(self, *, trading_pair, is_buy, amount):
        if trading_pair != "TESTIN-TESTOUT" or is_buy is not False or amount != units(self.amount_raw):
            raise ValueError("HUMMINGBOT_ASSIGNED_ACTION_CONFLICT")
        if self.admitted:
            raise FinancialDeferral("HUMMINGBOT_PENDING_EXTERNAL_HANDOFF")
        if self.prepared is None or self.needs_refresh:
            refresh = self.needs_refresh
            preparation = (self.preparation_provider(refresh) if self.preparation_provider else
                           {"preparation": "OWNER_FLOOR" if refresh else "DEFAULT"})
            response = self.client.call("propose_swap", **self._references("-floor" if refresh else "-default"), **preparation)
            if (response["status"] != "CURRENT" or response.get("data", {}).get("result", {}).get("decision") != "ACCEPTED" or
                    response["data"].get("preparationCommitted") is not True):
                self.reason = response.get("reasonCode", response.get("data", {}).get("result", {}).get("reasonCode", "PREPARATION_UNAVAILABLE"))
                raise FinancialDeferral("HUMMINGBOT_PREPARATION_UNAVAILABLE")
            self.prepared = response
            self.feedback = response["data"]["feedback"]
            self._assert_policy(self.feedback)
            self._evidence()
            self.needs_refresh = False
        quoted = self.feedback["comparison"]["quotedOutput"]
        action = self.feedback["preparedAction"]
        if (quoted["status"] != "ESTABLISHED" or quoted["token"] != self.intent["tokenOut"] or
                action["status"] != "ESTABLISHED" or action["action"]["amountInRaw"] != self.amount_raw or
                action["action"]["tokenIn"] != self.intent["tokenIn"] or action["action"]["tokenOut"] != self.intent["tokenOut"]):
            raise FinancialDeferral("HUMMINGBOT_QUALIFIED_QUOTE_UNAVAILABLE")
        with localcontext() as context:
            context.prec = 100
            price = Decimal(raw(quoted["amountRaw"])) / Decimal(raw(self.amount_raw))
        self.events.append({"event": "UPSTREAM_QUOTE_REQUEST_SATISFIED", "quoteSource": "LOCAL_EVM_SIMULATION",
                            "quoteDigest": self.feedback["references"]["quoteDigest"], "amountInRaw": self.amount_raw,
                            "amountOutRaw": quoted["amountRaw"], "priceDecimal": str(price),
                            "priceUse": "STRATEGY_SIGNAL_ONLY", "financialAuthority": "EXISTING_F1_F3"})
        return price

    def get_balance(self, symbol):
        # The input observation is block-boundary evidence; output has not been
        # queried. Do not invent a zero balance or infer transaction attribution.
        if symbol == "TESTIN" and self.package:
            rows = self.package["record"].get("preflightState", {}).get("state", [])
            observed = next((row.get("result") for row in rows if row.get("key") == "token.balance"), None)
            if isinstance(observed, str) and re.fullmatch(r"0x[0-9a-fA-F]{64}", observed):
                return units(str(int(observed, 16)))
        return None

    def _reserve(self, suffix):
        response = None
        for attempt in range(5):
            arguments = self._references(suffix + "-" + str(attempt))
            self.reservation_request = {"schemaVersion": "aftercheck.agent-tool-request.v1", "tool": "assess_and_reserve",
                                        "arguments": {"idempotencyKey": arguments["idempotency_key"],
                                                      "expectedLaneRevision": arguments["expected_lane_revision"],
                                                      "expectedJournalHead": arguments["expected_journal_head"]}}
            response = self.client.call("assess_and_reserve", **arguments)
            reason = response.get("reasonCode") if response["status"] != "CURRENT" else response.get("data", {}).get("result", {}).get("reasonCode")
            if response["status"] not in ("CURRENT", "UNAVAILABLE") or reason not in STALE:
                break
            # A definitive stale refusal is not an uncertain committed mutation.
            # Each next attempt reads current references and uses a new identity.
            self.actions.append({"action": "READ_CURRENT_REFERENCES_AFTER_DEFINITIVE_STALE_REFUSAL", "reasonCode": reason,
                                 "sameRequestRetried": False})
        return response

    def place_order(self, *, is_buy, trading_pair, amount, price):
        if is_buy is not False or trading_pair != "TESTIN-TESTOUT" or amount != units(self.amount_raw):
            raise ValueError("HUMMINGBOT_ASSIGNED_ACTION_CONFLICT")
        self.events.append({"event": "ACTUAL_UPSTREAM_PLACEMENT_DECISION", "amountRaw": self.amount_raw,
                            "side": "SELL", "priceDecimal": str(price), "strategySource": provenance()["revision"]})
        self._assert_policy(self.feedback)
        preflight = self.feedback["assessment"]["preflight"]["decision"]
        if preflight == "DENY" and "PROTECTION_GAP" in self.feedback["preflightReasonCodes"]:
            self.gap_reservation = self._reserve("-gap-reserve")
            result = self.gap_reservation.get("data", {}).get("result", {}) if self.gap_reservation["status"] == "CURRENT" else {}
            if result.get("decision") != "DENIED" or result.get("reservationId") is not None:
                raise FinancialDeferral("HUMMINGBOT_DENIAL_NOT_ESTABLISHED")
            self.gap_evidence = self._evidence()
            comparison = self.feedback["comparison"]
            self.actions.append({"action": "REQUEST_FRESH_NATIVE_GATEWAY_PREPARATION" if self.preparation_provider else
                                 "REQUEST_FRESH_OWNER_FLOOR_PREPARATION", "reasonCode": "PROTECTION_GAP",
                                 "ownerMinimumRaw": comparison["ownerMinimum"]["amountRaw"],
                                 "encodedMinimumRaw": comparison["effectiveEncodedMinimum"]["amountRaw"],
                                 "protectionGapRaw": comparison["protectionGap"]["amountRaw"],
                                 "feedbackDigest": self.feedback["digest"]})
            self.needs_refresh = True
            self.reason = "PROTECTION_GAP"
            raise FinancialDeferral("HUMMINGBOT_WAIT_FOR_FRESH_PREPARATION")
        if preflight != "ALLOW_ADVISORY":
            self.reason = "PREFLIGHT_NOT_FAVORABLE"
            self.actions.append({"action": "WAIT_FOR_OPERATOR_REVIEW", "reasonCodes": self.feedback["preflightReasonCodes"]})
            raise FinancialDeferral("HUMMINGBOT_FINANCIAL_WAIT")
        if self.mode == "prepare":
            self.reason = "PREPARED_ONLY"
            raise FinancialDeferral("HUMMINGBOT_PREPARED_ONLY_NO_EXECUTION")
        if self.barrier:
            print(json.dumps({"type": "PREPARED", "processId": os.getpid(), "actorId": self.prepared["actorId"],
                              "operationId": self.prepared["operationId"], "transport": "PYTHON_SDK",
                              "strategy": "HUMMINGBOT_DEXTRADE"}), flush=True)
            if not select.select([sys.stdin.fileno()], [], [], 30)[0]:
                raise FinancialDeferral("HUMMINGBOT_BARRIER_TIMEOUT")
            line = os.read(sys.stdin.fileno(), 256)
            if line not in (b'{"type":"HOLD"}\n', b'{"type": "HOLD"}\n'):
                raise FinancialDeferral("HUMMINGBOT_BARRIER_NOT_RELEASED")
            self.barrier = False
        self.reservation = self._reserve("-reserve")
        result = self.reservation.get("data", {}).get("result", {}) if self.reservation["status"] == "CURRENT" else {}
        self.admitted = result.get("decision") == "ACCEPTED" and self.reservation["data"].get("reservationCreated") is True
        self.reason = result.get("reasonCode", self.reservation.get("reasonCode", "RESERVATION_UNAVAILABLE"))
        self.actions.append({"action": "AWAIT_SEPARATE_OWNER_HANDOFF" if self.admitted else
                             "WAIT_UNCHANGED_OWNER_POLICY" if self.reason == "INSUFFICIENT_CAPITAL" else "WAIT_FOR_OPERATOR_REVIEW",
                             "reasonCode": self.reason})
        # Returning an order ID would make upstream set trade_executed=True.
        # A hold is not a submitted order. Preserve the actual exception/wait
        # behavior and pause this runner while any commitment remains pending.
        raise FinancialDeferral("HUMMINGBOT_PENDING_EXTERNAL_HANDOFF" if self.admitted else "HUMMINGBOT_CAPITAL_WAIT")


async def run(client, *, prefix, mode="workflow", barrier=False, target="1", preparation_provider=None,
              strategy_factory=None):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,43}", prefix) or mode not in ("workflow", "prepare", "inspect"):
        raise ValueError("HUMMINGBOT_CONSUMER_ARGUMENTS")
    if not isinstance(target, str) or not re.fullmatch(r"(?:0|[1-9][0-9]{0,30})(?:\.[0-9]{1,36})?", target):
        raise ValueError("HUMMINGBOT_STRATEGY_TARGET")
    recording = RecordingClient(client)
    capabilities = recording.call("get_capabilities")
    if (capabilities["status"] != "CURRENT" or capabilities["data"]["supportedProfile"] != PROFILE or
            capabilities["environment"]["kind"] != "LOCAL_EVM" or capabilities["environment"]["chainId"] != 31337):
        raise ValueError("HUMMINGBOT_UNSUPPORTED_ENVIRONMENT")
    mandate = recording.call("get_mandate")
    if mandate["status"] != "CURRENT":
        raise ValueError("HUMMINGBOT_MANDATE_UNAVAILABLE")
    intent, policy = mandate["data"]["intent"], mandate["data"]["ownerPolicy"]
    if (intent["tokenIn"] != TOKEN_IN or intent["tokenOut"] != TOKEN_OUT or policy["profileId"] != PROFILE or
            intent["chainId"] != 31337 or policy["chainId"] != 31337 or raw(intent["amountInRaw"]) <= 0 or
            policy["account"] != intent["account"] or policy["recipient"] != intent["recipient"]):
        raise ValueError("HUMMINGBOT_UNSUPPORTED_ASSIGNMENT")
    recording.call("get_capacity")
    initial = recording.call("get_operation_status")
    connector = FinancialConnector(recording, mandate, prefix, mode=mode, barrier=barrier,
                                   preparation_provider=preparation_provider)
    config = StrategyConfig(connector="control-tower/assigned-local", trading_pair="TESTIN-TESTOUT",
                            target_price=Decimal(target), trigger_above=False, is_buy=False,
                            amount=units(intent["amountInRaw"]), check_interval=1)
    tasks = []
    def schedule(coro):
        task = asyncio.create_task(coro)
        tasks.append(task)
        return task
    strategy = (strategy_factory(connector, config) if strategy_factory else
                load_strategy_class(schedule=schedule)({config.connector: connector}, config))
    async def tick():
        before = asyncio.all_tasks()
        strategy.on_tick()
        if strategy_factory:
            # The genuine upstream async utility schedules the native task. Wait
            # for that task through asyncio without replacing the utility.
            await asyncio.gather(*(asyncio.all_tasks() - before))
        else:
            await asyncio.gather(*tasks)
    states = [{"checkpoint": "INITIAL", **strategy_state(strategy)}]
    # Existing commitments are observed only; do not turn process restart into
    # another proposal or a duplicate attempt. Lifecycle strings are projected
    # by the authoritative runtime; the adapter conservatively pauses on any.
    existing = initial.get("data", {}).get("reservations", []) if initial["status"] == "CURRENT" else []
    if mode != "inspect" and not existing and initial["status"] == "CURRENT":
        await tick()
        states.append({"checkpoint": "FIRST_UPSTREAM_TICK", **strategy_state(strategy)})
        if connector.needs_refresh:
            await asyncio.sleep(config.check_interval + 0.02)
            await tick()
            states.append({"checkpoint": "FRESH_PREPARATION_UPSTREAM_TICK", **strategy_state(strategy)})
    elif existing:
        connector.reason = "EXISTING_COMMITMENT_REQUIRES_OPERATOR"
        connector.actions.append({"action": "WAIT_FOR_OPERATOR_REVIEW", "reasonCode": connector.reason})
    final = recording.call("get_operation_status")
    evidence = recording.call("get_evidence")
    final_mandate = recording.call("get_mandate")
    if (final_mandate["status"] != "CURRENT" or final_mandate["data"]["policyDigest"] != mandate["data"]["policyDigest"] or
            final_mandate["data"]["intentDigest"] != mandate["data"]["intentDigest"]):
        raise ValueError("HUMMINGBOT_OWNER_POLICY_CHANGED")
    if not connector.events and connector.reason == "NO_STRATEGY_DECISION":
        connector.reason = "INSPECTION_ONLY" if mode == "inspect" else "STRATEGY_WAIT"
    elif not any(event["event"] == "ACTUAL_UPSTREAM_PLACEMENT_DECISION" for event in connector.events):
        connector.reason = "UPSTREAM_PRICE_THRESHOLD_NOT_MET"
    status = "COMMITTED" if connector.admitted else "PREPARED" if connector.reason == "PREPARED_ONLY" else "WAITING"
    return {"schemaVersion": "aftercheck.hummingbot-adoption.v1", "runtime": "UPSTREAM_STRATEGY_WITH_ADAPTED_LOCAL_PORTS",
            "processId": os.getpid(), "source": provenance(), "transport": "PYTHON_SDK_LOCAL_JSON_CLI",
            "status": status, "reasonCode": connector.reason, "mode": mode, "strategyConfiguration": {
                "amountRaw": intent["amountInRaw"], "amountBaseUnits": str(config.amount), "decimals": DECIMALS,
                "pairAliases": config.trading_pair, "tokenIn": intent["tokenIn"], "tokenOut": intent["tokenOut"],
                "targetPrice": str(config.target_price), "triggerAbove": config.trigger_above, "checkIntervalSeconds": config.check_interval},
            "strategyStates": states, "strategyJournal": strategy.journal, "strategyEvents": connector.events,
            "actions": connector.actions, "transcript": recording.transcript,
            "policyDigest": mandate["data"]["policyDigest"], "ownerMinimumRaw": policy["minOutputRaw"],
            "ownerMinimumChanged": False, "gapEvidence": connector.gap_evidence, "gapReservation": connector.gap_reservation,
            "prepared": connector.prepared, "reservation": connector.reservation, "reservationRequest": connector.reservation_request,
            "operationStatus": final, "evidence": evidence.get("data", {}).get("package"),
            "strategyClaimedExecution": strategy.trade_executed, "gatewayInvoked": False, "executionAuthorized": False,
            "externalExecutionRequested": False, "executionStatus": "NOT_EXECUTED_BY_STRATEGY"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--root", required=True)
    parser.add_argument("--node", required=True)
    parser.add_argument("--prefix", default="hummingbot")
    parser.add_argument("--mode", choices=("workflow", "prepare", "inspect"), default="workflow")
    parser.add_argument("--target", default="1")
    parser.add_argument("--barrier", action="store_true")
    args = parser.parse_args()
    try:
        root = Path(args.root).resolve(strict=True)
        for path in (root / "sdks" / "python", root / "sdks" / "python" / "src"):
            sys.path.insert(0, str(path))
        from aftercheck_client import Client
        client = Client(aftercheck_root=str(root), config_file=str(Path(args.config).resolve(strict=True)),
                        node_executable=str(Path(args.node).resolve(strict=True)))
        result = asyncio.run(run(client, prefix=args.prefix, mode=args.mode, barrier=args.barrier, target=args.target))
        print(json.dumps(result, separators=(",", ":"), ensure_ascii=True), flush=True)
    except Exception as error:
        message = str(error)
        code = message if re.fullmatch(r"(?:HUMMINGBOT|AGENT)_[A-Z0-9_]{1,95}", message) else "HUMMINGBOT_CONSUMER_UNAVAILABLE"
        print(code, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
