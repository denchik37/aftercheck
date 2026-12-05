import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
/** Fixed pure-source closure; never copy the repository or a credential-bearing
 * runtime into a provider upload. A typecheck detects unresolved new imports. */
export const advisorySources=Object.freeze([
  'src/json-codec.ts','src/values.ts','src/outcome-router.ts','src/outcome-contracts.ts','src/circuit-contracts.ts','src/circuit-package.ts','src/circuit-advisory-contracts.ts',
  'integrations/circuit-advisory-agent/client.ts','integrations/circuit-advisory-agent/index.ts',
]);
export async function loadAdvisorySources(root){
  const writes=[];
  for(const source of advisorySources){
    const content=await readFile(join(root,source),'utf8');
    const target=source.startsWith('src/')?'shared/'+source.slice(4):source.split('/').at(-1);
    const prepared=source.endsWith('/client.ts')?content.replaceAll("'../../src/","'./shared/"):content;
    writes.push({source,target,content:prepared,sourceSha256:createHash('sha256').update(content).digest('hex'),sha256:createHash('sha256').update(prepared).digest('hex')});
  }
  return writes;
}
