import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const revision = '802fe4c18f47300e0f183e2a42e9146ec2ea9fc3';
const args = process.argv.slice(2);
if (args.length !== 0 && !(args.length === 2 && args[0] === '--source')) throw new Error('Usage: node setup.mjs [--source <existing pinned public checkout>]');
const source = args.length ? resolve(args[1]) : resolve(root, 'output/sources/universal-router');
await mkdir(resolve(root, 'output'), {recursive: true});
const git = (...arguments_) => execFileSync('git', arguments_, {cwd: source, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240_000});
if (!existsSync(source)) {
  await mkdir(source, {recursive: true});
  git('init');
  git('remote', 'add', 'origin', 'https://github.com/Uniswap/universal-router.git');
  git('fetch', '--depth', '1', 'origin', revision);
  git('checkout', '--detach', 'FETCH_HEAD');
}
if (git('rev-parse', 'HEAD').trim() !== revision || git('diff', '--name-only', 'HEAD', '--', 'contracts', 'lib/permit2', 'lib/solmate', 'lib/v3-periphery', 'lib/v4-periphery').trim()) throw new Error('Universal Router source and dependencies must be the unmodified pinned revisions');
git('submodule', 'update', '--init', '--depth', '1', 'lib/permit2', 'lib/solmate', 'lib/v3-periphery', 'lib/v4-periphery');
execFileSync('git', ['submodule', 'update', '--init', '--depth', '1', 'lib/solmate'], {cwd: resolve(source, 'lib/permit2'), stdio: 'pipe', timeout: 240_000});
execFileSync('git', ['submodule', 'update', '--init', '--depth', '1', 'lib/v4-core'], {cwd: resolve(source, 'lib/v4-periphery'), stdio: 'pipe', timeout: 240_000});
const submodules = git('submodule', 'status', '--recursive');
if (submodules.split('\n').some(line => /^[+U]/.test(line))) throw new Error('Modified submodule revision');
await writeFile(resolve(root, 'output/source-location.json'), JSON.stringify({source, revision}, null, 2) + '\n');
await writeFile(resolve(root, 'output/source-submodules.txt'), submodules);
console.log(`Pinned official Universal Router ${revision} ready. No blockchain or Trading API access performed.`);
