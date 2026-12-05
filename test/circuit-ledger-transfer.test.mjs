import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {SqliteCircuitLedger} from '../src/circuit/sqlite-ledger.ts';
import {validateLedgerTransfer} from '../src/circuit/ledger-transfer.ts';
import {CircuitTransport} from '../src/circuit/transport.ts';
const AGENT='01010101-0101-4101-8101-010101010101',KEY='02020202-0202-4202-8202-020202020202',NOW=1796490000000;
function fixture(t){const directory=mkdtempSync(join(tmpdir(),'aftercheck-ledger-transfer-'));const path=join(directory,'qualification.sqlite');
  const ledger=new SqliteCircuitLedger(path);t.after(()=>{ledger.close();rmSync(directory,{recursive:true,force:true});});return{ledger,path};}

test('CI-14 authority transfer seals every existing SQLite caller and preserves uncertain actions and cooldown',t=>{
  const f=fixture(t),other=new SqliteCircuitLedger(f.path);t.after(()=>other.close());
  const id=f.ledger.reserve('start',NOW,KEY,AGENT);f.ledger.cooldown(NOW+17000);
  const snapshot=f.ledger.seal(NOW+1000);
  assert.equal(snapshot.requestsUsed,1);assert.equal(snapshot.startAttempts,1);assert.equal(snapshot.attempts[0].outcome,'reserved');
  assert.equal(snapshot.cooldownUntil,NOW+17000);assert.deepEqual(validateLedgerTransfer(snapshot),snapshot);
  assert.throws(()=>other.reserve('read',NOW+20000,null,null),/CIRCUIT_LEDGER_SEALED/);
  assert.throws(()=>other.finish(id,NOW+2000,'failed',null,null,'CIRCUIT_TIMEOUT'),/CIRCUIT_LEDGER_SEALED/);
  assert.throws(()=>other.rememberSession(id,KEY,false),/CIRCUIT_LEDGER_SEALED/);
  assert.deepEqual(f.ledger.seal(NOW+10000),snapshot,'Repeated export retains the original frozen identity');
});

test('CI-14 transfer rejects tampered counters, identities, fields and digests',t=>{
  const f=fixture(t),snapshot=f.ledger.seal(NOW);
  for(const change of [{requestsUsed:1},{startAttempts:1},{grantId:'another-budget'},{sha256:'0'.repeat(64)},{permit:'must-not-exist'}])
    assert.throws(()=>validateLedgerTransfer({...snapshot,...change}),/CIRCUIT_LEDGER_INTEGRITY/);
});

test('CI-14 a seal during an in-flight start preserves uncertainty and prevents local continuation',async t=>{
  const f=fixture(t);let reply;const wait=new Promise(resolve=>{reply=resolve;});
  const transport=new CircuitTransport({ledger:f.ledger,fetchImpl:async()=>wait,now:()=>NOW});
  const request=transport.startPaper('controlled-only-credential',{agentId:AGENT,idempotencyKey:KEY});
  await new Promise(resolve=>setImmediate(resolve));
  const snapshot=f.ledger.seal(NOW+1);assert.equal(snapshot.requestsUsed,1);assert.equal(snapshot.attempts[0].outcome,'reserved');
  reply(new Response(JSON.stringify({kind:'session',id:KEY,agentId:AGENT,walletId:null,status:'running'}),{headers:{'content-type':'application/json'}}));
  await assert.rejects(request,/CIRCUIT_LEDGER_SEALED/);assert.deepEqual(f.ledger.seal(),snapshot);await transport.close();
});

