#!/usr/bin/env node
/** Overlay a fresh Circuit scaffold with an independently authored no-money
 * experiment. No installation, account access, upload or session start occurs. */
import {readFile,mkdir,writeFile,lstat,readdir} from 'node:fs/promises';
import {resolve,relative,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadAdvisorySources} from './circuit-advisory-sources.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--directory')throw new Error('Use --directory output/<fresh-circuit-scaffold>');
const directory=resolve(root,args[1]),rel=relative(root,directory);
if(!/^output\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(rel.split('\\').join('/')))throw new Error('Use a dedicated scaffold directly inside ignored output/');
for(const p of [join(root,'output'),directory])if((await lstat(p)).isSymbolicLink())throw new Error('Symlink destination refused');
const entries=await readdir(directory);
if(entries.some(n=>n==='.env'||n.startsWith('.env.')||n==='.circuit'||n==='shared'||n==='client.ts'||n==='aftercheck-source-manifest.json'))
  throw new Error('Use a fresh scaffold with no secrets, runtime state or earlier preparation');
const config=await readFile(join(directory,'circuit.toml'),'utf8');
const ids=[...config.matchAll(/^agentId\s*=\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"\s*$/gm)];
if(ids.length!==1)throw new Error('Circuit scaffold must provide exactly one permanent agentId');
const writes=await loadAdvisorySources(root);
const description=await readFile(join(root,'integrations/circuit-advisory-agent/DESCRIPTION.md'),'utf8');
const metadata=`agentId = "${ids[0][1]}"\nname = "Control Tower Evidence"\ntagline = "Waits for complete evidence"\ncategory = "experimental"\nwalletVmFamily = "evm"\nactions = []\n`;
// Every destination is either a fresh file or an inspected regular scaffold
// file. Never follow a pre-existing generated or metadata symlink.
for(const name of ['index.ts','circuit.toml','DESCRIPTION.md','tsconfig.json','package.json','bun.lock']){
  const stat=await lstat(join(directory,name));if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Fresh regular scaffold files are required');
}
await mkdir(join(directory,'shared'));
for(const item of writes)await writeFile(join(directory,item.target),item.content,{flag:item.target==='index.ts'?'w':'wx'});
await writeFile(join(directory,'circuit.toml'),metadata);
await writeFile(join(directory,'DESCRIPTION.md'),description);
const manifest={schemaVersion:'aftercheck.circuit-agent-preparation.v1',agentId:ids[0][1],
  sdkCheckExecuted:false,uploaded:false,providerActivityObserved:false,
  files:writes.map(({source,target,sourceSha256,sha256})=>({source,target,sourceSha256,sha256})),
  metadataSha256:createHash('sha256').update(metadata).digest('hex'),descriptionSha256:createHash('sha256').update(description).digest('hex')};
await writeFile(join(directory,'aftercheck-source-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({prepared:true,directory:rel,agentId:ids[0][1],sdkCheckExecuted:false,uploaded:false})+'\n');
