/** Fixed HTTP endpoints for the Circuit service; the caller authenticates API requests. */
import {canonicalJson} from '../json-codec.ts';

const cookieName='circuit-link';
const callbackCookie=(value,secure,maxAge)=>`${cookieName}=${value}; HttpOnly; SameSite=Lax; Path=/circuit/linked; Max-Age=${maxAge}${secure?'; Secure':''}`;
function cookie(req){
  const raw=req.headers.cookie??'';if(raw.length>2048)return null;
  const matches=raw.split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName+'='));
  return matches.length===1?matches[0].slice(cookieName.length+1):null;
}
function fields(input,expected){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!==[...expected].sort().join(','))throw new Error('CIRCUIT_REQUEST_FIELDS');}

export function createCircuitRoutes({service,secure=false,returnPath='/control-tower.html#integrations'}={}) {
  if(!['/control-tower.html#integrations','/circuit','/circuit/#integrations'].includes(returnPath))throw new Error('CIRCUIT_RETURN_PATH');
  return {
    async callback(req,res,url) {
      // The callback is the sole cross-site navigation exception. It is bound
      // to the original live operator session by state, PKCE and this Lax cookie.
      try {await service.callback(url.href,cookie(req));} catch {}
      // Do not echo the query or provider error, load assets or record a request
      // URL. The browser replaces the callback navigation with the clean page.
      res.writeHead(303,{'Location':returnPath,'Set-Cookie':callbackCookie('',secure,0),
        'Cache-Control':'no-store','Pragma':'no-cache','Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"});
      res.end();
    },
    async api(req,res,url,session,readBody,send) {
      if(url.search)throw new Error('CIRCUIT_REQUEST_FIELDS');
      const {pathname}=url;
      if(pathname==='/api/circuit/status'&&req.method==='GET'){send(res,200,await service.status(session.id));return;}
      if(pathname==='/api/circuit/export'&&req.method==='GET'){
        send(res,200,canonicalJson(service.export(session.id))+'\n',{'Content-Disposition':'attachment; filename="circuit-package.json"'});return;
      }
      if(req.method!=='POST')throw Object.assign(new Error('CIRCUIT_METHOD_REJECTED'),{status:405});
      const input=await readBody(req,8192);
      if(pathname==='/api/circuit/connect'){
        fields(input,[]);const result=await service.begin(session.id,session.expiresAt);
        send(res,200,{authorizationUrl:result.authorizationUrl,registration:service.registration},{'Set-Cookie':callbackCookie(result.cookie,secure,300)});return;
      }
      if(pathname==='/api/circuit/disconnect'){fields(input,[]);send(res,200,await service.disconnect(session.id),{'Set-Cookie':callbackCookie('',secure,0)});return;}
      if(pathname==='/api/circuit/sync'){send(res,200,await service.sync(session.id,input));return;}
      if(pathname==='/api/circuit/start'){send(res,200,await service.start(session.id,input));return;}
      if(pathname==='/api/circuit/stop'){send(res,200,await service.stop(session.id,input));return;}
      throw Object.assign(new Error('CIRCUIT_NOT_FOUND'),{status:404});
    },
    forget(sessionId){service.forget(sessionId);},
    async close(){await service.close();},
  };
}
