import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, rm, lstat, symlink, chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve, join, relative, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {privateDirectory} from '../scripts/control-tower/paths.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');

test('operator service, runtime, reference client and replay import graphs contain no provisioning or signing path',async()=>{
  const graph=new Map();
  async function visit(path){
    if(graph.has(path))return;
    const text=await readFile(path,'utf8'),tree=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,
      path.endsWith('.ts')?ts.ScriptKind.TS:ts.ScriptKind.JS),dependencies=[];
    graph.set(path,tree);
    function inspect(node){
      let specifier;
      if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))specifier=node.moduleSpecifier;
      if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword){
        assert.equal(node.arguments.length,1,'Dynamic import must have one fixed local source');specifier=node.arguments[0];
      }
      if(specifier){
        assert(ts.isStringLiteral(specifier),'Runtime imports cannot depend on user input');
        if(specifier.text.startsWith('.'))dependencies.push(resolve(dirname(path),specifier.text));
        else assert(specifier.text.startsWith('node:')||specifier.text==='ethers','Unreviewed runtime import: '+specifier.text);
        if(specifier.text==='ethers'){
          assert(ts.isImportDeclaration(node)&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings));
          for(const imported of node.importClause.namedBindings.elements)assert(['AbiCoder','FetchRequest','Interface','JsonRpcProvider'].includes((imported.propertyName??imported.name).text),'Signing-capable ethers import');
        }
      }
      if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression))
        assert(!['getSigner','sendTransaction','sendUncheckedTransaction','broadcastTransaction','signTransaction','signMessage','signTypedData','deploy'].includes(node.expression.name.text),
          'Signing or provisioning call in '+relative(root,path));
      if(ts.isStringLiteral(node))assert(!/^(?:eth_send(?:Raw)?Transaction|eth_sign(?:Transaction|TypedData)?|personal_sign|anvil_|evm_)/.test(node.text),
        'Write RPC capability in '+relative(root,path));
      ts.forEachChild(node,inspect);
    }
    inspect(tree);
    for(const dependency of dependencies){assert(!relative(root,dependency).startsWith('..'),'Dependency escapes repository');await visit(dependency);}
  }
  for(const entry of ['bin/control-tower.mjs','scripts/capital-agent.mjs','scripts/control-tower/replay.mjs'])await visit(join(root,entry));
  const names=[...graph.keys()].map(path=>relative(root,path));
  assert(names.includes('scripts/outcome-local-evm/capital-read.mjs'),'Reference clients must use the reviewed read-only preparation adapter');
  for(const forbidden of ['scripts/outcome-local-evm/run-capital.mjs','scripts/outcome-local-evm/tower-executor.mjs',
    'scripts/outcome-local-evm/local-clock.mjs','scripts/control-tower/setup.mjs','scripts/control-tower/executor.mjs'])assert(!names.includes(forbidden),forbidden);
});

test('private session directories reject public web assets and aliases before any secret file is created',async t=>{
  const privateRoot=await mkdtemp(join(tmpdir(),'tower-path-boundary-'));
  t.after(()=>rm(privateRoot,{recursive:true,force:true}));
  const publicRoot=join(root,'web'),publicCandidate=join(publicRoot,'tower-private-probe-'+privateRoot.split('/').at(-1));
  await assert.rejects(privateDirectory(publicRoot),/TOWER_SESSION_PUBLIC_PATH/);
  await assert.rejects(privateDirectory(publicCandidate,{create:true}),/TOWER_SESSION_PUBLIC_PATH/);
  await assert.rejects(lstat(publicCandidate),error=>error.code==='ENOENT');
  const alias=join(privateRoot,'public-alias');await symlink(publicRoot,alias,'dir');
  await assert.rejects(privateDirectory(alias),/TOWER_SESSION_PUBLIC_PATH/);
  await assert.rejects(privateDirectory(join(alias,'tower-private-probe-'+privateRoot.split('/').at(-1)),{create:true}),/TOWER_SESSION_PUBLIC_PATH/);
  await assert.rejects(lstat(publicCandidate),error=>error.code==='ENOENT');
  const allowed=join(privateRoot,'private-session');assert.equal(await privateDirectory(allowed,{create:true}),allowed);
  assert.equal(await privateDirectory(allowed),allowed);
  const privateAlias=join(privateRoot,'private-alias');await symlink(allowed,privateAlias,'dir');
  await assert.rejects(privateDirectory(privateAlias),/TOWER_PRIVATE_DIRECTORY_UNSAFE/);
  if(process.platform!=='win32'){
    await chmod(allowed,0o755);await assert.rejects(privateDirectory(allowed),/TOWER_PRIVATE_DIRECTORY_UNSAFE/);
  }
});
