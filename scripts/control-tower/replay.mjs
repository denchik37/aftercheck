// Independent historical replay: no SQLite, live session, client or executor imports.
import '../offline-guard.mjs';
import tls from 'node:tls';
import dgram from 'node:dgram';
import {syncBuiltinESMExports} from 'node:module';
import {createReadStream} from 'node:fs';
import {parseJson, canonicalJson} from '../../src/json-codec.ts';
import {replayOutcomePackage} from '../../src/outcome-package.ts';
import {operationFeedback} from '../../src/outcome-feedback.ts';
import {replayCapitalPackage} from '../../src/capital-package.ts';
import {replayConformance} from '../../src/conformance-package.ts';
import {compatibilityView} from '../../src/conformance-presentation.ts';
const forbidNetwork=()=>{throw new Error('NETWORK_FORBIDDEN_DURING_REPLAY');};
tls.connect=forbidNetwork;dgram.createSocket=forbidNetwork;syncBuiltinESMExports();

export async function replayTowerPackage(kind, input) {
  const parsed = typeof input === 'string' ? parseJson(input, 8_000_000) : parseJson(canonicalJson(input), 8_000_000);
  let result;
  if (kind === 'operation') {
    result = await replayOutcomePackage(parsed);
    result = {...result, feedback: await operationFeedback(result.record)};
  } else if (kind === 'capital') result = await replayCapitalPackage(parsed);
  else if (kind === 'conformance') {const p = await replayConformance(parsed); result = {package:p,report:p.report,view:compatibilityView(p.report)};}
  else throw new Error('TOWER_PACKAGE_KIND');
  return {schemaVersion:'aftercheck.control-tower-replay.v1',kind,status:'REPRODUCED',historicalOnly:true,
    createsReservation:false,currentCapacityEstablished:false,executionAuthorized:false,result};
}
try {
  const [kind, path, ...extra] = process.argv.slice(2);
  if (!kind || !path || extra.length) throw new Error('TOWER_REPLAY_USAGE');
  const source = path === '-' ? process.stdin : createReadStream(path);
  const chunks = []; let bytes = 0;
  for await (const chunk of source) {
    bytes += chunk.length;
    if (bytes > 8_000_000) throw new Error('TOWER_REPLAY_SIZE');
    chunks.push(chunk);
  }
  let input;
  try {input = new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks));}
  catch {throw new Error('TOWER_REPLAY_INVALID_UTF8');}
  process.stdout.write(canonicalJson(await replayTowerPackage(kind,input))+'\n');
} catch (error) {
  process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(error?.message) ? error.message : 'TOWER_REPLAY_REJECTED')+'\n');
  process.exitCode=1;
}
