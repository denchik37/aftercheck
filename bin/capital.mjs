#!/usr/bin/env node
/** Local operator reads/export. Mutations use the authenticated SDK/reference
 * clients. Historical replay runs in its separate network-guarded process. */
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parseJson} from '../src/json-codec.ts';
import {CapitalStore} from '../src/capital-store.ts';
import {getCapitalView} from '../src/capital-engine.ts';

const usage='Usage: node bin/capital.mjs <view|events|export> --directory <demo scenario directory> [--after <sequence>] [--out <new package.json>]';
try{
  const [kind,...args]=process.argv.slice(2);
  if(!['view','events','export'].includes(kind))throw new Error('CAPITAL_CLI_USAGE');
  const options={};
  for(let i=0;i<args.length;i+=2){
    if(!['--directory','--after','--out'].includes(args[i])||args[i+1]===undefined||Object.hasOwn(options,args[i]))throw new Error('CAPITAL_CLI_USAGE');
    options[args[i]]=args[i+1];
  }
  if(!options['--directory']||(kind==='export')!==!!options['--out']||(kind!=='events'&&options['--after']))throw new Error('CAPITAL_CLI_USAGE');
  const directory=resolve(options['--directory']);
  const credential=parseJson(await readFile(resolve(directory,'private-credentials/operator.json'),'utf8'));
  if(credential.role!=='OPERATOR')throw new Error('CAPITAL_OPERATOR_REQUIRED');
  const store=new CapitalStore(resolve(directory,'private-store'));
  try{
    let output;
    if(kind==='view')output=await getCapitalView(store.read(credential.token),Math.floor(Date.now()/1000));
    else if(kind==='events'){
      const afterText=options['--after']??'0';
      if(!/^(0|[1-9][0-9]*)$/.test(afterText))throw new Error('CAPITAL_EVENT_PAGINATION');
      const events=store.events(credential.token,{afterSequence:Number(afterText),limit:50});
      output={schemaVersion:'aftercheck.capital-activity.v1',historical:true,executionAuthorized:false,
        events:events.map(e=>({sequence:e.sequence,digest:e.digest,kind:e.command.kind,actorId:e.context.actorId,evaluatedAt:e.context.now,
          commitObservedAt:e.commitObservedAt,decision:e.result.decision,reasonCode:e.result.reasonCode,
          operationId:e.result.operationId,reservationId:e.result.reservationId,reservationState:e.result.reservationState,
          capacity:e.result.capacityAfter,references:e.result.references})),nextAfterSequence:events.at(-1)?.sequence??Number(afterText)};
    }else{
      const package_=await store.exportEvidence(credential.token);
      await writeFile(resolve(options['--out']),JSON.stringify(package_,null,2)+'\n',{flag:'wx',mode:0o600});
      output={schemaVersion:'aftercheck.capital-export-result.v1',packageDigest:package_.digest,eventCount:package_.events.length,
        sourceRevision:package_.sourceRevision,currentCapacityEstablished:false,executionAuthorized:false};
    }
    process.stdout.write(JSON.stringify(output,null,2)+'\n');
  }finally{store.close();}
}catch(error){
  const code=/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'CAPITAL_CLI_FAILED';
  process.stderr.write(code+'\n'+(code==='CAPITAL_CLI_USAGE'?usage+'\n':''));process.exitCode=1;
}
