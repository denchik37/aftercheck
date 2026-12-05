/** Controlled browser fixture only. No outbound network or genuine provider activity. */
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {CircuitTransport} from '../src/circuit/transport.ts';
import {createCircuitServer} from '../src/circuit/server.mjs';

const directory=await mkdtemp(join(tmpdir(),'aftercheck-circuit-browser-'));
const permit='synthetic-permit-'+randomBytes(32).toString('hex');
const agentId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222';
const agent={id:agentId,name:'Controlled paper observer',description:'Synthetic fixture only. Literal <img src=x onerror=alert(1)> is untrusted provider text.',
  official:false,yours:true,people:0,paper:true,returnPercent:null,start:null};
const control={challenge:null,mode:'normal',clockOffset:0},sessions=new Map(),calls=[];
// Test-process clock only, controlled through private fixture IPC. The real
// server/CLI expose no clock override or endpoint for expiring another session.
const actualNow=Date.now;Date.now=()=>actualNow()+control.clockOffset;
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','x-circuit-request-id':'synthetic-browser-'+calls.length}});
const fetchImpl=async(input,init)=>{
  const url=new URL(input);
  if(url.origin!=='https://api.circuit.org'||!['/oauth/token','/partner/v0.1'].includes(url.pathname))throw new Error('FIXTURE_UPSTREAM_REJECTED');
  calls.push({path:url.pathname,method:init.method??'GET'});
  if(url.pathname==='/oauth/token'){
    const form=new URLSearchParams(init.body),challenge=createHash('sha256').update(form.get('code_verifier')??'').digest('base64url');
    if(form.get('code')!=='synthetic-code'||form.get('client_id')!=='control-tower'||form.get('grant_type')!=='authorization_code'||challenge!==control.challenge)
      return response({error:'invalid_grant'},400);
    return response({access_token:permit,token_type:'Bearer'});
  }
  if(init.headers.Authorization!=='Bearer '+permit&&init.headers.authorization!=='Bearer '+permit)throw new Error('FIXTURE_AUTH_REJECTED');
  if(init.method==='POST'){
    const body=JSON.parse(init.body);
    if(body.kind==='start'&&body.agentId===agentId&&body.walletId===null&&body.amount===null){
      const session={id:sessionId,agentId,name:agent.name,walletId:null,status:'running',startedAt:new Date().toISOString(),valueUsd:'10000.000000000000000001',pnlUsd:'-0.123456789012345678',error:null};
      sessions.set(sessionId,session);return response({kind:'session',...session});
    }
    if(body.kind==='stop'&&body.sessionId===sessionId&&sessions.has(sessionId)){
      const session=sessions.get(sessionId);session.status='stopped';return response({kind:'session',...session});
    }
    throw new Error('FIXTURE_MUTATION_REJECTED');
  }
  if(control.mode==='revoked')return response({error:'unauthorized'},401);
  if(control.mode==='malformed')return response({sessions:[],wallets:[]});
  if(control.mode==='slow')await new Promise(ok=>setTimeout(ok,700));
  return response({permitExpiresAt:new Date(Date.now()+86_400_000).toISOString(),wallets:[],
    agents:[agent,{...agent,id:'33333333-3333-4333-8333-333333333333',name:'Wallet-only fixture',description:'Must never expose a Paper start control.',yours:false,paper:false}],
    sessions:[...sessions.values()].filter(s=>s.status!=='stopped'),
    activity:url.searchParams.has('sessionId')?[{at:new Date().toISOString(),kind:'transaction',text:'Synthetic Paper fill; no onchain transaction',status:'success',
      amounts:[{amount:'9007199254740993.000000000000000001',symbol:'TEST',network:'paper',valueUsd:null}],url:'https://example.invalid/never-follow'}]:null,
    activityCursor:null,retryAfterMs:null,chat:null});
};
const transport=new CircuitTransport({ledgerPath:join(directory,'qualification.sqlite'),fetchImpl,allowControlledLoopback:true});
let server;
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
try{
  server=await createCircuitServer({port:0,transport,sourceSha:process.env.CIRCUIT_TEST_SOURCE_SHA??null,provenance:'SYNTHETIC_FIXTURE',
    ...(process.env.CIRCUIT_TEST_PUBLIC_DIRECTORY?{publicDirectory:resolve(process.env.CIRCUIT_TEST_PUBLIC_DIRECTORY)}:{})});
  // This line is private process IPC. The browser test never persists it.
  process.stdout.write(JSON.stringify({type:'ready',url:server.url,accessCode:server.accessCode})+'\n');
  for await(const line of input){
    const command=JSON.parse(line);
    if(command.kind==='challenge')control.challenge=command.value;
    else if(command.kind==='mode'&&['normal','revoked','malformed','slow'].includes(command.value))control.mode=command.value;
    else if(command.kind==='expire-operator'&&control.clockOffset===0)control.clockOffset=9*60*60*1000;
    else if(command.kind==='stop')break;
    else if(command.kind!=='stats')throw new Error('FIXTURE_COMMAND_REJECTED');
    process.stdout.write(JSON.stringify({type:'result',id:command.id,calls:calls.length,tokenExchanges:calls.filter(c=>c.path==='/oauth/token').length,
      starts:sessions.size,stopped:sessions.get(sessionId)?.status==='stopped',budget:await transport.summary()})+'\n');
  }
}catch(error){process.stderr.write(/^FIXTURE_[A-Z_]+$/.test(error?.message)?error.message+'\n':'FIXTURE_FAILED\n');process.exitCode=1;}
finally{input.close();await server?.close();await transport.close();await rm(directory,{recursive:true,force:true});}
