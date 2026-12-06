"""Independent Python process for contract qualification; operator startup only."""
import argparse
import json
import os
import sys

from aftercheck_client import Client, ClientError
from aftercheck_client.client import _strict_json

parser = argparse.ArgumentParser()
parser.add_argument("--root", required=True)
parser.add_argument("--config", required=True)
parser.add_argument("--node", required=True)
args = parser.parse_args()
try:
    request = _strict_json(sys.stdin.buffer.readline(8193), 8192)
    if set(request) != {"schemaVersion", "tool", "arguments"} or request["schemaVersion"] != "aftercheck.agent-tool-request.v1":
        raise ClientError("AGENT_CLIENT_INVALID_REQUEST")
    client = Client(aftercheck_root=args.root, config_file=args.config, node_executable=args.node)
    response = client.call(request["tool"], request["arguments"])
    print(json.dumps({"processId": os.getpid(), "transport": "PYTHON_SDK", "response": response}, separators=(",", ":")))
except Exception as error:
    code = error.code if isinstance(error, ClientError) else "AGENT_PYTHON_QUALIFICATION_FAILED"
    print(json.dumps({"error": code, "mutationMayHaveCommitted": bool(getattr(error, "mutation_may_have_committed", False))}))
    sys.exit(1)
