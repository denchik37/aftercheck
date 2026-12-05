// Independent, bounded provider-evidence replay. No account or transport imports.
import '../scripts/offline-guard.mjs';
import tls from 'node:tls';
import dgram from 'node:dgram';
import {syncBuiltinESMExports} from 'node:module';
import {createReadStream} from 'node:fs';
import {canonicalJson} from '../src/json-codec.ts';
import {replayCircuitPackage} from '../src/circuit-package.ts';
import {MAX_CIRCUIT_PACKAGE_BYTES} from '../src/circuit-contracts.ts';
const forbidden=()=>{throw new Error('NETWORK_FORBIDDEN_DURING_REPLAY');};
tls.connect=forbidden;dgram.createSocket=forbidden;syncBuiltinESMExports();
try {
  const [path,...extra]=process.argv.slice(2);
  if(!path||extra.length)throw new Error('CIRCUIT_REPLAY_USAGE');
  const chunks=[];let bytes=0;
  for await(const chunk of path==='-'?process.stdin:createReadStream(path)) {
    bytes+=chunk.length;
    if(bytes>MAX_CIRCUIT_PACKAGE_BYTES)throw new Error('CIRCUIT_PACKAGE_SIZE');
    chunks.push(chunk);
  }
  let input;
  try {input=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}
  catch {throw new Error('CIRCUIT_REPLAY_INVALID_UTF8');}
  const result=await replayCircuitPackage(input);
  process.stdout.write(canonicalJson(result)+'\n');
} catch(error) {
  process.stderr.write((/^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message)?error.message:'CIRCUIT_REPLAY_REJECTED')+'\n');
  process.exitCode=1;
}
