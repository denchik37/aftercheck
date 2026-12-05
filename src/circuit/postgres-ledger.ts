/** Durable single-grant PostgreSQL authority. No provider credentials or automatic schema/bootstrap. */
import {Pool, type PoolClient, type PoolConfig} from 'pg';
import {CIRCUIT_GRANT_ID, CIRCUIT_REQUEST_LIMIT, CIRCUIT_START_LIMIT, CIRCUIT_CLEANUP_RESERVE,
  CircuitTransportError, type CircuitBudgetSummary, type CircuitLedger, type RequestKind} from './ledger.ts';
import {validateLedgerData, validateLedgerTransfer, type LedgerAttempt, type LedgerSession} from './ledger-transfer.ts';

export interface PostgresLedgerOptions {
  connectionString: string;
  ca?: string;
  /** Only a literal loopback database used by local qualification tests may disable TLS. */
  allowInsecureLoopback?: boolean;
}
type State={requests:number;starts:number;cooldown:number;attempts:LedgerAttempt[];sessions:LedgerSession[]};
const schema='aftercheck_circuit';
function fail(code:string):never{throw new CircuitTransportError(code);}
const safe=(error:unknown):CircuitTransportError=>error instanceof CircuitTransportError?error:new CircuitTransportError('CIRCUIT_LEDGER_UNAVAILABLE');

function poolConfiguration(options:PostgresLedgerOptions):PoolConfig {
  if(typeof options?.connectionString!=='string'||options.connectionString.length>8192)fail('CIRCUIT_DATABASE_CONFIGURATION');
  let url:URL;try{url=new URL(options.connectionString);}catch{fail('CIRCUIT_DATABASE_CONFIGURATION');}
  if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||url.hash||!url.username||!url.password||
      !/^\/[A-Za-z0-9_-]{1,63}$/.test(url.pathname))fail('CIRCUIT_DATABASE_CONFIGURATION');
  if([...url.searchParams.keys()].some(k=>k!=='sslmode')||url.searchParams.getAll('sslmode').length>1||
      url.searchParams.has('sslmode')&&!['require','verify-full'].includes(url.searchParams.get('sslmode')!))fail('CIRCUIT_DATABASE_CONFIGURATION');
  if(options.allowInsecureLoopback&&(!['127.0.0.1','[::1]','localhost'].includes(url.hostname)||url.search))fail('CIRCUIT_DATABASE_TLS_REQUIRED');
  if(options.ca!==undefined&&(typeof options.ca!=='string'||options.ca.length>131072||!options.ca.includes('-----BEGIN CERTIFICATE-----')))fail('CIRCUIT_DATABASE_CONFIGURATION');
  const port=url.port?Number(url.port):5432;
  if(!Number.isInteger(port)||port<1||port>65535)fail('CIRCUIT_DATABASE_CONFIGURATION');
  let user:string,password:string;try{user=decodeURIComponent(url.username);password=decodeURIComponent(url.password);}catch{fail('CIRCUIT_DATABASE_CONFIGURATION');}
  // Explicit fields avoid pg's URL sslmode parser overriding verification or accepting environment fallbacks.
  return {host:url.hostname.replace(/^\[|\]$/g,''),port,user,password,database:url.pathname.slice(1),
    ssl:options.allowInsecureLoopback?false:{rejectUnauthorized:true,...(options.ca?{ca:options.ca}:{})},
    max:4,connectionTimeoutMillis:2000,idleTimeoutMillis:10000,statement_timeout:2000,query_timeout:2500,
    lock_timeout:1500,idle_in_transaction_session_timeout:3000,application_name:'aftercheck-circuit-ledger',
    enableChannelBinding:true,options:'-c search_path=pg_catalog -c synchronous_commit=on'};
}
function makePool(options:PostgresLedgerOptions):Pool {
  const pool=new Pool(poolConfiguration(options));
  // Pool errors can contain URLs, usernames and database details; never log raw driver objects.
  pool.on('error',()=>{});
  return pool;
}
function number(value:unknown):number {
  if(typeof value!=='string'&&typeof value!=='number')fail('CIRCUIT_LEDGER_INTEGRITY');
  if(typeof value==='string'&&!/^(0|[1-9][0-9]*)$/.test(value))fail('CIRCUIT_LEDGER_INTEGRITY');
  const n=typeof value==='number'?value:Number(value);
  if(!Number.isSafeInteger(n)||n<0)fail('CIRCUIT_LEDGER_INTEGRITY');
  return n;
}
async function state(client:PoolClient):Promise<State> {
  const result=await client.query(`SELECT * FROM ${schema}.authority WHERE singleton=1 FOR UPDATE`);
  if(result.rowCount!==1)fail('CIRCUIT_LEDGER_NOT_INITIALIZED');
  const grant=result.rows[0];
  if(grant.version!==1||grant.grant_id!==CIRCUIT_GRANT_ID||grant.request_limit!==60||grant.start_limit!==2||
      grant.cleanup_reserve!==2||!/^[a-f0-9]{64}$/.test(grant.import_sha256))fail('CIRCUIT_LEDGER_INTEGRITY');
  const rawAttempts=await client.query(`SELECT * FROM ${schema}.attempts ORDER BY id LIMIT 61`);
  const attempts=rawAttempts.rows.map(a=>({...a,id:number(a.id),started_at:number(a.started_at),finished_at:a.finished_at===null?null:number(a.finished_at)})) as LedgerAttempt[];
  const sessions=(await client.query(`SELECT * FROM ${schema}.sessions ORDER BY start_attempt,session_id LIMIT 3`)).rows as LedgerSession[];
  const resultState={requests:number(grant.requests_used),starts:number(grant.starts_used),cooldown:number(grant.cooldown_until),attempts,sessions};
  validateLedgerData(attempts,sessions,resultState.requests,resultState.starts,resultState.cooldown);
  return resultState;
}
function unresolved(s:State):LedgerAttempt[] {
  return s.attempts.filter(a=>a.kind==='start'&&a.outcome!=='succeeded'&&
    !s.attempts.some(b=>b.kind==='start'&&b.idempotency_key===a.idempotency_key&&b.subject_id===a.subject_id&&b.outcome==='succeeded')&&
    !s.sessions.some(b=>b.start_attempt===a.id));
}
function summarize(s:State,at:number):CircuitBudgetSummary {
  if(!Number.isSafeInteger(at)||at<0)fail('CIRCUIT_CLOCK_INVALID');
  return {requestLimit:60,requestsUsed:s.requests,requestsRemaining:60-s.requests,startLimit:2,startAttempts:s.starts,cleanupReserve:2,
    startedSessionIds:s.sessions.map(x=>x.session_id),stoppedSessionIds:s.sessions.filter(x=>x.stopped===1).map(x=>x.session_id),
    outstandingPaperSessions:s.sessions.filter(x=>x.stopped!==1).length,
    unresolvedStartAttempts:unresolved(s).length,retryAfterMs:s.cooldown>at?s.cooldown-at:null};
}

