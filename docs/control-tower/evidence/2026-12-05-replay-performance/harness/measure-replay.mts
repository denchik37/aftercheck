import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {deriveDisplay,replayPublicPackage} from '../src/public-demo.ts';
import {canonicalJson} from '../src/json-codec.ts';
const label=process.argv[2];if(!['baseline','candidate'].includes(label))throw new Error('LABEL');
const input=await readFile(new URL('../web/demo-evidence/evidence/current-capital-package.json',import.meta.url),'utf8');
const directory=new URL('./'+label+'/',import.meta.url);await mkdir(directory,{recursive:true});
const measurements:Record<string,unknown>[]=[];
for(const [name,run] of [['initial-checkpoint-5',()=>deriveDisplay(input,5)],['full-capital-replay',()=>replayPublicPackage(input)],['final-checkpoint-16',()=>deriveDisplay(input,16)]] as const){
  const started=performance.now(),result=await run(),elapsedMs=performance.now()-started;
  const bytes=canonicalJson(result)+'\n';await writeFile(new URL(name+'.json',directory),bytes);
  const item={name,elapsedMs,bytes:Buffer.byteLength(bytes),sha256:createHash('sha256').update(bytes).digest('hex')};measurements.push(item);process.stdout.write(JSON.stringify(item)+'\n');
}
const summary={sourceSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),workingTreeDirty:Boolean(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim()),inputSha256:createHash('sha256').update(input).digest('hex'),environment:'CONTROLLED_NODE_PURE_REPLAY',label,measurements};
await writeFile(new URL('measurements.json',directory),JSON.stringify(summary,null,2)+'\n');
