"""Thin deterministic Condor routine extension around the canonical MCP tools.

All financial results come from Aftercheck. This module only chooses whether
to wait, request an owner-floor preparation, or await a separate operator.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

TOOLS = frozenset({"get_capabilities", "get_mandate", "get_capacity", "propose_swap",
                   "assess_and_reserve", "get_operation_status", "get_evidence"})
RESPONSE_SCHEMA = "aftercheck.agent-tool-response.v1"
MAX_RESPONSE_BYTES = 8_000_000


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def strict_json(text):
    def pairs(items):
        value = {}
        for key, item in items:
            if key in value or key in {"__proto__", "constructor", "prototype"}:
                raise ValueError("CONDOR_RESPONSE_KEYS")
            value[key] = item
        return value

    return json.loads(text, object_pairs_hook=pairs,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("CONDOR_RESPONSE_NUMBER")))


def validate_response(response, tool):
    if not isinstance(response, dict) or response.get("schemaVersion") != RESPONSE_SCHEMA or \
            response.get("interfaceVersion") != "1" or response.get("executionAuthorized") is not False or \
            response.get("tool") != tool or response.get("status") not in {
                "CURRENT", "HISTORICAL_ONLY", "UNAVAILABLE", "REJECTED"}:
        raise ValueError("CONDOR_RESPONSE_CONTRACT")
    if len(canonical(response).encode()) > MAX_RESPONSE_BYTES:
        raise ValueError("CONDOR_RESPONSE_LIMIT")
    if response["status"] == "CURRENT":
        revision = response.get("laneRevision")
        if type(revision) is not int or not 0 <= revision < 9007199254740991 or \
                not re.fullmatch(r"0x[0-9a-f]{64}", response.get("journalHead", "")):
            raise ValueError("CONDOR_RESPONSE_REFERENCE")
        if any(not isinstance(response.get(key), str) or not response[key]
               for key in ("actorId", "operationId", "laneId")) or \
                not isinstance(response.get("environment"), dict) or \
                response["environment"].get("schemaVersion") != "aftercheck.environment.v1":
            raise ValueError("CONDOR_RESPONSE_IDENTITY")
    return response


class ScopedMcp:
    """An already connected official MCP client; there are no financial rules here."""

    def __init__(self, session):
        self.session = session
        self.transcript = []
        self.identity = None

    async def call(self, tool, arguments=None):
        if tool not in TOOLS:
            raise ValueError("CONDOR_TOOL_SCOPE")
        arguments = {} if arguments is None else arguments
        started = datetime.now(timezone.utc).isoformat()
        # A timeout/cancellation never retries a mutation. The caller ends in WAIT.
        result = await self.session.call_tool(tool, arguments, read_timeout_seconds=90)
        texts = [item.text for item in result.content if getattr(item, "type", None) == "text"]
        if len(texts) != 1 or len(texts[0].encode()) > MAX_RESPONSE_BYTES:
            raise ValueError("CONDOR_MCP_RESPONSE")
        response = validate_response(strict_json(texts[0]), tool)
        structured = getattr(result, "structured_content", None)
        if structured is None or canonical(structured) != canonical(response):
            raise ValueError("CONDOR_MCP_RESPONSE_CONFLICT")
        if getattr(result, "is_error", False) and response["status"] == "CURRENT":
            raise ValueError("CONDOR_MCP_ERROR_CONFLICT")
        if response["status"] == "CURRENT":
            identity = canonical([response.get(key) for key in ("actorId", "operationId", "laneId", "environment")])
            if self.identity is not None and self.identity != identity:
                raise ValueError("CONDOR_RESPONSE_IDENTITY")
            self.identity = identity
        self.transcript.append({"request": {"schemaVersion": "aftercheck.agent-tool-request.v1",
                                            "tool": tool, "arguments": arguments},
                                "response": response, "startedAt": started,
                                "completedAt": datetime.now(timezone.utc).isoformat(),
                                "mcpIsError": bool(getattr(result, "is_error", False))})
        return response


def financial_action(response):
    """Consume explicit canonical reasons; never manufacture an approval."""
    if response.get("status") != "CURRENT":
        return "WAIT_FOR_CURRENT_STATUS"
    data = response.get("data") or {}
    result = data.get("result") or {}
    feedback = data.get("feedback") or {}
    preflight = ((feedback.get("assessment") or {}).get("preflight") or {}).get("decision")
    if response["tool"] == "assess_and_reserve":
        if result.get("decision") == "ACCEPTED" and data.get("reservationCreated") is True and \
                isinstance(result.get("reservationId"), str) and result["reservationId"] and preflight == "ALLOW_ADVISORY":
            return "AWAIT_SEPARATE_OPERATOR_HANDOFF"
        if result.get("reasonCode") == "INSUFFICIENT_CAPITAL":
            return "WAIT_INSUFFICIENT_CAPITAL"
    if preflight == "DENY" and "PROTECTION_GAP" in feedback.get("preflightReasonCodes", []):
        return "REQUEST_FRESH_OWNER_FLOOR_PREPARATION"
    return "WAIT_FOR_OPERATOR_REVIEW"


def negotiate_capabilities(response):
    """Record advertised syntax. Capability advertising is not financial approval."""
    data = response.get("data") or {}
    advertised_tools = data.get("tools")
    if advertised_tools is not None and (not isinstance(advertised_tools, list) or
                                         len(advertised_tools) != len(TOOLS) or set(advertised_tools) != TOOLS):
        raise ValueError("CONDOR_CAPABILITY_TOOL_SCOPE")
    extensions = data.get("extensions") or {}
    if not isinstance(extensions, dict):
        raise ValueError("CONDOR_CAPABILITY_EXTENSION")
    native = extensions.get("nativeGatewayPreparation")
    if native is None or isinstance(native, dict) and native.get("supported") is False:
        support = "NOT_ADVERTISED"
    elif isinstance(native, dict) and native.get("supported") is True and \
            native.get("argument") == "preparation" and native.get("value") == "NATIVE_GATEWAY_V1" and \
            native.get("envelopeSchema") == "aftercheck.gateway-preparation.v1" and \
            native.get("provenance") == "PRODUCER_CLAIM_INDEPENDENTLY_ASSESSED":
        support = "ADVERTISED_V1_INDEPENDENT_ASSESSMENT_REQUIRED"
    else:
        raise ValueError("CONDOR_CAPABILITY_EXTENSION")
    return {"interfaceVersion": "1", "nativeGatewayPreparation": support,
            "capabilityIsFinancialAdmission": False}


def observed_lifecycle(response):
    """Choose cooperative waiting from canonical lifecycle labels, without accounting."""
    if response.get("status") != "CURRENT":
        return "WAIT_FOR_CURRENT_STATUS"
    data = response.get("data") or {}
    reservations = data.get("reservations")
    if not isinstance(reservations, list):
        return "WAIT_FOR_OPERATOR_REVIEW"
    allowed = {"HELD_UNHANDED", "HANDOFF_STARTED", "SUBMISSION_UNCERTAIN", "PENDING",
               "SETTLED_AWAITING_SNAPSHOT", "CLOSED_SETTLED", "CLOSED_UNUSED", "DISPUTED"}
    if any(not isinstance(row, dict) or row.get("state") not in allowed for row in reservations):
        return "WAIT_FOR_OPERATOR_REVIEW"
    states = {row["state"] for row in reservations}
    if "DISPUTED" in states:
        return "WAIT_FOR_OPERATOR_REVIEW"
    if states & {"HANDOFF_STARTED", "SUBMISSION_UNCERTAIN", "PENDING"}:
        return "WAIT_FOR_EXECUTION_OBSERVATION"
    if "SETTLED_AWAITING_SNAPSHOT" in states:
        return "WAIT_FOR_CANONICAL_SNAPSHOT"
    if "HELD_UNHANDED" in states:
        return "WAIT_FOR_OPERATOR_HANDOFF"
    if states and states <= {"CLOSED_SETTLED", "CLOSED_UNUSED"}:
        return "OBSERVED_SETTLEMENT_CLOSED" if "CLOSED_SETTLED" in states else "OBSERVED_UNUSED_CLOSED"
    return "WAIT_FOR_OPERATOR_REVIEW"


async def run_workflow(client: ScopedMcp, prefix: str, journal, *, resume=False):
    decisions = []
    policy_digest = None
    owner_minimum = None
    negotiation = None
    observation = None

    def record(action, response):
        reason = response.get("reasonCode") or (response.get("data") or {}).get("result", {}).get("reasonCode")
        # Values are structured data, not executable strategy instructions.
        row = {"action": action, "tool": response["tool"], "status": response["status"],
               "reasonCode": reason, "laneRevision": response.get("laneRevision"),
               "journalHead": response.get("journalHead")}
        decisions.append(row)
        journal.append_action(journal.tick_count + 1, action, canonical(row),
                              risk_note="Advisory only; no signing or execution tool")

    def finish(action, response):
        record(action, response)
        journal.record_tick(action, actions=len(decisions))
        journal.write_state("Deterministic financial routine. " + action + ". No model turn or wallet execution.")
        return {"status": "RESERVED" if action == "AWAIT_SEPARATE_OPERATOR_HANDOFF" else "WAITING",
                "action": action, "decisions": decisions, "policyDigest": policy_digest,
                "ownerMinimumRaw": owner_minimum, "executionAuthorized": False,
                "externalExecutionRequested": False, "transcript": client.transcript,
                "capabilityNegotiation": negotiation, "lifecycleObservation": observation,
                "mode": "READ_ONLY_RESUME" if resume else "COOPERATE"}

    capabilities = await client.call("get_capabilities")
    if capabilities["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", capabilities)
    negotiation = negotiate_capabilities(capabilities)
    mandate = await client.call("get_mandate")
    if mandate["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", mandate)
    policy_digest = mandate["data"]["policyDigest"]
    owner_minimum = mandate["data"]["ownerPolicy"]["minOutputRaw"]
    if not isinstance(owner_minimum, str) or not re.fullmatch(r"0|[1-9][0-9]*", owner_minimum):
        raise ValueError("CONDOR_OWNER_AMOUNT")
    capacity = await client.call("get_capacity")
    if capacity["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", capacity)
    status = await client.call("get_operation_status")
    if status["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", status)
    status_data = status.get("data") or {}
    # A new invocation must follow the existing commitment/attempt. An uncertain
    # prior call, receipt or elapsed TTL never creates permission to re-prepare.
    if resume or status_data.get("reservations") or status_data.get("attempt"):
        evidence = await client.call("get_evidence")
        if evidence["status"] != "CURRENT":
            return finish("WAIT_FOR_CURRENT_STATUS", evidence)
        if any(value["laneRevision"] != status["laneRevision"] for value in (capacity, evidence)) or \
                evidence["journalHead"] != status["journalHead"]:
            return finish("WAIT_FOR_CURRENT_STATUS", evidence)
        feedback = status_data.get("feedback") or {}
        references = feedback.get("references") or {}
        minimum = ((feedback.get("comparison") or {}).get("ownerMinimum") or {}).get("amountRaw")
        if references.get("policyDigest") != policy_digest or minimum != owner_minimum:
            raise ValueError("CONDOR_POLICY_CHANGED")
        observation = {"reservations": status_data.get("reservations"), "attempt": status_data.get("attempt"),
                       "references": references, "currentAssessment": feedback.get("assessment"),
                       "capital": capacity.get("data"), "evidenceCurrentCapacityEstablished": False,
                       "evidenceHistoricalOnly": evidence["data"].get("historicalOnly") is True}
        return finish(observed_lifecycle(status), status)

    def args(response, suffix, preparation=None):
        value = {"idempotencyKey": prefix + suffix, "expectedLaneRevision": response["laneRevision"],
                 "expectedJournalHead": response["journalHead"]}
        if preparation:
            value["preparation"] = preparation
        return value

    proposal = await client.call("propose_swap", args(status, "-default", "DEFAULT"))
    if proposal["status"] != "CURRENT" or (proposal.get("data") or {}).get("result", {}).get("decision") != "ACCEPTED":
        return finish("WAIT_FOR_CURRENT_STATUS", proposal)
    feedback = proposal["data"]["feedback"]
    if feedback["references"]["policyDigest"] != policy_digest or \
            feedback["comparison"]["ownerMinimum"]["amountRaw"] != owner_minimum:
        raise ValueError("CONDOR_POLICY_CHANGED")
    if financial_action(proposal) == "REQUEST_FRESH_OWNER_FLOOR_PREPARATION":
        # Preserve the denial and request fresh preparation, keeping the owner policy.
        record("REQUEST_FRESH_OWNER_FLOOR_PREPARATION", proposal)
        evidence = await client.call("get_evidence")
        if evidence["status"] != "CURRENT":
            return finish("WAIT_FOR_CURRENT_STATUS", evidence)
        current = await client.call("get_operation_status")
        if current["status"] != "CURRENT":
            return finish("WAIT_FOR_CURRENT_STATUS", current)
        proposal = await client.call("propose_swap", args(current, "-owner-floor", "OWNER_FLOOR"))
        if proposal["status"] != "CURRENT" or (proposal.get("data") or {}).get("result", {}).get("decision") != "ACCEPTED":
            return finish("WAIT_FOR_CURRENT_STATUS", proposal)
        feedback = proposal["data"]["feedback"]
    if feedback["references"]["policyDigest"] != policy_digest or \
            feedback["comparison"]["ownerMinimum"]["amountRaw"] != owner_minimum:
        raise ValueError("CONDOR_POLICY_CHANGED")
    if feedback["assessment"]["preflight"]["decision"] != "ALLOW_ADVISORY":
        return finish("WAIT_FOR_OPERATOR_REVIEW", proposal)
    reserved = await client.call("assess_and_reserve", args(proposal, "-reserve"))
    current = await client.call("get_operation_status")
    if current["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", current)
    evidence = await client.call("get_evidence")
    if evidence["status"] != "CURRENT":
        return finish("WAIT_FOR_CURRENT_STATUS", evidence)
    return finish(financial_action(reserved), reserved)


async def cooperate(prefix: str, *, resume=False):
    from condor.agents.journal import JournalManager
    from condor.paths import local_agents_root
    from routines.base import RoutineResult

    # These settings are established once by the trusted local launcher. They
    # never come from the routine's Config or an MCP tool argument.
    root = Path(os.environ["AFTERCHECK_ROOT"]).resolve(strict=True)
    node = Path(os.environ["AFTERCHECK_NODE"]).resolve(strict=True)
    binding = Path(os.environ["AFTERCHECK_AGENT_CONFIG"]).resolve(strict=True)
    entry = root / "integrations/mcp/server.mjs"
    if not entry.is_file() or not node.is_file() or not binding.is_file():
        raise ValueError("CONDOR_OPERATOR_CONFIGURATION")
    env = {"PATH": str(node.parent) + ":/usr/bin:/bin", "LANG": "C.UTF-8", "TZ": "UTC"}
    params = StdioServerParameters(command=str(node),
                                  args=["--disable-warning=ExperimentalWarning", "--experimental-strip-types",
                                        str(entry), "--config", str(binding)],
                                  env=env, cwd=str(root))
    session_dir = local_agents_root() / "control_tower" / "loops" / "cooperate" / "sessions" / prefix
    journal = JournalManager("control_tower.cooperate_1", session_dir=session_dir)
    previous_ticks = journal.tick_count
    # MCP stderr is not promoted into evidence: upstream process diagnostics can
    # contain private paths. Only canonical sanitized financial responses leave.
    with open(os.devnull, "w") as errors:
        try:
            async with stdio_client(params, errlog=errors) as (read, write):
                async with ClientSession(read, write, read_timeout_seconds=90) as session:
                    initialized = await session.initialize()
                    discovered = await session.list_tools()
                    if len(discovered.tools) != len(TOOLS) or {tool.name for tool in discovered.tools} != TOOLS:
                        raise ValueError("CONDOR_TOOL_DISCOVERY_SCOPE")
                    client = ScopedMcp(session)
                    result = await asyncio.wait_for(run_workflow(client, prefix, journal, resume=resume), timeout=300)
                    result["protocolVersion"] = initialized.protocol_version
                    result["discoveredTools"] = sorted(tool.name for tool in discovered.tools)
                    result["journalTickCountBefore"] = previous_ticks
                    result["journalTickCountAfter"] = journal.tick_count
        except (Exception, asyncio.CancelledError):
            journal.append_error("CONDOR_TRANSPORT_UNAVAILABLE; mutation may have committed; inspect current status; no automatic retry")
            journal.record_tick("WAIT_UNCERTAIN_MUTATION", actions=0)
            raise RuntimeError("CONDOR_TRANSPORT_UNAVAILABLE_MUTATION_UNCERTAIN") from None
        finally:
            journal.close()
    return RoutineResult(text=canonical(result), sections=[{"title": "Financial cooperation", "data": result}])
