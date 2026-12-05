import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {CapitalStore,initializeCapitalStore} from '../src/capital-store.ts';
import {config} from './helpers/capital-fixture.mjs';
const run=promisify(execFile),root=resolve(import.meta.dirname,'..');
test('operator CLI reads real store, exports history and replays without revealing credentials or granting authority',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'aftercheck-capital-cli-'));
  try{
    const initialized=await initializeCapitalStore(join(directory,'private-store'),config,[{actorId:'operator',role:'OPERATOR'}]);
    await mkdir(join(directory,'private-credentials'),{mode:0o700});
    await writeFile(join(directory,'private-credentials/operator.json'),JSON.stringify(initialized.credentials[0]),{mode:0o600});
    const cli=async(...args)=>run(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types',join(root,'bin/capital.mjs'),...args],{cwd:root});
    const view=JSON.parse((await cli('view','--directory',directory)).stdout);
    assert.equal(view.capacity,null);assert.equal(view.snapshot,null);assert.equal(view.executionAuthorized,false);
    assert(view.attention.some(a=>a.code==='SNAPSHOT_UNAVAILABLE'));assert(!JSON.stringify(view).includes(initialized.credentials[0].token));
    const events=JSON.parse((await cli('events','--directory',directory)).stdout);assert.deepEqual(events.events,[]);
    const path=join(directory,'history.json'),exported=JSON.parse((await cli('export','--directory',directory,'--out',path)).stdout);
    assert.equal(exported.sourceRevision,'UNRECORDED');assert.equal(exported.currentCapacityEstablished,false);
    assert(!(await readFile(path,'utf8')).includes(initialized.credentials[0].token));
    await assert.rejects(cli('export','--directory',directory,'--out',path));
    const replay=await run(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--permission','--allow-fs-read='+root,
      '--allow-fs-read='+path,join(root,'scripts/capital-replay.mjs'),path],{cwd:root});
    assert.equal(JSON.parse(replay.stdout).status,'REPRODUCED');
    const store=new CapitalStore(join(directory,'private-store'));
    try {assert.equal(store.read(initialized.credentials[0].token).revision,0);assert.equal(store.events(initialized.credentials[0].token).length,0);}finally{store.close();}
    await assert.rejects(cli('events','--directory',directory,'--after','1e3'));
  }finally{await rm(directory,{recursive:true,force:true});}
});