export class PostgresCircuitLedger implements CircuitLedger {
  #pool:Pool;
  #closed=false;
  private constructor(pool:Pool){this.#pool=pool;}
  static async open(options:PostgresLedgerOptions):Promise<PostgresCircuitLedger>{
    const ledger=new PostgresCircuitLedger(makePool(options));
    try{await ledger.summary();return ledger;}catch(error){await ledger.close();throw safe(error);}
  }
  async #run<T>(fn:(client:PoolClient,s:State)=>Promise<T>):Promise<T>{
    if(this.#closed)fail('CIRCUIT_LEDGER_CLOSED');
    let client:PoolClient|undefined,healthy=false;
    try{
      client=await this.#pool.connect();await client.query('BEGIN');
      const s=await state(client),value=await fn(client,s);
      await client.query('COMMIT');healthy=true;return value;
    }catch(error){
      if(client){try{await client.query('ROLLBACK');healthy=true;}catch{}}
      if((error as {code?:string})?.code==='42P01'||(error as {code?:string})?.code==='3F000')fail('CIRCUIT_LEDGER_NOT_INITIALIZED');
      throw safe(error);
    }finally{client?.release(!healthy);}
  }
  async summary(at=Date.now()):Promise<CircuitBudgetSummary>{return this.#run(async(_c,s)=>summarize(s,at));}
  async reserve(kind:RequestKind,at:number,key:string|null,subject:string|null):Promise<number>{
    return this.#run(async(client,s)=>{
      const b=summarize(s,at);
      if(b.retryAfterMs!==null)throw new CircuitTransportError('CIRCUIT_RATE_LIMITED',{retryAfterMs:b.retryAfterMs});
      if(s.requests>=(kind==='stop'?CIRCUIT_REQUEST_LIMIT:CIRCUIT_REQUEST_LIMIT-CIRCUIT_CLEANUP_RESERVE))fail('CIRCUIT_REQUEST_BUDGET_EXHAUSTED');
      if(kind==='start'&&s.starts>=CIRCUIT_START_LIMIT)fail('CIRCUIT_SESSION_BUDGET_EXHAUSTED');
      if(kind==='start'&&unresolved(s).some(a=>a.idempotency_key!==key||a.subject_id!==subject))fail('CIRCUIT_START_UNRESOLVED');
      if(kind==='stop'&&!s.sessions.some(x=>x.session_id===subject))fail('CIRCUIT_SESSION_NOT_OWNED');
      const prior=key?s.attempts.find(a=>a.idempotency_key===key):null;
      if(prior&&(prior.kind!==kind||prior.subject_id!==subject))fail('CIRCUIT_IDEMPOTENCY_CONFLICT');
      // The authority row remains locked through this check and the insert.
      // Only confirmed durable cleanup allows another bounded Paper start.
      if(kind==='start'&&b.outstandingPaperSessions>0)fail('CIRCUIT_PAPER_SESSION_OUTSTANDING');
      const id=s.requests+1;
      const attempt:LedgerAttempt={id,kind,started_at:at,finished_at:null,outcome:'reserved',http_status:null,request_id:null,failure_code:null,idempotency_key:key,subject_id:subject};
      validateLedgerData([...s.attempts,attempt],s.sessions,id,s.starts+(kind==='start'?1:0),s.cooldown);
      await client.query(`INSERT INTO ${schema}.attempts VALUES($1,$2,$3,NULL,'reserved',NULL,NULL,NULL,$4,$5)`,[id,kind,at,key,subject]);
      await client.query(`UPDATE ${schema}.authority SET requests_used=$1,starts_used=$2 WHERE singleton=1`,[id,s.starts+(kind==='start'?1:0)]);
      return id;
    });
  }
  async finish(id:number,at:number,outcome:'succeeded'|'failed',httpStatus:number|null,requestId:string|null,failureCode:string|null):Promise<void>{
    await this.#run(async(client,s)=>{
      const prior=s.attempts[id-1];if(!prior||prior.outcome!=='reserved')fail('CIRCUIT_LEDGER_ATTEMPT_CONFLICT');
      const updated={...prior,finished_at:at,outcome,http_status:httpStatus,request_id:requestId,failure_code:failureCode};
      validateLedgerData(s.attempts.map(a=>a.id===id?updated:a),s.sessions,s.requests,s.starts,s.cooldown);
      await client.query(`UPDATE ${schema}.attempts SET finished_at=$2,outcome=$3,http_status=$4,request_id=$5,failure_code=$6 WHERE id=$1`,[id,at,outcome,httpStatus,requestId,failureCode]);
    });
  }
  async rememberSession(id:number,sessionId:string,stopped:boolean):Promise<void>{
    await this.#run(async(client,s)=>{
      const attempt=s.attempts[id-1];if(!attempt||attempt.kind!=='start')fail('CIRCUIT_LEDGER_ATTEMPT_CONFLICT');
      const prior=s.sessions.find(x=>x.session_id===sessionId);
      if(prior){
        const original=s.attempts[prior.start_attempt-1];
        if(original.subject_id!==attempt.subject_id||original.idempotency_key!==attempt.idempotency_key)fail('CIRCUIT_LEDGER_SESSION_CONFLICT');
        return;
      }
      const session={session_id:sessionId,start_attempt:id,stopped:stopped?1:0};
      validateLedgerData(s.attempts,[...s.sessions,session],s.requests,s.starts,s.cooldown);
      await client.query(`INSERT INTO ${schema}.sessions VALUES($1,$2,$3)`,[sessionId,id,session.stopped]);
    });
  }
  async markStopped(sessionId:string):Promise<void>{
    await this.#run(async(client,s)=>{
      if(!s.sessions.some(x=>x.session_id===sessionId))fail('CIRCUIT_SESSION_NOT_OWNED');
      await client.query(`UPDATE ${schema}.sessions SET stopped=1 WHERE session_id=$1`,[sessionId]);
    });
  }
  async sessionAgentId(sessionId:string):Promise<string>{
    return this.#run(async(_client,s)=>{
      const session=s.sessions.find(x=>x.session_id===sessionId);if(!session)fail('CIRCUIT_SESSION_NOT_OWNED');
      return s.attempts[session.start_attempt-1].subject_id!;
    });
  }
  async cooldown(until:number):Promise<void>{
    if(!Number.isSafeInteger(until)||until<0)fail('CIRCUIT_CLOCK_INVALID');
    await this.#run(async(client)=>{await client.query(`UPDATE ${schema}.authority SET cooldown_until=GREATEST(cooldown_until,$1) WHERE singleton=1`,[until]);});
  }
  async close():Promise<void>{if(!this.#closed){this.#closed=true;await this.#pool.end();}}
}

/** Offline/operator-only bootstrap: imports a sealed local ledger exactly once. Never called by runtime startup. */
export async function initializePostgresCircuitLedger(options:PostgresLedgerOptions,transfer:unknown):Promise<{importSha256:string;requestsUsed:number;startAttempts:number}>{
  const snapshot=validateLedgerTransfer(transfer),pool=makePool(options);
  let client:PoolClient|undefined;
  try{
    client=await pool.connect();await client.query('BEGIN');
    // No IF NOT EXISTS: existing, partial or concurrent initializations must fail closed.
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC;
      CREATE TABLE ${schema}.authority (
        singleton integer PRIMARY KEY CHECK(singleton=1),version integer NOT NULL CHECK(version=1),grant_id text NOT NULL,
        request_limit integer NOT NULL CHECK(request_limit=60),start_limit integer NOT NULL CHECK(start_limit=2),cleanup_reserve integer NOT NULL CHECK(cleanup_reserve=2),
        requests_used integer NOT NULL CHECK(requests_used BETWEEN 0 AND 60),starts_used integer NOT NULL CHECK(starts_used BETWEEN 0 AND 2),
        cooldown_until bigint NOT NULL CHECK(cooldown_until BETWEEN 0 AND 9007199254740991),import_sha256 text NOT NULL CHECK(import_sha256 ~ '^[a-f0-9]{64}$')
      );
      CREATE TABLE ${schema}.attempts (
        id integer PRIMARY KEY CHECK(id BETWEEN 1 AND 60),kind text NOT NULL CHECK(kind IN ('token','read','start','stop')),
        started_at bigint NOT NULL,finished_at bigint,outcome text NOT NULL CHECK(outcome IN ('reserved','succeeded','failed')),
        http_status integer,request_id text,failure_code text,idempotency_key text,subject_id text
      );
      CREATE TABLE ${schema}.sessions (
        session_id text PRIMARY KEY,start_attempt integer NOT NULL REFERENCES ${schema}.attempts(id),stopped integer NOT NULL CHECK(stopped IN (0,1))
      );`);
    await client.query(`INSERT INTO ${schema}.authority VALUES(1,1,$1,60,2,2,$2,$3,$4,$5)`,[CIRCUIT_GRANT_ID,snapshot.requestsUsed,snapshot.startAttempts,snapshot.cooldownUntil,snapshot.sha256]);
    for(const a of snapshot.attempts)await client.query(`INSERT INTO ${schema}.attempts VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[a.id,a.kind,a.started_at,a.finished_at,a.outcome,a.http_status,a.request_id,a.failure_code,a.idempotency_key,a.subject_id]);
    for(const s of snapshot.sessions)await client.query(`INSERT INTO ${schema}.sessions VALUES($1,$2,$3)`,[s.session_id,s.start_attempt,s.stopped]);
    await state(client);await client.query('COMMIT');
    return {importSha256:snapshot.sha256,requestsUsed:snapshot.requestsUsed,startAttempts:snapshot.startAttempts};
  }catch(error){if(client)try{await client.query('ROLLBACK');}catch{};throw safe(error);}
  finally{client?.release();await pool.end();}
}
