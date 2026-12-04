#!/usr/bin/env node
/** Local F2 operator boundary. Only the explicit probe command imports acquisition. */
import {resolve} from 'node:path';
import {canonicalJson} from '../src/json-codec.ts';
import {conformanceProfileRevisions, createConformanceBaseline, conformanceDigest} from '../src/conformance-baseline.ts';
import {observeOutcome, inferConformanceProfile, conformanceRecord, parseConformanceObservation} from '../src/conformance-observation.ts';
import {exportConformancePackage, replayConformance, conformancePackageFiles} from '../src/conformance-package.ts';
import {readConformanceInput, readConformanceJson, writeConformanceDirectory, assertConformanceOutputAvailable} from '../src/conformance-io.ts';

const usage = `Aftercheck Integration Conformance — local, read-only operator workflow

baseline [profile-revision] [new-output-directory]
inspect <F1-package-or-record-or-directory> <new-output-directory>
        [--profile <reviewed-revision>] [--at <unix-seconds>] [--max-age <seconds>]
        [--previous <F2-package-or-observation-or-F1-input>]
        [--provenance RETAINED_TRADING_API|CONTROLLED_EVM|SYNTHETIC_FIXTURE]
        [--source-sha <40-hex-source-revision>]
replay  <conformance-package-or-directory> <new-output-directory>
probe   <profile-revision> <frozen-operation.json> <new-output-directory>

Inspect and replay never acquire data. Inspect defaults to today's comparison
time and labels retained observations historical; it never changes original F1
financial interpretation. Replay reproduces the package's captured context.
Inspect an acquisition folder to include its retained transport attempt log.

Each export is a new directory containing compatibility.html, human-readable
findings, machine-readable outputs and a portable conformance-package.json.
Open compatibility.html locally; it loads no scripts or network resources.

Probe requires an explicit current F2 grant in AFTERCHECK_CONFORMANCE_GRANT_FILE,
its durable AFTERCHECK_CONFORMANCE_LEDGER_FILE, and AFTERCHECK_UNISWAP_API_KEY.
The grant binds the exact operation, selected profile, mode and resource limits.
Bare F1 grants and spent F2 grants are rejected. No credential appears in output.
Default library scope is two API requests and zero RPC reads; the CLI follows
the exact reviewed grant. No retries, approvals, signing or broadcasting occur.
The configured aggregate ceiling is not a new grant or a reset of prior use.

Exit: 0 compatible and fresh in its declared scope (or baseline listing);
2 observed incompatibility; 3 incomplete, unsupported, stale or superseded;
1 invalid input or operator setup failure. Replay can verify an honest nonzero
diagnostic result. No exit code grants permission for any operation.`;

const now = () => Math.floor(Date.now() / 1000);
const json = value => canonicalJson(value) + '\n';
function parseOptions(args) {
  const allowed = new Set(['--profile', '--at', '--max-age', '--previous', '--provenance', '--source-sha']);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!allowed.has(key) || Object.hasOwn(options, key) || !args[i + 1] || args[i + 1].startsWith('--')) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
    options[key] = args[i + 1];
  }
  return options;
}
function integer(text, fallback) {
  if (text === undefined) return fallback;
  if (!/^(?:0|[1-9][0-9]{0,11})$/.test(text) || !Number.isSafeInteger(Number(text))) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
  return Number(text);
}
function exitFor(report) {
  if (report.semantic.status === 'INCOMPATIBLE') return 2;
  return report.semantic.status === 'COMPATIBLE' && report.freshness.status === 'FRESH' && report.evidenceScope.coverage === 'COMPLETE_FOR_PROFILE' ? 0 : 3;
}
function describe(report, action) {
  console.log(`${action}; semantic=${report.semantic.status}; transport=${report.transport.status}; acquisition=${report.acquisition.status}; freshness=${report.freshness.status}.`);
  console.log(`Baseline=${report.baselineProfileRevision}; observed=${report.observedProfileRevision ?? 'UNAVAILABLE'}; executionAuthority=NONE; currentOperationAdmission=NEVER_FROM_MONITOR.`);
  const findings = report.findings.filter(f => f.severity !== 'INFO');
  for (const finding of findings.slice(0, 5)) console.log(`${finding.code}: ${finding.message} Next: ${finding.action}`);
}
async function retainedSource(local) {
  if (local.value?.schemaVersion === 'aftercheck.conformance-package.v1') {
    const p = await replayConformance(local.value);
    return {input: p.observation.input, prior: p.observation, acquisitionLog: local.acquisitionLog};
  }
  if (local.value?.schemaVersion === 'aftercheck.conformance-observation.v1') {
    const parsed = await parseConformanceObservation(local.value);
    return {input: parsed.observation.input, prior: parsed.observation, acquisitionLog: local.acquisitionLog};
  }
  return {input: local.value, prior: null, acquisitionLog: local.acquisitionLog};
}
function defaultProvenance(record, prior) {
  if (prior?.provenance === 'SYNTHETIC_FIXTURE' || record.quote?.source === 'SYNTHETIC_FIXTURE') return 'SYNTHETIC_FIXTURE';
  if (record.operation.intent.chainId === 31337) return 'CONTROLLED_EVM';
  return 'RETAINED_TRADING_API';
}
async function retainedObservation(local, options, evaluationTime) {
  const source = await retainedSource(local), record = await conformanceRecord(source.input);
  const provenance = options['--provenance'] ?? defaultProvenance(record, source.prior);
  if (!['RETAINED_TRADING_API', 'CONTROLLED_EVM', 'SYNTHETIC_FIXTURE'].includes(provenance)) throw new TypeError('CONFORMANCE_RETAINED_PROVENANCE_REQUIRED');
  const log = source.acquisitionLog;
  if (log !== null && (typeof log !== 'object' || Array.isArray(log))) throw new TypeError('CONFORMANCE_INVALID_ACQUISITION_LOG');
  const id = 'retained-' + (await conformanceDigest('cli-source', source.input)).slice(2, 26);
  return observeOutcome(source.input, {id, provenance, evaluatedAt: evaluationTime, maxAgeSeconds: integer(options['--max-age'], source.prior?.maxAgeSeconds ?? record.operation.policy.quoteMaxAgeSeconds),
    sourceSha: options['--source-sha'] ?? source.prior?.sourceSha ?? null,
    attempts: log?.tradingAttempts ?? source.prior?.attempts ?? [], errors: log?.errors ?? source.prior?.errors ?? [],
    remoteDiagnostics: log?.remoteDiagnostics ?? source.prior?.remoteDiagnostics ?? [],
    ...(source.prior?.apiContext ? {apiContext: source.prior.apiContext} : {}),
    ...(source.prior?.supersededBy ? {supersededBy: source.prior.supersededBy} : {})});
}
async function previousObservation(path, evaluatedAt) {
  const local = await readConformanceInput(resolve(path));
  if (local.value?.schemaVersion === 'aftercheck.conformance-package.v1') return (await replayConformance(local.value)).observation;
  if (local.value?.schemaVersion === 'aftercheck.conformance-observation.v1') return (await parseConformanceObservation(local.value)).observation;
  return retainedObservation(local, {}, evaluatedAt);
}

