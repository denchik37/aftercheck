// Separate UI publication budgets; the shared browser core is checked by build-browser.mjs.
import {readFileSync, lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const names = ['web/control-tower.html', 'web/control-tower.css', 'web/control-tower.js'];
const assets = names.map(path => {
  const file = new URL(path, root), info = lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unreviewed Control Tower asset type');
  const bytes = readFileSync(file);
  if (/https?:\/\/|sourceMappingURL|@import\b/.test(bytes.toString('utf8'))) throw new Error('Unexpected external or mapped Control Tower asset');
  return {path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')};
});
const totalBytes = assets.reduce((total, asset) => total + asset.bytes, 0);
if (totalBytes > 120_000) throw new Error('Control Tower assets exceed the separate 120,000-byte budget');
const sharedNames=['web/treasury-workspace.js','web/treasury-workspace.css'];
const sharedAssets=sharedNames.map(path=>{const file=new URL(path,root),info=lstatSync(file),bytes=readFileSync(file);
  if(!info.isFile()||info.isSymbolicLink()||/https?:\/\/|sourceMappingURL|@import\b/.test(bytes.toString('utf8')))throw new Error('Unexpected shared workspace asset');
  return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};});
if(sharedAssets.reduce((n,a)=>n+a.bytes,0)>60_000)throw new Error('Shared workspace assets exceed the reviewed 60,000-byte additive presentation budget');
const js = readFileSync(new URL(names[2], root), 'utf8');
const tree = ts.createSourceFile(fileURLToPath(new URL(names[2], root)), js, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
const forbidden = new Set(['eval', 'Function', 'require', 'process', 'Buffer', 'WebSocket', 'EventSource',
  'XMLHttpRequest', 'localStorage', 'sessionStorage', 'indexedDB', 'ethereum']);
function inspect(node) {
  if (ts.isImportDeclaration(node) && !(ts.isStringLiteral(node.moduleSpecifier)&&node.moduleSpecifier.text==='./treasury-workspace.js'))throw new Error('Control Tower import is outside the reviewed shared presentation module');
  if (ts.isExportDeclaration(node) ||
      (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)) throw new Error('Control Tower browser must stay dependency-free');
  if (ts.isIdentifier(node) && forbidden.has(node.text)) throw new Error('Unexpected browser capability: ' + node.text);
  ts.forEachChild(node, inspect);
}
inspect(tree);
inspect(ts.createSourceFile('treasury-workspace.js',readFileSync(new URL(sharedNames[0],root),'utf8'),ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS));
const developerNames=['web/developers.html','web/developers.css','web/developers.js'];
const developerAssets=developerNames.map(path=>{
  const file=new URL(path,root),info=lstatSync(file),bytes=readFileSync(file);
  if(!info.isFile()||info.isSymbolicLink()||/https?:\/\/|sourceMappingURL|@import\b/.test(bytes.toString('utf8')))throw new Error('Unexpected developer reference asset');
  return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
});
const developerTotal=developerAssets.reduce((sum,asset)=>sum+asset.bytes,0);
if(developerTotal>70_000)throw new Error('Developer reference code exceeds 70,000-byte budget');
inspect(ts.createSourceFile(fileURLToPath(new URL(developerNames[2],root)),readFileSync(new URL(developerNames[2],root),'utf8'),ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS));
execFileSync(process.execPath,[fileURLToPath(new URL('scripts/build-developer-reference.mjs',root)),'--check'],{cwd:fileURLToPath(root),stdio:'pipe'});
console.log(JSON.stringify({schemaVersion: 'aftercheck.control-tower-assets.v1', totalBytes, maximumBytes: 120_000,
  browserCoreBudget: 330_000, assets,sharedAssets,sharedMaximumBytes:60_000,
  developerReference:{totalBytes:developerTotal,maximumBytes:70_000,assets:developerAssets}}, null, 2));
