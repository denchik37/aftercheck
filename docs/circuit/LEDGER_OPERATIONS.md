# Circuit qualification ledger operations

This runbook covers the prepared PostgreSQL persistence path. It does not establish that a database has been provisioned, that hosted linking has been enabled, or that a DigitalOcean release has passed its operational gates. Resource and cost approval, actual platform access, protected credentials, callback privacy, and the released source revision must be established separately.

## One authority across local and hosted execution

The qualification grant is fixed in source as `control-tower-paper-qualification-2026-12-05`: at most 60 authenticated request attempts and two Paper start attempts, with the last two requests reserved for cleanup. There is no tenant, browser-session, app-instance, or database-URL parameter that creates a second grant. The PostgreSQL adapter uses the fixed `aftercheck_circuit` schema and validates the grant identity, schema version, counters, attempts, owned sessions, and cooldown on every transaction.

An attempt is durably reserved before an upstream request can be sent. A crash, uncertain database commit, expired authorization, disconnect, or shutdown can leave a charged attempt even when no upstream request was ultimately dispatched. Do not refund this allowance from a missing response or an apparently unused session. An uncertain Paper start remains unresolved until the established same-key recovery or retained provider evidence resolves it.

The software cannot prevent an administrator from starting an old application against a copied SQLite file, choosing a different database containing another copy, or replacing database contents. Deployment must maintain exactly one authoritative grant. The initializer never runs during application startup. Missing, inconsistent, unknown-version, or unavailable authority prevents upstream dispatch.

## Transfer an existing local authority

Perform the transfer privately from a reviewed checkout. The hosted runtime artifact deliberately excludes the initializer CLI. Keep SQLite files, transfer files, database URLs, keys, and provider credentials out of Git, CI artifacts, screenshots, public evidence packages, and release archives.

1. Stop every local or hosted process that can use this grant, including older application versions and background workers. Resolve or record outstanding Paper activity before proceeding. Record the current counters and source revision privately.
2. Verify that the source is the actual current ledger. Do not substitute an empty ledger, an earlier backup, a hand-edited transfer, or a fresh file to recover allowance.
3. Use a private directory with mode `0700`. Seal the existing SQLite file and write a new private transfer file:

   ```sh
   npm run circuit:ledger -- seal \
     --ledger /private/path/current-circuit.sqlite \
     --out /private/path/circuit-transfer.json \
     --confirm-stopped true
   ```

4. Compare the reported digest, request count, and start count with the retained record. Preserve the sealed source and transfer privately. The transfer includes sanitized request, agent, and session identifiers; absence of reusable permits does not make it public evidence.
5. In an approved database, initialize once using the temporary initializer credential and verified TLS:

   ```sh
   npm run circuit:ledger -- initialize-postgres \
     --snapshot /private/path/circuit-transfer.json
   ```

   Supply `CIRCUIT_DATABASE_URL` and, where required, the PEM CA certificate in `CIRCUIT_DATABASE_CA` through the approved private secret mechanism. Do not paste credentials into command history or this document. The import must report the same digest and counts. A pre-existing or partially initialized schema is an error; do not drop it and retry.

6. Apply and verify the runtime privileges below. Remove initializer access from application configuration. Start only the reviewed runtime against this authority, verify readiness and unchanged counters, and retain the transfer record privately.

The `--confirm-stopped true` flag is an operator attestation, not process discovery. New SQLite code checks the seal inside the same write transaction as each mutation. Earlier application versions do not understand that seal. The CLI additionally changes the retired SQLite file to mode `0400`, but changing permissions does not revoke file descriptors already opened by old processes. Stopping every writer before sealing is therefore an essential operational condition. Never restore write permission or launch another local ledger from a copy after cutover.

If the transfer command fails, keep all runtimes stopped and inspect the private source/transfer state. A seal may already have committed even if writing the transfer or changing permissions failed. Do not infer that the old authority is safe to resume from a nonzero command exit. Recover the exact sealed snapshot under review; do not manufacture a replacement grant.

## Separate initializer and runtime database roles

The schema owner can change or replace the authority and must not be the hosted runtime identity. Use a temporary initializer login and a separate runtime login. The runtime must not own the database, schema, or tables, hold elevated role attributes, inherit privileged roles, or be able to `SET ROLE` to the initializer. `NOINHERIT` alone is not sufficient if privileged role membership still permits `SET ROLE`.

The example below assumes an **already authorized, dedicated** database named `aftercheck_circuit_db`. Names are examples, not resource provisioning instructions. Adapt them to the inspected database. Execute role administration through its approved administrator; managed PostgreSQL permissions must be checked before use. Do not alter unrelated or shared database permissions to make this example work. Passwords are intentionally absent; provision them through a private supported mechanism such as an interactive administrator password command or secret manager.

Before the one-time import:

