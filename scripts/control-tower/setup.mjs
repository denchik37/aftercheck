// Explicit disposable setup process. It deploys and approves ONLY on a fresh
// loopback Anvil. The application service never imports this module.
import {mkdir} from 'node:fs/promises';
import {dirname, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {startCapitalHarness} from '../outcome-local-evm/run-capital.mjs';
import {freezeCapitalOperation} from '../outcome-local-evm/capital-read.mjs';
import {initializeCapitalStore} from '../../src/capital-store.ts';
import {operationReferences, projectOperationJournal} from '../../src/outcome-lineage.ts';
import {collectLocalCapitalObservation, validateLocalCapitalObservation} from '../../src/capital-observer.ts';
import {TOWER_ACTORS, TOWER_AMOUNTS, TOWER_MINIMUMS, TOWER_QUOTE_AGE, TOWER_LIFETIME, towerNow, privateDirectory, writePrivateJson} from './session.mjs';
import {privateSessionLocation} from './paths.mjs';

export async function setupTowerSession(directoryInput) {
  const directory = await privateDirectory(directoryInput, {create: true});
  const sessionId = 'tower-' + randomUUID();
  for (const name of ['credentials', 'initial-operations', 'runs', 'external', 'evidence']) await mkdir(join(directory, name), {mode: 0o700});
  const harness = await startCapitalHarness(join(directory, 'evidence'), {coordinationDomain: sessionId, intervalMiningSeconds: 30});
  try {
    const configuration = harness.configuration;
    const config = {schemaVersion: 'aftercheck.capital-config.v1', coordinationDomain: sessionId, sourceClass: 'LOCAL_EVM', environment: configuration.environment, account: configuration.account, inputAsset: configuration.qualification.tokenIn, maxOutstanding: 64};
    const initialized = await initializeCapitalStore(join(directory, 'private-store'), config, [{actorId: 'operator', role: 'OPERATOR'}, ...TOWER_ACTORS.map(actorId => ({actorId, role: 'AGENT'}))]);
    for (const credential of initialized.credentials) await writePrivateJson(join(directory, 'credentials', credential.actorId + '.json'), credential, {exclusive: true});
    const journals = {};
    for (const agentId of TOWER_ACTORS) {
      journals[agentId] = await freezeCapitalOperation(configuration, {agentId, operationId: sessionId + '-' + agentId, amountInRaw: TOWER_AMOUNTS[agentId], minimumOutputRaw: TOWER_MINIMUMS[agentId], quoteMaxAgeSeconds: TOWER_QUOTE_AGE, validitySeconds: TOWER_LIFETIME});
      await writePrivateJson(join(directory, 'initial-operations', agentId + '.json'), journals[agentId], {exclusive: true});
    }
    const clock = await projectOperationJournal(journals.clock);
    const references = await operationReferences(clock.active.record, configuration.environment);
    const observation = await collectLocalCapitalObservation(harness.rpc, {environment: configuration.environment, account: configuration.account, inputAsset: config.inputAsset});
    const facts = await validateLocalCapitalObservation(observation, config);
    await writePrivateJson(join(directory, 'preview-observation.json'), observation, {exclusive: true});
    const session = {schemaVersion: 'aftercheck.control-tower-session.v1', sessionId, createdAt: towerNow(), configuration, decimals: 18, profileRef: references.profile.digest,
      ownerChoices: {source: 'FICTIONAL_OPERATOR_FIXED_SIZE_DEMO_CHOICES_BEFORE_QUOTATION', quoteMaxAgeSeconds: TOWER_QUOTE_AGE, operationValiditySeconds: TOWER_LIFETIME,
        amountsRaw: TOWER_AMOUNTS, minimumOutputsRaw: TOWER_MINIMUMS},
      initialBalanceRaw: facts.balanceRaw, blockProduction: 'REAL_TIME_30_SECOND_INTERVAL_AND_IMMEDIATE_TRANSACTION_MINING', setupProcessId: process.pid, publicRpcRequests: 0, publicTradingApiRequests: 0};
    await writePrivateJson(join(directory, 'session.json'), session, {exclusive: true});
    return {directory, sessionId, close: harness.close};
  } catch (error) {await harness.close(); throw error;}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let running;
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--session') throw new Error('TOWER_SETUP_USAGE');
    const directory = privateSessionLocation(process.argv[3]);
    await mkdir(dirname(directory), {recursive: true, mode: 0o700});
    running = await setupTowerSession(directory);
    const ready = {type: 'TOWER_SESSION_READY', sessionId: running.sessionId, sessionDirectory: running.directory};
    if (process.send) process.send(ready); else process.stdout.write(JSON.stringify(ready) + '\n');
    await new Promise(done => {process.once('SIGINT', done); process.once('SIGTERM', done); process.once('disconnect', done); process.on('message', value => {if (value?.type === 'STOP') done();});});
  } catch (error) {
    process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'TOWER_SETUP_FAILED') + '\n');
    process.exitCode = 1;
  } finally {await running?.close(); if (process.connected) process.disconnect();}
}