test('CI-03 remote admission rechecks authorization immediately before every kind of provider dispatch',async t=>{
  for(const kind of ['token','read','start','stop']){
    const f=fixture(t);let release,entered,allowed=true,calls=0;
    const gate=new Promise(resolve=>{release=resolve;}),reserved=new Promise(resolve=>{entered=resolve;});
    if(kind==='stop'){const id=f.ledger.reserve('start',NOW,KEY,AGENT);f.ledger.rememberSession(id,KEY,false);f.ledger.finish(id,NOW,'succeeded',200,null,null);}
    const ledger=new Proxy(f.ledger,{get(target,key){if(key==='reserve')return async(...args)=>{const id=target.reserve(...args);entered();await gate;return id;};
      const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
    const transport=new CircuitTransport({ledger,now:()=>NOW,fetchImpl:async()=>{calls++;return new Response('{}');}});
    const guard=()=>{if(!allowed)throw new Error('CIRCUIT_CONNECTION_CHANGED');};
    const request=kind==='token'?transport.exchangeCode({code:'controlled-code',codeVerifier:'v'.repeat(64),redirectUri:'http://127.0.0.1:4173/circuit/linked'},guard):
      kind==='read'?transport.read('controlled-credential',{},guard):kind==='start'?transport.startPaper('controlled-credential',{agentId:AGENT,idempotencyKey:KEY},guard):
      transport.stopPaper('controlled-credential',{sessionId:KEY,idempotencyKey:AGENT},guard);
    const rejected=assert.rejects(request,/CIRCUIT_CONNECTION_CHANGED/);
    await reserved;allowed=false;release();await rejected;
    assert.equal(calls,0,'The original authority disappeared while the database reservation was pending');
    assert.equal((await transport.summary()).requestsUsed,kind==='stop'?2:1,'Canceled reservations remain conservatively charged');
    await transport.close();
  }
});

test('CI-03 closing the transport during remote admission prevents dispatch',async t=>{
  const f=fixture(t);let release,entered,calls=0;const gate=new Promise(resolve=>{release=resolve;}),reserved=new Promise(resolve=>{entered=resolve;});
  const ledger=new Proxy(f.ledger,{get(target,key){if(key==='reserve')return async(...args)=>{const id=target.reserve(...args);entered();await gate;return id;};
    const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
  const transport=new CircuitTransport({ledger,now:()=>NOW,fetchImpl:async()=>{calls++;return new Response('{}');}});
  const request=transport.read('controlled-credential'),rejected=assert.rejects(request,/CIRCUIT_LEDGER_CLOSED/);
  await reserved;await transport.close();release();await rejected;assert.equal(calls,0);
});

test('CI-15 transfer CLI requires stopped-runtime confirmation and writes an exact private non-overwriting snapshot',t=>{
  const f=fixture(t),id=f.ledger.reserve('read',NOW,null,null);f.ledger.finish(id,NOW,'succeeded',200,null,null);f.ledger.close();
  const destination=f.path+'.transfer.json',cli=new URL('../bin/circuit-ledger.mjs',import.meta.url);
  const run=args=>spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types',cli.pathname,...args],{encoding:'utf8'});
  const args=['seal','--ledger',f.path,'--out',destination];
  assert.notEqual(run(args).status,0,'An old runtime must not remain active during transfer');
  const result=run([...args,'--confirm-stopped','true']);assert.equal(result.status,0,result.stderr);
  const report=JSON.parse(result.stdout),snapshot=validateLedgerTransfer(JSON.parse(readFileSync(destination,'utf8')));
  assert.equal(report.status,'SEALED');assert.equal(report.sha256,snapshot.sha256);assert.equal(report.requestsUsed,1);
  if(process.platform!=='win32'){
    assert.equal(statSync(destination).mode&0o777,0o600);assert.equal(statSync(f.path).mode&0o777,0o400);
    assert.throws(()=>new SqliteCircuitLedger(f.path),/CIRCUIT_LEDGER_UNAVAILABLE/,'Even an old O_RDWR runtime cannot reopen the retired file');
  }
  assert.notEqual(run([...args,'--confirm-stopped','true']).status,0,'Existing transfer bytes are never overwritten');
  assert.equal(readFileSync(destination,'utf8').includes('access_token'),false);
});
