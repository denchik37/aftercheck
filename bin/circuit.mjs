#!/usr/bin/env node
/** Circuit-only authenticated service. No local chain, treasury mutation or signer. */
import {resolve} from 'node:path';
import {CircuitTransport} from '../src/circuit/transport.ts';
import {PostgresCircuitLedger} from '../src/circuit/postgres-ledger.ts';
import {createCircuitServer} from '../src/circuit/server.mjs';
import {circuitRegistration} from '../src/circuit/registration.ts';
let running,transport;
try{
  const args=process.argv.slice(2),values={};
  for(let i=0;i<args.length;i+=2){if(!['--ledger','--port','--host','--origin','--trusted-proxy','--public-directory','--database','--probe-port','--probe-host'].includes(args[i])||args[i+1]===undefined||values[args[i]]!==undefined)throw new Error('CIRCUIT_START_USAGE');values[args[i]]=args[i+1];}
  if(Boolean(values['--ledger'])===Boolean(values['--database'])||values['--database']&&values['--database']!=='postgres')throw new Error('CIRCUIT_START_USAGE');
  const host=values['--host']??'127.0.0.1',port=Number(values['--port']??4173),publicOrigin=values['--origin']??null;
  const accessCode=process.env.CIRCUIT_OPERATOR_ACCESS_CODE;
  if(publicOrigin&&!accessCode)throw new Error('CIRCUIT_HOSTED_ACCESS_CODE_REQUIRED');
  if(publicOrigin&&!/^[a-f0-9]{40}$/.test(process.env.CIRCUIT_SOURCE_SHA??''))throw new Error('CIRCUIT_HOSTED_SOURCE_REQUIRED');
  const registration=circuitRegistration((publicOrigin??`http://127.0.0.1:${port}`)+'/circuit/linked',process.env.CIRCUIT_APP_ID);
  if(values['--database'])transport=new CircuitTransport({ledger:await PostgresCircuitLedger.open({
    connectionString:process.env.CIRCUIT_DATABASE_URL,ca:process.env.CIRCUIT_DATABASE_CA})});
  running=await createCircuitServer({host,port,publicOrigin,...(transport?{transport}:{ledgerPath:resolve(values['--ledger'])}),
    clientId:registration.appId,linkingEnabled:publicOrigin?process.env.CIRCUIT_HOSTED_LINKING_ENABLED==='true':true,
    probePort:values['--probe-port']===undefined?null:Number(values['--probe-port']),probeHost:values['--probe-host']??'127.0.0.1',
    trustedProxyAddresses:values['--trusted-proxy']?.split(',')??[],...(accessCode?{accessCode}:{}),
    sourceSha:process.env.CIRCUIT_SOURCE_SHA??null,publicDirectory:values['--public-directory']?resolve(values['--public-directory']):null});
  const ready={type:'CIRCUIT_SERVER_READY',url:running.url,...(!publicOrigin?{accessCode:running.accessCode}:{})};
  // Local startup credentials belong only in the private operator terminal.
  if(process.send)process.send(ready);else process.stdout.write(JSON.stringify(ready)+'\n');
  await new Promise(done=>{process.once('SIGINT',done);process.once('SIGTERM',done);process.once('disconnect',done);process.on('message',m=>{if(m?.type==='STOP')done();});});
}catch(error){process.stderr.write((/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(error?.message)?error.message:'CIRCUIT_START_FAILED')+'\n');process.exitCode=1;}
finally{await running?.close();await transport?.close();if(process.connected)process.disconnect();}
