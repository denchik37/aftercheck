/** Explicit synthetic provider responses for controlled tests. No network calls. */
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {CircuitTransport} from '../../src/circuit/transport.ts';
import {SqliteCircuitLedger} from '../../src/circuit/sqlite-ledger.ts';

export const agentId='11111111-1111-4111-8111-111111111111';
export const sessionId='22222222-2222-4222-8222-222222222222';
export const agent={id:agentId,name:'Controlled paper agent',description:'Synthetic fixture; no real Circuit session',
  official:false,yours:true,people:0,paper:true,returnPercent:null,start:null};

export async function syntheticCircuit(t,{permitOverride=null,ledgerFactory=null}={}){
  const directory=await mkdtemp(join(tmpdir(),'aftercheck-circuit-service-'));
  const permit=permitOverride??'synthetic-permit-'+randomUUID(),calls=[],sessions=new Map();
  const control={wallets:[],throwRead:false,echoPermit:false,expiry:new Date(Date.now()+86_400_000).toISOString(),
    responseOverride:null,startFailure:null,stopFailure:null,stopStatus:'stopped',stopError:null,stopAgentId:null};
  let request=0;
  const fetchImpl=async(input,init)=>{
    const url=new URL(input);calls.push({path:url.pathname,query:url.search,method:init.method??'GET'});request++;
    if(url.origin!=='https://api.circuit.org')throw new Error('test fixed upstream assertion');
    const response=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json','x-circuit-request-id':'fixture-'+request}});
    if(url.pathname==='/oauth/token')return response({access_token:permit,token_type:'Bearer'});
    if(url.pathname!=='/partner/v0.1')throw new Error('test fixed path assertion');
    if(init.method==='POST'){
      const body=JSON.parse(init.body);
      if(body.kind==='start'){
        if(control.startFailure)throw control.startFailure;
        const s={id:sessionId,agentId:body.agentId,name:agent.name,walletId:null,status:'running',
          startedAt:new Date().toISOString(),valueUsd:'10000.000000000000000001',pnlUsd:null,error:null};
        sessions.set(s.id,s);return response({kind:'session',...s});
      }
      if(body.kind==='stop'){
        if(control.stopFailure)throw control.stopFailure;
        const s=sessions.get(body.sessionId);if(!s)throw new Error('test unknown session');
        s.status=control.stopStatus;s.error=control.stopError;return response({kind:'session',...s,
          ...(control.stopAgentId?{agentId:control.stopAgentId}:{})});
      }
      throw new Error('test forbidden mutation');
    }
    if(control.throwRead)return new Response('{"error":"fixture","code":"UNAUTHORIZED"}',{status:401,headers:{'Content-Type':'application/json'}});
    if(control.responseOverride)return response(control.responseOverride);
    return response({permitExpiresAt:control.expiry,wallets:control.wallets,
      sessions:[...sessions.values()].filter(s=>s.status!=='stopped'),agents:[{...agent,...(control.echoPermit?{description:permit}:{})}],
      activity:url.searchParams.has('sessionId')?[{at:new Date().toISOString(),kind:'log',text:'Synthetic fixture observation',amounts:[]}]:null,
      activityCursor:null,retryAfterMs:null,chat:null});
  };
  const path=join(directory,'qualification.sqlite');
  const transport=new CircuitTransport({...ledgerFactory?{ledger:ledgerFactory(new SqliteCircuitLedger(path))}:{ledgerPath:path},fetchImpl,allowControlledLoopback:true});
  t.after(async()=>{try{await transport.close();}catch{}await rm(directory,{recursive:true,force:true});});
  return {transport,directory,permit,calls,sessions,control};
}
