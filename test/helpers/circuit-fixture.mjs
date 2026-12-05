// Explicitly synthetic provider schema fixture. No live Circuit user or session.
export const circuitIds={agent:'10000000-0000-4000-8000-000000000001',session:'20000000-0000-4000-8000-000000000001',
  chat:'30000000-0000-4000-8000-000000000001',message:'40000000-0000-4000-8000-000000000001',proposal:'50000000-0000-4000-8000-000000000001'};
export const circuitObservedAt=1796457600; // 2026-12-05T08:00:00Z
export function circuitContext(query={}) {return {requestId:'synthetic-request-1',observedAt:circuitObservedAt,sourceSha:null,provenance:'SYNTHETIC_FIXTURE',query:{includeAgents:true,...query}};}
export function circuitRaw() {return {permitExpiresAt:'2026-12-06T08:00:00Z',wallets:[],
  agents:[{id:circuitIds.agent,name:'Synthetic paper observer',description:'Explicit adapter fixture; no live strategy.',official:false,yours:true,people:0,paper:true,
    returnPercent:null,start:{network:'paper',minimum:'0',symbol:'USD'}}],
  sessions:[{id:circuitIds.session,agentId:circuitIds.agent,name:'Synthetic paper session',walletId:null,status:'running',startedAt:'2026-12-05T07:59:00Z',
    valueUsd:'1000.000000000000000001',pnlUsd:'-0.123456789012345678'}]};}
export function circuitActivityRaw() {
  const raw=circuitRaw();
  raw.activity=[{at:'2026-12-05T08:00:00Z',kind:'transaction',text:'Synthetic Paper fill',status:'success',
    amounts:[{amount:'9007199254740993.000000000000000001',symbol:'TEST',network:'paper',valueUsd:'12.001'}],url:'https://example.invalid/synthetic'}];
  raw.activityCursor=null;return raw;
}
