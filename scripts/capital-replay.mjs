// Separate-process historical replay. Imports neither SQLite nor the live harness.
import {readFile} from 'node:fs/promises';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import dgram from 'node:dgram';
import {syncBuiltinESMExports} from 'node:module';
const noNetwork=()=>{throw new Error('CAPITAL_REPLAY_NETWORK_FORBIDDEN');};
globalThis.fetch=noNetwork;net.Socket.prototype.connect=noNetwork;net.connect=noNetwork;net.createConnection=noNetwork;
tls.connect=noNetwork;http.request=noNetwork;http.get=noNetwork;https.request=noNetwork;https.get=noNetwork;dgram.createSocket=noNetwork;
syncBuiltinESMExports();
const {replayCapitalPackage}=await import('../src/capital-package.ts');
try{
  if(process.argv.length===4&&process.argv[2]==='--outcome'){
    const {replayOutcomePackage}=await import('../src/outcome-package.ts');
    const replay=await replayOutcomePackage(await readFile(process.argv[3],'utf8'));
    process.stdout.write(JSON.stringify({schemaVersion:'aftercheck.capital-operation-replay.v1',status:'REPRODUCED',verdict:replay.outcome.verdict,
      binding:replay.outcome.binding,execution:replay.outcome.execution,amountInRaw:replay.outcome.effects?.amountInRaw??null,amountOutRaw:replay.outcome.effects?.amountOutRaw??null,
      historicalOnly:true,executionAuthorized:false,networkGuard:'fetch, TCP, TLS, HTTP and UDP acquisition disabled; read-only filesystem permission invoked by demo'},null,2)+'\n');
  }else{
  if(process.argv.length!==3)throw new Error('CAPITAL_REPLAY_USAGE');
  const replay=await replayCapitalPackage(await readFile(process.argv[2],'utf8'));
  process.stdout.write(JSON.stringify({schemaVersion:replay.schemaVersion,status:replay.status,eventCount:replay.eventCount,
    sourceRevision:replay.sourceRevision,packageDigest:replay.packageDigest,revision:replay.state.revision,
    reservationStates:replay.state.reservations.map(r=>({id:r.id,state:r.state,requestedDebitRaw:r.requestedDebitRaw})),
    trust:replay.trust,networkGuard:'fetch, TCP, TLS, HTTP and UDP acquisition disabled; read-only filesystem permission invoked by demo'},null,2)+'\n');
  }
}catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'CAPITAL_REPLAY_FAILED')+'\n');process.exitCode=1;}
