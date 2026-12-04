// Session storage is private local input, never a public web asset directory.
import {mkdir, lstat, realpath} from 'node:fs/promises';
import {resolve, relative, isAbsolute, sep, dirname, basename} from 'node:path';
import {fileURLToPath} from 'node:url';

const webRoot = fileURLToPath(new URL('../../web/', import.meta.url));
function rejectPublicPath(directory) {
  const child = relative(webRoot, directory);
  if (!child || (!child.startsWith('..' + sep) && child !== '..' && !isAbsolute(child))) throw new Error('TOWER_SESSION_PUBLIC_PATH');
}
export function privateSessionLocation(path) {
  const directory = resolve(path); rejectPublicPath(directory); return directory;
}
export async function privateDirectory(path, {create = false} = {}) {
  const directory = privateSessionLocation(path);
  if (create) {
    const parent=dirname(directory), canonicalParent=await realpath(parent);
    rejectPublicPath(resolve(canonicalParent,basename(directory)));
    if(canonicalParent!==parent)throw new Error('TOWER_PRIVATE_DIRECTORY_UNSAFE');
    await mkdir(directory, {mode: 0o700});
  }
  const info = await lstat(directory), canonical = await realpath(directory);
  rejectPublicPath(canonical);
  if (!info.isDirectory() || info.isSymbolicLink() || canonical !== directory ||
      (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) throw new Error('TOWER_PRIVATE_DIRECTORY_UNSAFE');
  return directory;
}
