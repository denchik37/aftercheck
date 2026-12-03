# Upstream Uniswap swap-integration skill

Installed for Aftercheck development on 2026-12-03, as a repository-scoped copy of the official skill and its reference. No runtime package, application code, workflow or credential is changed by this installation.

- Source: https://github.com/Uniswap/uniswap-ai/tree/989dbafd07009769826f8692fe09b2cb2f686a24/packages/plugins/uniswap-trading/skills/swap-integration
- Source revision: `989dbafd07009769826f8692fe09b2cb2f686a24`
- Skill version: 1.6.0
- License: MIT, copyright Uniswap Labs; the upstream LICENSE is included.
- Official docs: https://developers.uniswap.org/docs
- API FAQ (including the 6 RPS per-key limit): https://developers.uniswap.org/docs/trading/swapping-api/faqs

The upstream SKILL.md and reference are copied unchanged. The repository's AGENTS.md defines Aftercheck's tighter security, rate-limit and evidence boundaries. No private API key is required to read or use this skill as engineering guidance.

For an environment using the Skills CLI, the equivalent pinned installation from the repository root is:

```sh
npx skills add Uniswap/uniswap-ai@989dbafd07009769826f8692fe09b2cb2f686a24 --skill swap-integration --agent codex --copy
```

The skill files are already tracked here; no need to rerun the installer for a compatible agent that discovers .agents/skills. Review the upstream changes and retain attribution when updating. This repository-scoped copy was created using GitHub file operations rather than running the CLI; no CLI-generated lockfile or global installation is claimed.

## Credential setup

For owner-controlled live CI, create the Actions repository secret named `UNISWAP_API_KEY`. For interactive Codespaces development, create a separately scoped Codespaces secret with the same name if needed. Local trusted processes can obtain the key from a local secret manager or environment; no browser bundle or public repository file should contain the value. Only a reviewed, explicitly invoked live workflow or local command should receive the secret. Ordinary verification and offline replay must remain key-free.

The provider's limit is 6 RPS per key, with a conservative operational target of 5 RPS in aggregate. The limit is an engineering requirement, not a claim that a runtime limiter or API client already exists.
