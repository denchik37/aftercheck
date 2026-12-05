// Keep the provider UI separate from the pure, capability-free replay graph.
import {readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';
const root=new URL('../',import.meta.url);
const files=['web/circuit-panel.js','web/circuit-panel.css','web/circuit-replay-worker.js','web/circuit.html'];
const assets=files.map(path=>{
  const file=new URL(path,root),info=lstatSync(file);
  if(!info.isFile()||info.isSymbolicLink())throw new Error('CIRCUIT_UI_ASSET_TYPE');
  const bytes=readFileSync(file);
  if(/sourceMappingURL|@import\b/.test(bytes.toString('utf8')))throw new Error('CIRCUIT_UI_EXTERNAL_ASSET');
  return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
});
const totalBytes=assets.reduce((n,a)=>n+a.bytes,0);
if(totalBytes>70_000)throw new Error('CIRCUIT_UI_BUDGET');
const forbidden=new Set(['eval','Function','require','process','Buffer','WebSocket','EventSource','XMLHttpRequest','localStorage','sessionStorage','indexedDB','ethereum']);
for(const path of files.filter(p=>p.endsWith('.js'))){
  const source=readFileSync(new URL(path,root),'utf8'),tree=ts.createSourceFile(path,source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  function inspect(node){
    if(ts.isIdentifier(node)&&forbidden.has(node.text))throw new Error('CIRCUIT_UI_CAPABILITY');
    if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)throw new Error('CIRCUIT_UI_DYNAMIC_IMPORT');
    if(ts.isImportDeclaration(node)&&!(path.endsWith('circuit-replay-worker.js')&&node.moduleSpecifier.text==='./circuit-assets/circuit-package.js'))throw new Error('CIRCUIT_UI_UNREVIEWED_IMPORT');
    ts.forEachChild(node,inspect);
  }
  inspect(tree);
}
console.log(JSON.stringify({schemaVersion:'aftercheck.circuit-ui-build.v1',totalBytes,maximumBytes:70_000,assets}));
