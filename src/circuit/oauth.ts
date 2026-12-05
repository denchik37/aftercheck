/** Circuit OAuth 2.1 / PKCE state, independent of HTTP and financial evaluation. */
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {circuitRegistration,type CircuitRegistration} from './registration.ts';
export {CIRCUIT_CALLBACK_PATH} from './registration.ts';

export const CIRCUIT_ISSUER = 'https://api.circuit.org';
const MAX_PENDING = 8;
const MAX_AGE_MS = 5 * 60 * 1000;
const fail = (code: string): never => {throw new Error(code);};
const secureEqual = (a: string, b: string): boolean => a.length === b.length &&
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function circuitRedirectUri(value: string): string {
  return circuitRegistration(value).redirectUri;
}

export function circuitConnectionsUrl(redirectUri: string, clientId?:string,options:{allowControlledLoopback?:boolean}={}): string {
  const registration=circuitRegistration(redirectUri,clientId,options);
  const url = new URL('https://app.circuit.org/');
  url.searchParams.set('app', registration.appId);
  url.searchParams.set('return_url', redirectUri);
  url.searchParams.set('connections', '');
  return url.href;
}

type Pending = {
  sessionId: string; cookie: string; state: string; verifier: string;
  expiresAt: number; sessionExpiresAt: number;
};
export type CircuitOAuthReturn = {
  sessionId: string; code: string | null; codeVerifier: string | null;
  redirectUri: string; clientId: string; denied: boolean;
};

export class CircuitOAuth {
  readonly #registration:Readonly<CircuitRegistration>;
  get registration():Readonly<CircuitRegistration>{return this.#registration;}
  get redirectUri():string{return this.#registration.redirectUri;}
  get clientId():string{return this.#registration.appId;}
  readonly #pending = new Map<string, Pending>();
  readonly #now: () => number;
  constructor({redirectUri, clientId, now = Date.now,allowControlledLoopback=false}: {
    redirectUri: string; clientId?: string; now?: () => number;allowControlledLoopback?:boolean;
  }) {
    this.#registration=circuitRegistration(redirectUri,clientId,{allowControlledLoopback});this.#now=now;
  }
  begin(sessionId: string, sessionExpiresAt: number): {authorizationUrl: string; cookie: string; expiresAt: number} {
    if (!/^[a-f0-9]{64}$/.test(sessionId) || !Number.isSafeInteger(sessionExpiresAt) || sessionExpiresAt <= this.#now())
      return fail('CIRCUIT_SESSION_REQUIRED');
    for (const [key, pending] of this.#pending) if (pending.expiresAt <= this.#now() || pending.sessionId === sessionId)
      this.#pending.delete(key);
    if (this.#pending.size >= MAX_PENDING) return fail('CIRCUIT_LINK_BUSY');
    const state = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
    const cookie = randomBytes(32).toString('hex'), expiresAt = Math.min(this.#now() + MAX_AGE_MS, sessionExpiresAt);
    this.#pending.set(state, {sessionId, cookie, state, verifier, expiresAt, sessionExpiresAt});
    const url = new URL('/oauth/authorize', CIRCUIT_ISSUER);
    for (const [name, value] of Object.entries({response_type:'code', client_id:this.clientId,
      redirect_uri:this.redirectUri, scope:'', state,
      code_challenge:createHash('sha256').update(verifier).digest('base64url'), code_challenge_method:'S256'}))
      url.searchParams.set(name, value);
    return {authorizationUrl:url.href, cookie, expiresAt};
  }
  consume(callback: string, cookie: string | null, sessionAlive: (sessionId: string) => boolean): CircuitOAuthReturn {
    let url: URL;
    try {url = new URL(callback);} catch {return fail('CIRCUIT_CALLBACK_REJECTED');}
    if (url.origin + url.pathname !== this.redirectUri || url.hash || url.href.length > 8192)
      return fail('CIRCUIT_CALLBACK_REJECTED');
    const params = url.searchParams, keys = [...params.keys()];
    if (new Set(keys).size !== keys.length || keys.some(k => !['code','state','iss','error'].includes(k)))
      return fail('CIRCUIT_CALLBACK_REJECTED');
    const state = params.get('state');
    if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state) || !cookie || !/^[a-f0-9]{64}$/.test(cookie))
      return fail('CIRCUIT_CALLBACK_REJECTED');
    const pending = this.#pending.get(state);
    if (!pending || !secureEqual(cookie, pending.cookie)) return fail('CIRCUIT_CALLBACK_REJECTED');
    // Claim exactly once, synchronously before any external token exchange.
    this.#pending.delete(state);
    const reject = (code: string): never => {throw Object.assign(new Error(code),{sessionId:pending.sessionId});};
    if (pending.expiresAt <= this.#now() || pending.sessionExpiresAt <= this.#now() || !sessionAlive(pending.sessionId))
      return reject('CIRCUIT_CALLBACK_EXPIRED');
    const error = params.get('error');
    if (error !== null) {
      if (error !== 'access_denied' || params.has('code') || (params.has('iss') && params.get('iss') !== CIRCUIT_ISSUER))
        return reject('CIRCUIT_CALLBACK_REJECTED');
      return {sessionId:pending.sessionId, code:null, codeVerifier:null, redirectUri:this.redirectUri, clientId:this.clientId, denied:true};
    }
    const code = params.get('code');
    if (params.get('iss') !== CIRCUIT_ISSUER || typeof code !== 'string' || code.length < 1 || code.length > 2048 ||
        /[\s\x00-\x1f\x7f]/.test(code)) return reject('CIRCUIT_CALLBACK_REJECTED');
    return {sessionId:pending.sessionId, code, codeVerifier:pending.verifier,
      redirectUri:this.redirectUri, clientId:this.clientId, denied:false};
  }
  forget(sessionId: string): void {
    for (const [key, value] of this.#pending) if (value.sessionId === sessionId) this.#pending.delete(key);
  }
  close(): void {this.#pending.clear();}
}
