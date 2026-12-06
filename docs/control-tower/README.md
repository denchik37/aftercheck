# Control Tower

**Many agents. One treasury. One mandate.**

Control Tower is the authenticated local operator application for Aftercheck.
It connects the existing Outcome Contracts verifier, Capital Coordinator and
Integration Conformance reports to a five-view treasury workspace. The supported
demonstration is **Tomorrow Is Payday**, using actual disposable local Uniswap
contracts and plain 18-decimal TEST-IN / TEST-OUT tokens.

The operator can author obligations, review and activate a shared mandate, run
three independent reference strategies, inspect a denied preparation and its
fresh replacement, commit handoff, observe a separately executed transaction,
reconcile its snapshot and independently replay downloaded evidence. The
application has no signing, approval or broadcast command.

The [F6 workspace](F6_WORKSPACE.md) keeps the accepted position and the next
state-qualified action visible across these views. Agents exposes genuine
owner-scoped registration and connection instructions for the three supported
reference strategies. Completed registration collapses into an inspectable
disclosure. The public retained workspace uses the same presentation vocabulary;
its controls select and verify history rather than operating this local service.

[Operator click-through](DEMO.md) · [Architecture and transport](ARCHITECTURE.md) ·
[Security and limits](SECURITY.md) · [Acceptance](ACCEPTANCE.md) ·
[Readiness and gate scope](READINESS.md) · [Source and evidence index](EVIDENCE.md) ·
[Implementation checkpoints](PLAN.md) · [Delivery handoff](CONTINUATION.md)

## First run on Linux

Use Git, Node 24 and npm. The qualified local runtime is Node 24.22.3 on Linux;
the lockfiles pin TypeScript and the isolated execution dependencies. No wallet,
Trading API key, RPC subscription, hosted database or cloud account is needed.
Ordinary dependency/source downloads are needed for the initial installation.
Setup uses a fresh loopback Anvil and makes no public-chain or Trading API call.

```sh
git clone --branch main https://github.com/denchik37/aftercheck.git
cd aftercheck
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/outcome-local-evm --ignore-scripts --no-audit --no-fund
npm run setup --prefix scripts/outcome-local-evm
npm run compile --prefix scripts/outcome-local-evm
npm run verify
```

The isolated setup verifies the pinned official Universal Router source and
submodules. Compilation builds the actual local contracts, including the test
assets. It does not import signing capabilities into the verifier/browser.
See the evidence index for the exact tested source and tree; a later branch head
is not automatically covered by an earlier acceptance run.

### Terminal A: create a fresh disposable treasury

Choose a **new, unused** directory under ignored `output/`. Keep this process
running: it owns the disposable local chain.

```sh
npm run tower:setup -- --session output/tower-demo-01
```

Wait for `TOWER_SESSION_READY`. Setup creates private local credentials and
SQLite state, deploys the pinned local contracts, funds the fictional account,
and freezes the three fixed-size owner operation policies before quotation.
The initial 1,000,000 TEST-IN observation is a preview until mandate activation
accepts a qualified snapshot. The application never treats a saved draft as an
active policy.

### Terminal B: start the operator application

From the same repository:

```sh
npm run tower -- --session output/tower-demo-01 --port 4173
```

Open the printed `http://127.0.0.1:4173` URL. Paste the printed `accessCode` into
the sign-in screen. Keep that startup line private. The code is not an agent
credential or proof of wallet ownership. The browser receives an HttpOnly
session cookie and an in-memory CSRF token; it does not store a wallet key or
the local coordinator credentials.

Use the exact `127.0.0.1` address, not `localhost`, a forwarded hostname or a
tunnel. If the port is occupied, start with another port, for example `4174`,
and use that exact printed origin. Restarting this service generates a new login
code; the existing authoring and financial state remain in the session directory.

The previous transaction inspector and Outcome Contracts remain at
`/inspector.html` and `/outcomes.html`, also linked from the sidebar.

### Terminal C: execute only after durable handoff

Follow the [click-through](DEMO.md) through **Commit Clock handoff** first. Then,
in a separate terminal, explicitly run the isolated local executor:

```sh
npm run tower:execute -- --session output/tower-demo-01 --agent clock
```

The executor rereads the acknowledged F1/F3 handoff, checks its exact preparation,
current advisory assessment, local chain/genesis and account, and submits that
action on the disposable chain. It records submission uncertainty before
broadcast and will not automatically retry an uncertain submission. It cannot
operate on a public-chain session.

Back in Operations, select **Observe external execution**, then **Reconcile
canonical snapshot** after a qualified terminal observation. A successful
receipt leaves the full hold counted until that snapshot transition.

## Run the full acceptance yourself

The normal application installation above does not require Python or a browser
automation package. For the independent browser suite, install its separately
pinned test environment:

```sh
python3 -m venv output/tower-browser-venv
output/tower-browser-venv/bin/pip install -r test/browser-requirements.txt
output/tower-browser-venv/bin/python -m playwright install --with-deps chromium
npm run test:tower
output/tower-browser-venv/bin/python scripts/test-control-tower.py --out output/control-tower-browser
```

