/** Owner-authorized Circuit registrations. These public identities confer no authority or request allowance. */
export const CIRCUIT_CALLBACK_PATH = '/circuit/linked';
export const CIRCUIT_DEVELOPMENT_CLIENT_ID = 'control-tower';
export const CIRCUIT_PRODUCTION_CLIENT_ID = 'control-tower-prod1';
export const CIRCUIT_DEVELOPMENT_REDIRECT = 'http://127.0.0.1:4173/circuit/linked';
export const CIRCUIT_PRODUCTION_ORIGIN = 'https://aftercheck-control-tower-p5fhe.ondigitalocean.app';
export const CIRCUIT_PRODUCTION_REDIRECT = CIRCUIT_PRODUCTION_ORIGIN + CIRCUIT_CALLBACK_PATH;
export interface CircuitRegistration {
  appId:typeof CIRCUIT_DEVELOPMENT_CLIENT_ID|typeof CIRCUIT_PRODUCTION_CLIENT_ID;
  displayName:'Control Tower'|'Control Tower Production-1';
  environment:'DEVELOPMENT'|'PRODUCTION';
  redirectUri:string; registeredRedirectUri:string; callbackRegistered:boolean;
}
function fail(code:string):never {throw new Error(code);}

/** An unregistered loopback port is only for explicitly controlled test construction.
 * It never expands the production origin or changes the globally shared grant. */
export function circuitRegistration(redirectUri:string,clientId?:string,options:{allowControlledLoopback?:boolean}={}):Readonly<CircuitRegistration> {
  let url:URL;try{url=new URL(redirectUri);}catch{return fail('CIRCUIT_REDIRECT_URI');}
  if(url.href!==redirectUri||url.username||url.password||url.search||url.hash||url.pathname!==CIRCUIT_CALLBACK_PATH)
    return fail('CIRCUIT_REDIRECT_URI');
  const production=redirectUri===CIRCUIT_PRODUCTION_REDIRECT;
  const development=redirectUri===CIRCUIT_DEVELOPMENT_REDIRECT;
  const controlled=options.allowControlledLoopback===true&&url.protocol==='http:'&&url.hostname==='127.0.0.1'&&
    /^[1-9][0-9]{0,4}$/.test(url.port)&&Number(url.port)<=65535;
  if(!production&&!development&&!controlled)return fail('CIRCUIT_REDIRECT_URI');
  const expected=production?CIRCUIT_PRODUCTION_CLIENT_ID:CIRCUIT_DEVELOPMENT_CLIENT_ID;
  if(clientId!==undefined&&clientId!==expected)return fail('CIRCUIT_CLIENT_ID');
  return Object.freeze({appId:expected,displayName:production?'Control Tower Production-1':'Control Tower',
    environment:production?'PRODUCTION':'DEVELOPMENT',redirectUri,
    registeredRedirectUri:production?CIRCUIT_PRODUCTION_REDIRECT:CIRCUIT_DEVELOPMENT_REDIRECT,
    callbackRegistered:production||development});
}
