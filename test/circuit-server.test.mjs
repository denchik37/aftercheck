import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createCircuitServer} from '../src/circuit/server.mjs';
import {createTowerServer} from '../src/control-tower/server.mjs';
import {syntheticCircuit,agentId,sessionId} from './helpers/circuit-service-fixture.mjs';

async function fixture(t,{tower=false,hosted=false}={}){
  const provider=await syntheticCircuit(t),accessCode=randomBytes(32).toString('hex'),appCalls=[];
  const app={state:async()=>({fixture:true}),command:async c=>{appCalls.push(c);},close:async()=>{}};
  const options={host:'127.0.0.1',port:0,accessCode};
  const running=tower?await createTowerServer({...options,app,circuitOptions:{transport:provider.transport,provenance:'SYNTHETIC_FIXTURE'}}):
    await createCircuitServer({...options,transport:provider.transport,provenance:'SYNTHETIC_FIXTURE',
      ...(hosted?{publicOrigin:'https://aftercheck-control-tower-p5fhe.ondigitalocean.app',trustedProxyAddresses:['127.0.0.1'],linkingEnabled:true}:{})});
  t.after(()=>running.close());
  const origin=running.url;
  // Node's fetch normalizes Host. Raw HTTP is required to exercise the exact
  // virtual-host and trusted-proxy boundary, including intentionally bad hosts.
  const send=(path,options={})=>new Promise((resolve_,reject)=>{
    const req=request({hostname:'127.0.0.1',port:running.server.address().port,path,method:options.method??'GET',
      headers:{...(hosted?{Host:'aftercheck-control-tower-p5fhe.ondigitalocean.app','X-Forwarded-Proto':'https'}:{}),...options.headers}},res=>{
      const chunks=[];res.on('data',data=>chunks.push(data));res.on('end',()=>{
        const headers=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i],res.rawHeaders[i+1]);
        const text=Buffer.concat(chunks).toString('utf8');resolve_({status:res.statusCode,headers,text:async()=>text,json:async()=>JSON.parse(text)});
      });
    });req.setTimeout(3000,()=>req.destroy(new Error('TEST_HTTP_TIMEOUT')));req.on('error',reject);req.end(options.body);
  });
  const login=async()=>{
    const r=await send('/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({accessCode})});
    assert.equal(r.status,200);const data=await r.json();
    const cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    return {cookie,setCookie:r.headers.getSetCookie().join(';'),headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json','X-Control-Tower-CSRF':data.csrfToken}};
  };
  const link=async auth=>{
    const r=await send('/api/circuit/connect',{method:'POST',headers:auth.headers,body:'{}'});assert.equal(r.status,200);
    const data=await r.json(),url=new URL(data.authorizationUrl),cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const callback='/circuit/linked?'+new URLSearchParams({code:'synthetic-redirect-code',state:url.searchParams.get('state'),iss:'https://api.circuit.org'});
    return {response:await send(callback,{headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}}),callback,cookie,setCookie:r.headers.getSetCookie().join(';')};
  };
  return {...provider,running,origin,send,login,link,appCalls};
}
test('CI-03 standalone authentication, Origin and CSRF protect every provider operation',async t=>{
  const f=await fixture(t);assert.equal((await f.send('/api/circuit/status')).status,401);
  const login=await f.login();assert.match(login.setCookie,/HttpOnly/);assert.match(login.setCookie,/SameSite=Strict/);
  for(const path of ['/api/circuit/connect','/api/circuit/sync','/api/circuit/start','/api/circuit/stop','/api/circuit/disconnect']){
    for(const headers of [{Origin:f.origin,'Content-Type':'application/json'},
      {...login.headers,Origin:'https://attacker.invalid'},{...login.headers,'X-Control-Tower-CSRF':'bad'}])
      assert((await f.send(path,{method:'POST',headers,body:'{}'})).status>=400);
  }
  assert.equal(f.calls.length,0);
  const linked=await f.link(login);assert.equal(linked.response.status,303);assert.equal(linked.response.headers.get('location'),'/circuit');
  assert.match(linked.setCookie,/HttpOnly; SameSite=Lax; Path=\/circuit\/linked/);
  assert.equal(linked.response.headers.get('referrer-policy'),'no-referrer');
  assert.equal((await linked.response.text()).includes('synthetic-redirect-code'),false);
  const state=await(await f.send('/api/circuit/status',{headers:{Cookie:login.cookie}})).json();assert.equal(state.status,'CONNECTED');
  assert.equal(JSON.stringify(state).includes(f.permit),false);
});
test('CI-03 callback rejects unsolicited, missing-cookie, issuer-conflicting and replayed returns without token exchange',async t=>{
  const f=await fixture(t),auth=await f.login();
  const started=await f.send('/api/circuit/connect',{method:'POST',headers:auth.headers,body:'{}'}),payload=await started.json();
  const url=new URL(payload.authorizationUrl),cookie=started.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
  const query=new URLSearchParams({code:'synthetic-code',state:url.searchParams.get('state'),iss:'https://api.circuit.org'});
  assert.equal((await f.send('/circuit/linked?'+query,{headers:{'Sec-Fetch-Site':'cross-site'}})).status,303);
  assert.equal(f.calls.length,0);query.set('iss','https://attacker.invalid');
  assert.equal((await f.send('/circuit/linked?'+query,{headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}})).status,303);
  assert.equal(f.calls.length,0);query.set('iss','https://api.circuit.org');
  await f.send('/circuit/linked?'+query,{headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}});assert.equal(f.calls.length,0);
  const state=await(await f.send('/api/circuit/status',{headers:{Cookie:auth.cookie}})).json();assert.equal(state.status,'ERROR');
});
test('CI-05 controlled browser HTTP flow starts only confirmed paper and exports real controlled POST observations',async t=>{
  const f=await fixture(t),auth=await f.login();await f.link(auth);
  const call=(path,input)=>f.send(path,{method:'POST',headers:auth.headers,body:JSON.stringify(input)});
  const start=await call('/api/circuit/start',{agentId,confirmed:true,idempotencyKey:randomUUID()});assert.equal(start.status,200);
  const startState=await start.json();assert.equal(startState.ownedSessions[0].environment,'PAPER');
  const read=await call('/api/circuit/sync',{sessionId});assert.equal(read.status,200);
  const stop=await call('/api/circuit/stop',{sessionId,confirmed:true,idempotencyKey:randomUUID()});assert.equal(stop.status,200);
  assert.equal((await stop.json()).ownedSessions[0].status,'stopped');
  const exported=await f.send('/api/circuit/export',{headers:{Cookie:auth.cookie}});assert.equal(exported.status,200);
  assert.match(exported.headers.get('content-disposition'),/circuit-package.json/);const artifact=await exported.json();
  assert.equal(artifact.actions.length,2);assert.equal(artifact.snapshot.context.provenance,'SYNTHETIC_FIXTURE');
  assert.equal(artifact.report.financial.policyVerdict,'UNKNOWN');assert.equal(JSON.stringify(artifact).includes(f.permit),false);
  assert.equal((await call('/api/circuit/execute',{walletId:1})).status,404);
});
test('CI-03 local integration preserves existing loopback operator authority while mounting only Circuit routes',async t=>{
  const f=await fixture(t,{tower:true}),auth=await f.login();const linked=await f.link(auth);
  assert.equal(linked.response.headers.get('location'),'/control-tower.html#integrations');
  assert.equal((await f.send('/api/state',{headers:{Cookie:auth.cookie}})).status,200);
  assert.equal(f.appCalls.length,0);
  for(const headers of [{Host:'attacker.invalid'},{'X-Forwarded-For':'127.0.0.1'},{'X-Forwarded-Proto':'https'}])
    assert((await f.send('/api/circuit/status',{headers:{Cookie:auth.cookie,...headers}})).status>=400);
});
test('CI-15 standalone public asset surface excludes runtime, secrets, arbitrary paths and financial command endpoints',async t=>{
  const f=await fixture(t);
  for(const path of ['/circuit','/circuit-panel.js','/circuit-panel.css','/circuit-replay-worker.js','/circuit-assets/circuit-contracts.js','/assets/json-codec.js']){
    const r=await f.send(path);assert.equal(r.status,200,path);assert.match(r.headers.get('content-security-policy'),/worker-src 'self'/);
  }
  const auth=await f.login();
  for(const path of ['/src/circuit/server.mjs','/.env','/package.json','/api/state','/api/command','/api/execute','/circuit?permit=secret','/circuit-panel.js.map'])
    assert((await f.send(path,{headers:{Cookie:auth.cookie}})).status>=400,path);
  const health=await(await f.send('/healthz')).json();assert.equal(health.financialAuthority,'NONE');assert.equal(JSON.stringify(health).includes(f.permit),false);
  assert.equal(f.calls.length,0);
});
test('CI-15 HTTPS proxy mode requires explicit origin, trusted peer and configured access code; cookies remain Secure',async t=>{
  await assert.rejects(createCircuitServer({host:'0.0.0.0'}),/LOOPBACK_REQUIRED/);
  await assert.rejects(createCircuitServer({publicOrigin:'http://example.invalid'}),/PUBLIC_ORIGIN/);
  await assert.rejects(createCircuitServer({publicOrigin:'https://example.invalid'}),/TRUSTED_PROXY_REQUIRED/);
  await assert.rejects(createCircuitServer({publicOrigin:'https://example.invalid',trustedProxyAddresses:['127.0.0.1']}),/ACCESS_CODE/);
  const f=await fixture(t,{hosted:true}),auth=await f.login();assert.match(auth.setCookie,/; Secure/);
  const linked=await f.link(auth);assert.match(linked.setCookie,/; Secure/);assert.equal(linked.response.status,303);
  assert.equal((await f.send('/api/circuit/status',{headers:{Cookie:auth.cookie,'X-Forwarded-Proto':'http'}})).status,403);
});
test('CI-15 malformed JSON, duplicate keys and attacker origins never reach provider transport',async t=>{
  const f=await fixture(t),auth=await f.login();
  for(const value of ['{"sessionId":"one","sessionId":"two"}','{broken',Buffer.from([0x7b,0xff,0x7d]),'x'.repeat(9000)])
    assert((await f.send('/api/circuit/sync',{method:'POST',headers:auth.headers,body:value})).status>=400);
  assert.equal(f.calls.length,0);
});
test('CI-15 standalone dependency graph contains no treasury runtime, coordinator, EVM harness or signing import',async()=>{
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),seen=new Set();
  async function visit(path){
    if(seen.has(path))return;seen.add(path);const source=await readFile(path,'utf8'),tree=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);
    const dependencies=[];function inspect(node){
      if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)){
        const spec=node.moduleSpecifier;if(spec){assert(ts.isStringLiteral(spec));if(spec.text.startsWith('.'))dependencies.push(resolve(dirname(path),spec.text));
          else assert(spec.text.startsWith('node:')||spec.text==='pg'&&path===join(root,'src/circuit/postgres-ledger.ts'),'Only Node and the exact reviewed PostgreSQL adapter dependency are admitted');}
      }
      ts.forEachChild(node,inspect);
    }inspect(tree);for(const next of dependencies)await visit(next);
  }
  await visit(join(root,'bin/circuit.mjs'));
  for(const path of seen)assert(!/control-tower\/(runtime|app)|capital-store|outcome-local-evm|executor/.test(path),path);
});
