// Owner-local bootstrap only. This module is never imported by the agent tools.
import {mkdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTowerSession, towerActor, writePrivateJson} from '../control-tower/session.mjs';
import {CapitalStore} from '../../src/capital-store.ts';

export async function bindTowerAgent({sessionDirectory, actorId, defaultPreparationMode = 'OWNER_FLOOR'}) {
  towerActor(actorId);
  if (!['GAP', 'OWNER_FLOOR'].includes(defaultPreparationMode) || (defaultPreparationMode === 'GAP' && actorId !== 'clock'))
    throw new Error('AGENT_BINDING_PREPARATION');
  const {directory, session, operator, storeDirectory} = await loadTowerSession(sessionDirectory);
  const store = new CapitalStore(storeDirectory);
  let operation;
  try {
    if (store.principal(operator.token).role !== 'OPERATOR') throw new Error('AGENT_BINDING_OWNER_REQUIRED');
    operation = store.read(operator.token).operations.find(o => o.actorId === actorId);
    if (!operation) throw new Error('AGENT_OPERATION_NOT_REGISTERED');
  } finally {store.close();}
  const bindingDirectory = join(directory, 'agent-' + actorId);
  await mkdir(bindingDirectory, {mode: 0o700});
  const receiptsDirectory = join(bindingDirectory, 'receipts'); await mkdir(receiptsDirectory, {mode: 0o700});
  const configFile = join(bindingDirectory, 'binding.json');
  await writePrivateJson(configFile, {schemaVersion: 'aftercheck.agent-binding.v1', sessionId: session.sessionId, actorId,
    operationId: operation.operationId, storeDirectory, credentialFile: join(directory, 'credentials', actorId + '.json'),
    configuration: session.configuration, receiptsDirectory, runsDirectory: join(directory, 'runs'), defaultPreparationMode}, {exclusive: true});
  return {configFile, actorId, operationId: operation.operationId};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [flag, sessionDirectory, actorFlag, actorId, ...extra] = process.argv.slice(2);
    if (flag !== '--session' || actorFlag !== '--agent' || (extra.length && (extra.length !== 1 || extra[0] !== '--demo-protection-gap'))) throw new Error('AGENT_BIND_USAGE');
    process.stdout.write(JSON.stringify(await bindTowerAgent({sessionDirectory, actorId,
      defaultPreparationMode: extra.length ? 'GAP' : 'OWNER_FLOOR'})) + '\n');
  } catch {process.stderr.write('AGENT_BIND_FAILED\n'); process.exitCode = 1;}
}
