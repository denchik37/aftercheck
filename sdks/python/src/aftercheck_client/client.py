"""Thin stdlib-only process transport over the operator's reviewed checkout.

All constructor paths are trusted operator configuration. Tool arguments are
validated from the canonical schema; they cannot select commands or identities.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import selectors
import signal
import subprocess
import time
from typing import Any, Literal, NotRequired, TypedDict

MAX_SAFE = 9007199254740991


class ToolResponse(TypedDict):
    schemaVersion: Literal["aftercheck.agent-tool-response.v1"]
    interfaceVersion: Literal["1"]
    tool: str | None
    status: Literal["CURRENT", "HISTORICAL_ONLY", "UNAVAILABLE", "REJECTED"]
    executionAuthorized: Literal[False]
    actorId: NotRequired[str]
    operationId: NotRequired[str]
    laneId: NotRequired[str]
    laneRevision: NotRequired[int]
    journalHead: NotRequired[str]
    environment: NotRequired[dict[str, Any]]
    evaluatedAt: NotRequired[int]
    data: NotRequired[dict[str, Any] | None]
    reasonCode: NotRequired[str]


class ClientError(Exception):
    """Sanitized failure; a lost mutation response never means no commit."""
    def __init__(self, code: str, mutation_may_have_committed: bool = False):
        super().__init__(code)
        self.code = code
        self.mutation_may_have_committed = mutation_may_have_committed
        self.automatic_retry_allowed = False
        self.next_actions = (["READ_CURRENT_STATUS", "ASK_OPERATOR_TO_RESOLVE_REQUEST"]
                             if mutation_may_have_committed else [])


def raw_units(value: Any) -> int:
    """Convert canonical uint256 strings exactly; never coerce a float/int."""
    if (type(value) is not str or len(value) > 78 or
            re.fullmatch(r"0|[1-9][0-9]*", value) is None or int(value) >= 1 << 256):
        raise ClientError("AGENT_CLIENT_RAW_UNITS")
    return int(value)


def _pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in items:
        if key in out or key in {"__proto__", "prototype", "constructor"}:
            raise ValueError("unsafe or duplicate key")
        out[key] = value
    return out


def _integer(text: str) -> int:
    if text == "-0" or len(text) > 17 or abs(int(text)) > MAX_SAFE:
        raise ValueError("unsafe integer metadata")
    return int(text)


def _no_float(_: str) -> None:
    raise ValueError("integer metadata required")


def _strict_json(data: bytes, limit: int) -> Any:
    if len(data) > limit:
        raise ValueError("size")
    value = json.loads(data.decode("utf-8", errors="strict"), object_pairs_hook=_pairs,
                       parse_int=_integer, parse_float=_no_float, parse_constant=_no_float)
    nodes = 0
    def visit(item: Any, depth: int) -> None:
        nonlocal nodes
        nodes += 1
        if depth > 48 or nodes > 100000:
            raise ValueError("complexity")
        if isinstance(item, dict):
            for child in item.values():
                visit(child, depth + 1)
        elif isinstance(item, list):
            for child in item:
                visit(child, depth + 1)
    visit(value, 0)
    return value


def _schema(value: Any, spec: dict[str, Any]) -> None:
    """Small validator for the reviewed canonical contract's JSON Schema subset."""
    if "oneOf" in spec:
        matches = 0
        for choice in spec["oneOf"]:
            try:
                _schema(value, choice)
                matches += 1
            except ValueError:
                pass
        if matches != 1:
            raise ValueError("oneOf")
    if "const" in spec and (type(value) is not type(spec["const"]) or value != spec["const"]):
        raise ValueError("const")
    if "enum" in spec and not any(type(value) is type(v) and value == v for v in spec["enum"]):
        raise ValueError("enum")
    kinds = spec.get("type", [])
    kinds = [kinds] if isinstance(kinds, str) else kinds
    kind = {dict: "object", list: "array", str: "string", int: "integer", bool: "boolean", type(None): "null"}.get(type(value))
    if kinds and kind not in kinds:
        raise ValueError("type")
    if type(value) is dict:
        props = spec.get("properties", {})
        if any(k not in value for k in spec.get("required", [])):
            raise ValueError("required")
        if spec.get("additionalProperties") is False and any(k not in props for k in value):
            raise ValueError("additional")
        for key in value.keys() & props.keys():
            _schema(value[key], props[key])
    elif type(value) is str:
        if not spec.get("minLength", 0) <= len(value) <= spec.get("maxLength", 8000000):
            raise ValueError("length")
        if "pattern" in spec and re.fullmatch(spec["pattern"], value) is None:
            raise ValueError("pattern")
    elif type(value) is int:
        if not spec.get("minimum", -MAX_SAFE) <= value <= spec.get("maximum", MAX_SAFE):
            raise ValueError("range")


