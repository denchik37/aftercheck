/** Narrow authenticated Circuit service. Never imports the treasury runtime or executor. */
import http from 'node:http';
import {isIP} from 'node:net';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseJson,canonicalJson} from '../json-codec.ts';
import {CircuitTransport} from './transport.ts';
import {circuitRegistration} from './registration.ts';
import {createCircuitHostedShell} from './hosted-shell.mjs';
import {createCircuitService} from './service.mjs';
import {createCircuitRoutes} from './http.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),web=join(root,'web');
const equals=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const fail=(code,status=400)=>Object.assign(new Error(code),{status});
const safe=error=>/^CIRCUIT_[A-Z0-9_]{1,100}$/.test(error?.code??error?.message)?error.code??error.message:'CIRCUIT_REQUEST_REJECTED';
const fixedAssets=['circuit.html','circuit-panel.js','circuit-panel.css','circuit-replay-worker.js','control-tower.css','public-demo.css'];
const legacyScripts="'sha256-VwU/OZaJRMlYbnmE/yLH3oFAx5yhQ7jo40k1RMColgo=' 'sha256-rX9bwBeEg9rEdwcY1YglIJdesBiKe2MGetSIfBTFHYE=' 'sha256-iYK/AwGz3+Z6lOXcyZRCjmr33ywS5ASsxty01BnKrlo='";
const cleanPath=value=>typeof value==='string'&&/^[A-Za-z0-9_./-]+$/.test(value)&&!value.startsWith('/')&&!value.split('/').some(s=>!s||s==='.'||s==='..');
async function safeFile(path,max=8_000_000){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>max||await realpath(path)!==resolve(path))throw fail('CIRCUIT_STATIC_FILE',404);
  return readFile(path);
}
function send(res,status,value,headers={}) {
  const body=typeof value==='string'?value:canonicalJson(value)+'\n';
  if(Buffer.byteLength(body)>2_100_000)throw fail('CIRCUIT_RESPONSE_LIMIT',413);
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Pragma':'no-cache',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',...headers});res.end(body);
}
async function body(req,maximum) {
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')||req.headers['content-encoding'])throw fail('CIRCUIT_CONTENT_TYPE',415);
  const length=req.headers['content-length'];
  if(length!==undefined&&(!/^(0|[1-9][0-9]*)$/.test(length)||BigInt(length)>BigInt(maximum)))throw fail('CIRCUIT_REQUEST_SIZE',413);
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>maximum)throw fail('CIRCUIT_REQUEST_SIZE',413);chunks.push(chunk);}
  try{return parseJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),maximum);}
  catch{throw fail('CIRCUIT_INVALID_JSON');}
}

