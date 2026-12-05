import json, threading, functools, time, hashlib, subprocess
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root/'build/public')))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
result={'sourceSha':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
        'environment':'CONTROLLED_LOCAL_PUBLIC_ARTIFACT','sourceModified':False,'errors':[], 'resources':[]}
probe="""(() => {
  const NativeWorker=globalThis.Worker;
  globalThis.__startupDiagnostics=[];
  globalThis.Worker=class extends NativeWorker {
    constructor(url,options){
      super(url,options);
      this.diagnostic={path:String(url),createdAt:performance.now(),posts:[],messages:[]};
      globalThis.__startupDiagnostics.push(this.diagnostic);
      this.addEventListener('message',event=>this.diagnostic.messages.push({at:performance.now(),id:event.data?.id,
        ok:event.data?.ok,error:event.data?.error}));
      this.addEventListener('error',()=>{this.diagnostic.errorAt=performance.now();});
    }
    postMessage(value,...rest){this.diagnostic.posts.push({at:performance.now(),id:value?.id,task:value?.task,
      inputBytes:typeof value?.input==='string'?new TextEncoder().encode(value.input).byteLength:null});
      return super.postMessage(value,...rest);
    }
  };
})();"""
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path='/tmp/chromium')
        context=browser.new_context()
        context.add_init_script(probe)
        page=context.new_page()
        page.on('pageerror',lambda e:result['errors'].append(type(e).__name__))
        page.on('requestfinished',lambda r:result['resources'].append({'path':urlsplit(r.url).path,'timing':r.timing}))
        context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
        start=time.monotonic()
        page.goto(origin+'/',wait_until='domcontentloaded')
        page.wait_for_function("() => ['Recomputed in this browser','Verification unavailable'].includes(document.getElementById('verification-label')?.textContent)",timeout=50000)
        result['wallSeconds']=time.monotonic()-start
        result['state']=page.locator('#verification-label').inner_text()
        result['message']=page.locator('#global-message').inner_text()
        result['workers']=page.evaluate('() => globalThis.__startupDiagnostics')
        result['visibility']=page.evaluate('() => ({hidden:document.hidden,state:document.visibilityState})')
        result['browserVersion']=browser.version
        browser.close()
finally:
    server.shutdown();server.server_close()
    path=root/'output/public-startup-diagnostic.json'
    path.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='resources'},indent=2))
    print('sha256',hashlib.sha256(path.read_bytes()).hexdigest())
