import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {request as httpRequest} from 'node:http';
import {createConnection} from 'node:net';
import {createTowerServer} from '../src/control-tower/server.mjs';

// Transport tests use an inert application adapter. Financial decisions and
// durable owner/agent authorization are exercised separately through the actual
// application and coordinator, not fabricated by this stub.
async function fixture(t) {
  const calls = [];
  const app = {
    state: async () => ({schemaVersion:'transport-test-state',revision:7,executionAuthorized:false}),
    command: async body => {calls.push({kind:'command',body});return {accepted:true,executionAuthorized:false};},
    exportPackage: async (kind, operationId) => {calls.push({kind:'export',packageKind:kind,operationId});return {filename:'transport-test-package.json',package:{schemaVersion:'transport-test-package'}};},
    replay: async (kind, artifact) => {calls.push({kind:'replay',packageKind:kind,artifact});return {verified:true,historical:true};},
    close: async () => {},
  };
  const code = randomBytes(32).toString('hex');
  const running = await createTowerServer({app,host:'127.0.0.1',port:0,accessCode:code});
  t.after(async () => {await running.close();});
  const origin = new URL(running.url).origin;
  const send = (path, options={}) => fetch(origin+path, {redirect:'manual',...options});
  const login = async () => {
    const response = await send('/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({accessCode:code})});
    assert.equal(response.status,200);
    const setCookies = response.headers.getSetCookie();
    assert.ok(setCookies.length>0,'Successful local sign-in creates an authenticated cookie');
    const cookie = setCookies.map(value=>value.split(';')[0]).join('; ');
    assert.match(setCookies.join(';'),/HttpOnly/i);
    assert.match(setCookies.join(';'),/SameSite=Strict/i);
    const session = await send('/api/session',{headers:{Cookie:cookie}});
    assert.equal(session.status,200);
    const details = await session.json();
    assert.equal(details.authenticated,true);
    assert.equal(typeof details.csrfToken,'string');
    assert.ok(details.csrfToken.length>=24);
    return {cookie,csrf:details.csrfToken,headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json','X-Control-Tower-CSRF':details.csrfToken}};
  };
  return {running,code,origin,send,login,calls};
}

async function raw(origin,path,headers={},method='GET',body='') {
  const url = new URL(origin);
  return await new Promise((resolve,reject)=>{
    const request=httpRequest({hostname:url.hostname,port:url.port,path,method,headers},response=>{
      const chunks=[];
      response.on('data',chunk=>chunks.push(chunk));
      response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks).toString('utf8')}));
    });
    request.setTimeout(3000,()=>{request.destroy(new Error('TEST_HTTP_TIMEOUT'));});
    request.on('error',reject);request.end(body);
  });
}

test('CT-11 explicit configuration cannot bind the operator service beyond the single loopback identity',async()=>{
  const app={state:async()=>({}),command:async()=>({})};
  for(const host of ['0.0.0.0','::','::1','localhost','attacker.invalid']) {
    await assert.rejects(createTowerServer({app,host}),/TOWER_LOOPBACK_REQUIRED/);
  }
  for(const port of [-1,65536,1.5,'4173']) {
    await assert.rejects(createTowerServer({app,port}),/TOWER_LOOPBACK_REQUIRED/);
  }
  await assert.rejects(createTowerServer({app,accessCode:'weak'}),/TOWER_ACCESS_CODE/);
});

test('CT-03/11 transport authenticates reads and uses HttpOnly SameSite local sessions',async t=>{
  const f=await fixture(t);
  const publicSession=await f.send('/api/session');
  assert.equal(publicSession.status,200);
  const unauthenticated=await publicSession.json();
  assert.equal(unauthenticated.authenticated,false);
  assert.equal(unauthenticated.csrfToken,undefined);
  const blocked=await f.send('/api/state');
  assert.ok([401,403].includes(blocked.status));
  assert.equal(f.calls.length,0);
  const login=await f.login();
  const state=await f.send('/api/state',{headers:{Cookie:login.cookie}});
  assert.equal(state.status,200);
  const stateText=await state.text();
  assert.equal(JSON.parse(stateText).revision,7);
  assert.match(state.headers.get('cache-control')??'',/no-store/i);
  assert.equal(state.headers.get('access-control-allow-origin'),null);
  assert.equal(stateText.includes(f.code),false);
});