/** Graph paths come from the reviewed build manifest, never from an HTTP path. */
export async function circuitBrowserFiles() {
  const files=new Map();
  for(const name of fixedAssets){const path=join(web,name);await safeFile(path);files.set('/'+name,path);}
  const manifestPath=join(web,'circuit-assets','circuit-build.json');
  let manifest;
  try{manifest=parseJson((await safeFile(manifestPath,100_000)).toString('utf8'));}
  catch{throw fail('CIRCUIT_BROWSER_BUILD_REQUIRED');}
  if(manifest.schemaVersion!=='aftercheck.circuit-replay-build.v1'||!Array.isArray(manifest.assets)||manifest.assets.length>100||
    !Array.isArray(manifest.linkedCoreAssets)||manifest.linkedCoreAssets.length>20)throw fail('CIRCUIT_BROWSER_MANIFEST');
  const coreManifestPath=join(web,'assets','browser-build.json');
  const coreManifest=parseJson((await safeFile(coreManifestPath,100_000)).toString('utf8'));
  if(coreManifest.schemaVersion!=='aftercheck.browser-build.v1'||!Array.isArray(coreManifest.assets)||coreManifest.assets.length>100)throw fail('CIRCUIT_BROWSER_MANIFEST');
  const allowedCore=new Map();
  for(const entry of coreManifest.assets){
    if(typeof entry.path!=='string'||!/^assets\/[a-z0-9-]+\.js$/.test(entry.path)||!/^[a-f0-9]{64}$/.test(entry.sha256))throw fail('CIRCUIT_BROWSER_MANIFEST');
    const path=join(web,entry.path),bytes=await safeFile(path);
    if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw fail('CIRCUIT_BROWSER_INTEGRITY');
    files.set('/'+entry.path,path);allowedCore.set(entry.path,entry);
  }
  files.set('/assets/browser-build.json',coreManifestPath);
  for(const asset of [...manifest.assets,...manifest.linkedCoreAssets]){
    if(!cleanPath(asset.path)||(!asset.path.startsWith('circuit-assets/')&&!allowedCore.has(asset.path))||!/^[a-f0-9]{64}$/.test(asset.sha256))throw fail('CIRCUIT_BROWSER_MANIFEST');
    if(allowedCore.has(asset.path)&&(allowedCore.get(asset.path).sha256!==asset.sha256||allowedCore.get(asset.path).bytes!==asset.bytes))throw fail('CIRCUIT_BROWSER_INTEGRITY');
    const path=join(web,asset.path),bytes=await safeFile(path);
    if(bytes.length!==asset.bytes||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw fail('CIRCUIT_BROWSER_INTEGRITY');
    files.set('/'+asset.path,path);
  }
  files.set('/circuit-assets/circuit-build.json',manifestPath);
  return files;
}

export async function createCircuitServer({host='127.0.0.1',port=4173,publicOrigin=null,trustedProxyAddresses=[],
  accessCode=null,ledgerPath,transport=null,sourceSha=null,
  provenance='LIVE_PROVIDER_OBSERVATION',publicDirectory=null,probePort=null,probeHost='127.0.0.1',linkingEnabled=publicOrigin===null,clientId}={}) {
  if(!['127.0.0.1','0.0.0.0'].includes(host)||!Number.isInteger(port)||port<0||port>65535)throw fail('CIRCUIT_BIND_ADDRESS');
  if(probePort!==null&&(!Number.isInteger(probePort)||probePort<0||probePort>65535||!['127.0.0.1','0.0.0.0'].includes(probeHost)))throw fail('CIRCUIT_PROBE_CONFIGURATION');
  const secure=publicOrigin!==null;
  if(secure){
    let url;try{url=new URL(publicOrigin);}catch{throw fail('CIRCUIT_PUBLIC_ORIGIN');}
    if(url.protocol!=='https:'||url.origin!==publicOrigin||url.username||url.password)throw fail('CIRCUIT_PUBLIC_ORIGIN');
    if(!Array.isArray(trustedProxyAddresses)||trustedProxyAddresses.length<1||trustedProxyAddresses.length>16||
      trustedProxyAddresses.some(ip=>isIP(ip)===0))throw fail('CIRCUIT_TRUSTED_PROXY_REQUIRED');
  }else if(host!=='127.0.0.1'||trustedProxyAddresses.length||probePort!==null&&probeHost!=='127.0.0.1')throw fail('CIRCUIT_LOOPBACK_REQUIRED');
  if(typeof linkingEnabled!=='boolean')throw fail('CIRCUIT_LINKING_CONFIGURATION');
  if(!secure&&accessCode===null)accessCode=randomBytes(32).toString('hex');
  if(typeof accessCode!=='string'||!/^[a-f0-9]{64}$/.test(accessCode))throw fail('CIRCUIT_ACCESS_CODE');
  if(secure||port!==0)circuitRegistration((publicOrigin??`http://127.0.0.1:${port}`)+'/circuit/linked',clientId,
    {allowControlledLoopback:provenance==='SYNTHETIC_FIXTURE'});
  const files=await circuitBrowserFiles(),publicFiles=new Map(),sessions=new Map();let hostedShell=null;
  // An optional complete public release is verified before it is served. There
  // is no directory listing, discovery of private files or arbitrary path read.
  if(publicDirectory!==null){
    const directory=resolve(publicDirectory),releaseBytes=await safeFile(join(directory,'release.json'),100_000),manifest=parseJson(releaseBytes.toString('utf8'));
    if(manifest.schemaVersion!=='aftercheck.public-release.v1'||manifest.uncommittedCandidate||manifest.sourceSha!==sourceSha||
        !Array.isArray(manifest.files)||manifest.files.length>250)throw fail('CIRCUIT_PUBLIC_RELEASE');
    for(const entry of manifest.files){
      if(!cleanPath(entry.path)||!/^[a-f0-9]{64}$/.test(entry.sha256)||publicFiles.has('/'+entry.path)||
        ['linked','circuit-shell.json','release.json'].includes(entry.path))throw fail('CIRCUIT_PUBLIC_RELEASE');
      const path=join(directory,entry.path),bytes=await safeFile(path);
      if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw fail('CIRCUIT_PUBLIC_RELEASE_INTEGRITY');
      publicFiles.set('/'+entry.path,path);
      if(!files.has('/'+entry.path))files.set('/'+entry.path,path);
    }
    files.set('/release.json',join(directory,'release.json'));
    publicFiles.set('/release.json',join(directory,'release.json'));
    const index=publicFiles.get('/index.html');if(!index)throw fail('CIRCUIT_HOSTED_SHELL_REJECTED');
    hostedShell=createCircuitHostedShell({indexBytes:await safeFile(index,256_000),releaseBytes});
  }
  const client=transport??new CircuitTransport({ledgerPath});
  // Refuse to open an operational listener against a missing, reset, sealed or
  // incompatible authority store. Startup never initializes a PostgreSQL grant.
  try{await client.summary();}catch(error){await client.close();throw error;}
  let origin='',expectedHost='',active=0,failures=[],routes,service,closed=false,probeServer=null;
  const readiness=async()=>{
    if(closed)throw fail('CIRCUIT_NOT_READY',503);
    await client.summary();
    return {status:'ready',sourceSha,mode:'PAPER_ONLY',financialAuthority:'NONE',ledgerSchemaVersion:1,linkingEnabled,
      registration:service.registration,hostedShell:hostedShell?.manifest??null};
  };
  const closeListener=listener=>new Promise(ok=>{if(!listener?.listening){ok();return;}listener.close(ok);listener.closeAllConnections();});
  const sessionFrom=req=>{
    const raw=req.headers.cookie??'';if(raw.length>2048)return null;
    const parts=raw.split(';').map(v=>v.trim()).filter(v=>v.startsWith('tower-session='));
    if(parts.length!==1)return null;
    const id=parts[0].slice('tower-session='.length);
    if(!/^[a-f0-9]{64}$/.test(id))return null;
    const s=sessions.get(id);
    if(!s||s.expiresAt<=Date.now()){sessions.delete(id);service?.forget(id);return null;}return s;
  };
  const server=http.createServer({maxHeaderSize:8192,headersTimeout:10_000,requestTimeout:30_000,
    keepAliveTimeout:5000,requireHostHeader:true},async(req,res)=>{
    let counted=false;
    try{
      if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
      const hosts=req.rawHeaders.filter((_,i)=>i%2===0&&req.rawHeaders[i].toLowerCase()==='host');
      if(hosts.length!==1||req.headers.host!==expectedHost||req.headers.forwarded||req.headers['x-forwarded-host'])throw fail('CIRCUIT_HOST_REJECTED',403);
      if(secure){
        const peer=req.socket.remoteAddress?.replace(/^::ffff:/,'');
        if(!trustedProxyAddresses.includes(peer)||req.headers['x-forwarded-proto']!=='https')throw fail('CIRCUIT_PROXY_REJECTED',403);
      }else if(req.headers['x-forwarded-proto']||req.headers['x-forwarded-for'])throw fail('CIRCUIT_HOST_REJECTED',403);
      if(!['GET','POST','HEAD'].includes(req.method))throw fail('CIRCUIT_METHOD_REJECTED',405);
      if(!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.length>8192)throw fail('CIRCUIT_PATH_REJECTED',404);
      let rawPath;try{rawPath=decodeURIComponent(req.url.split('?')[0]);}catch{throw fail('CIRCUIT_PATH_REJECTED',404);}
      if(rawPath.includes('\\')||rawPath.includes('\0')||rawPath.split('/').some(p=>p==='.'||p==='..'))throw fail('CIRCUIT_PATH_REJECTED',404);
      const url=new URL(req.url,origin),callback=req.method==='GET'&&url.pathname==='/circuit/linked';
      if(!callback){
        if(req.headers.origin!==undefined&&req.headers.origin!==origin)throw fail('CIRCUIT_ORIGIN_REJECTED',403);
        if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))throw fail('CIRCUIT_ORIGIN_REJECTED',403);
      }
      if(callback){if(active>=4)throw fail('CIRCUIT_BUSY',503);active++;counted=true;await routes.callback(req,res,url);return;}
      if(['/healthz','/readyz'].includes(url.pathname)&&req.method==='GET'&&!url.search){
        if(active>=4)throw fail('CIRCUIT_BUSY',503);active++;counted=true;
        try{send(res,200,await readiness());}catch{send(res,503,{status:'not_ready',financialAuthority:'NONE'});}return;
      }
      if(url.pathname==='/livez'&&req.method==='GET'&&!url.search){send(res,200,{status:'alive',financialAuthority:'NONE'});return;}
      if(!url.pathname.startsWith('/api/')){
        if(req.method==='POST'||url.search)throw fail('CIRCUIT_NOT_FOUND',404);
        if(url.pathname==='/circuit'&&hostedShell){
          send(res,308,'',{'Location':'/circuit/'});return;
        }
        if(url.pathname==='/circuit/circuit-shell.json'&&hostedShell){
          if(req.method==='HEAD'){send(res,200,'');return;}
          send(res,200,hostedShell.manifest);return;
        }
        // The authenticated shell and every relative asset it loads share one
        // pinned release namespace. Public-root assets may evolve separately.
        const namespaced=hostedShell&&url.pathname.startsWith('/circuit/');
        const key=namespaced?(url.pathname==='/circuit/'?'/index.html':url.pathname.slice('/circuit'.length)):
          url.pathname==='/circuit'?'/circuit.html':url.pathname==='/'?(files.has('/index.html')?'/index.html':'/circuit.html'):url.pathname;
        const file=(namespaced?publicFiles:files).get(key);if(!file)throw fail('CIRCUIT_NOT_FOUND',404);
        const bytes=url.pathname==='/circuit/'&&hostedShell?hostedShell.bytes:await safeFile(file),ext=extname(file),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'}[ext];
        if(!mime)throw fail('CIRCUIT_NOT_FOUND',404);
        res.writeHead(200,{'Content-Type':mime+(['.html','.js','.css','.json','.svg'].includes(ext)?'; charset=utf-8':''),
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
          'Content-Security-Policy':`default-src 'none'; script-src ${key==='/report-viewer.html'?legacyScripts:"'self'"}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'`,
          ...(secure?{'Strict-Transport-Security':'max-age=31536000'}:{})});
        res.end(req.method==='HEAD'?undefined:bytes);return;
      }
      if(req.method==='HEAD')throw fail('CIRCUIT_METHOD_REJECTED',405);
      if(active>=4)throw fail('CIRCUIT_BUSY',503);active++;counted=true;
      if(req.method==='POST'&&req.headers.origin!==origin)throw fail('CIRCUIT_ORIGIN_REQUIRED',403);
      if(url.pathname==='/api/login'&&req.method==='POST'&&!url.search){
        failures=failures.filter(t=>t>Date.now()-60_000);if(failures.length>=8)throw fail('CIRCUIT_LOGIN_RATE_LIMIT',429);
        const value=await body(req,256);
        if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).join(',')!=='accessCode')throw fail('CIRCUIT_REQUEST_FIELDS');
        if(!equals(value.accessCode,accessCode)){failures.push(Date.now());throw fail('CIRCUIT_UNAUTHENTICATED',401);}
        for(const [id,s]of sessions)if(s.expiresAt<=Date.now()){sessions.delete(id);service.forget(id);}
        if(sessions.size>=8)throw fail('CIRCUIT_SESSION_LIMIT',429);
        const id=randomBytes(32).toString('hex'),s={id,csrfToken:randomBytes(32).toString('hex'),expiresAt:Date.now()+8*60*60*1000};
        sessions.set(id,s);
        send(res,200,{authenticated:true,csrfToken:s.csrfToken},{'Set-Cookie':`tower-session=${id}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=28800${secure?'; Secure':''}`});return;
      }
      const s=sessionFrom(req);
      if(url.pathname==='/api/session'&&req.method==='GET'&&!url.search){send(res,200,s?{authenticated:true,csrfToken:s.csrfToken}:{authenticated:false});return;}
      if(!s)throw fail('CIRCUIT_UNAUTHENTICATED',401);
      if(req.method==='POST'&&!equals(req.headers['x-control-tower-csrf'],s.csrfToken))throw fail('CIRCUIT_CSRF_REJECTED',403);
      if(url.pathname==='/api/logout'&&req.method==='POST'&&!url.search){
        const input=await body(req,256);if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw fail('CIRCUIT_REQUEST_FIELDS');
        service.forget(s.id);sessions.delete(s.id);send(res,200,{authenticated:false},{'Set-Cookie':`tower-session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${secure?'; Secure':''}`});return;
      }
      if(url.pathname.startsWith('/api/circuit/')){await routes.api(req,res,url,s,body,send);return;}
      throw fail('CIRCUIT_NOT_FOUND',404);
    }catch(error){if(!res.headersSent)send(res,error.status??400,{error:safe(error),executionAuthorized:false});else res.destroy();}
    finally{if(counted)active--;}
  });
  server.maxConnections=24;server.maxRequestsPerSocket=100;
  server.on('clientError',(_error,socket)=>{if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');});
  try{
    await new Promise((ok,reject)=>{server.once('error',reject);server.listen(port,host,ok);});
    origin=publicOrigin??`http://127.0.0.1:${server.address().port}`;expectedHost=new URL(origin).host;
    service=createCircuitService({redirectUri:origin+'/circuit/linked',clientId,transport:client,sourceSha,provenance,linkingEnabled,
      sessionAlive:id=>(sessions.get(id)?.expiresAt??0)>Date.now()});
    routes=createCircuitRoutes({service,secure,returnPath:hostedShell?hostedShell.manifest.callbackReturnPath:'/circuit'});
    if(probePort!==null){
      // A distinct internal listener serves only sanitized probes. It is not an
      // alternate callback, login route or bypass of the production Host check.
      let checking=false;
      probeServer=http.createServer({maxHeaderSize:1024,requestTimeout:5000,headersTimeout:3000},async(req,res)=>{
        if(req.method!=='GET'||!['/livez','/readyz'].includes(req.url)){send(res,404,{error:'CIRCUIT_NOT_FOUND'});return;}
        if(req.url==='/livez'){send(res,closed?503:200,{status:closed?'not_ready':'alive'});return;}
        if(checking){send(res,503,{status:'not_ready'});return;}checking=true;
        try{send(res,200,await readiness());}catch{send(res,503,{status:'not_ready',financialAuthority:'NONE'});}finally{checking=false;}
      });
      probeServer.maxConnections=4;probeServer.maxRequestsPerSocket=10;
      probeServer.on('clientError',(_error,socket)=>{if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');});
      await new Promise((ok,reject)=>{probeServer.once('error',reject);probeServer.listen(probePort,probeHost,ok);});
    }
  }catch(error){await closeListener(server);await closeListener(probeServer);await client.close();throw error;}
  return {server,probeServer,url:origin,accessCode,async close(){
    if(closed)return;closed=true;sessions.clear();
    await Promise.all([closeListener(server),closeListener(probeServer)]);await routes.close();
  }};
}
