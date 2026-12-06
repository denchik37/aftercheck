import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {boundProcess} from '../scripts/open-agents/process-boundary.mjs';

test('OA-18 qualification lifecycle remains bounded after leader exit with descendant-held pipes',
  {skip:process.platform!=='linux',timeout:15000},async()=>{
    const temp=await mkdtemp(join(tmpdir(),'aftercheck-qualification-pipes-'));
    try {
      for(const detached of [false,true]){
        const pidFile=join(temp,detached?'escaped.pid':'same-group.pid');
        const descendant='process.on("SIGTERM",()=>{});setTimeout(()=>{},5000);';
        const script=`const {spawn}=require('node:child_process');const {writeFileSync}=require('node:fs');
const child=spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:['ignore','inherit','inherit'],detached:${detached}});
writeFileSync(${JSON.stringify(pidFile)},String(child.pid));process.stderr.write('SECRET_PIPE_SENTINEL');process.exit(0);`;
        const child=spawn(process.execPath,['-e',script],{detached:true,shell:false,env:{},stdio:['pipe','pipe','pipe']});
        const started=performance.now();
        const boundary=boundProcess(child,{timeout:500,timeoutCode:'TEST_PROCESS_TIMEOUT',startCode:'TEST_PROCESS_START'});
        child.stdout.resume();child.stderr.resume();child.stdin.end();
        try {
          const result=await boundary.completion;
          assert.equal(result.failure,'TEST_PROCESS_TIMEOUT');
          assert.equal(result.code,0,'fixture leader must have exited before the retained pipes close');
          assert(performance.now()-started<2000,'qualification must not wait for inherited descriptors forever');
          const pid=Number(await readFile(pidFile,'utf8'));
          assert(Number.isSafeInteger(pid)&&pid>0,'fixture must start a real descendant');
          assert(!JSON.stringify(result).includes('SECRET'));
        } finally {
          await boundary.stop('TEST_FIXTURE_CLEANUP');
          try {const pid=Number(await readFile(pidFile,'utf8'));if(Number.isSafeInteger(pid)&&pid>0)process.kill(pid,'SIGKILL');}
          catch(error){if(!['ENOENT','ESRCH'].includes(error.code))throw error;}
        }
      }
    }finally{await rm(temp,{recursive:true,force:true});}
  });
