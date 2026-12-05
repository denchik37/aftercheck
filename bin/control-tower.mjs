#!/usr/bin/env node
// Start an authenticated loopback operator app for an explicitly prepared local session.
import {resolve} from 'node:path';
import {createTowerApp} from '../src/control-tower/app.mjs';
import {createTowerServer} from '../src/control-tower/server.mjs';
let server;
try {
  const args=process.argv.slice(2), values={};
  for(let i=0;i<args.length;i+=2){if(!['--session','--port','--circuit-ledger'].includes(args[i])||args[i+1]===undefined||values[args[i]]!==undefined)throw new Error('TOWER_START_USAGE');values[args[i]]=args[i+1];}
  if(!values['--session'])throw new Error('TOWER_START_USAGE');
  const port=values['--port']===undefined?4173:Number(values['--port']);
  if(!Number.isInteger(port)||port<0||port>65535)throw new Error('TOWER_PORT');
  const app=await createTowerApp(resolve(values['--session']));
  server=await createTowerServer({app,port,circuitOptions:values['--circuit-ledger']?{ledgerPath:resolve(values['--circuit-ledger']),sourceSha:process.env.CIRCUIT_SOURCE_SHA??null}:null});
  const ready={type:'TOWER_SERVER_READY',url:server.url,accessCode:server.accessCode};
  // This line belongs only in the private operator terminal, never CI artifacts.
  if(process.send)process.send(ready);else process.stdout.write(JSON.stringify(ready)+'\n');
  await new Promise(done=>{process.once('SIGINT',done);process.once('SIGTERM',done);process.once('disconnect',done);process.on('message',m=>{if(m?.type==='STOP')done();});});
}catch(error){process.stderr.write((/^[A-Z][A-Z0-9_]{1,100}$/.test(error?.message)?error.message:'TOWER_START_FAILED')+'\n');process.exitCode=1;}
finally{await server?.close();if(process.connected)process.disconnect();}