```sql
CREATE ROLE aftercheck_circuit_initializer LOGIN
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
CREATE ROLE aftercheck_circuit_runtime LOGIN
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;

GRANT CONNECT, CREATE ON DATABASE aftercheck_circuit_db
  TO aftercheck_circuit_initializer;
```

After import, while connected to that database as the authorized administrator:

```sql
REVOKE ALL ON SCHEMA aftercheck_circuit FROM PUBLIC;
REVOKE ALL ON TABLE
  aftercheck_circuit.authority,
  aftercheck_circuit.attempts,
  aftercheck_circuit.sessions
  FROM PUBLIC;

GRANT CONNECT ON DATABASE aftercheck_circuit_db
  TO aftercheck_circuit_runtime;
GRANT USAGE ON SCHEMA aftercheck_circuit
  TO aftercheck_circuit_runtime;
GRANT SELECT ON TABLE
  aftercheck_circuit.authority,
  aftercheck_circuit.attempts,
  aftercheck_circuit.sessions
  TO aftercheck_circuit_runtime;
GRANT UPDATE (requests_used, starts_used, cooldown_until)
  ON TABLE aftercheck_circuit.authority
  TO aftercheck_circuit_runtime;
GRANT INSERT ON TABLE aftercheck_circuit.attempts, aftercheck_circuit.sessions
  TO aftercheck_circuit_runtime;
GRANT UPDATE (finished_at, outcome, http_status, request_id, failure_code)
  ON TABLE aftercheck_circuit.attempts
  TO aftercheck_circuit_runtime;
GRANT UPDATE (stopped) ON TABLE aftercheck_circuit.sessions
  TO aftercheck_circuit_runtime;

REVOKE CREATE ON DATABASE aftercheck_circuit_db
  FROM aftercheck_circuit_initializer;
ALTER ROLE aftercheck_circuit_initializer NOLOGIN;
```

Confirm that the initializer connection has closed; `NOLOGIN` does not terminate an existing connection. Keep that non-login role as object owner. Do not grant the runtime initializer membership, `CREATE`, `DELETE`, `TRUNCATE`, `TRIGGER`, ownership, grant options, or unrestricted table `UPDATE`. No sequence privileges are needed. Check effective privileges inherited through `PUBLIC`, other roles, or existing database defaults as well as direct grants.

PostgreSQL permits the authority's `SELECT ... FOR UPDATE` lock with `SELECT` and `UPDATE` on at least one column, so the specific counter-column grants above support locking without granting updates to grant identity or limits. See the official [SELECT documentation](https://www.postgresql.org/docs/17/sql-select.html), [GRANT syntax](https://www.postgresql.org/docs/17/sql-grant.html), and [role attributes and membership semantics](https://www.postgresql.org/docs/17/sql-createrole.html).

The exact grant set was exercised against a disposable PostgreSQL 17.12 instance with a verified CA: summary, admission, completion, session ownership, stop, and cooldown succeeded; identity/digest updates, attempt deletion/truncation, attempt-kind changes, schema/table creation, schema removal, and switching to the initializer role were denied. The runtime was neither object owner nor a member of another role. This controlled check is not evidence that production roles have been provisioned correctly.

These privileges reduce the consequences of accidental or unintended SQL. They do not make a compromised application or privileged database administrator trustworthy. The runtime legitimately writes counters, results, and session state. The integrity checks and transfer digest do not independently authenticate an administrator-supplied snapshot or provide an external monotonic record of database history.

## Restart, rollback, restore, and loss of state

An application restart reuses the same PostgreSQL authority and preserves charged attempts, cooldown, Paper ownership records, and submission uncertainty. Runtime sessions and Circuit permits remain memory-only; a restart clears them and requires supported relinking. Durable session identifiers do not grant a newly authenticated browser authority to control someone else's Paper activity. Confirm outstanding sessions through the appropriate owner/provider flow before resuming qualification.

### Outstanding Paper activity holds further starts

SQLite and PostgreSQL now reject another Paper start atomically whenever a known
started session lacks confirmed durable cleanup. The check shares the admission
transaction with the new request, so another process, registration context,
browser login or restart cannot bypass it. The original 60-request/two-start
grant and reserved cleanup capacity remain unchanged. Unknown start submissions
retain the existing uncertainty hold as well.

Authenticated state exposes `budget.outstandingPaperSessions` as a count. It
does not reveal another operator's session IDs. `cleanupSessionIds` includes only
IDs already owned by the current operator record and connection generation;
it grants no new ownership. If a GET reports one of those sessions as stopped
before cleanup is durable, the original owner can still confirm an explicit
stop request. The transport must retain the matching, error-free terminal stop
response. An empty list, nonterminal status or provider error cannot clear the
hold. The [runtime hardening record](RUNTIME_HARDENING_2026-12-05.md) contains the
executed regression results and exact sources.

