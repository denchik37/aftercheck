// Intentionally separate command. Run agents and the application server do not
// import this CLI and cannot trigger it over their command transport.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {executeTowerOperation} from '../outcome-local-evm/tower-executor.mjs';
export {executeTowerOperation};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 6 || process.argv[2] !== '--session' || process.argv[4] !== '--agent') throw new Error('TOWER_EXECUTOR_USAGE');
    const result = await executeTowerOperation(process.argv[3], process.argv[5]);
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write((/^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'TOWER_LOCAL_EXECUTION_FAILED') + '\n');
    process.exitCode = 1;
  }
}
