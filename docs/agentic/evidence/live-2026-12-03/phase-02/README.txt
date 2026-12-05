Aftercheck Outcome Contract package v1

The self-contained outcome-package.json includes the entire operation and all retained inputs.
The individual files are convenient extracts. The self-contained package is the authoritative replay input.
Use Node.js 24+ and the matching evaluator source. Prepare dependencies before disconnecting networking.
From the Aftercheck checkout: npm run outcome -- replay /path/to/outcome-package.json output/replay
Windows PowerShell: npm.cmd run outcome -- replay C:\path\outcome-package.json output/replay
Replay recomputes findings. It rejects supplied reports that differ, even if an attacker updates package hashes.
Exit codes: 0 bound outcome PASS; 2 bound outcome VIOLATION; 3 UNKNOWN/incomplete; 1 invalid input.
Use preflight.json for advisory decisions. No execution is authorized by this package.
Local timestamps do not prove pre-execution chronology to an independent party.
Evidence digests do not authenticate a provider or prove consensus. Finality is an observation with stated provenance.
A LOCAL_EVM simulation quote is not a Trading API response or public-chain execution.
Required reserves remain UNKNOWN when transaction-boundary state is unavailable.
