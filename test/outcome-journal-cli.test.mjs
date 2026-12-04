import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {loadRecord} from './helpers/outcome-record-fixture.mjs';
import {canonicalJson} from '../src/json-codec.ts';
import {readOperationJournalFile} from '../src/outcome-journal-file.ts';

const r = await loadRecord(), T = r.evaluatedAt;
const environment = {schemaVersion: 'aftercheck.environment.v1', kind: 'LOCAL_EVM', chainId: 31337,
  genesisHash: '0x' + '99'.repeat(32), instanceId: 'cli-test-instance', forkOrigin: null};
const blank = {operation: r.operation, quote: null, prepared: null, preflightState: null, evaluatedAt: T, registrations: [], executionEvidence: null};
const prepared = {...r, registrations: [], executionEvidence: null};
const save = (path, value) => writeFile(path, canonicalJson(value) + '\n');
// Explicit test-only injected clock. These CLI tests exercise retained local
// evidence offline; they do not represent a new prospective execution.
function cli(args, time = T) {
  return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    '--import', './scripts/offline-guard.mjs', '--import', 'data:text/javascript,' + encodeURIComponent(`Date.now = () => ${time} * 1000;`),
    'bin/outcome-journal.mjs', ...args], {encoding: 'utf8'});
}
function success(result) { assert.equal(result.status, 0, result.stdout + result.stderr); }

test('operator CLI saves intent, captured quote, durable handoff and uncertainty; replay preserves historical/current distinction', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-cli-'));
  try {
    const env = join(dir, 'environment.json'), initial = join(dir, 'initial.json'), quote = join(dir, 'quoted.json'), observed = join(dir, 'observed.json'), journal = join(dir, 'journal.json');
    await save(env, environment); await save(initial, blank); await save(quote, prepared); await save(observed, r);
    success(cli(['init', env, initial, journal, 'cli-tests', 'intent-1']));
    let j = await readOperationJournalFile(journal), head = j.head;
    success(cli(['init', env, initial, journal, 'cli-tests', 'intent-1'], T + 1));
    assert.equal((await readOperationJournalFile(journal)).head, head);
    success(cli(['capture', journal, quote, head, 'quote-1']));
    j = await readOperationJournalFile(journal); head = j.head;
    success(cli(['handoff', journal, 'attempt-1', head, 'handoff-1']));
    j = await readOperationJournalFile(journal);
    assert.equal(j.events.at(-1).kind, 'HANDOFF_STARTED');
    success(cli(['uncertain', journal, j.head, 'timeout-1', 'EXTERNAL_RESPONSE_TIMEOUT'], T + 1));
    j = await readOperationJournalFile(journal); const uncertainHead = j.head;
    const blocked = cli(['capture', journal, initial, j.head, 'retry-refresh', '--reason', 'EXPIRED'], T + 2);
    assert.equal(blocked.status, 1); assert.match(blocked.stderr, /FROZEN_REFRESH_FORBIDDEN/);
    assert.equal((await readOperationJournalFile(journal)).head, uncertainHead);
    success(cli(['capture', journal, observed, j.head, 'observed-1'], T + 2));
    j = await readOperationJournalFile(journal);
    const unchanged = cli(['uncertain', journal, uncertainHead, 'timeout-1', 'EXTERNAL_RESPONSE_TIMEOUT'], T + 3);
    success(unchanged); assert.match(unchanged.stdout, /Existing idempotent event/); assert.equal((await readOperationJournalFile(journal)).head, j.head);
    success(cli(['invalidate', journal, j.head, 'reorg-1', 'CANONICAL_BLOCK_CHANGED'], T + 4));
    const out = join(dir, 'replay');
    const replay = cli(['replay', journal, out], T + 5); success(replay);
    assert.match(replay.stdout, /exposure=UNRESOLVED; invalidated=true/); assert.match(replay.stdout, /financialVerdict=UNKNOWN/);
    const facts = JSON.parse(await readFile(join(out, 'journal-facts.json'), 'utf8'));
    const historical = JSON.parse(await readFile(join(out, 'historical-outcome-package.json'), 'utf8'));
    assert.equal(facts.financialVerdict, 'UNKNOWN'); assert.equal(facts.releaseInstruction, 'NONE'); assert.equal(facts.observedInputDebitRaw, null);
    assert.equal(historical.outcome.verdict, 'PASS'); assert.equal(canonicalJson(historical.outcome), canonicalJson(JSON.parse(await readFile('examples/outcomes/accepted/outcome.json', 'utf8'))));
    assert.match(await readFile(join(out, 'README.txt'), 'utf8'), /historical PASS is not a current settlement fact/);
    success(cli(['facts', journal, join(dir, 'facts')], T + 6));
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('operator CLI rejects stale CAS and stale handoff without changing the saved history', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-cli-stale-'));
  try {
    const env = join(dir, 'env.json'), input = join(dir, 'record.json'), journal = join(dir, 'journal.json');
    await save(env, environment); await save(input, prepared);
    success(cli(['init', env, input, journal, 'cli-tests', 'init']));
    const j = await readOperationJournalFile(journal);
    const stale = cli(['handoff', journal, 'attempt-1', j.head, 'expired'], T + 3601);
    assert.equal(stale.status, 1); assert.match(stale.stderr, /REQUIRES_CURRENT_ALLOW/);
    const wrongHead = cli(['capture', journal, input, '0x' + '00'.repeat(32), 'stale']);
    assert.equal(wrongHead.status, 1); assert.match(wrongHead.stderr, /STALE_REVISION/);
    assert.equal((await readOperationJournalFile(journal)).head, j.head);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('main quote CLI refuses registered execution before credential access, transport construction or network requests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-main-quote-guard-'));
  try {
    const guard = join(dir, 'guard.mjs'), output = join(dir, 'output');
    await writeFile(guard, `const original=process.env;process.env=new Proxy(original,{get(target,key){if(key==='AFTERCHECK_UNISWAP_API_KEY'||key==='AFTERCHECK_RPC_URL')throw new Error('TEST_CREDENTIAL_WAS_READ');return Reflect.get(target,key);}});globalThis.fetch=()=>{throw new Error('TEST_NETWORK_WAS_ATTEMPTED');};`);
    for (const command of ['quote', 'inspect-quote']) {
      const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
        '--import', guard, 'bin/outcome.mjs', command, 'examples/outcomes/accepted/outcome-record.json', output], {encoding: 'utf8'});
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /OUTCOME_EXECUTION_REFRESH_FORBIDDEN/);
      assert.doesNotMatch(result.stderr + result.stdout, /TEST_CREDENTIAL_WAS_READ|TEST_NETWORK_WAS_ATTEMPTED/);
    }
    await assert.rejects(stat(output), error => error.code === 'ENOENT');
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('journal replay exporter refuses overwriting an unrelated existing outcome export', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aftercheck-journal-output-boundary-'));
  try {
    const env = join(dir, 'env.json'), input = join(dir, 'record.json'), journal = join(dir, 'journal.json');
    await save(env, environment); await save(input, r);
    success(cli(['init', env, input, journal, 'cli-tests', 'import']));
    const output = join(dir, 'output');
    const {mkdir} = await import('node:fs/promises'); await mkdir(output);
    await writeFile(join(output, 'outcome-package.json'), 'existing retained artifact');
    const result = cli(['replay', journal, output]);
    assert.equal(result.status, 1); assert.match(result.stderr, /OUTPUT_CONTAINS_UNMANAGED_FILES/);
    assert.equal(await readFile(join(output, 'outcome-package.json'), 'utf8'), 'existing retained artifact');
  } finally { await rm(dir, {recursive: true, force: true}); }
});
