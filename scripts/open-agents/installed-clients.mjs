// Qualification of installed SDK packages against one disposable local lane.
// The existing setup owns local deployment/funding/approvals. This smoke never
// hands off or executes a swap, and exports no binding, credential or local path.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalJson} from '../../src/json-codec.ts';
import {root, newScenario, processRun, sha256} from './harness.mjs';

const nodeArgs = ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'];
const tsFiles = ['LICENSE', 'README.md', 'index.d.mts', 'index.mjs', 'package.json'];
const sourceFiles = [
  'scripts/open-agents/installed-clients.mjs', 'scripts/open-agents/harness.mjs',
  'scripts/open-agents/process-boundary.mjs',
  ...tsFiles.map(name => 'sdks/typescript/' + name),
  'sdks/python/pyproject.toml', 'sdks/python/LICENSE',
  'sdks/python/src/aftercheck_client/__init__.py',
  'sdks/python/src/aftercheck_client/client.py',
  'sdks/python/src/aftercheck_client/py.typed',
  'src/agent-tools/contract.mjs', 'src/agent-tools/response.mjs',
  'src/agent-tools/schemas.json', 'src/json-codec.ts',
];
const nativeSourceFiles = ['src/agent-tools/runtime.mjs','src/gateway-preparation.ts',
  'scripts/outcome-local-evm/gateway-import.mjs','integrations/gateway/capture.mjs',
  'integrations/gateway/runtime.mjs','integrations/gateway/source.json',
  'integrations/gateway/package.json','integrations/gateway/package-lock.json',
  'integrations/gateway/upstream/universal-router.ts','integrations/gateway/upstream/quote-cache.ts',
  'integrations/gateway/upstream/uniswap.contracts.ts'];

// This file is written into the external temporary project. Its bare package
// import must resolve there, and every financial call runs from that directory.
const typescriptRunner = String.raw`
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Client} from '@aftercheck/local-client';
process.chdir(import.meta.dirname);
assert.equal(fileURLToPath(import.meta.resolve('@aftercheck/local-client')),
  join(import.meta.dirname, 'node_modules', '@aftercheck', 'local-client', 'index.mjs'));
const options = JSON.parse(readFileSync(0, 'utf8'));
const client = new Client({aftercheckRoot: options.root, configFile: options.config,
  nodeExecutable: options.node});
let responses, request;
if (options.stage === 'PREPARE') {
  const capabilities = await client.get_capabilities();
  const status = await client.get_operation_status();
  const proposal = await client.propose_swap({idempotencyKey: 'installed-owner-floor',
    expectedLaneRevision: status.laneRevision, expectedJournalHead: status.journalHead,
    preparation: 'OWNER_FLOOR'});
  responses = {capabilities, status, proposal};
} else if (options.stage === 'DUPLICATE') {
  const duplicate = await client.assess_and_reserve(options.request.arguments);
  const capacity = await client.get_capacity();
  responses = {duplicate, capacity};
} else if (options.stage === 'NATIVE_PREPARE') {
  const capabilities = await client.get_capabilities();
  assert.equal(capabilities.status, 'CURRENT');
  assert.equal(capabilities.data.extensions.nativeGatewayPreparation.supported, true);
  assert.equal(capabilities.data.extensions.nativeGatewayPreparation.value, 'NATIVE_GATEWAY_V1');
  assert.equal(capabilities.data.extensions.nativeGatewayPreparation.broadcastProvidedByThisTool, false);
  const status = await client.get_operation_status();
  assert.equal(status.status, 'CURRENT');
  request = {schemaVersion:'aftercheck.agent-tool-request.v1',tool:'propose_swap',arguments:{
    idempotencyKey:options.requestKey,expectedLaneRevision:status.laneRevision,
    expectedJournalHead:status.journalHead,preparation:'NATIVE_GATEWAY_V1',externalPreparation:options.envelope}};
  const proposal = await client.propose_swap(request.arguments);
  responses = {capabilities, status, proposal};
} else if (options.stage === 'NATIVE_DUPLICATE') {
  responses = {duplicate:await client.propose_swap(options.request.arguments)};
} else {
  throw new Error('INSTALLED_CLIENTS_TYPESCRIPT_STAGE');
}
process.stdout.write(JSON.stringify({runtime: {node: process.version,
  barePackageImport: true, externalWorkingDirectory: true}, responses, ...(request ? {request} : {})}) + '\n');
`;

