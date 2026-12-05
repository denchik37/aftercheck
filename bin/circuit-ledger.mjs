#!/usr/bin/env node
/** Private one-way authority transfer. No provider requests and no credential output. */
import {readFileSync,fsyncSync,openSync,writeFileSync,closeSync,chmodSync,lstatSync,realpathSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {SqliteCircuitLedger,privateLedgerPath} from '../src/circuit/sqlite-ledger.ts';
import {initializePostgresCircuitLedger} from '../src/circuit/postgres-ledger.ts';
import {validateLedgerTransfer} from '../src/circuit/ledger-transfer.ts';
import {canonicalJson,parseJson} from '../src/json-codec.ts';

let ledger;
try{
  const [command,...args]=process.argv.slice(2),values={};
  for(let i=0;i<args.length;i+=2){if(!['--ledger','--out','--snapshot','--confirm-stopped'].includes(args[i])||args[i+1]===undefined||values[args[i]])throw new Error('CIRCUIT_LEDGER_USAGE');values[args[i]]=args[i+1];}
  if(command==='seal'&&Object.keys(values).length===3&&values['--ledger']&&values['--out']&&values['--confirm-stopped']==='true'){
    const source=resolve(values['--ledger']),destination=resolve(values['--out']);
    if(source===destination||existsSync(destination)||!existsSync(source))throw new Error('CIRCUIT_LEDGER_TRANSFER_PATH');
    // Validate the private destination boundary without ever overwriting an existing file.
    privateLedgerPath(destination,false);
    const descriptor=openSync(destination,'wx',0o600);
    try{
      ledger=new SqliteCircuitLedger(source);
      const snapshot=ledger.seal();
      writeFileSync(descriptor,canonicalJson(snapshot)+'\n');fsyncSync(descriptor);
      ledger.close();ledger=null;
      // The operator must stop every runtime first, including older revisions.
      // Old local runtime revisions do not understand the seal table. Read-only bytes
      // additionally prevent their required O_RDWR open; keep this source retired.
      chmodSync(source,0o400);
      process.stdout.write(JSON.stringify({status:'SEALED',sha256:snapshot.sha256,requestsUsed:snapshot.requestsUsed,startAttempts:snapshot.startAttempts})+'\n');
    }finally{closeSync(descriptor);}
  }else if(command==='initialize-postgres'&&Object.keys(values).length===1&&values['--snapshot']){
    const path=resolve(values['--snapshot']),info=lstatSync(path),directory=lstatSync(dirname(path));
    if(!info.isFile()||info.isSymbolicLink()||info.nlink!==1||info.size>100000||realpathSync(path)!==path||
        !directory.isDirectory()||directory.isSymbolicLink()||process.platform!=='win32'&&((info.mode|directory.mode)&0o077)!==0)throw new Error('CIRCUIT_LEDGER_TRANSFER_PATH');
    const snapshot=validateLedgerTransfer(parseJson(readFileSync(path,'utf8'),100000));
    const result=await initializePostgresCircuitLedger({connectionString:process.env.CIRCUIT_DATABASE_URL,
      ...(process.env.CIRCUIT_DATABASE_CA?{ca:process.env.CIRCUIT_DATABASE_CA}:{})},snapshot);
    process.stdout.write(JSON.stringify({status:'INITIALIZED',...result})+'\n');
  }else throw new Error('CIRCUIT_LEDGER_USAGE');
}catch(error){
  process.stderr.write((/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(error?.message)?error.message:'CIRCUIT_LEDGER_TRANSFER_FAILED')+'\n');process.exitCode=1;
}finally{ledger?.close();}
