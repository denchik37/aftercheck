/** Local F2 file boundary. Imported paths never become upstream endpoints. */
import {open, lstat, mkdir, mkdtemp, writeFile, copyFile, unlink, rm, readdir, chmod} from 'node:fs/promises';
import {constants} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {parseJson, MAX_JSON_BYTES} from './json-codec.ts';

const OUTPUT_NAMES = new Set([
  'baseline.json', 'observation.json', 'conformance.json',
  'compatibility-view.json', 'compatibility.md', 'compatibility.html',
  'conformance-package.json', 'README.txt',
  'acquisition-log.json', 'request-budget.json'
]);
const MAX_TOTAL_BYTES = 32_000_000;
const PENDING_PUBLICATION = 'publication.pending';

/** Strict UTF-8/JSON, regular files only, no symbolic-link imports. */
export async function readConformanceJson(path: string, maximumBytes = MAX_JSON_BYTES): Promise<unknown> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1 || maximumBytes > MAX_JSON_BYTES) throw new TypeError('CONFORMANCE_INVALID_FILE_LIMIT');
  const resolved = resolve(path);
  const before = await lstat(resolved);
  if (!before.isFile() || before.isSymbolicLink() || before.size > maximumBytes) throw new TypeError('CONFORMANCE_INVALID_INPUT_FILE');
  // A path changed into a FIFO must not block open before fstat can reject it.
  // O_NOFOLLOW also closes the final-component symlink race where supported.
  const handle = await open(resolved, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const actual = await handle.stat();
    if (!actual.isFile() || actual.dev !== before.dev || actual.ino !== before.ino || actual.size > maximumBytes) throw new TypeError('CONFORMANCE_INPUT_FILE_CHANGED');
    const buffer = Buffer.alloc(maximumBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = await handle.read(buffer, length, buffer.length - length, length);
      if (read.bytesRead === 0) break;
      length += read.bytesRead;
    }
    if (length > maximumBytes) throw new TypeError('CONFORMANCE_INPUT_SIZE_LIMIT');
    return parseJson(new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, length)), maximumBytes);
  } finally { await handle.close(); }
}

export interface ConformanceLocalInput {
  value: unknown;
  acquisitionLog: unknown | null;
}

/** Probe callers check this before consuming a finite acquisition grant. */
export async function assertConformanceOutputAvailable(path: string): Promise<void> {
  if (typeof path !== 'string' || path.length === 0) throw new TypeError('CONFORMANCE_INVALID_OUTPUT_PATH');
  const output = resolve(path);
  if (output === dirname(output)) throw new TypeError('CONFORMANCE_OUTPUT_ROOT_FORBIDDEN');
  try { await lstat(output); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  throw new TypeError('CONFORMANCE_OUTPUT_ALREADY_EXISTS');
}

/** Select only established self-contained artifacts; do not recursively import a folder. */
export async function readConformanceInput(path: string): Promise<ConformanceLocalInput> {
  const resolved = resolve(path), stat = await lstat(resolved);
  if (stat.isSymbolicLink()) throw new TypeError('CONFORMANCE_INVALID_INPUT_FILE');
  if (stat.isFile()) return {value: await readConformanceJson(resolved), acquisitionLog: null};
  if (!stat.isDirectory()) throw new TypeError('CONFORMANCE_INVALID_INPUT_FILE');
  const entries = await readdir(resolved, {withFileTypes: true});
  if (entries.some(entry => entry.name === PENDING_PUBLICATION)) throw new TypeError('CONFORMANCE_OUTPUT_INCOMPLETE');
  const candidates = ['conformance-package.json', 'outcome-package.json', 'outcome-record.json'];
  const selected = candidates.find(name => entries.some(entry => entry.name === name));
  if (!selected) throw new TypeError('CONFORMANCE_REPLAY_INPUT_NOT_FOUND');
  const value = await readConformanceJson(join(resolved, selected));
  const hasLog = entries.some(entry => entry.name === 'acquisition-log.json');
  return {value, acquisitionLog: hasLog ? await readConformanceJson(join(resolved, 'acquisition-log.json'), 1_000_000) : null};
}

/**
 * Claim a new directory atomically with exclusive mkdir; never rename over an
 * existing destination. Stage complete bytes first, then copy files exclusively
 * and publish the authoritative package last. Directory import rejects the
 * pending marker until the whole set is complete. A failed publication retains
 * its complete staging copy and an explicitly incomplete destination for local
 * recovery; it never reports partial output as success or removes other files.
 */
export async function writeConformanceDirectory(path: string, files: Record<string, string>): Promise<void> {
  if (typeof path !== 'string' || path.length === 0) throw new TypeError('CONFORMANCE_INVALID_OUTPUT_PATH');
  if (files === null || typeof files !== 'object' || Array.isArray(files) || ![Object.prototype, null].includes(Object.getPrototypeOf(files))) throw new TypeError('CONFORMANCE_INVALID_OUTPUT_FILES');
  const entries = Object.entries(files);
  if (entries.length < 1 || entries.length > OUTPUT_NAMES.size || entries.some(([name, text]) => !OUTPUT_NAMES.has(name) || typeof text !== 'string')) throw new TypeError('CONFORMANCE_INVALID_OUTPUT_FILES');
  const sizes = entries.map(([, text]) => Buffer.byteLength(text, 'utf8'));
  if (sizes.some(size => size > MAX_JSON_BYTES) || sizes.reduce((sum, size) => sum + size, 0) > MAX_TOTAL_BYTES) throw new TypeError('CONFORMANCE_OUTPUT_SIZE_LIMIT');
  const output = resolve(path), parent = dirname(output);
  if (output === parent) throw new TypeError('CONFORMANCE_OUTPUT_ROOT_FORBIDDEN');
  await assertConformanceOutputAvailable(output);
  await mkdir(parent, {recursive: true});
  const stage = await mkdtemp(join(parent, `.aftercheck-conformance-${basename(output)}-`));
  let staged = false, claimed = false, published = false;
  try {
    await chmod(stage, 0o700);
    for (const [name, text] of entries) await writeFile(join(stage, name), text, {flag: 'wx', mode: 0o600});
    staged = true;
    await assertConformanceOutputAvailable(output);
    try { await mkdir(output, {mode: 0o700}); claimed = true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new TypeError('CONFORMANCE_OUTPUT_ALREADY_EXISTS'); throw error; }
    await writeFile(join(output, PENDING_PUBLICATION), 'Incomplete Aftercheck conformance publication. Do not import this directory until this marker is removed by successful publication.\n', {flag: 'wx', mode: 0o600});
    const ordered = [...entries].sort(([a], [b]) => Number(a === 'conformance-package.json') - Number(b === 'conformance-package.json'));
    for (const [name] of ordered) await copyFile(join(stage, name), join(output, name), constants.COPYFILE_EXCL);
    await unlink(join(output, PENDING_PUBLICATION));
    published = true;
  } catch (error) {
    if (claimed) throw new TypeError('CONFORMANCE_OUTPUT_PUBLICATION_INCOMPLETE', {cause: error});
    throw error;
  } finally { if (published || !staged) await rm(stage, {recursive: true, force: true}); }
}