// -I disables environment/current-directory import paths. Metadata and module
// hashes prove that this interpreter uses its installed distribution, not src/.
const pythonRunner = String.raw`
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import sys

os.chdir(Path(__file__).resolve().parent)
import aftercheck_client
from aftercheck_client import Client

assert sys.flags.isolated == 1, 'INSTALLED_CLIENTS_PYTHON_NOT_ISOLATED'
assert sys.prefix != sys.base_prefix, 'INSTALLED_CLIENTS_PYTHON_VENV_REQUIRED'
assert Path(aftercheck_client.__file__).resolve().is_relative_to(Path(sys.prefix).resolve()), 'INSTALLED_CLIENTS_PYTHON_NOT_INSTALLED'
distribution = importlib.metadata.distribution('aftercheck-local-client')
files = []
for entry in distribution.files or []:
    name = str(entry)
    if '__pycache__' in entry.parts:
        continue
    assert not entry.is_absolute() and '..' not in entry.parts, 'INSTALLED_CLIENTS_PYTHON_FILE_PATH'
    content = Path(distribution.locate_file(entry)).read_bytes()
    files.append({'path': name, 'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()})
result = {'runtime': {'python': platform.python_version(), 'implementation': platform.python_implementation(),
                     'isolatedImport': True, 'installedInVirtualEnvironment': True,
                     'externalWorkingDirectory': True},
          'package': {'name': distribution.metadata['Name'], 'version': distribution.version,
                      'files': sorted(files, key=lambda row: row['path'])}}
options = json.load(sys.stdin)
if options['stage'] == 'HOLD':
    client = Client(aftercheck_root=options['root'], config_file=options['config'], node_executable=options['node'])
    capabilities = client.get_capabilities()
    status = client.get_operation_status()
    arguments = {'idempotencyKey': 'installed-cross-hold', 'expectedLaneRevision': status['laneRevision'],
                 'expectedJournalHead': status['journalHead']}
    hold = client.assess_and_reserve(idempotency_key=arguments['idempotencyKey'],
                                    expected_lane_revision=arguments['expectedLaneRevision'],
                                    expected_journal_head=arguments['expectedJournalHead'])
    result['request'] = {'schemaVersion': 'aftercheck.agent-tool-request.v1',
                         'tool': 'assess_and_reserve', 'arguments': arguments}
    result['responses'] = {'capabilities': capabilities, 'status': status, 'hold': hold}
elif options['stage'] == 'NATIVE_PREPARE':
    client = Client(aftercheck_root=options['root'], config_file=options['config'], node_executable=options['node'])
    capabilities = client.get_capabilities()
    assert capabilities['status'] == 'CURRENT'
    assert capabilities['data']['extensions']['nativeGatewayPreparation']['supported'] is True
    assert capabilities['data']['extensions']['nativeGatewayPreparation']['value'] == 'NATIVE_GATEWAY_V1'
    assert capabilities['data']['extensions']['nativeGatewayPreparation']['broadcastProvidedByThisTool'] is False
    status = client.get_operation_status()
    assert status['status'] == 'CURRENT'
    arguments = {'idempotencyKey': options['requestKey'], 'expectedLaneRevision': status['laneRevision'],
                 'expectedJournalHead': status['journalHead'], 'preparation': 'NATIVE_GATEWAY_V1',
                 'externalPreparation': options['envelope']}
    result['request'] = {'schemaVersion': 'aftercheck.agent-tool-request.v1', 'tool': 'propose_swap', 'arguments': arguments}
    result['responses'] = {'capabilities': capabilities, 'status': status, 'proposal': client.call('propose_swap', arguments)}
elif options['stage'] == 'NATIVE_DUPLICATE':
    client = Client(aftercheck_root=options['root'], config_file=options['config'], node_executable=options['node'])
    result['responses'] = {'duplicate': client.call('propose_swap', options['request']['arguments'])}
elif options['stage'] != 'PROBE':
    raise ValueError('INSTALLED_CLIENTS_PYTHON_STAGE')
print(json.dumps(result, separators=(',', ':'), allow_nan=False))
`;