try {
  const args = process.argv.slice(2), command = args[0];
  if (args.length === 1 && ['--help', '-h'].includes(command)) console.log(usage);
  else if (command === 'baseline') {
    if (args.length > 3) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
    if (args.length === 1) console.log(conformanceProfileRevisions().join('\n'));
    else {
      const baseline = await createConformanceBaseline(args[1]);
      if (args.length === 2) console.log(json(baseline));
      else {
        await writeConformanceDirectory(resolve(args[2]), {'baseline.json': json(baseline), 'README.txt': 'Reviewed Aftercheck compatibility baseline. Derived from the release F1 registry; a baseline is not a current observation or permission to execute.\n'});
        console.log(`Saved reviewed baseline ${baseline.profileRevision}. No network request was made.`);
      }
    }
  } else if (command === 'inspect') {
    if (args.length < 3) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
    const options = parseOptions(args.slice(3)), evaluatedAt = integer(options['--at'], now());
    const local = await readConformanceInput(resolve(args[1]));
    const observation = await retainedObservation(local, options, evaluatedAt);
    const profileRevision = options['--profile'] ?? await inferConformanceProfile(observation.input);
    const baseline = await createConformanceBaseline(profileRevision);
    const previous = options['--previous'] ? await previousObservation(options['--previous'], evaluatedAt) : null;
    const p = await exportConformancePackage(baseline, observation, previous);
    await writeConformanceDirectory(resolve(args[2]), await conformancePackageFiles(p));
    describe(p.report, 'Retained observation evaluated'); process.exitCode = exitFor(p.report);
  } else if (command === 'replay') {
    if (args.length !== 3) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
    const {value} = await readConformanceInput(resolve(args[1]));
    const p = await replayConformance(value);
    await writeConformanceDirectory(resolve(args[2]), await conformancePackageFiles(p));
    describe(p.report, 'Offline replay verified'); process.exitCode = exitFor(p.report);
  } else if (command === 'probe') {
    if (args.length !== 4) throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
    await assertConformanceOutputAvailable(resolve(args[3]));
    const {conformanceGrantFromEnvironment, probeConformance} = await import('../src/conformance-probe.ts');
    const {grant, ledgerPath} = await conformanceGrantFromEnvironment();
    const key = process.env.AFTERCHECK_UNISWAP_API_KEY;
    if (!key) throw new TypeError('AFTERCHECK_UNISWAP_API_KEY_REQUIRED');
    const operation = await readConformanceJson(resolve(args[2]));
    const result = await probeConformance(args[1], {operation, ...grant.template}, grant.limits, {apiKey: key, grant, ledgerPath});
    const p = await exportConformancePackage(result.baseline, result.observation);
    await writeConformanceDirectory(resolve(args[3]), {...await conformancePackageFiles(p), 'acquisition-log.json': json(result.acquisitionLog), 'request-budget.json': json(result.acquisitionLog.requestBudget)});
    describe(p.report, 'Bounded on-demand probe evaluated');
    console.log(`Consumed this grant: API=${result.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'TRADING_API').length}; RPC=${result.acquisitionLog.requestBudget.attempts.filter(a => a.resource === 'PUBLIC_RPC').length}.`);
    process.exitCode = exitFor(p.report);
  } else throw new TypeError('CONFORMANCE_INVALID_ARGUMENTS');
} catch (error) {
  const safe = error instanceof Error && /^[A-Z][A-Z_0-9]{0,95}$/.test(error.message) ? error.message : 'CONFORMANCE_OPERATOR_FAILED';
  console.error(safe); process.exitCode = 1;
}
