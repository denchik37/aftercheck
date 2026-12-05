/** Deterministic hosted presentation derived from the unchanged public release.
 * No provider access, credentials, treasury mutations or execution capabilities. */
import {createHash} from 'node:crypto';
import {parseJson,canonicalJson} from '../json-codec.ts';

const schema='aftercheck.circuit-hosted-shell.v1';
const marker='<div data-circuit-panel data-circuit-mode="replay"></div>';
const replacement='<div data-circuit-panel data-circuit-mode="service"></div>';
const digest=value=>createHash('sha256').update(value).digest('hex');
const fail=()=>{throw new Error('CIRCUIT_HOSTED_SHELL_REJECTED');};

export function createCircuitHostedShell({indexBytes,releaseBytes}){
  if(!(indexBytes instanceof Uint8Array)||!(releaseBytes instanceof Uint8Array)||
    indexBytes.byteLength<1||indexBytes.byteLength>256_000||releaseBytes.byteLength>100_000)fail();
  let release,source;
  try{
    release=parseJson(new TextDecoder('utf-8',{fatal:true}).decode(releaseBytes),100_000);
    source=new TextDecoder('utf-8',{fatal:true}).decode(indexBytes);
  }catch{fail();}
  if(release.schemaVersion!=='aftercheck.public-release.v1'||!/^[a-f0-9]{40}$/.test(release.sourceSha??'')||
    release.uncommittedCandidate!==false||release.financialAuthority!=='NONE'||release.liveCoordination!==false||
    release.publicFinancialAcquisition!==false||!Array.isArray(release.files)||release.files.length>250)fail();
  const entries=release.files.filter(entry=>entry.path==='index.html');
  if(entries.length!==1||entries[0].bytes!==indexBytes.byteLength||entries[0].sha256!==digest(indexBytes)||
    source.split(marker).length!==2||source.includes('data-circuit-mode="service"')||
    !['data-circuit-agents','data-circuit-operations','data-circuit-activity'].every(value=>source.includes(value)))fail();
  const bytes=Buffer.from(source.replace(marker,replacement),'utf8');
  const definition={schemaVersion:schema,sourceSha:release.sourceSha,sourceReleaseSha256:digest(releaseBytes),
    sourceIndex:{path:'index.html',bytes:indexBytes.byteLength,sha256:digest(indexBytes)},
    route:'/circuit/',callbackReturnPath:'/circuit/#integrations',
    mode:'AUTHENTICATED_CIRCUIT_WITH_RETAINED_TREASURY',financialAuthority:'NONE',
    bytes:bytes.byteLength,sha256:digest(bytes)};
  const manifest=Object.freeze({...definition,artifactDigest:digest(schema+'\n'+canonicalJson(definition))});
  return {bytes,manifest};
}
