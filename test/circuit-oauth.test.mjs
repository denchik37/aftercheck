import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CircuitOAuth,circuitRedirectUri,circuitConnectionsUrl} from '../src/circuit/oauth.ts';

const origin='http://127.0.0.1:4173',redirect=origin+'/circuit/linked',session='a'.repeat(64);
function begin(clock=()=>Date.now()){
  const oauth=new CircuitOAuth({redirectUri:redirect,now:clock});
  const result=oauth.begin(session,clock()+600_000),url=new URL(result.authorizationUrl);
  const callback=redirect+'?'+new URLSearchParams({code:'controlled-one-use-code',state:url.searchParams.get('state'),iss:'https://api.circuit.org'});
  return {oauth,result,url,callback};
}
test('CI-03 authorization uses exact registered callback, no wallets and independent S256 PKCE',()=>{
  const f=begin(),r=f.oauth.consume(f.callback,f.result.cookie,id=>id===session);
  assert.equal(f.url.origin,'https://api.circuit.org');assert.equal(f.url.pathname,'/oauth/authorize');
  assert.equal(f.url.searchParams.get('client_id'),'control-tower');assert.equal(f.url.searchParams.get('scope'),'');
  assert.equal(f.url.searchParams.get('redirect_uri'),redirect);assert.equal(f.url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(f.url.searchParams.get('code_challenge'),createHash('sha256').update(r.codeVerifier).digest('base64url'));
  assert.equal(r.sessionId,session);assert.equal(r.denied,false);assert.equal(r.code,'controlled-one-use-code');
  assert.notEqual(f.result.cookie,f.url.searchParams.get('state'));
  assert.throws(()=>f.oauth.consume(f.callback,f.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
});
test('CI-03 callback requires both initiating browser cookie and original live operator session',()=>{
  const f=begin();assert.throws(()=>f.oauth.consume(f.callback,'b'.repeat(64),()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  assert.throws(()=>f.oauth.consume(f.callback,null,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  assert.throws(()=>f.oauth.consume(f.callback,f.result.cookie,()=>false),/CIRCUIT_CALLBACK_EXPIRED/);
  assert.throws(()=>f.oauth.consume(f.callback,f.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
});
test('CI-03 issuer, duplicate fields, unsolicited state and changed callback are rejected',()=>{
  for(const mutate of [url=>url.searchParams.set('iss','https://attacker.invalid'),url=>url.searchParams.append('state','duplicate'),
    url=>url.searchParams.set('state','x'.repeat(43)),url=>{url.pathname='/other';},url=>url.searchParams.set('redirect','https://attacker.invalid'),
    url=>url.searchParams.set('code','bad\ncode'),url=>{url.hash='trailing';}]){
    const f=begin(),url=new URL(f.callback);mutate(url);
    assert.throws(()=>f.oauth.consume(url.href,f.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  }
});
test('CI-03 new link invalidates old pending callback and known denial consumes the attempt',()=>{
  const f=begin();f.oauth.begin(session,Date.now()+600_000);
  assert.throws(()=>f.oauth.consume(f.callback,f.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
  const d=begin(),url=new URL(d.callback);url.searchParams.delete('code');url.searchParams.delete('iss');url.searchParams.set('error','access_denied');
  assert.deepEqual(d.oauth.consume(url.href,d.result.cookie,()=>true),{sessionId:session,code:null,codeVerifier:null,redirectUri:redirect,clientId:'control-tower',denied:true});
  assert.throws(()=>d.oauth.consume(url.href,d.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
});
test('CI-03 callback expires at bounded five-minute linking window and state disappears on shutdown',()=>{
  let time=1_800_000_000_000;const f=begin(()=>time);time+=300_000;
  assert.throws(()=>f.oauth.consume(f.callback,f.result.cookie,()=>true),/CIRCUIT_CALLBACK_EXPIRED/);
  const c=begin();c.oauth.close();assert.throws(()=>c.oauth.consume(c.callback,c.result.cookie,()=>true),/CIRCUIT_CALLBACK_REJECTED/);
});
test('CI-03 exact redirect and connections URL never accept open redirects or private origins',()=>{
  for(const bad of ['http://localhost:4173/circuit/linked','http://0.0.0.0:4173/circuit/linked','https://x.invalid/elsewhere',
    'https://x.invalid/circuit/linked?next=https://attacker.invalid','https://user:pass@x.invalid/circuit/linked','javascript:alert(1)'])
    assert.throws(()=>circuitRedirectUri(bad),/CIRCUIT_REDIRECT_URI/);
  assert.equal(circuitRedirectUri(redirect),redirect);
  const url=new URL(circuitConnectionsUrl(redirect));assert.equal(url.origin,'https://app.circuit.org');
  assert.equal(url.searchParams.get('return_url'),redirect);assert.equal(url.searchParams.get('app'),'control-tower');
});
