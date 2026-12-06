/** Loopback-only operator transport. No executor, arbitrary paths or upstream proxy. */
import http from 'node:http';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {readFile, lstat, realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve, join, extname} from 'node:path';
import {parseJson, canonicalJson} from '../json-codec.ts';
import {CircuitTransport} from '../circuit/transport.ts';
import {createCircuitService} from '../circuit/service.mjs';
import {createCircuitRoutes} from '../circuit/http.mjs';
import {circuitBrowserFiles} from '../circuit/server.mjs';

const webRoot = fileURLToPath(new URL('../../web/', import.meta.url));
// Only reviewed browser distribution files are public. Runtime files placed
// elsewhere under web/ are never discovered or published by this transport.
const PUBLIC_FILES = Object.freeze([
  'assets/amounts.js',
  'assets/browser-build.json',
  'assets/browser-engine.js',
  'assets/browser-export.js',
  'assets/browser-workspace.js',
  'assets/evidence-core.js',
  'assets/json-codec.js',
  'assets/outcome-api-json.js',
  'assets/outcome-contracts.js',
  'assets/outcome-deployments.js',
  'assets/outcome-engine.js',
  'assets/outcome-feedback.js',
  'assets/outcome-package.js',
  'assets/outcome-preflight-state.js',
  'assets/outcome-quote.js',
  'assets/outcome-reconcile.js',
  'assets/outcome-router.js',
  'assets/outcome-token-boundary.js',
  'assets/outcome-workspace.js',
  'assets/policy.js',
  'assets/report.js',
  'assets/token-precision.js',
  'assets/uniswap.js',
  'assets/values.js',
  'assets/verify-core.js',
  'control-tower.css',
  'control-tower.html',
  'control-tower.js',
  'developers.html',
  'developers.css',
  'developers.js',
  'developer-reference.json',
  'developer-schemas.json',
  'developer-reference-manifest.json',
  'developer-evidence/f7-originals.tar.xz',
  'developer-guides/quickstart.md',
  'developer-guides/capabilities.md',
  'developer-guides/demo.md',
  'developer-guides/gateway.md',
  'developer-guides/hummingbot.md',
  'developer-guides/condor.md',
  'developer-guides/mcp.md',
  'treasury-workspace.js',
  'treasury-workspace.css',
  'circuit-panel.js',
  'circuit-panel.css',
  'circuit-replay-worker.js',
  'evidence/outcome-accepted.json',
  'evidence/outcome-mismatch.json',
  'evidence/outcome-protected-positive.json',
  'evidence/outcome-protection-gap.json',
  'evidence/outcome-unknown.json',
  'evidence/outcome-violation.json',
  'evidence/sepolia.json',
  'inspector.html',
  'outcomes.css',
  'outcomes.html',
  'report-viewer.html',
  'samples/input-cap-violation.json',
  'samples/output-threshold-violation.json',
  'samples/pass.json',
  'samples/reserve-unknown.json',
  'workspace.css',
]);
const MAX_COMMAND = 64_000, MAX_REPLAY = 8_100_000, MAX_RESPONSE = 8_100_000;
// Exact inline scripts in the unchanged legacy report viewer. Other pages keep
// external same-origin scripts only. A changed legacy script requires review.
const LEGACY_REPORT_SCRIPTS = "'sha256-VwU/OZaJRMlYbnmE/yLH3oFAx5yhQ7jo40k1RMColgo=' 'sha256-rX9bwBeEg9rEdwcY1YglIJdesBiKe2MGetSIfBTFHYE=' 'sha256-iYK/AwGz3+Z6lOXcyZRCjmr33ywS5ASsxty01BnKrlo='";
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const safeCode = error => {
  const code = error?.code ?? error?.message;
  return typeof code === 'string' && /^(?:CIRCUIT|TOWER|CAPITAL|OUTCOME|CONFORMANCE|JSON|INVALID|UNSAFE|DUPLICATE|TRAILING|UNTERMINATED|UNSUPPORTED)_[A-Z0-9_]{1,100}$/.test(code) ? code : 'TOWER_REQUEST_REJECTED';
};
const fail = (code, status = 400) => Object.assign(new Error(code), {status});
function send(res, status, value, headers = {}) {
  const body = typeof value === 'string' ? value : canonicalJson(value) + '\n';
  if (Buffer.byteLength(body) > MAX_RESPONSE) throw fail('TOWER_RESPONSE_LIMIT', 413);
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', ...headers});
  res.end(body);
}
async function body(req, maximum) {
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) throw fail('TOWER_JSON_CONTENT_TYPE', 415);
  if (req.headers['content-encoding']) throw fail('TOWER_CONTENT_ENCODING_UNSUPPORTED', 415);
  const length = req.headers['content-length'];
  if (length !== undefined && (!/^(?:0|[1-9][0-9]*)$/.test(length) || BigInt(length) > BigInt(maximum))) throw fail('TOWER_REQUEST_SIZE', 413);
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length; if (size > maximum) throw fail('TOWER_REQUEST_SIZE', 413); chunks.push(chunk);
  }
  let text;
  try {text = new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks));} catch {throw fail('TOWER_INVALID_UTF8');}
  return parseJson(text, maximum);
}
function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== [...allowed].sort().join(',')) throw fail('TOWER_REQUEST_FIELDS');
}
async function publicFile(path) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || await realpath(path) !== resolve(path)) throw fail('TOWER_PUBLIC_ASSET_UNSAFE', 404);
  if (info.size > 4_000_000) throw fail('TOWER_STATIC_SIZE', 413);
}
async function staticFiles() {
  const files = new Map();
  for (const name of PUBLIC_FILES) {
    const path = join(webRoot, name);
    await publicFile(path);
    files.set('/' + name, path);
  }
  for(const [path,file] of await circuitBrowserFiles())files.set(path,file);
  return files;
}
/** Tests can inject a read-only fake app; the real CLI supplies the authorized local adapter. */
export async function createTowerServer({app, host = '127.0.0.1', port = 0, accessCode = randomBytes(32).toString('hex'), circuitOptions = null} = {}) {
  if (host !== '127.0.0.1' || !Number.isInteger(port) || port < 0 || port > 65535) throw fail('TOWER_LOOPBACK_REQUIRED');
  if (typeof accessCode !== 'string' || !/^[a-f0-9]{64}$/.test(accessCode)) throw fail('TOWER_ACCESS_CODE');
  if (!app || typeof app.state !== 'function' || typeof app.command !== 'function') throw fail('TOWER_APP_REQUIRED');
  const files = await staticFiles(), sessions = new Map();
  let origin = '', expectedHost = '', active = 0, loginFailures = [], closed = false, circuitRoutes = null;
  const cookies = req => {
    const raw = req.headers.cookie ?? ''; if (raw.length > 1024) return null;
    const matched = raw.split(';').map(s => s.trim()).filter(s => s.startsWith('tower-session='));
    if (matched.length !== 1) return null;
    const token = matched[0].slice('tower-session='.length);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const session = sessions.get(token);
    if (!session || session.expiresAt < Date.now()) {sessions.delete(token); circuitRoutes?.forget(token); return null;}
    return session;
  };
  const server = http.createServer({maxHeaderSize: 8192, headersTimeout: 10_000, requestTimeout: 30_000,
    keepAliveTimeout: 5_000, requireHostHeader: true}, async (req, res) => {
    let counted = false;
    try {
      const hosts = req.rawHeaders.filter((_, i) => i % 2 === 0 && req.rawHeaders[i].toLowerCase() === 'host');
      if (hosts.length !== 1 || req.headers.host !== expectedHost || req.headers.forwarded || req.headers['x-forwarded-host'] ||
          req.headers['x-forwarded-proto'] || req.headers['x-forwarded-for']) throw fail('TOWER_HOST_REJECTED', 403);
      const callbackNavigation = !!circuitRoutes && req.method === 'GET' && req.url?.split('?')[0] === '/circuit/linked';
      if (!callbackNavigation && req.headers.origin !== undefined && req.headers.origin !== origin) throw fail('TOWER_ORIGIN_REJECTED', 403);
      if (!callbackNavigation && req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) throw fail('TOWER_ORIGIN_REJECTED', 403);
      if (!['GET','POST','HEAD'].includes(req.method)) throw fail('TOWER_METHOD_REJECTED', 405);
      if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.length > (callbackNavigation ? 8192 : 2048)) throw fail('TOWER_PATH_REJECTED', 404);
      let rawPath;
      try {rawPath = decodeURIComponent(req.url.split('?')[0]);} catch {throw fail('TOWER_PATH_REJECTED', 404);}
      if (rawPath.includes('\\') || rawPath.includes('\0') || rawPath.split('/').some(s => s === '..' || s === '.')) throw fail('TOWER_PATH_REJECTED', 404);
      const url = new URL(req.url, origin), pathname = url.pathname;
      if (callbackNavigation) {if(active>=4)throw fail('CIRCUIT_BUSY',503);active++;counted=true;await circuitRoutes.callback(req,res,url);return;}
      if (!pathname.startsWith('/api/')) {
        if (req.method === 'POST' || url.search) throw fail('TOWER_STATIC_REQUEST_REJECTED', 404);
        const path = files.get(pathname === '/' ? '/control-tower.html' : pathname === '/index.html' ? '/inspector.html' : pathname);
        if (!path) throw fail('TOWER_NOT_FOUND', 404);
        await publicFile(path);
        const data = await readFile(path), type = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'}[extname(path)];
        res.writeHead(200, {'Content-Type': type + (['.html','.css','.js','.json','.svg'].includes(extname(path)) ? '; charset=utf-8' : ''),
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
          'Content-Security-Policy':`default-src 'none'; script-src ${pathname==='/report-viewer.html'?LEGACY_REPORT_SCRIPTS:"'self'"}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${pathname==='/report-viewer.html'?"'none'":"'self'"}; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'`});
        res.end(req.method === 'HEAD' ? undefined : data); return;
      }
      if (req.method === 'HEAD') throw fail('TOWER_METHOD_REJECTED', 405);
      if (active >= 4) throw fail('TOWER_REQUEST_BUSY', 503);
      active++; counted = true;
      if (req.method === 'POST' && req.headers.origin !== origin) throw fail('TOWER_ORIGIN_REQUIRED', 403);
      if (pathname === '/api/login' && req.method === 'POST') {
        if (url.search) throw fail('TOWER_REQUEST_FIELDS');
        loginFailures = loginFailures.filter(t => t > Date.now() - 60_000);
        if (loginFailures.length >= 8) throw fail('TOWER_LOGIN_RATE_LIMIT', 429);
        const input = await body(req, 256); fields(input, ['accessCode']);
        if (!equal(input.accessCode, accessCode)) {loginFailures.push(Date.now()); throw fail('TOWER_UNAUTHENTICATED', 401);}
        for (const [key, session] of sessions) if (session.expiresAt < Date.now()) {sessions.delete(key);circuitRoutes?.forget(key);}
        if (sessions.size >= 8) throw fail('TOWER_SESSION_LIMIT', 429);
        const token = randomBytes(32).toString('hex'), session = {id:token,csrfToken: randomBytes(32).toString('hex'), expiresAt: Date.now() + 8 * 60 * 60 * 1000};
        sessions.set(token, session);
        send(res, 200, {authenticated:true, csrfToken:session.csrfToken}, {'Set-Cookie':`tower-session=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=28800`}); return;
      }
      const session = cookies(req);
      if (pathname === '/api/session' && req.method === 'GET') {
        if (url.search) throw fail('TOWER_REQUEST_FIELDS');
        send(res, 200, session ? {authenticated:true,csrfToken:session.csrfToken} : {authenticated:false}); return;
      }
      if (!session) throw fail('TOWER_UNAUTHENTICATED', 401);
      if (req.method === 'POST' && !equal(req.headers['x-control-tower-csrf'], session.csrfToken)) throw fail('TOWER_CSRF_REJECTED', 403);
      if (pathname.startsWith('/api/circuit/')) {
        if (!circuitRoutes) {if (pathname === '/api/circuit/status' && req.method === 'GET' && !url.search) {send(res,200,{enabled:false,status:'DISABLED',executionAuthorized:false});return;}throw fail('CIRCUIT_DISABLED',503);}
        await circuitRoutes.api(req,res,url,session,body,send);return;
      }
      if (pathname === '/api/state' && req.method === 'GET' && !url.search) {send(res, 200, await app.state()); return;}
      if (pathname === '/api/command' && req.method === 'POST' && !url.search) {send(res, 200, await app.command(await body(req, MAX_COMMAND))); return;}
      if (pathname === '/api/replay' && req.method === 'POST' && !url.search) {
        const input = await body(req, MAX_REPLAY); fields(input, ['kind', 'package']);
        if (!['operation','capital','conformance'].includes(input.kind)) throw fail('TOWER_PACKAGE_KIND');
        send(res, 200, await app.replay(input.kind, input.package)); return;
      }
      if (pathname === '/api/sample' && req.method === 'GET' && [...url.searchParams.keys()].join(',') === 'id') {
        send(res, 200, await app.sample(url.searchParams.get('id'))); return;
      }
      const kind = /^\/api\/export\/(capital|operation|conformance|sample)$/.exec(pathname)?.[1];
      if (kind && req.method === 'GET') {
        const keys = [...url.searchParams.keys()];
        if (keys.some(k => k !== 'operationId') || keys.length > 1 || (kind === 'capital' && keys.length)) throw fail('TOWER_REQUEST_FIELDS');
        const exported = await app.exportPackage(kind, url.searchParams.get('operationId'));
        const filename = /^[a-zA-Z0-9._-]{1,120}\.json$/.test(exported.filename) ? exported.filename : 'aftercheck-evidence.json';
        send(res, 200, exported.text ?? exported.package, {'Content-Disposition':`attachment; filename="${filename}"`}); return;
      }
      throw fail('TOWER_NOT_FOUND', 404);
    } catch (error) {
      if (!res.headersSent) send(res, error.status ?? (safeCode(error).includes('BUSY') ? 503 : 400), {error:safeCode(error),executionAuthorized:false});
      else res.destroy();
    } finally {if (counted) active--;}
  });
  server.maxConnections = 24; server.maxRequestsPerSocket = 100;
  server.on('clientError', (error, socket) => {
    // An unused preconnection has sent no HTTP request. Do not leave an
    // unsolicited error response for a browser's later request to consume.
    if (error.code === 'ERR_HTTP_REQUEST_TIMEOUT' && socket.bytesRead === 0) {socket.destroy(); return;}
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  });
  await new Promise((resolve_, reject) => {server.once('error', reject);server.listen(port, host, resolve_);});
  expectedHost = `${host}:${server.address().port}`; origin = `http://${expectedHost}`;
  if(circuitOptions) {
    try {
      const transport = circuitOptions.transport ?? new CircuitTransport({ledgerPath:circuitOptions.ledgerPath});
      const service = createCircuitService({redirectUri:origin+'/circuit/linked',transport,
        sourceSha:circuitOptions.sourceSha??null,provenance:circuitOptions.provenance??'LIVE_PROVIDER_OBSERVATION',
        sessionAlive:id=>(sessions.get(id)?.expiresAt??0)>Date.now()});
      circuitRoutes = createCircuitRoutes({service});
    } catch(error) {await new Promise(resolve_=>server.close(resolve_));throw error;}
  }
  return {server, url:origin, accessCode, async close() {
    if (closed) return; closed = true; sessions.clear();
    try {await circuitRoutes?.close();} finally {await new Promise(resolve_ => {server.close(resolve_);server.closeAllConnections();});await app.close?.();}
  }};
}
