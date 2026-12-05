/** Private authority migration record. It contains no permit and is never a public evidence package. */
import {createHash} from 'node:crypto';
import {canonicalJson} from '../json-codec.ts';
import {CIRCUIT_GRANT_ID, CIRCUIT_REQUEST_LIMIT, CIRCUIT_START_LIMIT, CircuitTransportError, type RequestKind} from './ledger.ts';

export interface LedgerAttempt {
  id: number; kind: RequestKind; started_at: number; finished_at: number | null;
  outcome: 'reserved' | 'succeeded' | 'failed'; http_status: number | null;
  request_id: string | null; failure_code: string | null; idempotency_key: string | null; subject_id: string | null;
}
export interface LedgerSession {session_id: string; start_attempt: number; stopped: number;}
export interface LedgerTransfer {
  schemaVersion: 'aftercheck.circuit-ledger-transfer.v1'; grantId: typeof CIRCUIT_GRANT_ID;
  sealedAt: number; requestsUsed: number; startAttempts: number; cooldownUntil: number;
  attempts: LedgerAttempt[]; sessions: LedgerSession[]; sha256: string;
}
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function bad(): never {throw new CircuitTransportError('CIRCUIT_LEDGER_INTEGRITY');}
function integer(value: unknown): value is number {return Number.isSafeInteger(value) && (value as number)>=0;}
function fields(value: unknown, keys: string[]): asserts value is Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==keys.length || keys.some(k=>!Object.hasOwn(value,k))) bad();
}
export function validateLedgerData(attempts: LedgerAttempt[],sessions: LedgerSession[],requests: number,starts: number,cooldown: number): void {
  if (!integer(requests)||requests>CIRCUIT_REQUEST_LIMIT||!integer(starts)||starts>CIRCUIT_START_LIMIT||!integer(cooldown)||
      !Array.isArray(attempts)||attempts.length!==requests||!Array.isArray(sessions)||sessions.length>starts) bad();
  const keys=new Map<string,{kind:string;subject:string|null}>();
  for(let i=0;i<attempts.length;i++){
    const a=attempts[i];
    fields(a,['id','kind','started_at','finished_at','outcome','http_status','request_id','failure_code','idempotency_key','subject_id']);
    if(a.id!==i+1||!['token','read','start','stop'].includes(a.kind)||!integer(a.started_at)||
        !(a.finished_at===null||integer(a.finished_at))||!['reserved','succeeded','failed'].includes(a.outcome)||
        (a.outcome==='reserved')!==(a.finished_at===null)||
        !(a.http_status===null||integer(a.http_status)&&a.http_status>=100&&a.http_status<=599)||
        !(a.request_id===null||typeof a.request_id==='string'&&/^[a-z0-9._:-]{1,128}$/i.test(a.request_id))||
        !(a.failure_code===null||typeof a.failure_code==='string'&&/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(a.failure_code))) bad();
    if(a.kind==='start'||a.kind==='stop'){
      if(typeof a.idempotency_key!=='string'||!UUID.test(a.idempotency_key)||typeof a.subject_id!=='string'||!UUID.test(a.subject_id))bad();
      const prior=keys.get(a.idempotency_key);
      if(prior&&(prior.kind!==a.kind||prior.subject!==a.subject_id))bad();
      keys.set(a.idempotency_key,{kind:a.kind,subject:a.subject_id});
    }else if(a.idempotency_key!==null||a.subject_id!==null)bad();
  }
  if(attempts.filter(a=>a.kind==='start').length!==starts)bad();
  const seen=new Set<string>();
  for(const s of sessions){
    fields(s,['session_id','start_attempt','stopped']);
    if(typeof s.session_id!=='string'||!UUID.test(s.session_id)||seen.has(s.session_id)||!integer(s.start_attempt)||
        attempts[s.start_attempt-1]?.kind!=='start'||![0,1].includes(s.stopped))bad();
    seen.add(s.session_id);
  }
}
export function createLedgerTransfer(data: Omit<LedgerTransfer,'schemaVersion'|'grantId'|'sha256'>): LedgerTransfer {
  const value={schemaVersion:'aftercheck.circuit-ledger-transfer.v1' as const,grantId:CIRCUIT_GRANT_ID,...data};
  return validateLedgerTransfer({...value,sha256:createHash('sha256').update(canonicalJson(value)).digest('hex')});
}
export function validateLedgerTransfer(input: unknown): LedgerTransfer {
  fields(input,['schemaVersion','grantId','sealedAt','requestsUsed','startAttempts','cooldownUntil','attempts','sessions','sha256']);
  const value=input as unknown as LedgerTransfer;
  if(value.schemaVersion!=='aftercheck.circuit-ledger-transfer.v1'||value.grantId!==CIRCUIT_GRANT_ID||!integer(value.sealedAt)||
      typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256))bad();
  validateLedgerData(value.attempts,value.sessions,value.requestsUsed,value.startAttempts,value.cooldownUntil);
  const {sha256,...body}=value;
  if(createHash('sha256').update(canonicalJson(body)).digest('hex')!==sha256)bad();
  // Detach the reviewed bytes from callers before asynchronous database work.
  return JSON.parse(canonicalJson(value)) as LedgerTransfer;
}
