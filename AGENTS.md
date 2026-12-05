# Aftercheck coding-agent instructions

## Uniswap integration

Use the repository-local [official swap-integration skill](.agents/skills/swap-integration/SKILL.md) for Uniswap integration tasks. Check the current [official developer docs](https://developers.uniswap.org/docs) and API schema before making live calls; the pinned skill is guidance, not the authoritative current API contract. See [source provenance and setup](.agents/skills/swap-integration/UPSTREAM.md).

Aftercheck's project-specific constraints take precedence over generic skill examples:

- API authentication: read `UNISWAP_API_KEY` only from a trusted server/CLI process environment or a scoped GitHub Actions/Codespaces secret. Send it only to the official Uniswap Trading API origin, in the `x-api-key` header. Never put it into prompts, tracked files, client-side JavaScript, Vite public variables, URLs, shell history, logs, artifacts, screenshots or evidence exports. Do not expose it through an unauthenticated public proxy or load it into untrusted code or PR workflows.
- Provider limit: **6 requests per second per key**, aggregate across endpoints, workers, retries and all processes using that key. The project target is at most 5 RPS (at least 200 ms between dispatches from a shared limiter). If sharing the key across environments, coordinate a global budget or use only one live caller at a time. On 429, pause all calls using that key; honor Retry-After when supplied and use bounded backoff with jitter. Do not use the generic higher limit in the upstream skill.
- Use API quotes and simulations as prospective information, not as evidence of settled financial effects. Preserve quote freshness, chain/token/recipient identity, exact integer amounts and route support checks. Never translate missing, unsupported or conflicting evidence into PASS. Keep offline replay independent of API keys and network access.
- Installing the skill does not authorize signing, broadcasting, submitting orders, approvals or moving assets. Keep the existing verifier read-only; any separately authorized execution work must have an explicit authority boundary and separate review. Do not use wallet private keys for API authentication.
- Before a live test, review code and headers for credential exposure and bound requests. Use non-spending tests first. Report only redacted status, safe identifiers and actual evidence; no claim of successful authentication without an executed check.