const sourceManifest = async (nativeGateway=false) => Promise.all([...sourceFiles,...(nativeGateway?nativeSourceFiles:[])].map(async path => {
  const content = await readFile(join(root, path));
  return {path, bytes: content.length, sha256: sha256(content)};
}));

function identity(value) {
  return {actorId: value.actorId, operationId: value.operationId,
    laneId: value.laneId, environment: value.environment};
}

function requireCurrent(value, tool) {
  assert.equal(value.tool, tool, 'INSTALLED_CLIENTS_RESPONSE_TOOL');
  assert.equal(value.status, 'CURRENT', 'INSTALLED_CLIENTS_RESPONSE_NOT_CURRENT');
  assert.equal(value.executionAuthorized, false, 'INSTALLED_CLIENTS_EXECUTION_AUTHORITY');
}

function responseDigest(transport, value) {
  return {transport, tool: value.tool, status: value.status,
    canonicalResponseSha256: sha256(canonicalJson(value))};
}

async function verifyPythonSource(value) {
  assert.equal(value.package.name, 'aftercheck-local-client', 'INSTALLED_CLIENTS_PYTHON_PACKAGE');
  assert.equal(value.package.version, '0.1.0', 'INSTALLED_CLIENTS_PYTHON_VERSION');
  for (const name of ['__init__.py', 'client.py', 'py.typed']) {
    const installed = value.package.files.find(row => row.path === 'aftercheck_client/' + name);
    assert(installed, 'INSTALLED_CLIENTS_PYTHON_MISSING_FILE');
    assert.equal(installed.sha256, sha256(await readFile(join(root, 'sdks/python/src/aftercheck_client', name))),
      'INSTALLED_CLIENTS_PYTHON_SOURCE_MISMATCH');
  }
}

