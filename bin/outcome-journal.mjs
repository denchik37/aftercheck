#!/usr/bin/env node
import {resolve} from 'node:path';
import {readJsonFile} from '../src/io.ts';
import {canonicalJson} from '../src/json-codec.ts';
import {parseOperation} from '../src/outcome-contracts.ts';
import {parseOutcomeRecord, replayOutcomePackage, exportOutcomePackage} from '../src/outcome-package.ts';
import {
  createOperationJournal, captureOperationRecord, recordExternalHandoff, recordSubmissionUncertain,
  invalidateOperationObservation, projectOperationJournal, settlementFacingFacts
} from '../src/outcome-lineage.ts';
import {readOperationJournalFile, writeOperationJournalFile} from '../src/outcome-journal-file.ts';
import {writeJournalDirectory} from '../src/output.ts';

const usage = `Aftercheck local operation journal — no signing or submission

init       <environment.json> <operation-or-record.json> <journal.json> <domain> <key>
capture    <journal.json> <record-or-package.json> <expected-head> <key> [--reason CODE]
handoff    <journal.json> <attempt-id> <expected-head> <key>
uncertain  <journal.json> <expected-head> <key> <REASON_CODE>
invalidate <journal.json> <expected-head> <key> <REASON_CODE>
replay     <journal.json> <output-directory>
facts      <journal.json> <output-directory>

Mutations append with a current-head check and stable idempotency key, then save
atomically. Handoff re-evaluates current freshness before recording the external
handoff claim. Save it before contacting any separately authorized executor.
Only one attempt is admitted. Missing hashes and timeouts never permit refresh.

Replay and facts recompute all journal snapshots without network access. The
export contains current invalidation/exposure facts separately from the retained
historical v1 outcome package. There is never a capital release instruction.
Exit: 0 saved/replayed, 1 invalid input/stale revision/blocked action.
A zero exit is not financial PASS, execution permission or settlement.`;
const now = () => Math.floor(Date.now() / 1000);
const read = path => readJsonFile(resolve(path));
const json = value => canonicalJson(value) + '\n';

async function recordFrom(value, evaluatedAt = now()) {
  if (value?.schemaVersion === 'aftercheck.operation.v1') {
    const operation = await parseOperation(value);
    return parseOutcomeRecord({operation, quote: null, prepared: null, preflightState: null,
      evaluatedAt, registrations: [], executionEvidence: null});
  }
  if (value?.schemaVersion === 'aftercheck.outcome-package.v1') return (await replayOutcomePackage(value)).record;
  return parseOutcomeRecord(value);
}
async function publishReplay(journal, directory) {
  const projection = await projectOperationJournal(journal), facts = await settlementFacingFacts(journal);
  const historical = await exportOutcomePackage(projection.active.record);
  await writeJournalDirectory(resolve(directory), {
    'operation-journal.json': json(journal), 'journal-facts.json': json(facts),
    'active-outcome-record.json': json(projection.active.record),
    'historical-outcome-package.json': json(historical),
    'README.txt': [
      'Aftercheck operation journal v1', '',
      'operation-journal.json retains immutable snapshots and local events. Replay independently recomputes them.',
      'journal-facts.json is the current journal projection, including observation invalidation and unresolved exposure.',
      'historical-outcome-package.json preserves the original v1 report semantics for the active retained snapshot.',
      'A historical PASS is not a current settlement fact after an invalidation. Read journal-facts.json.',
      'The journal has no capital release instruction and cannot establish later balance-snapshot incorporation.',
      'No signatures, approvals, broadcast, custody or recovery are performed.',
      'Local record order, environment labels and hashes do not authenticate source or consent chronology.',
      'Replay: npm run outcome:journal -- replay operation-journal.json output/journal-replay',
      'PowerShell: npm.cmd run outcome:journal -- replay operation-journal.json output/journal-replay',
      'Use the matching source revision and Node.js 24+. Network access is not needed for replay.', ''
    ].join('\n')
  });
  return facts;
}
function summary(journal, facts, repeated = false) {
  console.log(`journalHead=${journal.head}; events=${journal.events.length}; snapshots=${journal.snapshots.length}`);
  console.log(`exposure=${facts.exposure}; invalidated=${facts.observationInvalidated}; binding=${facts.binding}; execution=${facts.execution}; financialVerdict=${facts.financialVerdict}; releaseInstruction=NONE`);
  if (repeated) console.log('Existing idempotent event retained. No new handoff or current execution authorization was created.');
  console.log('No execution authority. No capital release instruction.');
}

