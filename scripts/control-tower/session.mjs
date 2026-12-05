// Private local session files. Paths and credentials never form part of a
// Control Tower display projection or an exported evidence package.
import {readFile, writeFile, lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {parseJson} from '../../src/json-codec.ts';
import {CAPITAL_DEMO_UNITS, CAPITAL_DEMO_PARAMETERS} from '../outcome-local-evm/capital-read.mjs';
import {privateDirectory} from './paths.mjs';
export {privateDirectory} from './paths.mjs';

export const TOWER_ACTORS = Object.freeze(['clock', 'echo', 'tide']);
export const TOWER_AMOUNTS = Object.freeze({clock: CAPITAL_DEMO_PARAMETERS.clockRaw, echo: CAPITAL_DEMO_PARAMETERS.echoRaw, tide: CAPITAL_DEMO_PARAMETERS.tideRaw});
export const TOWER_MINIMUMS = Object.freeze({clock: (396000n * CAPITAL_DEMO_UNITS).toString(), echo: (346500n * CAPITAL_DEMO_UNITS).toString(), tide: (198000n * CAPITAL_DEMO_UNITS).toString()});
export const TOWER_QUOTE_AGE = 600;
export const TOWER_LIFETIME = 3600;
export const towerNow = () => Math.floor(Date.now() / 1000);
export const safeIdentifier = value => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value)) throw new Error('TOWER_IDENTIFIER');
  return value;
};
export function towerActor(value) {
  if (!TOWER_ACTORS.includes(value)) throw new Error('TOWER_AGENT_UNSUPPORTED');
  return value;
}
export async function writePrivateJson(path, value, {exclusive = false} = {}) {
  await writeFile(path, JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n', {mode: 0o600, flag: exclusive ? 'wx' : 'w'});
}
export async function readPrivateJson(path, maximumBytes = 8_000_000) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > maximumBytes || (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) throw new Error('TOWER_PRIVATE_FILE_UNSAFE');
  return parseJson(await readFile(path, 'utf8'));
}
export async function loadTowerSession(directoryInput) {
  const directory = await privateDirectory(directoryInput);
  const session = await readPrivateJson(join(directory, 'session.json'));
  if (session?.schemaVersion !== 'aftercheck.control-tower-session.v1' || session.configuration?.environment?.kind !== 'LOCAL_EVM' || session.configuration?.environment?.chainId !== 31337 || session.decimals !== 18) throw new Error('TOWER_SESSION_SCHEMA');
  safeIdentifier(session.sessionId);
  const operator = await readPrivateJson(join(directory, 'credentials/operator.json'), 2000);
  if (operator.actorId !== 'operator' || operator.role !== 'OPERATOR' || !/^[a-f0-9]{64}$/.test(operator.token)) throw new Error('TOWER_SESSION_OPERATOR');
  return {directory, session, operator, storeDirectory: join(directory, 'private-store')};
}