def _response(value: Any, tool: str, schema: dict[str, Any], nested: bool = False) -> ToolResponse:
    _schema(value, schema)
    if "laneId" in value or "environment" in value:
        if any(k not in value for k in ["actorId", "operationId", "laneId", "environment"]):
            raise ValueError("incomplete identity")
    if value["tool"] != tool and not (value["status"] == "REJECTED" and value["tool"] is None):
        raise ValueError("tool")
    for key in ("actorId", "operationId"):
        if key in value and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}", value[key]) is None:
            raise ValueError("identity")
    for key in ("laneId", "journalHead"):
        if key in value and re.fullmatch(r"0x[0-9a-f]{64}", value[key]) is None:
            raise ValueError("hash")
    for key in ("reasonCode", "causeCode"):
        if key in value and re.fullmatch(r"[A-Z][A-Z0-9_]{0,127}", value[key]) is None:
            raise ValueError("code")
    if "environment" in value:
        e = value["environment"]
        if (e.get("kind") != "LOCAL_EVM" or e.get("chainId") != 31337 or
                type(e.get("instanceId")) is not str or
                re.fullmatch(r"0x[0-9a-f]{64}", e.get("genesisHash", "")) is None):
            raise ValueError("environment")
    if value["status"] in {"CURRENT", "HISTORICAL_ONLY"}:
        if (any(k not in value for k in ["actorId", "operationId", "laneId", "laneRevision", "journalHead",
                                        "environment", "evaluatedAt", "data"]) or type(value["data"]) is not dict):
            raise ValueError("current")
    if value["status"] == "HISTORICAL_ONLY":
        if nested or value["data"].get("automaticRetryAllowed") is not False:
            raise ValueError("history")
        historic = _response(value["data"]["historicalResponse"], tool, schema, True)
        if any(historic.get(k) != value[k] for k in ["actorId", "operationId", "laneId", "environment"]):
            raise ValueError("history identity")
    return value


