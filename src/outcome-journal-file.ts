/** Local-file persistence only. A durable handoff record must be saved before an
 * external caller proceeds. This is not a shared-capital or multi-host database. */
import {lstat, mkdir, open, rename, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonicalJson} from './json-codec.ts';
import {hash32} from './values.ts';
import {readJsonFile} from './io.ts';
import {parseOperationJournal, MAX_JOURNAL_BYTES, type OperationJournal} from './outcome-lineage.ts';

export async function readOperationJournalFile(path: string): Promise<OperationJournal> {
  const file = resolve(path), stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_JOURNAL_BYTES) throw new TypeError('OUTCOME_JOURNAL_FILE_INVALID');
  return parseOperationJournal(await readJsonFile(file, MAX_JOURNAL_BYTES));
}

/**
 * Exclusive local lock, expected-head check and same-directory atomic rename.
 * A crash may leave the lock directory, requiring explicit local inspection;
 * uncertainty never triggers automatic lock stealing or a second handoff.
 */
export async function writeOperationJournalFile(path: string, input: unknown, options: {expectedHead: string | null}): Promise<OperationJournal> {
  const expected = options.expectedHead === null ? null : hash32(options.expectedHead), next = await parseOperationJournal(input);
  const file = resolve(path), parent = dirname(file), lock = `${file}.lock`;
  await mkdir(parent, {recursive: true});
  try { await mkdir(lock, {mode: 0o700}); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('OUTCOME_JOURNAL_FILE_LOCKED');
    throw error;
  }
  const temporary = `${file}.tmp-${randomUUID()}`;
  let temporaryWritten = false;
  try {
    let current: OperationJournal | null = null;
    try { current = await readOperationJournalFile(file); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    // A retry after successful rename returns the same saved history. It never
    // creates a new event or renews an earlier assessment's execution freshness.
    if (current?.digest === next.digest) return current;
    if ((current?.head ?? null) !== expected) throw new Error('OUTCOME_JOURNAL_STALE_REVISION');
    if (current && (next.operationId !== current.operationId || next.coordinationDomain !== current.coordinationDomain ||
      canonicalJson(next.environment) !== canonicalJson(current.environment) || next.events.length <= current.events.length ||
      canonicalJson(next.events.slice(0, current.events.length)) !== canonicalJson(current.events) ||
      canonicalJson(next.snapshots.slice(0, current.snapshots.length)) !== canonicalJson(current.snapshots))) throw new Error('OUTCOME_JOURNAL_HISTORY_CANNOT_BE_REPLACED');
    const handle = await open(temporary, 'wx', 0o600); temporaryWritten = true;
    try { await handle.writeFile(canonicalJson(next) + '\n', 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    await rename(temporary, file); temporaryWritten = false;
    // Directory fsync is supported on common POSIX filesystems; Windows may
    // reject opening a directory. File flush and rename still precede return.
    if (process.platform !== 'win32') {
      const directory = await open(parent, 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
    return next;
  } finally {
    if (temporaryWritten) await rm(temporary, {force: true});
    await rm(lock, {recursive: true});
  }
}
