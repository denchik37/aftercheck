import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {canonicalJson} from '../src/json-codec.ts';
import {normalizeCircuitLink,normalizeCircuitSession,normalizeCircuitAction,parseCircuitAction,parseCircuitSnapshot,circuitDate,MAX_CIRCUIT_PACKAGE_BYTES} from '../src/circuit-contracts.ts';
import {evaluateCircuitSnapshot,exportCircuitPackage,replayCircuitPackage} from '../src/circuit-package.ts';
import {circuitRaw,circuitActivityRaw,circuitContext,circuitIds,circuitObservedAt} from './helpers/circuit-fixture.mjs';
const root=resolve(import.meta.dirname,'..');
const hash=(domain,value)=>'0x'+createHash('sha256').update(canonicalJson({domain:`aftercheck.circuit.${domain}.v1`,value})).digest('hex');
const fixture=()=>normalizeCircuitLink(circuitActivityRaw(),circuitContext({sessionId:circuitIds.session}));
function resignPackage(p) {const{digest,...payload}=p;p.digest=hash('package',payload);return p;}

test('CI-04/06 safe Circuit projection distinguishes catalog, sessions, Paper and missing wallet identity',()=>{
  const raw=circuitRaw(),snapshot=normalizeCircuitLink(raw,circuitContext());
  assert.equal(snapshot.agents.length,1);assert.equal(snapshot.sessions.length,1);assert.equal(snapshot.sessions[0].environment,'PAPER');
  assert.equal(snapshot.sessions[0].walletFieldPresent,true);assert.equal(snapshot.sessions[0].valueUsd,'1000.000000000000000001');
  assert.equal(snapshot.context.requestIdentity,'LOCAL_OBSERVATION');assert.equal(snapshot.coverage.agents,'OBSERVED');
  assert.equal(snapshot.coverage.activity,'NOT_REQUESTED');assert.deepEqual(parseCircuitSnapshot(snapshot),snapshot);
  delete raw.sessions[0].walletId;
  const unavailable=normalizeCircuitLink(raw,circuitContext());assert.equal(unavailable.sessions[0].environment,'UNAVAILABLE');
  assert.equal(unavailable.sessions[0].walletFieldPresent,false);assert.deepEqual(parseCircuitSnapshot(unavailable),unavailable);
  raw.sessions[0].walletId=7;assert.equal(normalizeCircuitLink(raw,circuitContext()).sessions[0].environment,'REAL_MONEY_UNSUPPORTED');
  raw.wallets=[{id:7}];assert.throws(()=>normalizeCircuitLink(raw,circuitContext()),/PAPER_ONLY_WALLETS_REQUIRED/);
});
test('CI-06 derived environment and normalized provider status cannot be supplied by an import',()=>{
  const missing=circuitRaw();delete missing.sessions[0].walletId;
  const snapshot=structuredClone(normalizeCircuitLink(missing,circuitContext()));snapshot.sessions[0].environment='PAPER';
  assert.throws(()=>parseCircuitSnapshot(snapshot),/PROJECTION_MISMATCH/);
  snapshot.sessions[0].environment='UNAVAILABLE';snapshot.sessions[0].status='stopped';
  assert.throws(()=>parseCircuitSnapshot(snapshot),/PROJECTION_MISMATCH/);
  assert.equal(normalizeCircuitSession(circuitRaw().sessions[0]).environment,'PAPER');
});
test('CI-04 exact decimal strings are preserved without conversion to raw token units or floating arithmetic',()=>{
  const snapshot=fixture();
  assert.equal(snapshot.activity[0].amounts[0].amount,'9007199254740993.000000000000000001');
  assert.equal(snapshot.sessions[0].pnlUsd,'-0.123456789012345678');
  assert.deepEqual(parseCircuitSnapshot(snapshot),snapshot);
  for(const amount of [1,Number.MAX_SAFE_INTEGER+1,'1e10','Infinity','NaN','',null]){
    const raw=circuitActivityRaw();raw.activity[0].amounts[0].amount=amount;
    assert.throws(()=>normalizeCircuitLink(raw,circuitContext({sessionId:circuitIds.session})),/CIRCUIT_INVALID_/);
  }
});
test('CI-08 provider success never establishes F1 financial PASS, exact binding or F3 capital',async()=>{
  const report=await evaluateCircuitSnapshot(fixture());
  assert.equal(report.financial.policyVerdict,'UNKNOWN');assert.equal(report.financial.decision,'UNSUPPORTED');
  assert.equal(report.financial.binding,'UNAVAILABLE');assert.equal(report.financial.finality,'NOT_ESTABLISHED');
  assert.equal(report.financial.coordination,'NOT_ESTABLISHED');assert.equal(report.summary.activitySessionEnvironment,'PAPER');
  for(const value of Object.values(report.financial.fourValues)){assert.equal(value.amountRaw,null);assert.equal(value.status,'UNAVAILABLE');}
  assert.equal(report.createsReservation,false);assert.equal(report.executionAuthorized,false);assert.equal(report.currentCapacityEstablished,false);
  assert.equal(report.source.observationAuthenticated,false);assert.equal(report.sessions[0].eligibleForPaperControl,false);
});
test('CI-07/08 scoped proposal summaries retain actual IDs and remain unsupported, with chat text omitted',async()=>{
  const raw=circuitRaw();raw.chat={id:circuitIds.chat,messages:[{id:circuitIds.message,chatId:circuitIds.chat,status:'success',text:'PRIVATE-CHAT-TEXT',reply:'PRIVATE-CHAT-REPLY',
    proposals:[{id:circuitIds.proposal,chatId:circuitIds.chat,title:'Synthetic swap proposal',status:'success',amounts:[{amount:'2.25',symbol:'TEST'}],error:'PRIVATE-ERROR-BODY'}]}]};
  const snapshot=normalizeCircuitLink(raw,circuitContext({chatId:circuitIds.chat}));
  assert.equal(snapshot.proposals[0].id,circuitIds.proposal);assert.equal(snapshot.proposals[0].hasProviderError,true);
  const encoded=canonicalJson(snapshot);for(const secret of ['PRIVATE-CHAT-TEXT','PRIVATE-CHAT-REPLY','PRIVATE-ERROR-BODY'])assert.ok(!encoded.includes(secret));
  assert.deepEqual(parseCircuitSnapshot(snapshot),snapshot);
  const p=await exportCircuitPackage(snapshot);assert.equal(p.report.proposals[0].policyVerdict,'UNKNOWN');
  assert.equal(p.report.proposals[0].decision,'UNSUPPORTED');assert.equal(p.report.proposals[0].providerStatus,'success');
  assert.deepEqual(await replayCircuitPackage(p),p);
  raw.chat.messages[0].proposals[0].chatId=circuitIds.session;
  assert.throws(()=>normalizeCircuitLink(raw,circuitContext({chatId:circuitIds.chat})),/PROPOSAL_IDENTITY_MISMATCH/);
});
test('CI-14 unknown enums remain UNKNOWN and unrecognized fields or raw error bodies cannot enter retained observations',async()=>{
  const raw=circuitActivityRaw();raw.apiSecret='DO-NOT-RETAIN';raw.sessions[0].status='future-state';raw.sessions[0].error='UNTRUSTED-BODY';
  raw.activity[0].kind='future-kind';raw.activity[0].status='future-result';raw.agents[0].newProviderFlag='DO-NOT-RETAIN';
  const snapshot=normalizeCircuitLink(raw,circuitContext({sessionId:circuitIds.session}));
  assert.equal(snapshot.sessions[0].status,'UNKNOWN');assert.equal(snapshot.sessions[0].providerStatus,'future-state');
  assert.equal(snapshot.activity[0].kind,'UNKNOWN');assert.equal(snapshot.activity[0].status,'UNKNOWN');
  assert.equal(snapshot.coverage.unknownFieldCount,2);assert.ok(!canonicalJson(snapshot).includes('DO-NOT-RETAIN'));
  assert.ok(!canonicalJson(snapshot).includes('UNTRUSTED-BODY'));assert.ok(!canonicalJson(snapshot).includes('https://example.invalid'));
  assert.deepEqual(parseCircuitSnapshot(snapshot),snapshot);
  const report=await evaluateCircuitSnapshot(snapshot);assert.ok(report.findings.some(f=>f.code==='UNRECOGNIZED_PROVIDER_STATUS'));
  assert.ok(report.findings.some(f=>f.code==='UNRECOGNIZED_PROVIDER_FIELDS_OMITTED'));
});
test('CI-14 error activity content is omitted and cannot masquerade as an available source text',()=>{
  const raw=circuitActivityRaw();raw.activity[0].kind='error';raw.activity[0].text='UPSTREAM-SECRET-ERROR';
  const snapshot=normalizeCircuitLink(raw,circuitContext({sessionId:circuitIds.session}));assert.equal(snapshot.activity[0].textIncluded,false);
  assert.ok(!canonicalJson(snapshot).includes('UPSTREAM-SECRET-ERROR'));assert.deepEqual(parseCircuitSnapshot(snapshot),snapshot);
  const forged=structuredClone(snapshot);forged.activity[0].textIncluded=true;assert.throws(()=>parseCircuitSnapshot(forged),/PROJECTION_MISMATCH/);
});
test('CI-06 activity context never establishes a missing or unqualified session identity',async()=>{
  const raw=circuitActivityRaw();raw.sessions=[];
  assert.throws(()=>normalizeCircuitLink(raw,circuitContext()),/ACTIVITY_SESSION_CONTEXT_REQUIRED/);
  const report=await evaluateCircuitSnapshot(normalizeCircuitLink(raw,circuitContext({sessionId:circuitIds.session})));
  assert.equal(report.summary.activitySessionEnvironment,'UNAVAILABLE');assert.ok(report.findings.some(f=>f.code==='ACTIVITY_PAPER_IDENTITY_UNESTABLISHED'));
  const noActivity=circuitRaw();noActivity.activityCursor='opaque-cursor';
  assert.throws(()=>normalizeCircuitLink(noActivity,circuitContext({sessionId:circuitIds.session})),/CURSOR_CONTEXT/);
});
test('CI-12 activity positions preserve duplicate observations without claiming stable provider event identity',async()=>{
  const raw=circuitActivityRaw();raw.activity.push(structuredClone(raw.activity[0]));
  const report=await evaluateCircuitSnapshot(normalizeCircuitLink(raw,circuitContext({sessionId:circuitIds.session})));
  assert.equal(report.activityReferences.length,2);assert.equal(report.summary.activityHistoryComplete,false);
  assert.equal(report.activityReferences[0].contentDigest,report.activityReferences[1].contentDigest);
  assert.notEqual(report.activityReferences[0].evidenceRef,report.activityReferences[1].evidenceRef);
  assert.equal(report.activityReferences[0].providerEventId,null);assert.equal(report.activityReferences[0].identityScope,'OBSERVATION_POSITION');
});
test('CI-12 package digest domains are independently reproduced and replay rejects forged favorable reports even after resigning',async()=>{
  const p=await exportCircuitPackage(fixture());const{digest,...payload}=p;assert.equal(digest,hash('package',payload));
  assert.equal(p.report.snapshotDigest,hash('snapshot',p.snapshot));const{digest:reportDigest,...report}=p.report;assert.equal(reportDigest,hash('report',report));
  assert.deepEqual(await replayCircuitPackage(canonicalJson(p)),p);
  const forged=structuredClone(p);forged.report.financial.policyVerdict='PASS';
  const{digest:old,...newReport}=forged.report;forged.report.digest=hash('report',newReport);forged.manifest.artifacts.report=forged.report.digest;resignPackage(forged);
  await assert.rejects(replayCircuitPackage(forged),/REPORT_MISMATCH/);
  const manifest=structuredClone(p);manifest.manifest.artifacts.snapshot='0x'+'0'.repeat(64);resignPackage(manifest);
  await assert.rejects(replayCircuitPackage(manifest),/MANIFEST_MISMATCH/);
});
test('CI-12 stale and expired records replay at captured evaluation time with no clock refresh',async()=>{
  const snapshot=fixture(),fresh=await exportCircuitPackage(snapshot),stale=await exportCircuitPackage(snapshot,{evaluatedAt:circuitObservedAt+301,maxAgeSeconds:300});
  assert.equal(fresh.report.freshness.status,'FRESH_AT_EVALUATION');assert.equal(stale.report.freshness.status,'STALE');
  assert.equal((await replayCircuitPackage(stale)).report.freshness.status,'STALE');
  const future=await evaluateCircuitSnapshot(snapshot,{evaluatedAt:circuitObservedAt-1});assert.equal(future.freshness.status,'UNKNOWN');
  const expired=await evaluateCircuitSnapshot(snapshot,{evaluatedAt:circuitObservedAt+86401});assert.equal(expired.authorizationAtEvaluation,'EXPIRED');
  const later=circuitActivityRaw();later.activity[0].at='2026-12-05T08:01:00Z';
  const temporal=await evaluateCircuitSnapshot(normalizeCircuitLink(later,circuitContext({sessionId:circuitIds.session})));
  assert.ok(temporal.findings.some(f=>f.code==='PROVIDER_TIME_AFTER_OBSERVATION'));
  for(const option of [{maxAgeSeconds:0},{evaluatedAt:-1},{maxAgeSeconds:3601},{maxAgeSeconds:1.5}])await assert.rejects(evaluateCircuitSnapshot(snapshot,option),/EVALUATION_CONTEXT/);
});
test('CI-14 bounded strict imports reject duplicate IDs/keys, unsupported schema, unsafe fields and invalid dates',async()=>{
  const raw=circuitRaw();raw.sessions.push(structuredClone(raw.sessions[0]));assert.throws(()=>normalizeCircuitLink(raw,circuitContext()),/DUPLICATE_ID/);
  await assert.rejects(replayCircuitPackage('{"a":1,"a":2}'),/DUPLICATE_JSON_KEY/);
  await assert.rejects(replayCircuitPackage('{"__proto__":{}}'),/UNSAFE_JSON_KEY/);
  await assert.rejects(replayCircuitPackage(' '.repeat(MAX_CIRCUIT_PACKAGE_BYTES+1)),/SIZE_LIMIT/);
  const getter={...circuitRaw()};Object.defineProperty(getter,'sessions',{enumerable:true,get(){throw new Error('must not execute');}});
  assert.throws(()=>normalizeCircuitLink(getter,circuitContext()),/ACCESSOR_FIELD/);
  for(const date of ['2026-02-29T08:00:00Z','2026-13-01T00:00:00Z','2026-01-01T24:00:00Z','2026-12-05','not a date'])assert.throws(()=>circuitDate(date),/INVALID_DATE/);
  assert.equal(circuitDate('2024-02-29T08:00:00+02:00'),'2024-02-29T08:00:00+02:00');
  const altered=structuredClone(fixture());altered.schemaVersion='aftercheck.circuit-snapshot.v2';assert.throws(()=>parseCircuitSnapshot(altered),/UNSUPPORTED_SNAPSHOT/);
});
test('CI-12 an actual separate process replays downloaded-format bytes without network or credentials',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'aftercheck-circuit-replay-'));
  try{
    const p=await exportCircuitPackage(fixture()),file=join(dir,'circuit-package.json');await writeFile(file,canonicalJson(p));
    const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission','--allow-fs-read='+root,'--allow-fs-read='+dir,'bin/circuit-replay.mjs',file],
      {cwd:root,env:{PATH:process.env.PATH},encoding:'utf8',timeout:30000,maxBuffer:4_000_000});
    assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),JSON.parse(canonicalJson(p)));
    assert.equal(result.stdout,canonicalJson(p)+'\n');
    const tampered=structuredClone(p);tampered.report.financial.policyVerdict='PASS';await writeFile(file,canonicalJson(tampered));
    const rejected=spawnSync(process.execPath,['bin/circuit-replay.mjs',file],{cwd:root,env:{PATH:process.env.PATH},encoding:'utf8',timeout:30000});
    assert.notEqual(rejected.status,0);assert.equal(rejected.stdout,'');assert.match(rejected.stderr,/CIRCUIT_PACKAGE_DIGEST_MISMATCH/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('CI-12 pure generated browser replay reproduces the same full report and retains its separate capability budget',async()=>{
  const check=spawnSync(process.execPath,['scripts/build-circuit-replay.mjs','--check'],{cwd:root,encoding:'utf8',timeout:30000});assert.equal(check.status,0,check.stderr);
  const manifest=JSON.parse(await readFile(join(root,'web/circuit-assets/circuit-build.json'),'utf8'));
  assert.equal(manifest.authority.network,false);assert.equal(manifest.authority.storage,false);assert.equal(manifest.authority.providerControl,false);
  const browser=await import('../web/circuit-assets/circuit-package.js');const p=await exportCircuitPackage(fixture());
  assert.equal(canonicalJson(await browser.replayCircuitPackage(p)),canonicalJson(p));
});


test('CI-05/12 actual POST-shaped start and stop observations remain separate from the GET snapshot and replay exactly',async()=>{
  const snapshot=fixture(),rawSession=circuitRaw().sessions[0];
  const context={requestId:'synthetic-action-start',observedAt:circuitObservedAt+5,sourceSha:null,provenance:'SYNTHETIC_FIXTURE',kind:'start',targetId:circuitIds.agent,idempotencyKey:'60000000-0000-4000-8000-000000000001'};
  const start=normalizeCircuitAction(rawSession,context);
  const stop=normalizeCircuitAction({...rawSession,status:'stopped'},{...context,requestId:'synthetic-action-stop',observedAt:circuitObservedAt+20,kind:'stop',targetId:circuitIds.session,idempotencyKey:'60000000-0000-4000-8000-000000000002'});
  assert.deepEqual(parseCircuitAction(start),start);assert.deepEqual(parseCircuitAction(stop),stop);
  const p=await exportCircuitPackage(snapshot,{actions:[start,stop]});
  assert.equal(p.actions.length,2);assert.equal(p.snapshot.sessions[0].status,'running','Original GET remains an observation of its own capture time');
  assert.equal(p.report.actionResults[0].kind,'start');assert.equal(p.report.actionResults[1].terminalStopObserved,true);
  assert.equal(p.report.evaluatedAt,circuitObservedAt+20);assert.equal(p.report.freshness.ageSeconds,20);
  assert.equal(p.manifest.artifacts.actions,hash('actions',p.actions));assert.deepEqual(await replayCircuitPackage(p),p);
  const notStopped=normalizeCircuitAction(rawSession,{...context,kind:'stop',targetId:circuitIds.session});
  assert.equal((await exportCircuitPackage(snapshot,{actions:[notStopped]})).report.actionResults[0].terminalStopObserved,false);
  const stoppedWithError=normalizeCircuitAction({...rawSession,status:'stopped',error:'Synthetic conflicting provider result'},{...context,kind:'stop',targetId:circuitIds.session});
  const conflicting=await exportCircuitPackage(snapshot,{actions:[stoppedWithError]});
  assert.equal(conflicting.report.actionResults[0].terminalStopObserved,false);
  assert.ok(conflicting.report.findings.some(f=>f.code==='ACTION_PROVIDER_ERROR'));
  const notYet=await exportCircuitPackage(snapshot,{actions:[stop],evaluatedAt:circuitObservedAt});
  assert.equal(notYet.report.actionResults[0].terminalStopObserved,false);assert.ok(notYet.report.findings.some(f=>f.code==='ACTION_AFTER_EVALUATION'));
});
test('CI-05/06 action evidence rejects target, paper identity, replayed idempotency and provenance conflicts',async()=>{
  const snapshot=fixture(),session=circuitRaw().sessions[0],context={requestId:'synthetic-action',observedAt:circuitObservedAt+1,sourceSha:null,provenance:'SYNTHETIC_FIXTURE',kind:'start',targetId:circuitIds.agent,idempotencyKey:'60000000-0000-4000-8000-000000000001'};
  assert.throws(()=>normalizeCircuitAction(session,{...context,targetId:circuitIds.session}),/ACTION_TARGET_MISMATCH/);
  assert.throws(()=>normalizeCircuitAction({...session,walletId:3},context),/ACTION_PAPER_IDENTITY_REQUIRED/);
  const noWallet={...session};delete noWallet.walletId;assert.throws(()=>normalizeCircuitAction(noWallet,context),/ACTION_PAPER_IDENTITY_REQUIRED/);
  const action=normalizeCircuitAction(session,context);
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[action,action]}),/IDEMPOTENCY_CONFLICT/);
  const live=normalizeCircuitAction(session,{...context,provenance:'LIVE_PROVIDER_OBSERVATION'});
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[live]}),/PROVENANCE_MISMATCH/);
  const forged=structuredClone(action);forged.context.method='GET';assert.throws(()=>parseCircuitAction(forged),/ACTION_PROJECTION_MISMATCH/);
});
test('CI-05/12 repeated idempotent stop observations preserve nonterminal and terminal evidence with immutable action identity',async()=>{
  const snapshot=fixture(),session=circuitRaw().sessions[0],context={requestId:'local-request-4',observedAt:circuitObservedAt+1,sourceSha:null,provenance:'SYNTHETIC_FIXTURE',kind:'stop',targetId:circuitIds.session,idempotencyKey:'60000000-0000-4000-8000-000000000001'};
  const first=normalizeCircuitAction({...session,status:'stopping'},context);
  const second=normalizeCircuitAction({...session,status:'stopped'},{...context,requestId:'local-request-5',observedAt:circuitObservedAt+2});
  const p=await exportCircuitPackage(snapshot,{actions:[first,second]});
  assert.equal(p.actions.length,2);assert.deepEqual(p.report.actionResults.map(a=>a.terminalStopObserved),[false,true]);
  assert.ok(p.report.findings.some(f=>f.code==='UNRECOGNIZED_PROVIDER_STATUS'));
  assert.deepEqual(await replayCircuitPackage(p),p);
  const conflictingAgent=normalizeCircuitAction({...session,status:'stopped',agentId:'10000000-0000-4000-8000-000000000099'},{...context,requestId:'local-request-6'});
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[first,conflictingAgent]}),/IDEMPOTENCY_CONFLICT/);
  const conflictingKind=normalizeCircuitAction(session,{...context,requestId:'local-request-6',kind:'start',targetId:circuitIds.agent});
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[first,conflictingKind]}),/IDEMPOTENCY_CONFLICT/);
  const differentStopKey=normalizeCircuitAction({...session,status:'stopped',agentId:'10000000-0000-4000-8000-000000000099'},{...context,requestId:'local-request-6',idempotencyKey:'60000000-0000-4000-8000-000000000002'});
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[first,differentStopKey]}),/SESSION_IDENTITY_CONFLICT/);
  const duplicateRequest=normalizeCircuitAction(session,{...context,requestId:snapshot.context.requestId});
  await assert.rejects(exportCircuitPackage(snapshot,{actions:[duplicateRequest]}),/IDEMPOTENCY_CONFLICT/);
  const oversized=Array.from({length:61},(_,i)=>normalizeCircuitAction(session,{...context,requestId:'local-request-'+(i+1)}));
  await assert.rejects(exportCircuitPackage(snapshot,{actions:oversized}),/ACTION_LIMIT/);
});
