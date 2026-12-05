/** Required CI qualification against an actual pinned PostgreSQL container, including verified TLS. */
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout} from 'node:timers/promises';

// Official library/postgres manifest, observed 2026-12-05 from the Docker Hub tag API.
const image='postgres:17.12@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9';
const directory=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'aftercheck-postgres-tls-'));
const name='aftercheck-circuit-postgres-'+randomUUID();
const fixturePassword='controlled-ci-postgres-only-never-provider';
let created=false;
const capture=(command,args,timeout=30000)=>execFileSync(command,args,{encoding:'utf8',timeout,stdio:['ignore','pipe','pipe']}).trim();
try{
  chmodSync(directory,0o700);
  execFileSync('docker',['pull',image],{stdio:'inherit',timeout:180000});
  capture('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',join(directory,'server.key'),
    '-out',join(directory,'server.crt'),'-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1']);
  chmodSync(join(directory,'server.key'),0o600);
  // The key stays outside uploaded artifacts. Only this disposable container
  // reads its read-only mount; the database receives a private owned copy.
  created=true;
  capture('docker',['run','--detach','--rm','--name',name,'--publish','127.0.0.1::5432',
    '--env','POSTGRES_USER=aftercheck_test','--env','POSTGRES_DB=postgres','--env','POSTGRES_PASSWORD='+fixturePassword,
    '--mount',`type=bind,source=${directory},target=/aftercheck-tls,readonly`,
    '--entrypoint','bash',image,'-euc',
    'cp /aftercheck-tls/server.key /tmp/circuit-server.key; cp /aftercheck-tls/server.crt /tmp/circuit-server.crt; '+
    'chown postgres:postgres /tmp/circuit-server.key /tmp/circuit-server.crt; chmod 600 /tmp/circuit-server.key; '+
    'exec /usr/local/bin/docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/circuit-server.crt -c ssl_key_file=/tmp/circuit-server.key']);
  const deadline=Date.now()+60000;let ready=false;
  while(Date.now()<deadline){
    const probe=spawnSync('docker',['exec',name,'pg_isready','--host','127.0.0.1','--username','aftercheck_test','--dbname','postgres'],{timeout:3000,stdio:'ignore'});
    if(probe.status===0){ready=true;break;}await setTimeout(250);
  }
  if(!ready)throw new Error('CIRCUIT_POSTGRES_FIXTURE_NOT_READY');
  const portResult=capture('docker',['port',name,'5432/tcp']);
  if(!/^127\.0\.0\.1:[0-9]{1,5}$/.test(portResult))throw new Error('CIRCUIT_POSTGRES_FIXTURE_BIND');
  const version=capture('docker',['exec',name,'psql','--username','aftercheck_test','--dbname','postgres','-Atqc','SHOW server_version_num']);
  if(version!=='170012')throw new Error('CIRCUIT_POSTGRES_FIXTURE_VERSION');
  process.stdout.write(JSON.stringify({type:'CIRCUIT_POSTGRES_FIXTURE',image,serverVersionNumber:version,listener:'LOOPBACK_ONLY',tls:'REQUIRED_WITH_TEST_CA',providerRequests:0})+'\n');
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--test','--test-concurrency=1',
    resolve('scripts/circuit/postgres.test.mjs')],{timeout:120000,stdio:'inherit',env:{...process.env,
      CIRCUIT_TEST_DATABASE_URL:`postgresql://aftercheck_test:${fixturePassword}@${portResult}/postgres`,
      CIRCUIT_TEST_DATABASE_CA_FILE:join(directory,'server.crt')}});
  if(result.status!==0)throw new Error('CIRCUIT_POSTGRES_QUALIFICATION_FAILED');
}catch(error){
  // Never emit a child-process environment, connection string, key or raw driver error.
  process.stderr.write((/^CIRCUIT_[A-Z0-9_]+$/.test(error?.message)?error.message:'CIRCUIT_POSTGRES_FIXTURE_FAILED')+'\n');
  process.exitCode=1;
}finally{
  if(created)spawnSync('docker',['rm','--force',name],{timeout:10000,stdio:'ignore'});
  rmSync(directory,{recursive:true,force:true});
}
