# Control Tower local Python client

Install the dependency-free thin binding from a reviewed checkout:

```sh
python3 -m venv /absolute/private/client-venv
/absolute/private/client-venv/bin/pip install /absolute/aftercheck/sdks/python
```

Python 3.12 and Node 24 on Linux are the qualified environment. Native Windows
is rejected explicitly; use Linux or WSL. The client starts the fixed existing
CLI and requires the reviewed Aftercheck checkout at runtime. Its canonical
JSON Schema is loaded from `src/agent-tools/schemas.json`; no policy evaluator,
capital balance or signing code is duplicated in Python.

```python
from aftercheck_client import Client, ClientError, raw_units

client = Client(
    aftercheck_root='/absolute/reviewed/aftercheck',
    config_file='/absolute/private/session/agent-clock/binding.json',
    node_executable='/absolute/node',
)
capabilities = client.get_capabilities()
mandate = client.get_mandate()
capacity = client.get_capacity()
status = client.get_operation_status()
if status['status'] == 'CURRENT':
    proposal = client.propose_swap(
        idempotency_key='strategy-decision-001-prepare',
        expected_lane_revision=status['laneRevision'],
        expected_journal_head=status['journalHead'],
        preparation='DEFAULT',
    )
    if (proposal['status'] == 'CURRENT'
            and proposal['data']['feedback']['assessment']['preflight']['decision'] == 'ALLOW_ADVISORY'):
        current = client.get_operation_status()
        if current['status'] == 'CURRENT':
            admission = client.assess_and_reserve(
                idempotency_key='strategy-decision-001-reserve',
                expected_lane_revision=current['laneRevision'],
                expected_journal_head=current['journalHead'],
            )
            # Inspect the actual capital result. Wait for the separate operator
            # handoff after acceptance; an advisory hold never authorizes spend.
evidence = client.get_evidence()
```

All constructor paths are trusted operator configuration. The explicit absolute
Node executable prevents caller-provided shell commands. Each call uses an
argument array, no shell, a minimal process environment, bounded UTF-8/JSON and
streams, and a finite timeout. JSON duplicates, floats, unsafe integer metadata,
noncanonical raw quantities and extra arguments are rejected. Raw amounts remain
strings; `raw_units()` provides an exact uint256 conversion without changing the
wire format.

`ClientError` exposes a sanitized `code`, `mutation_may_have_committed`,
`automatic_retry_allowed=False` and recovery actions. An uncertain mutation must
not be retried with a fresh key. Read current status and retain the original
request for operator resolution. `HISTORICAL_ONLY` is an earlier result and does
not renew a hold or assessment. An ordinary financial refusal is returned as
data. No dictionary value is executed as a command or instruction.

The actual Hummingbot adapter demonstrates protection-gap handling and unchanged
owner policy in [the integration guide](../../docs/open-agents/README.md).
Local processes are cooperative under one OS account, not mutually hostile
tenants. This package has not been published to PyPI.
