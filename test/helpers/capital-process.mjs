/** Test-only independent process; credentials travel over private IPC, never argv/logs. */
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

let lock;
function send(value, exit = false) {
  if (!process.send) throw new Error('CAPITAL_TEST_IPC_REQUIRED');
  process.send(value, () => {if (exit) {process.disconnect(); process.exit(0);}});
}
process.on('message', async request => {
  try {
    if (request.mode === 'lock') {
      lock = new DatabaseSync(request.dbPath, {timeout: 1000});
      lock.exec('BEGIN IMMEDIATE'); send({locked: true}); return;
    }
    if (request.mode === 'release') {
      lock.exec('COMMIT'); lock.close(); send({released: true}, true); return;
    }
    if (request.mode === 'crash-uncommitted') {
      const database = new DatabaseSync(request.dbPath, {timeout: 1000});
      database.exec('BEGIN IMMEDIATE');
      // Deliberately write an invalid projection and release a hold only inside
      // an uncommitted transaction, then lose the process before publication.
      database.prepare('UPDATE coordinator SET state_json=?').run('{}');
      database.prepare("UPDATE reservations SET state='CLOSED_UNUSED'").run();
      process.disconnect(); process.exit(87);
    }
    if (request.mode === 'replay') {
      globalThis.fetch = () => {throw new Error('CAPITAL_TEST_NETWORK_DISABLED');};
      const {default: net} = await import('node:net');
      const {default: http} = await import('node:http');
      const {default: https} = await import('node:https');
      const {syncBuiltinESMExports} = await import('node:module');
      const disabled = () => {throw new Error('CAPITAL_TEST_NETWORK_DISABLED');};
      net.connect = net.createConnection = disabled; net.Socket.prototype.connect = disabled;
      http.request = http.get = https.request = https.get = disabled; syncBuiltinESMExports();
      const {replayCapitalPackage} = await import('../../src/capital-package.ts');
      const replay = await replayCapitalPackage(await readFile(request.path, 'utf8'));
      send({status: replay.status, eventCount: replay.eventCount, state: replay.state, trust: replay.trust}, true); return;
    }
    const {CapitalStore} = await import('../../src/capital-store.ts');
    let gated = false;
    const store = new CapitalStore(request.directory, {timeoutMs: request.timeoutMs ?? 3000, clock: () => {
      // The store samples its clock after BEGIN IMMEDIATE. This test-only gate
      // holds that transaction until a competing process announces execution,
      // so both possible serialization orders can be exercised deliberately.
      if (request.transactionGate && !gated) {
        gated = true; send({transactionAcquired: true});
        const deadline = performance.now() + 5000, signal = new Int32Array(new SharedArrayBuffer(4));
        while (!existsSync(request.transactionGate)) {
          if (performance.now() > deadline) throw new Error('CAPITAL_TEST_TRANSACTION_GATE_TIMEOUT');
          Atomics.wait(signal, 0, 0, 10);
        }
      }
      return request.now;
    }});
    if (request.mode === 'read') {
      const state = store.read(request.token); store.close(); send({state}, true); return;
    }
    if (request.notifyBeforeExecute) send({executionRequested: true});
    const result = await store.execute(request.token, request.command);
    store.close();
    // The effect committed, but no result crosses IPC. Parent must use the same
    // idempotency key to recover rather than infer that no commitment exists.
    if (request.loseResponse) {process.disconnect(); process.exit(86);}
    send({result}, true);
  } catch (error) {send({error: error.message, code: error.code ?? null}, true);}
});
send({ready: true});
