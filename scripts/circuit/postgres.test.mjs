/** Real PostgreSQL qualification. Fails if the explicit local test database is unavailable; never contacts Circuit. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {PostgresCircuitLedger,initializePostgresCircuitLedger} from '../../src/circuit/postgres-ledger.ts';
import {SqliteCircuitLedger} from '../../src/circuit/sqlite-ledger.ts';
import {CircuitTransport} from '../../src/circuit/transport.ts';
import {createLedgerTransfer} from '../../src/circuit/ledger-transfer.ts';

const supplied=process.env.CIRCUIT_TEST_DATABASE_URL;
assert.ok(supplied,'CIRCUIT_TEST_DATABASE_URL is required for actual PostgreSQL tests');
const base=new URL(supplied);
assert.ok(['127.0.0.1','[::1]','localhost'].includes(base.hostname),'Tests require a disposable loopback database');
const NOW=1796490000000,AGENT='01010101-0101-4101-8101-010101010101',SESSION='02020202-0202-4202-8202-020202020202',KEY='03030303-0303-4303-8303-030303030303';
const PERMIT='controlled-postgres-test-credential-never-live';
const reply=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const terminal=(status='running',id=SESSION)=>({kind:'session',id,agentId:AGENT,walletId:null,status});
const isCode=code=>error=>{assert.equal(error.code,code);assert.equal(String(error).includes(PERMIT),false);return true;};

async function database(t,prepare=null,transformTransfer=null){
  const admin=new Pool({connectionString:supplied,max:1,connectionTimeoutMillis:2000});admin.on('error',()=>{});
  const name='circuit_test_'+randomUUID().replaceAll('-','');await admin.query(`CREATE DATABASE "${name}"`);
  const url=new URL(base);url.pathname='/'+name;
  const options={connectionString:url.href,allowInsecureLoopback:true};
  const control=new Pool({connectionString:url.href,max:2,connectionTimeoutMillis:2000});control.on('error',()=>{});
  const directory=mkdtempSync(join(tmpdir(),'aftercheck-postgres-source-')),source=new SqliteCircuitLedger(join(directory,'grant.sqlite'));
  if(prepare)await prepare(source);
  const sealed=source.seal(NOW),transfer=transformTransfer?transformTransfer(sealed):sealed;source.close();
  const ledgers=[];
  t.after(async()=>{
    await Promise.all(ledgers.map(ledger=>ledger.close()));await control.end();
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);await admin.end();rmSync(directory,{recursive:true,force:true});
  });
  return {options,control,transfer,async initialize(){return initializePostgresCircuitLedger(options,transfer);},
    async open(){const ledger=await PostgresCircuitLedger.open(options);ledgers.push(ledger);return ledger;}};
}

test('CI-14/15 hosted startup never initializes an absent grant, and import cannot overwrite authority',async t=>{
  const f=await database(t);
  await assert.rejects(f.open(),isCode('CIRCUIT_LEDGER_NOT_INITIALIZED'));
  assert.equal((await f.control.query("SELECT to_regnamespace('aftercheck_circuit') AS schema")).rows[0].schema,null);
  const initialized=await f.initialize();assert.equal(initialized.importSha256,f.transfer.sha256);
  const ledger=await f.open();assert.equal((await ledger.summary()).requestsUsed,0);
  await ledger.reserve('read',NOW,null,null);
  await assert.rejects(f.initialize(),isCode('CIRCUIT_LEDGER_UNAVAILABLE'));
  assert.equal((await ledger.summary()).requestsUsed,1,'A second import cannot restore an older request allowance');
});

test('CI-14 independent processes share the exact sixty-request grant and leave two cleanup requests',async t=>{
  const f=await database(t,source=>{for(let i=0;i<57;i++){const id=source.reserve('read',NOW,null,null);source.finish(id,NOW,'succeeded',200,null,null);}});
  await f.initialize();
  const moduleUrl=new URL('../../src/circuit/postgres-ledger.ts',import.meta.url).href;
  const program=`import {PostgresCircuitLedger} from ${JSON.stringify(moduleUrl)};
    const ledger=await PostgresCircuitLedger.open({connectionString:process.env.CIRCUIT_TEST_DATABASE_URL,allowInsecureLoopback:true});
    try {await ledger.reserve('read',${NOW},null,null);process.stdout.write('accepted');}
    catch(error){process.stdout.write(error.code);}finally{await ledger.close();}`;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',program],
      {env:{...process.env,CIRCUIT_TEST_DATABASE_URL:f.options.connectionString},stdio:['ignore','pipe','pipe']});
    let output='',errors='';child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>errors+=data);
    child.on('error',reject);child.on('exit',code=>code===0?resolve(output):reject(new Error(errors)));
  });
  const results=await Promise.all(Array.from({length:6},run));
  assert.equal(results.filter(x=>x==='accepted').length,1);assert.equal(results.filter(x=>x==='CIRCUIT_REQUEST_BUDGET_EXHAUSTED').length,5);
  const restarted=await f.open();assert.equal((await restarted.summary()).requestsUsed,58);
  await assert.rejects(restarted.reserve('token',NOW,null,null),isCode('CIRCUIT_REQUEST_BUDGET_EXHAUSTED'));
});

test('CI-05/14 migrated Paper ownership permits only two final cleanup attempts and preserves all counts',async t=>{
  const secondSession='04040404-0404-4404-8404-040404040404';
  const f=await database(t,source=>{
    for(const [key,session]of [[KEY,SESSION],[randomUUID(),secondSession]]){const id=source.reserve('start',NOW,key,AGENT);source.rememberSession(id,session,false);source.finish(id,NOW,'succeeded',200,null,null);source.markStopped(session);}
    for(let i=0;i<56;i++){const id=source.reserve('read',NOW,null,null);source.finish(id,NOW,'succeeded',200,null,null);}
  },sealed=>createLedgerTransfer({sealedAt:sealed.sealedAt,requestsUsed:sealed.requestsUsed,startAttempts:sealed.startAttempts,
    cooldownUntil:sealed.cooldownUntil,attempts:sealed.attempts,
    // Explicit legacy fixture: the earlier implementation could start two
    // outstanding sessions. Import must retain both cleanup obligations.
    sessions:sealed.sessions.map(session=>({...session,stopped:0}))}));
  await f.initialize();const ledger=await f.open();let calls=0;
  const transport=new CircuitTransport({ledger,now:()=>NOW,fetchImpl:async(_url,init)=>{calls++;return reply(terminal('stopped',JSON.parse(init.body).sessionId));}});
  await transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()});
  await transport.stopPaper(PERMIT,{sessionId:secondSession,idempotencyKey:randomUUID()});
  assert.equal(calls,2);assert.equal((await transport.summary()).requestsUsed,60);
  assert.deepEqual((await transport.summary()).stoppedSessionIds,[SESSION,secondSession]);
  await assert.rejects(transport.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:randomUUID()}),isCode('CIRCUIT_REQUEST_BUDGET_EXHAUSTED'));
  await transport.close();const restarted=await f.open();assert.equal((await restarted.summary()).requestsUsed,60);
});

test('CI-14 a crashed start survives migration/restart; only the same explicit retry can resolve uncertainty',async t=>{
  const f=await database(t,source=>{source.reserve('start',NOW,KEY,AGENT);});await f.initialize();
  const first=await f.open();assert.equal((await first.summary()).unresolvedStartAttempts,1);await first.close();
  const second=await f.open();await assert.rejects(second.reserve('start',NOW,randomUUID(),AGENT),isCode('CIRCUIT_START_UNRESOLVED'));
  const id=await second.reserve('start',NOW,KEY,AGENT);assert.equal(id,2);
  await second.rememberSession(id,SESSION,false);await second.finish(id,NOW,'succeeded',200,null,null);
  assert.equal((await second.summary()).unresolvedStartAttempts,0);assert.equal(await second.sessionAgentId(SESSION),AGENT);
  await assert.rejects(second.reserve('start',NOW,randomUUID(),AGENT),isCode('CIRCUIT_SESSION_BUDGET_EXHAUSTED'));
  await assert.rejects(second.reserve('stop',NOW,KEY,SESSION),isCode('CIRCUIT_IDEMPOTENCY_CONFLICT'));
  await assert.rejects(second.sessionAgentId(randomUUID()),isCode('CIRCUIT_SESSION_NOT_OWNED'));
});

test('CI-05/14 outstanding Paper activity survives PostgreSQL restart and blocks starts until a confirmed stop',async t=>{
  const f=await database(t);await f.initialize();const original=await f.open();let calls=0,stopped=false,starts=0;
  const fetchImpl=async(_url,init)=>{
    calls++;
    if(init.method==='GET')return reply({wallets:[],sessions:[]});
    const body=JSON.parse(init.body);
    if(body.kind==='start')return reply(terminal('running',++starts===1?SESSION:'04040404-0404-4404-8404-040404040404'));
    return reply(terminal(stopped?'stopped':'running',body.sessionId));
  };
  const a=new CircuitTransport({ledger:original,now:()=>NOW,fetchImpl});
  await a.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:KEY});await a.close();
  const restarted=await f.open(),b=new CircuitTransport({ledger:restarted,now:()=>NOW,fetchImpl});
  await assert.rejects(b.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()}),isCode('CIRCUIT_PAPER_SESSION_OUTSTANDING'));
  assert.equal((await b.summary()).outstandingPaperSessions,1);assert.equal(calls,1);
  await b.read(PERMIT);
  assert.equal((await b.summary()).outstandingPaperSessions,1,'A missing list entry cannot prove terminal cleanup');
  const stopKey=randomUUID();await b.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey});
  await assert.rejects(b.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()}),isCode('CIRCUIT_PAPER_SESSION_OUTSTANDING'));
  stopped=true;await b.stopPaper(PERMIT,{sessionId:SESSION,idempotencyKey:stopKey});
  assert.equal((await b.summary()).outstandingPaperSessions,0);
  await b.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:randomUUID()});
  const summary=await b.summary();assert.equal(summary.outstandingPaperSessions,1);assert.equal(summary.startAttempts,2);
  assert.equal(summary.requestsUsed,5);assert.equal(calls,5);await b.close();
});

test('CI-14 independent PostgreSQL processes cannot pass the outstanding-session check before attempt completion',async t=>{
  const f=await database(t);await f.initialize();const ledger=await f.open();
  const start=await ledger.reserve('start',NOW,KEY,AGENT);await ledger.rememberSession(start,SESSION,false);
  const moduleUrl=new URL('../../src/circuit/postgres-ledger.ts',import.meta.url).href;
  const program=`import {PostgresCircuitLedger} from ${JSON.stringify(moduleUrl)};
    import {randomUUID} from 'node:crypto';
    const ledger=await PostgresCircuitLedger.open({connectionString:process.env.CIRCUIT_TEST_DATABASE_URL,allowInsecureLoopback:true});
    try {await ledger.reserve('start',${NOW},randomUUID(),'${AGENT}');process.stdout.write('accepted');}
    catch(error){process.stdout.write(error.code);}finally{await ledger.close();}`;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',program],
      {env:{...process.env,CIRCUIT_TEST_DATABASE_URL:f.options.connectionString},stdio:['ignore','pipe','pipe'],timeout:10000});
    let output='',errors='';child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>errors+=data);
    child.on('error',reject);child.on('close',code=>code===0?resolve(output):reject(new Error(errors)));
  });
  assert.deepEqual(await Promise.all(Array.from({length:3},run)),Array(3).fill('CIRCUIT_PAPER_SESSION_OUTSTANDING'));
  await ledger.finish(start,NOW,'succeeded',200,null,null);
  assert.equal((await ledger.summary()).requestsUsed,1);assert.equal((await ledger.summary()).startAttempts,1);
  assert.equal((await ledger.summary()).outstandingPaperSessions,1);
});

test('CI-14 cooldown survives independent connections and restart without consuming requests',async t=>{
  const f=await database(t,source=>source.cooldown(NOW+17000));await f.initialize();
  const first=await f.open();await assert.rejects(first.reserve('read',NOW,null,null),error=>{assert.equal(error.code,'CIRCUIT_RATE_LIMITED');assert.equal(error.retryAfterMs,17000);return true;});
  await first.close();const second=await f.open();assert.equal((await second.summary(NOW+5000)).retryAfterMs,12000);
  assert.equal((await second.summary(NOW)).requestsUsed,0);assert.equal(await second.reserve('read',NOW+17000,null,null),1);
});

test('CI-14 lost attempts, corrupted identity and schema mismatch fail closed without outbound dispatch',async t=>{
  const f=await database(t);await f.initialize();const ledger=await f.open();await ledger.reserve('read',NOW,null,null);
  await f.control.query('DELETE FROM aftercheck_circuit.attempts WHERE id=1');
  let calls=0;const transport=new CircuitTransport({ledger,fetchImpl:async()=>{calls++;return reply({});}});
  await assert.rejects(transport.read(PERMIT),isCode('CIRCUIT_LEDGER_INTEGRITY'));assert.equal(calls,0);
  await f.control.query("UPDATE aftercheck_circuit.authority SET grant_id='different-grant'");
  await assert.rejects(f.open(),isCode('CIRCUIT_LEDGER_INTEGRITY'));
  await f.control.query('ALTER TABLE aftercheck_circuit.authority RENAME COLUMN version TO future_version');
  await assert.rejects(f.open(),isCode('CIRCUIT_LEDGER_INTEGRITY'));
});

test('CI-14 real database lock timeout is bounded and cannot dispatch or consume a provider request',async t=>{
  const f=await database(t);await f.initialize();const ledger=await f.open(),locker=await f.control.connect();
  await locker.query('BEGIN');await locker.query('SELECT singleton FROM aftercheck_circuit.authority WHERE singleton=1 FOR UPDATE');
  let calls=0;const transport=new CircuitTransport({ledger,fetchImpl:async()=>{calls++;return reply({});}}),started=Date.now();
  try{await assert.rejects(transport.read(PERMIT),isCode('CIRCUIT_LEDGER_UNAVAILABLE'));}
  finally{await locker.query('ROLLBACK');locker.release();}
  assert.ok(Date.now()-started<3500);assert.equal(calls,0);assert.equal((await ledger.summary()).requestsUsed,0);
});

test('CI-14 database statement failure rolls back atomic admission and sanitizes driver errors',async t=>{
  const f=await database(t);await f.initialize();const ledger=await f.open();
  await f.control.query(`CREATE FUNCTION aftercheck_circuit.reject_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'controlled-private-driver-marker'; END $$;
    CREATE TRIGGER reject_update BEFORE UPDATE ON aftercheck_circuit.authority FOR EACH ROW EXECUTE FUNCTION aftercheck_circuit.reject_update();`);
  await assert.rejects(ledger.reserve('read',NOW,null,null),error=>{assert.equal(error.code,'CIRCUIT_LEDGER_UNAVAILABLE');assert.equal(String(error).includes('controlled-private-driver-marker'),false);return true;});
  assert.equal((await f.control.query('SELECT COUNT(*) AS n FROM aftercheck_circuit.attempts')).rows[0].n,'0');
  await f.control.query('DROP TRIGGER reject_update ON aftercheck_circuit.authority');
  assert.equal(await ledger.reserve('read',NOW,null,null),1);
});

test('CI-14 a provider start whose durable observation fails remains charged and unresolved',async t=>{
  const f=await database(t);await f.initialize();const ledger=await f.open();let calls=0;
  await f.control.query(`CREATE FUNCTION aftercheck_circuit.reject_session() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'controlled-session-write-failure'; END $$;
    CREATE TRIGGER reject_session BEFORE INSERT ON aftercheck_circuit.sessions FOR EACH ROW EXECUTE FUNCTION aftercheck_circuit.reject_session();`);
  const transport=new CircuitTransport({ledger,now:()=>NOW,fetchImpl:async()=>{calls++;return reply(terminal());}});
  await assert.rejects(transport.startPaper(PERMIT,{agentId:AGENT,idempotencyKey:KEY}),isCode('CIRCUIT_LEDGER_UNAVAILABLE'));
  assert.equal(calls,1);assert.equal((await transport.summary()).requestsUsed,1);assert.equal((await transport.summary()).unresolvedStartAttempts,1);
  await transport.close();const restarted=await f.open();assert.equal((await restarted.summary()).unresolvedStartAttempts,1);
});

test('CI-15 production database TLS cannot be disabled by URL or a non-loopback option',async()=>{
  for(const options of [
    {connectionString:'postgres://u:p@public.example/db?sslmode=disable'},
    {connectionString:'postgres://u:p@public.example/db',allowInsecureLoopback:true},
    {connectionString:'postgres://u:p@public.example/db?sslrootcert=/tmp/other'},
    {connectionString:'postgres://u@public.example/db'},
  ])await assert.rejects(PostgresCircuitLedger.open(options),/CIRCUIT_DATABASE_/);
});

test(process.env.CIRCUIT_TEST_DATABASE_CA_FILE?
  'CI-15 actual TLS connection verifies the supplied CA and refuses an untrusted certificate':
  'CI-15 default TLS refuses an unqualified local PostgreSQL connection',async t=>{
  const f=await database(t);await f.initialize();
  await assert.rejects(PostgresCircuitLedger.open({connectionString:f.options.connectionString}),isCode('CIRCUIT_LEDGER_UNAVAILABLE'));
  if(process.env.CIRCUIT_TEST_DATABASE_CA_FILE){
    const ca=readFileSync(process.env.CIRCUIT_TEST_DATABASE_CA_FILE,'utf8');
    const secure=await PostgresCircuitLedger.open({connectionString:f.options.connectionString,ca});
    try{assert.equal((await secure.summary()).requestsUsed,0);assert.equal(await secure.reserve('read',NOW,null,null),1);}
    finally{await secure.close();}
  }
});