try {
  const args = process.argv.slice(2), command = args[0];
  if (args.length === 1 && ['--help', '-h'].includes(command)) console.log(usage);
  else if (command === 'init') {
    if (args.length !== 6) throw new Error('OUTCOME_JOURNAL_INVALID_ARGUMENTS');
    let existing = null;
    try { existing = await readOperationJournalFile(args[3]); }
    catch (error) { if (error?.code !== 'ENOENT') throw error; }
    const first = existing?.events[0];
    const environment = await read(args[1]), record = await recordFrom(await read(args[2]), existing?.snapshots[0].record.evaluatedAt ?? now());
    const journal = await createOperationJournal(environment, record,
      {coordinationDomain: args[4], recordedAt: first?.recordedAt ?? now(), idempotencyKey: args[5]});
    if (existing) {
      if (canonicalJson(existing.environment) !== canonicalJson(journal.environment) || existing.coordinationDomain !== journal.coordinationDomain ||
        canonicalJson(existing.events[0]) !== canonicalJson(journal.events[0]) || canonicalJson(existing.snapshots[0]) !== canonicalJson(journal.snapshots[0])) throw new Error('OUTCOME_JOURNAL_IDEMPOTENCY_CONFLICT');
      summary(existing, await settlementFacingFacts(existing), true);
    } else {
      await writeOperationJournalFile(args[3], journal, {expectedHead: null});
      summary(journal, await settlementFacingFacts(journal));
    }
  } else if (['replay', 'facts'].includes(command)) {
    if (args.length !== 3) throw new Error('OUTCOME_JOURNAL_INVALID_ARGUMENTS');
    const journal = await readOperationJournalFile(args[1]);
    summary(journal, await publishReplay(journal, args[2]));
  } else if (['capture', 'handoff', 'uncertain', 'invalidate'].includes(command)) {
    if (command === 'capture' ? (args.length !== 5 && args.length !== 7) || (args.length === 7 && args[5] !== '--reason') : args.length !== 5) throw new Error('OUTCOME_JOURNAL_INVALID_ARGUMENTS');
    const journal = await readOperationJournalFile(args[1]);
    const expectedHead = command === 'capture' || command === 'handoff' ? args[3] : args[2];
    const idempotencyKey = command === 'capture' || command === 'handoff' ? args[4] : args[3];
    const previous = journal.events.find(event => event.idempotencyKey === idempotencyKey);
    const options = {expectedHead, idempotencyKey, recordedAt: previous?.recordedAt ?? now(),
      ...(command === 'capture' && args[6] ? {reasonCode: args[6]} : {}),
      ...(['uncertain', 'invalidate'].includes(command) ? {reasonCode: args[4]} : {})};
    let next;
    if (command === 'capture') next = await captureOperationRecord(journal, await recordFrom(await read(args[2])), options);
    if (command === 'handoff') next = await recordExternalHandoff(journal, args[2], options);
    if (command === 'uncertain') next = await recordSubmissionUncertain(journal, options);
    if (command === 'invalidate') next = await invalidateOperationObservation(journal, options);
    await writeOperationJournalFile(args[1], next, {expectedHead});
    summary(next, await settlementFacingFacts(next), !!previous);
  } else throw new Error('OUTCOME_JOURNAL_INVALID_COMMAND');
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  const code = /^[A-Z][A-Z0-9_]{0,100}$/.test(message) ? message : 'OUTCOME_JOURNAL_INVALID_INPUT';
  console.error(`Journal workflow stopped: ${code}`);
  console.error('Do not infer that an external submission did not occur. Inspect the retained journal before any retry.');
  process.exitCode = 1;
}