This suite starts its own fresh setup and service, uses the real browser controls,
explicitly invokes the separate local executor, downloads the real packages and
replays their full applicable outputs in independent guarded processes. It also
exercises error/recovery paths. Synthetic display-fault injection is separately
identified in its summary. The output contains screenshots, downloads, replay
results and sanitized assertions; private session files and startup codes are
excluded. `--chromium /absolute/path/to/chromium` selects an already installed
compatible binary when the standard Playwright installation is unavailable.

CI retains the original Node/typecheck/assets, historical browser/CLI, F1, F2 and
F3 gates. The execution job also runs Control Tower's application/runtime and
browser suites. The two public-runtime comparison compilers used by that broader
job are unnecessary for normal local application startup; CI invokes them
explicitly before their existing tests.

## Download and independently replay

Evidence offers distinct operation, coordinator and conformance downloads. Keep
the actual downloaded bytes. The operation dossier describes its current F1
record; the coordinator package additionally preserves the committed lifecycle
and earlier preparation records. Neither a replay nor a compatible F2 report
establishes current admission authority.

You can reimport the file in Evidence, or use another terminal/process from a
clean checkout with root dependencies installed:

```sh
npm run tower:replay -- operation /absolute/path/to/outcome-package.json
npm run tower:replay -- capital /absolute/path/to/capital-package.json
npm run tower:replay -- conformance /absolute/path/to/conformance-package.json
```

All three modes install a network guard and recompute the full applicable
reports, findings, amounts, identities and manifests. They never open a live
store. For an additional read-only process boundary on Linux, put downloads in a
dedicated directory and use Node's permission model:

```sh
node --permission --allow-fs-read="$PWD" --allow-fs-read=/absolute/path/to/downloads \
  --experimental-strip-types scripts/control-tower/replay.mjs \
  capital /absolute/path/to/downloads/capital-package.json
```

The server always invokes its replay subprocess with read-only filesystem
permissions and a minimal environment. Duplicate JSON keys, invalid UTF-8,
oversized input, altered digests and fully rehashed inconsistent claims are
rejected. Imported URLs are evidence text, never acquisition instructions.

## Human-speed freshness, recovery and reset

The local chain mines real blocks every 30 seconds and immediately for submitted
transactions. The application reads actual wall time; refreshing the screen
does not refresh old evidence. Shared snapshots and quote/preflight observations
use a 600-second window. Frozen demo operation policies last one hour. The UI
shows expiry/freshness and offers a genuine new local snapshot or preparation.

Fresh preparation keeps the fixed size and frozen absolute owner minimum. An
existing hold remains counted. Before handoff, **Cancel unused hold** is a
separate explicit action; after that, obtain a fresh preparation and assessment.
After handoff, expiry, process restart, pending execution and receipt success
never justify release. A disputed/frozen lane cannot be automatically unfrozen.

After a lost application response, use the offered retry with the **same request
and idempotency key**, then inspect authoritative state. A historical result is
not new permission. If the application died before recording completion, it
reports uncertainty and reconciles state instead of resubmitting work. A lost
executor response requires inspection of the existing attempt; do not remove its
submission marker or repeat the transaction.

To restart only the UI service, stop Terminal B and rerun its command with the
same session while Terminal A remains alive. To start a new demonstration, stop
the old processes, retain their evidence and use a **new** directory:

```sh
npm run tower:setup -- --session output/tower-demo-02
```

Do not delete or overwrite the old store, credentials or evidence to make it look
fresh. The disposable chain is in memory; stopping Terminal A ends that chain.
Its old evidence remains replayable, but its store is not a new live treasury.
If the one-hour policy or bounded ancestry window is exhausted, create a new
isolated session. This release has no recovery migration for a vanished local
chain, ambiguous replacement, reverted execution or reorganized settlement.

## Windows and PowerShell

The actual acceptance platform is Linux. **Native Windows, PowerShell execution
of Anvil, macOS and WSL2 have not been independently qualified by this delivery.**
The practical Windows route is an existing WSL2 Linux installation, using its
Linux Node 24, Git and filesystem. From PowerShell:

```powershell
wsl --list --verbose
wsl -d Ubuntu
```

Then run the Linux installation above inside WSL, preferably in a Linux home
directory. Open three WSL terminal tabs for setup, service and explicit executor;
use the printed loopback URL in your browser if your existing WSL networking
exposes it. If that path is unavailable, use a browser in the same Linux
environment. Installing WSL/system features or changing networking is outside
the tested application setup. Native PowerShell uses `npm.cmd` where `npm.ps1`
is blocked; that avoids changing execution policy but does not establish native
platform support.

## Scope and next release

This is a local, single-operator application over a cooperative advisory lane.
The fictional obligations are TEST-IN amounts, without fiat valuation. The
coordinator does not prevent an external wallet from spending around it. F1
receipt-scoped output evidence and F3 snapshot accounting remain different
claims. See [Security](SECURITY.md) for precise limits.

The next deployment decision is a persistent Node 24 service with one
authoritative SQLite volume, controlled service identity, TLS/authentication,
backups and independently qualified observation/executor boundaries. A static
site can serve historical replay but cannot host the authoritative coordinator
alone. Deployment, public tunnels, public execution, paid resources and event
submissions remain separately authorized work.