test('CT-03/11 exact host and origin checks reject DNS rebinding and forwarding aliases',async t=>{
  const f=await fixture(t);
  const login=await f.login();
  for(const headers of [
    {Host:'attacker.invalid'},
    {'X-Forwarded-Host':'attacker.invalid'},
    {'X-Forwarded-For':'127.0.0.1'},
    {'Forwarded':'for=127.0.0.1;host=attacker.invalid'},
  ]){
    const result=await raw(f.origin,'/api/state',{...headers,Cookie:login.cookie});
    assert.ok(result.status>=400,`Untrusted authority header rejected: ${Object.keys(headers)[0]}`);
    assert.equal(result.body.includes('transport-test-state'),false);
  }
  for(const origin of ['null','https://attacker.invalid','http://localhost:'+new URL(f.origin).port]){
    const rejected=await f.send('/api/command',{method:'POST',headers:{...login.headers,Origin:origin},body:'{"kind":"PAUSE"}'});
    assert.ok(rejected.status>=400);
  }
  const missingOrigin={...login.headers};delete missingOrigin.Origin;
  assert.ok((await f.send('/api/command',{method:'POST',headers:missingOrigin,body:'{"kind":"PAUSE"}'})).status>=400);
  assert.equal(f.calls.length,0);
});

test('CT-03/11 login and every mutation require explicit same-origin JSON and session CSRF',async t=>{
  const f=await fixture(t);
  for(const headers of [
    {'Content-Type':'application/json'},
    {Origin:'null','Content-Type':'application/json'},
    {Origin:'https://attacker.invalid','Content-Type':'application/json'},
    {Origin:f.origin,'Content-Type':'text/plain'},
  ]){
    assert.ok((await f.send('/api/login',{method:'POST',headers,body:JSON.stringify({accessCode:f.code})})).status>=400);
  }
  const wrong=await f.send('/api/login',{method:'POST',headers:{Origin:f.origin,'Content-Type':'application/json'},body:JSON.stringify({accessCode:'incorrect-code'})});
  assert.ok([400,401,403,429].includes(wrong.status));
  const login=await f.login();
  for(const path of ['/api/command','/api/replay']){
    for(const headers of [
      {Origin:f.origin,'Content-Type':'application/json'},
      {Cookie:login.cookie,Origin:f.origin,'Content-Type':'application/json'},
      {...login.headers,'X-Control-Tower-CSRF':'incorrect-csrf'},
      {...login.headers,'Content-Type':'text/plain'},
    ]){
      const rejected=await f.send(path,{method:'POST',headers,body:'{"kind":"PAUSE"}'});
      assert.ok(rejected.status>=400,path+' rejects missing or invalid authority');
    }
  }
  assert.equal(f.calls.length,0);
  const accepted=await f.send('/api/command',{method:'POST',headers:login.headers,body:'{"kind":"PAUSE"}'});
  assert.equal(accepted.status,200);
  assert.equal(f.calls.length,1);
  assert.equal(JSON.stringify(f.calls[0].body),JSON.stringify({kind:'PAUSE'}));
});

test('CT-09/11 strict JSON and body bounds reject duplicates, invalid UTF-8 and oversized import bytes',async t=>{
  const f=await fixture(t);const login=await f.login();
  for(const body of ['{"kind":"PAUSE","kind":"RESUME"}','{"kind":',Buffer.from([0x7b,0x22,0xff,0x22,0x3a,0x31,0x7d])]){
    const result=await f.send('/api/command',{method:'POST',headers:login.headers,body});
    assert.ok(result.status>=400,'Malformed command must not reach adapter');
  }
  for(const path of ['/api/command','/api/replay']){
    try{
      const result=await f.send(path,{method:'POST',headers:login.headers,body:JSON.stringify({kind:'operation',package:'x'.repeat(8_500_000)})});
      assert.ok(result.status>=400,'Oversized body rejected');
    }catch(error){
      assert.equal(error instanceof TypeError,true,'Early bounded connection closure is permitted');
    }
  }
  assert.equal(f.calls.length,0);
});

test('CT-11 only approved static routes are public and browser policy excludes external resources',async t=>{
  const f=await fixture(t);
  const home=await f.send('/');
  assert.equal(home.status,200);
  const text=await home.text();
  assert.match(text,/Control Tower/);
  assert.equal(text.includes(f.code),false);
  assert.match(home.headers.get('content-security-policy')??'',/default-src 'none'/);
  assert.match(home.headers.get('x-content-type-options')??'',/nosniff/i);
  assert.equal(home.headers.get('access-control-allow-origin'),null);
  for(const path of ['/package.json','/.env','/.git/config','/src/control-tower/server.mjs','/scripts/control-tower/executor.mjs','/api/execute','/api/command?exec=1','/%2e%2e/package.json','/assets/%2e%2e/%2e%2e/package.json','/control-tower.js.map']){
    const result=await raw(f.origin,path);
    assert.ok(result.status>=400,'Private or non-allowlisted route rejected: '+path);
    assert.equal(result.body.includes('private-store'),false);
  }
  for(const method of ['PUT','DELETE','TRACE','CONNECT']){
    const result=await raw(f.origin,'/api/command',{},method).catch(()=>({status:400}));
    assert.ok(result.status>=400,'Unsupported method rejected: '+method);
  }
  assert.equal(f.calls.length,0);
});