export async function qualifyInstalledClients({pythonExecutable, outputFile, nativeGateway=false}) {
  if (!isAbsolute(pythonExecutable) || !isAbsolute(outputFile) ||
      !(await stat(pythonExecutable)).isFile() || typeof nativeGateway!=='boolean') throw new Error('INSTALLED_CLIENTS_USAGE');
  // A fresh report path preserves previous outcomes, including failed attempts.
  try {await stat(outputFile); throw new Error('INSTALLED_CLIENTS_OUTPUT_EXISTS');}
  catch (error) {if (error.code !== 'ENOENT') throw error;}
  const workspace = await mkdtemp(join(tmpdir(), 'aftercheck-installed-private-'));
  const project = join(workspace, 'external-project');
  const packDirectory = join(workspace, 'packed');
  const cache = join(workspace, 'npm-cache');
  const userConfig = join(workspace, 'npm-user-config');
  const globalConfig = join(workspace, 'npm-global-config');
  const report = {schemaVersion: 'aftercheck.installed-clients-qualification.v1',
    evidenceClass: 'DISPOSABLE_LOCAL_EVM', status: 'RUNNING', startedAt: new Date().toISOString(),
    executionAuthorizedByClient: false, swapExecutionPerformed: false,
    publicRpcRequests: 0, publicTradingApiRequests: 0};
  let scenario, failure, phase = 'SOURCE_IDENTITY';
  try {
    report.source = {
      sha: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
      dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
      files: await sourceManifest(nativeGateway),
    };
    report.runners = {typescriptSha256:sha256(typescriptRunner),pythonSha256:sha256(pythonRunner)};
    for (const path of [project, packDirectory, cache]) await mkdir(path, {mode: 0o700});
    await writeFile(userConfig, '', {mode: 0o600});
    await writeFile(globalConfig, '', {mode: 0o600});
    await writeFile(join(project, 'package.json'), JSON.stringify({private: true, type: 'module'}) + '\n', {mode: 0o600});
    const npmEnvironment = {npm_config_cache: cache, npm_config_userconfig: userConfig,
      npm_config_globalconfig: globalConfig, npm_config_offline: 'true', npm_config_update_notifier: 'false'};
    phase = 'PACK_TYPESCRIPT';
    const packed = (await processRun('npm', ['pack', join(root, 'sdks/typescript'), '--offline', '--ignore-scripts',
      '--json', '--pack-destination', packDirectory], {env: npmEnvironment, timeout: 60000})).value;
    assert.equal(packed.length, 1, 'INSTALLED_CLIENTS_PACK_COUNT');
    assert.equal(packed[0].name, '@aftercheck/local-client', 'INSTALLED_CLIENTS_PACKAGE_NAME');
    assert.equal(packed[0].version, '0.1.0', 'INSTALLED_CLIENTS_PACKAGE_VERSION');
    assert.deepEqual(packed[0].files.map(file => file.path).sort(), tsFiles, 'INSTALLED_CLIENTS_PACKAGE_FILE_LIST');
    assert.match(packed[0].filename, /^[a-zA-Z0-9._-]+\.tgz$/, 'INSTALLED_CLIENTS_PACKAGE_FILENAME');
    const tarball = join(packDirectory, packed[0].filename);
    phase = 'INSTALL_TYPESCRIPT';
    await processRun('npm', ['install', '--prefix', project, '--offline', '--ignore-scripts', '--no-audit',
      '--no-fund', '--package-lock=false', '--json', tarball], {env: npmEnvironment, timeout: 60000});
    const installedFiles = [];
    for (const path of tsFiles) {
      const content = await readFile(join(project, 'node_modules/@aftercheck/local-client', path));
      assert.equal(sha256(content), sha256(await readFile(join(root, 'sdks/typescript', path))),
        'INSTALLED_CLIENTS_TYPESCRIPT_SOURCE_MISMATCH');
      installedFiles.push({path, bytes: content.length, sha256: sha256(content)});
    }
    report.packages = {typescript: {name: packed[0].name, version: packed[0].version,
      tarballSha256: sha256(await readFile(tarball)), tarballIntegrity: packed[0].integrity,
      files: installedFiles, offlineInstallation: true, installScriptsDisabled: true,
      installedFilesMatchCheckout: true}};
    const tsRunner = join(project, 'typescript-runner.mjs');
    const pyRunner = join(project, 'python-runner.py');
    await writeFile(tsRunner, typescriptRunner, {mode: 0o600});
    await writeFile(pyRunner, pythonRunner, {mode: 0o600});
    const runTs = options => processRun(process.execPath, [...nodeArgs, tsRunner],
      {input: JSON.stringify(options) + '\n', timeout: 120000});
    const runPy = options => processRun(pythonExecutable, ['-I', pyRunner],
      {input: JSON.stringify(options) + '\n', timeout: 120000});
    phase = 'PROBE_INSTALLED_PYTHON';
    const pythonProbe = (await runPy({stage: 'PROBE'})).value;
    await verifyPythonSource(pythonProbe);
    report.packages.python = {...pythonProbe.package, installedRuntimeMatchesCheckout: true,
      generatedBytecodeExcludedFromFileManifest: true};
    report.runtime = {node: process.version, platform: process.platform, python: pythonProbe.runtime};
    phase = 'DISPOSABLE_LOCAL_SETUP';
    scenario = await newScenario(join(workspace, 'scenario'), 'installed-clients');
    const options = {root, config: scenario.bindings.clock.configFile, node: process.execPath};
    phase = 'INSTALLED_TYPESCRIPT_PREPARATION';
    const typescript = (await runTs({...options, stage: 'PREPARE'})).value;
    for (const [field, tool] of [['capabilities', 'get_capabilities'], ['status', 'get_operation_status'], ['proposal', 'propose_swap']])
      requireCurrent(typescript.responses[field], tool);
    assert.equal(typescript.responses.proposal.data.preparationCommitted, true, 'INSTALLED_CLIENTS_PROPOSAL_NOT_COMMITTED');
    assert.equal(typescript.responses.proposal.data.feedback.assessment.preflight.decision, 'ALLOW_ADVISORY',
      'INSTALLED_CLIENTS_OWNER_FLOOR_NOT_ALLOWED');
    assert.equal((await scenario.runtime.readState()).reservations.length, 0, 'INSTALLED_CLIENTS_PROPOSAL_RESERVED');
    phase = 'INSTALLED_PYTHON_RESERVATION';
    const python = (await runPy({...options, stage: 'HOLD'})).value;
    await verifyPythonSource(python);
    assert.deepEqual(python.package, pythonProbe.package, 'INSTALLED_CLIENTS_PYTHON_PACKAGE_CHANGED');
    for (const [field, tool] of [['capabilities', 'get_capabilities'], ['status', 'get_operation_status'], ['hold', 'assess_and_reserve']])
      requireCurrent(python.responses[field], tool);
    assert.deepEqual(identity(python.responses.capabilities), identity(typescript.responses.capabilities),
      'INSTALLED_CLIENTS_ASSIGNMENT_MISMATCH');
    const hold = python.responses.hold;
    assert.equal(hold.data.result.decision, 'ACCEPTED', 'INSTALLED_CLIENTS_HOLD_NOT_ACCEPTED');
    assert.equal(hold.data.result.requestedDebitRaw, '400000000000000000000000', 'INSTALLED_CLIENTS_DEBIT_MISMATCH');
    const afterHold = await scenario.runtime.readState();
    assert.equal(afterHold.reservations.length, 1, 'INSTALLED_CLIENTS_HOLD_COUNT');
    phase = 'CROSS_TRANSPORT_DUPLICATE';
    const repeated = (await runTs({...options, stage: 'DUPLICATE', request: python.request})).value;
    const duplicate = repeated.responses.duplicate;
    assert.equal(duplicate.status, 'HISTORICAL_ONLY', 'INSTALLED_CLIENTS_DUPLICATE_NOT_HISTORICAL');
    assert.equal(duplicate.executionAuthorized, false, 'INSTALLED_CLIENTS_DUPLICATE_AUTHORITY');
    assert.equal(duplicate.data.automaticRetryAllowed, false, 'INSTALLED_CLIENTS_DUPLICATE_RETRY');
    assert.deepEqual(duplicate.data.historicalResponse, hold, 'INSTALLED_CLIENTS_HISTORICAL_RESPONSE_CHANGED');
    assert.deepEqual(identity(duplicate), identity(hold), 'INSTALLED_CLIENTS_DUPLICATE_ASSIGNMENT');
    const afterDuplicate = await scenario.runtime.readState();
    assert.equal(afterDuplicate.revision, afterHold.revision, 'INSTALLED_CLIENTS_DUPLICATE_REVISION');
    assert.deepEqual(afterDuplicate.reservations, afterHold.reservations, 'INSTALLED_CLIENTS_DUPLICATE_EFFECT');
    const nativeResponses=[];
    if(nativeGateway){
      // Optional genuine producer qualification. The installed clients still
      // contain no Gateway package or evaluator; they forward the exact envelope.
      const {captureGatewayPreparation}=await import('../../integrations/gateway/capture.mjs');
      const {projectOperationJournal}=await import('../../src/outcome-lineage.ts');
      const nativeOptions={root,config:scenario.bindings.echo.configFile,node:process.execPath};
      const captures=[],transcript=[];
      report.nativeGateway={status:'IN_PROGRESS',scope:'INSTALLED_SDK_NATIVE_IMPORT_NO_SWAP_OR_NEW_RESERVATION',
        actorId:'echo',laneId:hold.laneId,captures,transcript};
      for(const [label,invoke,duplicateLabel,invokeDuplicate]of [
        ['INSTALLED_TYPESCRIPT',runTs,'INSTALLED_PYTHON_ISOLATED',runPy],
        ['INSTALLED_PYTHON_ISOLATED',runPy,'INSTALLED_TYPESCRIPT',runTs],
      ]){
        phase='NATIVE_CAPTURE_'+label;
        const before=await scenario.runtime.readState(),operation=before.operations.find(row=>row.actorId==='echo');
        const capture=await captureGatewayPreparation(scenario.runtime.configuration,(await projectOperationJournal(operation.journal)).active.record.operation,{slippageBps:50});
        captures.push(capture);
        phase='NATIVE_FORWARD_'+label;
        const invoked=(await invoke({...nativeOptions,stage:'NATIVE_PREPARE',requestKey:'installed-native-'+captures.length,envelope:capture.envelope})).value;
        if(label==='INSTALLED_PYTHON_ISOLATED')await verifyPythonSource(invoked);
        transcript.push({transport:label,request:invoked.request,response:invoked.responses.proposal});
        for(const [field,tool]of [['capabilities','get_capabilities'],['status','get_operation_status'],['proposal','propose_swap']])requireCurrent(invoked.responses[field],tool);
        const response=invoked.responses.proposal;
        assert.equal(response.actorId,'echo','INSTALLED_CLIENTS_NATIVE_ACTOR');
        assert.equal(response.laneId,hold.laneId,'INSTALLED_CLIENTS_NATIVE_LANE');
        assert.equal(response.data.preparationCommitted,true,'INSTALLED_CLIENTS_NATIVE_NOT_COMMITTED');
        assert.equal(response.data.reservationCreated,false,'INSTALLED_CLIENTS_NATIVE_CREATED_HOLD');
        assert.equal(response.data.feedback.assessment.preflight.decision,'ALLOW_ADVISORY','INSTALLED_CLIENTS_NATIVE_NOT_ALLOWED');
        assert.equal(response.data.externalPreparation.digest,capture.envelope.digest,'INSTALLED_CLIENTS_NATIVE_DIGEST');
        assert.equal(response.data.externalPreparation.broadcastPerformedByImport,false,'INSTALLED_CLIENTS_NATIVE_BROADCAST');
        const after=await scenario.runtime.readState(),stored=after.operations.find(row=>row.actorId==='echo');
        const record=(await projectOperationJournal(stored.journal)).active.record;
        // The strict parser deliberately uses null-prototype objects. Compare
        // complete canonical values across that boundary, including every byte.
        assert.equal(canonicalJson(record.prepared.transaction),canonicalJson(capture.envelope.transaction),'INSTALLED_CLIENTS_NATIVE_BYTES_CHANGED');
        assert.equal(canonicalJson(JSON.parse(record.quote.responseText).externalPreparation),canonicalJson(capture.envelope),'INSTALLED_CLIENTS_NATIVE_ENVELOPE_CHANGED');
        assert.deepEqual(after.reservations,afterHold.reservations,'INSTALLED_CLIENTS_NATIVE_IMPORT_RESERVED');
        nativeResponses.push(...Object.values(invoked.responses).map(value=>responseDigest(label,value)));
        phase='NATIVE_DUPLICATE_'+duplicateLabel;
        const repeatedNative=(await invokeDuplicate({...nativeOptions,stage:'NATIVE_DUPLICATE',request:invoked.request})).value;
        if(duplicateLabel==='INSTALLED_PYTHON_ISOLATED')await verifyPythonSource(repeatedNative);
        const historic=repeatedNative.responses.duplicate;
        transcript.push({transport:duplicateLabel,request:invoked.request,response:historic});
        assert.equal(historic.status,'HISTORICAL_ONLY','INSTALLED_CLIENTS_NATIVE_DUPLICATE_STATUS');
        assert.equal(historic.data.automaticRetryAllowed,false,'INSTALLED_CLIENTS_NATIVE_DUPLICATE_RETRY');
        assert.deepEqual(historic.data.historicalResponse,response,'INSTALLED_CLIENTS_NATIVE_DUPLICATE_RESPONSE');
        const afterNativeDuplicate=await scenario.runtime.readState();
        assert.equal(afterNativeDuplicate.revision,after.revision,'INSTALLED_CLIENTS_NATIVE_DUPLICATE_REVISION');
        assert.deepEqual(afterNativeDuplicate.reservations,afterHold.reservations,'INSTALLED_CLIENTS_NATIVE_DUPLICATE_EFFECT');
        nativeResponses.push(responseDigest(duplicateLabel,historic));
      }
      assert.notEqual(captures[0].envelope.captureId,captures[1].envelope.captureId,'INSTALLED_CLIENTS_NATIVE_CAPTURE_REUSED');
      report.nativeGateway={status:'VERIFIED_CONTROLLED_NATIVE_ARGUMENT_FORWARDING',
        scope:'INSTALLED_SDK_NATIVE_IMPORT_NO_SWAP_OR_NEW_RESERVATION',actorId:'echo',laneId:hold.laneId,
        exactEnvelopesAndTransactionsPreserved:true,newReservationCount:0,swapExecuted:false,
        crossTransportHistoricalDuplicatesPreserved:true,captures,transcript};
    }
    const final = await scenario.runtime.state();
    assert.equal(final.view.capacity.balanceRaw, '1000000000000000000000000', 'INSTALLED_CLIENTS_BALANCE');
    assert.equal(final.view.capacity.reserveFloorRaw, '400000000000000000000000', 'INSTALLED_CLIENTS_OWNER_RESERVE');
    assert.equal(final.view.capacity.outstandingRaw, '400000000000000000000000', 'INSTALLED_CLIENTS_OUTSTANDING');
    assert.equal(final.view.capacity.advisoryAvailableRaw, '200000000000000000000000', 'INSTALLED_CLIENTS_AVAILABLE');
    requireCurrent(repeated.responses.capacity, 'get_capacity');
    assert.deepEqual(identity(repeated.responses.capacity), identity(hold), 'INSTALLED_CLIENTS_CAPACITY_ASSIGNMENT');
    report.runtime.typescript = typescript.runtime;
    report.canonicalResults = {laneId: hold.laneId, environment: hold.environment,
      sameAssignedOperationAndLane: true,
      preparation: {status: typescript.responses.proposal.status, preparation: 'OWNER_FLOOR',
        preparationCommitted: true, preflightDecision: 'ALLOW_ADVISORY'},
      reservationResult: hold.data.result,
      duplicate: {status: duplicate.status, exactHistoricalResponsePreserved: true,
        automaticRetryAllowed: false, laneRevisionUnchanged: true},
      reservationCount: afterDuplicate.reservations.length, capacity: final.view.capacity};
    report.responseDigests = [
      ...Object.values(typescript.responses).map(value => responseDigest('INSTALLED_TYPESCRIPT', value)),
      ...Object.values(python.responses).map(value => responseDigest('INSTALLED_PYTHON_ISOLATED', value)),
      ...Object.values(repeated.responses).map(value => responseDigest('INSTALLED_TYPESCRIPT', value)),
      ...nativeResponses,
    ];
    assert.deepEqual(await sourceManifest(nativeGateway), report.source.files, 'INSTALLED_CLIENTS_SOURCE_CHANGED_DURING_RUN');
    report.status = 'VERIFIED_CONTROLLED';
  } catch (error) {
    failure = error;
    report.status = 'FAILED';
    const firstLine=String(error.message).split('\n',1)[0];
    report.failure = {phase, code: /^[A-Z][A-Z0-9_]{0,159}$/.test(firstLine)
      ? firstLine : 'INSTALLED_CLIENTS_QUALIFICATION_FAILED'};
  } finally {
    try {await scenario?.setup.close();}
    finally {
      await rm(workspace, {recursive: true, force: true});
      report.completedAt = new Date().toISOString();
      await mkdir(dirname(outputFile), {recursive: true, mode: 0o700});
      await writeFile(outputFile, JSON.stringify(report, null, 2) + '\n', {mode: 0o600, flag: 'wx'});
    }
  }
  if (failure) throw Object.assign(new Error(report.failure.code), {report});
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let index = 0; index < args.length; index++) {
      const name = args[index];
      if(name==='--native-gateway'){if(options[name])throw new Error('INSTALLED_CLIENTS_USAGE');options[name]=true;continue;}
      if (!['--python', '--output'].includes(name) || !args[index + 1] || options[name])
        throw new Error('INSTALLED_CLIENTS_USAGE');
      options[name] = args[++index];
    }
    if (!options['--python'] || !options['--output']) throw new Error('INSTALLED_CLIENTS_USAGE');
    const report = await qualifyInstalledClients({pythonExecutable: options['--python'], outputFile: resolve(options['--output']),nativeGateway:!!options['--native-gateway']});
    process.stdout.write(JSON.stringify(report) + '\n');
  } catch (error) {
    if (error.report) process.stdout.write(JSON.stringify(error.report) + '\n');
    process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'INSTALLED_CLIENTS_FAILED') + '\n');
    process.exitCode = 1;
  }
}