class Client:
    def __init__(self, *, aftercheck_root: str, config_file: str, node_executable: str,
                 timeout_seconds: float = 95):
        if os.name != "posix":
            raise ClientError("AGENT_CLIENT_UNSUPPORTED_PLATFORM")
        if (any(type(p) is not str or not Path(p).is_absolute() or "\0" in p
                for p in [aftercheck_root, config_file, node_executable]) or
                type(timeout_seconds) not in [int, float] or not 0 < timeout_seconds <= 120):
            raise ClientError("AGENT_CLIENT_CONFIGURATION")
        self.__root = Path(aftercheck_root)
        self.__config = config_file
        self.__node = node_executable
        self.__timeout = timeout_seconds
        self.__identity: str | None = None
        try:
            with (self.__root / "src/agent-tools/schemas.json").open("rb") as handle:
                self.__schema = _strict_json(handle.read(100001), 100000)
            if (self.__schema["schemaVersion"] != "aftercheck.agent-interface-schema.v1" or
                    self.__schema["interfaceVersion"] != "1" or not Path(node_executable).is_file()):
                raise ValueError("configuration")
        except Exception:
            raise ClientError("AGENT_CLIENT_CONFIGURATION") from None

    def __repr__(self) -> str:
        return "AftercheckLocalClient(interface_version=1, execution_authorized=False)"

    def call(self, tool: str, arguments: dict[str, Any] | None = None) -> ToolResponse:
        request = {"schemaVersion": self.__schema["requestSchema"], "tool": tool,
                   "arguments": {} if arguments is None else arguments}
        try:
            _schema(request, self.__schema["request"])
            data = json.dumps(request, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8") + b"\n"
            _strict_json(data, self.__schema["maximumRequestBytes"])
        except Exception:
            raise ClientError("AGENT_CLIENT_INVALID_REQUEST") from None
        mutation = tool in {"propose_swap", "assess_and_reserve"}
        args = [self.__node, "--disable-warning=ExperimentalWarning", "--experimental-strip-types",
                str(self.__root / "bin/control-tower-agent.mjs"), "--config", self.__config]
        try:
            process = subprocess.Popen(args, cwd=self.__root, shell=False, stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                       start_new_session=True,
                                       env={"PATH": str(Path(self.__node).parent), "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"})
        except OSError:
            raise ClientError("AGENT_CLIENT_PROCESS_UNAVAILABLE") from None
        output = bytearray()
        errors = 0
        deadline = time.monotonic() + self.__timeout
        transport_completed = False
        try:
            assert process.stdin and process.stdout and process.stderr
            process.stdin.write(data)
            process.stdin.close()
            with selectors.DefaultSelector() as selector:
                selector.register(process.stdout, selectors.EVENT_READ, "stdout")
                selector.register(process.stderr, selectors.EVENT_READ, "stderr")
                while selector.get_map():
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise ClientError("AGENT_CLIENT_TIMEOUT", mutation)
                    for key, _ in selector.select(min(remaining, 0.1)):
                        chunk = os.read(key.fd, 65536)
                        if not chunk:
                            selector.unregister(key.fileobj)
                        elif key.data == "stdout":
                            if len(output) + len(chunk) > self.__schema["maximumResponseBytes"]:
                                raise ClientError("AGENT_CLIENT_OUTPUT_LIMIT", mutation)
                            output.extend(chunk)
                        else:
                            errors += len(chunk)
                            if errors > 8192:
                                raise ClientError("AGENT_CLIENT_ERROR_LIMIT", mutation)
            code = process.wait(timeout=max(0.001, deadline - time.monotonic()))
            try:
                response = _response(_strict_json(bytes(output), self.__schema["maximumResponseBytes"]), tool,
                                     self.__schema["response"])
                if code not in [0, 1] or (code == 1) != (response["status"] == "REJECTED"):
                    raise ValueError("exit")
            except Exception:
                raise ClientError("AGENT_CLIENT_INVALID_RESPONSE", mutation) from None
            transport_completed = True
        except (BrokenPipeError, OSError, subprocess.TimeoutExpired):
            raise ClientError("AGENT_CLIENT_TRANSPORT", mutation) from None
        finally:
            try:
                # The leader can exit while a descendant retains either pipe.
                # Its owned group must still be stopped after a failed call.
                if not transport_completed or process.poll() is None:
                    try:
                        os.killpg(process.pid, signal.SIGTERM)
                    except ProcessLookupError:
                        pass
                    try:
                        process.wait(timeout=0.25)
                    except subprocess.TimeoutExpired:
                        pass
                    # Do not let early leader exit skip escalation for an
                    # in-group descendant that ignores SIGTERM.
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait(timeout=2)
            except (OSError, subprocess.TimeoutExpired):
                raise ClientError("AGENT_CLIENT_TRANSPORT", mutation) from None
            finally:
                for pipe in [process.stdin, process.stdout, process.stderr]:
                    if pipe:
                        try:
                            pipe.close()
                        except OSError:
                            pass
        if "laneId" in response and "environment" in response:
            identity = json.dumps({k: response[k] for k in ["actorId", "operationId", "laneId", "environment"]}, sort_keys=True)
            if self.__identity is not None and self.__identity != identity:
                raise ClientError("AGENT_CLIENT_IDENTITY_CONFLICT", mutation)
            self.__identity = identity
        return response

    def get_capabilities(self) -> ToolResponse: return self.call("get_capabilities")
    def get_mandate(self) -> ToolResponse: return self.call("get_mandate")
    def get_capacity(self) -> ToolResponse: return self.call("get_capacity")
    def get_operation_status(self) -> ToolResponse: return self.call("get_operation_status")
    def get_evidence(self) -> ToolResponse: return self.call("get_evidence")

    def propose_swap(self, *, idempotency_key: str, expected_lane_revision: int,
                     expected_journal_head: str, preparation: Literal["DEFAULT", "OWNER_FLOOR"]) -> ToolResponse:
        return self.call("propose_swap", {"idempotencyKey": idempotency_key, "expectedLaneRevision": expected_lane_revision,
                                        "expectedJournalHead": expected_journal_head, "preparation": preparation})

    def assess_and_reserve(self, *, idempotency_key: str, expected_lane_revision: int,
                           expected_journal_head: str) -> ToolResponse:
        return self.call("assess_and_reserve", {"idempotencyKey": idempotency_key, "expectedLaneRevision": expected_lane_revision,
                                              "expectedJournalHead": expected_journal_head})