test('CT-11 adapter exceptions return safe errors without stack paths or credentials',async t=>{
  const secret=randomBytes(32).toString('hex');
  const app={state:async()=>{throw new Error('/private/local/state '+secret);},command:async()=>{},exportPackage:async()=>{},replay:async()=>{},close:async()=>{}};
  const running=await createTowerServer({app,host:'127.0.0.1',port:0,accessCode:randomBytes(32).toString('hex')});
  t.after(async()=>{await running.close();});
  const origin=new URL(running.url).origin;
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({accessCode:running.accessCode})});
  assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  const response=await fetch(origin+'/api/state',{headers:{Cookie:cookie}});
  assert.ok(response.status>=400);
  const body=await response.text();
  assert.equal(body.includes(secret),false);assert.equal(body.includes('/private/'),false);assert.equal(body.includes(' at '),false);
});

test('CT-09 exports and replay accept only named package kinds and do not invoke command authority',async t=>{
  const f=await fixture(t);const login=await f.login();
  for(const path of ['/api/export/capital?path=private-store','/api/export/operation?operationId=one&operationId=two','/api/export/unknown','/api/export/capital?operationId=clock']){
    const response=await f.send(path,{headers:{Cookie:login.cookie}});
    assert.ok(response.status>=400);
  }
  assert.equal(f.calls.length,0);
  for(const kind of ['operation','capital','conformance']){
    const response=await f.send('/api/export/'+kind,{headers:{Cookie:login.cookie}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-disposition')??'',/^attachment; filename="[a-zA-Z0-9._-]+\.json"$/);
    const artifact=await response.json();
    const replay=await f.send('/api/replay',{method:'POST',headers:login.headers,body:JSON.stringify({kind,package:artifact})});
    assert.equal(replay.status,200);
    assert.deepEqual(await replay.json(),{historical:true,verified:true});
  }
  for(const kind of ['executor','wallet','https://attacker.invalid','../capital']){
    assert.ok((await f.send('/api/replay',{method:'POST',headers:login.headers,body:JSON.stringify({kind,package:{}})})).status>=400);
  }
  assert.equal(f.calls.filter(call=>call.kind==='command').length,0);
  assert.equal(f.calls.filter(call=>call.kind==='export').length,3);
  assert.equal(f.calls.filter(call=>call.kind==='replay').length,3);
});

test('CT-11 bounded concurrent API requests refuse excess work before invoking the adapter',async t=>{
  let release,entered=0;
  const gate=new Promise(resolve=>{release=resolve;});
  const app={state:async()=>{entered++;await gate;return {revision:0};},command:async()=>{},exportPackage:async()=>{},replay:async()=>{},close:async()=>{}};
  const running=await createTowerServer({app,host:'127.0.0.1',port:0});
  t.after(async()=>{release();await running.close();});
  const origin=new URL(running.url).origin;
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({accessCode:running.accessCode})});
  assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  const pending=Array.from({length:4},()=>fetch(origin+'/api/state',{headers:{Cookie:cookie}}));
  const deadline=Date.now()+3000;
  while(entered<4&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(entered,4);
  const refused=await fetch(origin+'/api/state',{headers:{Cookie:cookie}});
  assert.equal(refused.status,503);
  assert.equal(entered,4);
  release();
  for(const response of await Promise.all(pending))assert.equal(response.status,200);
});

test('CT-11 an expired unused preconnection closes without an unsolicited HTTP response or application dispatch', {timeout: 45000}, async t=>{
  const f=await fixture(t), server=f.running.server;
  assert.equal(server.headersTimeout,10000);
  assert.equal(server.requestTimeout,30000);
  assert.equal(server.connectionsCheckingInterval,30000);
  assert.equal(server.keepAliveTimeout,5000);
  assert.equal(server.maxConnections,24);
  assert.equal(server.maxRequestsPerSocket,100);
  let requests=0,responseBytes=0;
  const errors=[];
  server.on('request',()=>{requests++;});
  server.on('clientError',(error,socket)=>{errors.push({code:error.code,bytesRead:socket.bytesRead});});
  const startedAt=Date.now();
  const socket=createConnection({host:'127.0.0.1',port:Number(new URL(f.origin).port)});
  t.after(()=>{socket.destroy();});
  socket.on('data',chunk=>{responseBytes+=chunk.length;});
  // An untouched TCP connection models a browser preconnection. No request
  // bytes, fabricated error or altered timer reaches the real HTTP parser.
  await new Promise((resolve,reject)=>{
    socket.once('error',reject);
    socket.once('close',resolve);
  });
  assert(Date.now()-startedAt>=server.headersTimeout,'The actual parser header deadline expired');
  assert.deepEqual(errors,[{code:'ERR_HTTP_REQUEST_TIMEOUT',bytesRead:0}]);
  assert.equal(requests,0,'No HTTP request was dispatched');
  assert.equal(f.calls.length,0,'No application action was dispatched');
  assert.equal(responseBytes,0,'An unused connection must not carry a response for a later request');
  const fresh=await f.send('/api/session');
  assert.equal(fresh.status,200);
  assert.deepEqual(await fresh.json(),{authenticated:false});
  assert.equal(f.calls.length,0);
});