If the owning operator session is lost, the durable hold can remain indefinite.
Use the provider's authorized interface to inspect and stop outstanding activity
and retain its actual evidence privately. That provider-side action does not
automatically reconcile this ledger. A separately qualified recovery procedure
must establish the actual session/agent identity and terminal outcome while
preserving consumed allowance; no such account-recovery or reassociation path is
implemented here. Keep new starts held until that work is qualified. Do not mark
an arbitrary ID stopped, infer cleanup from list absence, delete the grant,
restore an older copy or initialize a replacement allowance.

Roll back application code only to a compatible reviewed runtime using the **same current database**. Do not roll the ledger back with the application, repopulate it from the original transfer, start a second local copy, or weaken schema checks to accommodate an older release. If no compatible release exists, keep linking held and operational dispatch stopped while restoring compatibility. Public retained-evidence replay can remain available independently.

A database backup can be internally consistent yet older than a request already sent to Circuit. The adapter can detect missing rows that conflict with retained counters; it cannot detect restoration of an entirely consistent older database without an independent later record. Restoring such a backup can repeat an already used allowance. Therefore a restore, failover with possible data loss, missing authority, or uncertain commit requires an operational hold and reconciliation against the latest private ledger record and actual provider activity. Do not resume on the basis of readiness alone. If the current grant cannot be established, obtain an explicit owner decision on further qualification instead of resetting the 60/2 limits.

No high-availability, point-in-time recovery, zero-data-loss, or backup retention property is established by this adapter. Verify the approved database service's actual durability and recovery configuration. Preserve a restricted record of release revision, authoritative database identity, imported digest, high-water counts, and outstanding starts; never place database connection secrets in that record.

## TLS, secrets, and bounded failure

Production connections require verified TLS. `CIRCUIT_DATABASE_CA` is certificate content, not a file path; `CIRCUIT_DATABASE_URL` is a runtime secret. The URL parser rejects unsafe SSL modes and arbitrary connection options. Explicit TLS configuration prevents a URL SSL parameter from replacing certificate verification. See the driver's [TLS documentation](https://node-postgres.com/features/ssl). The insecure-loopback constructor option exists for isolated tests and is unavailable through the production CLI.

The adapter uses a bounded pool and connection, statement, query, lock, and idle-transaction timeouts. It performs no automatic retry after uncertain results. Driver errors are converted to fixed application codes; do not add raw error objects, SQL arguments, URLs, credentials, or transfer contents to platform logs. Admission failure cannot trigger provider dispatch. A failure after dispatch can preserve charged, unresolved exposure.

The hosted constructor keeps linking disabled unless explicitly enabled after the deployment gates are satisfied. Local operation and local health probes bind to `127.0.0.1`. Separate hosted probes reveal readiness and source identity, not permits, ledger session identifiers, or proxy credentials. Neither an application health response nor a successful database connection establishes safe callback logging at an upstream proxy or CDN.

## Reproduce the database qualification

The mandatory CI step runs the actual PostgreSQL tests, including a positive verified-TLS connection and rejection of an untrusted certificate:

```sh
npm ci --ignore-scripts
node scripts/circuit/postgres-ci.mjs
```

The harness requires Node 24, Docker, and OpenSSL. It pins the official PostgreSQL 17.12 image by digest, checks the running server version, creates a disposable certificate with loopback subject names, publishes the database only on loopback, and removes the container and certificate directory afterward. The controlled fixture password is not a production credential. Do not supply production secrets to this harness.

An existing **disposable local** PostgreSQL instance can run the same suite using `CIRCUIT_TEST_DATABASE_URL` and `CIRCUIT_TEST_DATABASE_CA_FILE`:

```sh
npm run test:circuit:postgres
```

The test database role must be able to create and drop disposable test databases. This is intentionally different from the production runtime role. The native PostgreSQL 17.12 qualification executed all 11 tests with the CA file supplied and no skips. Tests include independent OS-process contention, preserved cleanup allowance, restart and uncertain starts, corrupted authority, real lock timeout, transactional failure, result-recording failure, and TLS validation. They make zero Circuit requests. The pinned Docker wrapper subsequently passed all 11 tests in both complete Verify runs at exact implementation `670e3445ab77a5e06d02264daef8adcdab397515`; see the [executed CI record](evidence/2026-12-05-continuation/ci-verification-670e344.json). A later source revision still needs its applicable CI, and neither controlled result establishes hosted deployment acceptance.

Run the local transfer/transport qualification separately:

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test \
  test/circuit-ledger-transfer.test.mjs test/circuit-transport.test.mjs
```

Record executed results, exact source revision, CI run, and remaining deployment limitations in the acceptance record. This runbook is an operational procedure, not a live-hosting acceptance record or a financial verification claim.
