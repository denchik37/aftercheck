import {spawn} from 'node:child_process';
import {isAbsolute, join, dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {realpath, stat} from 'node:fs/promises';
import {inspect} from 'node:util';

export class ClientError extends Error {
  constructor(code, mutationMayHaveCommitted = false) {
    super(code); this.name = 'ClientError'; this.code = code;
    this.mutationMayHaveCommitted = mutationMayHaveCommitted;
    this.automaticRetryAllowed = false;
    this.nextActions = mutationMayHaveCommitted ? ['READ_CURRENT_STATUS', 'ASK_OPERATOR_TO_RESOLVE_REQUEST'] : [];
  }
}
const bad = () => {throw new ClientError('AGENT_CLIENT_CONFIGURATION');};

/** Local trusted operator configuration, never model-generated tool arguments. */
export class Client {
  #root; #config; #node; #timeout; #identity; #modules;
  constructor({aftercheckRoot, configFile, nodeExecutable = process.execPath, timeoutMs = 95_000}) {
    if (process.platform === 'win32') throw new ClientError('AGENT_CLIENT_UNSUPPORTED_PLATFORM');
    if (![aftercheckRoot, configFile, nodeExecutable].every(x => typeof x === 'string' && isAbsolute(x) && !x.includes('\0')) ||
        !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) bad();
    this.#root = aftercheckRoot; this.#config = configFile; this.#node = nodeExecutable; this.#timeout = timeoutMs;
  }
  toJSON() {return {type: 'AftercheckLocalClient', interfaceVersion: '1', executionAuthorized: false};}
  [inspect.custom]() {return 'AftercheckLocalClient(interfaceVersion=1, executionAuthorized=false)';}
  async #load() {
    if (!this.#modules) {
      try {
        const node = await realpath(this.#node), root = await realpath(this.#root);
        if (!(await stat(node)).isFile() || !(await stat(root)).isDirectory()) bad();
        this.#modules = {contract: await import(pathToFileURL(join(root, 'src/agent-tools/contract.mjs')).href),
          codec: await import(pathToFileURL(join(root, 'src/json-codec.ts')).href),
          response: await import(pathToFileURL(join(root, 'src/agent-tools/response.mjs')).href)};
      } catch {bad();}
    }
    return this.#modules;
  }
  async call(tool, args = {}) {
    const {contract, codec, response: validator} = await this.#load();
    let request, input;
    try {request = contract.parseToolRequest({schemaVersion: contract.REQUEST_SCHEMA, tool, arguments: args});
      input = codec.canonicalJson(request) + '\n';}
    catch {throw new ClientError('AGENT_CLIENT_INVALID_REQUEST');}
    const mutation = contract.isMutation(tool);
    const stdout = await new Promise((resolve, reject) => {
      const child = spawn(this.#node, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
        join(this.#root, 'bin/control-tower-agent.mjs'), '--config', this.#config],
      {cwd: this.#root, env: {PATH: dirname(this.#node), LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}, shell: false,
        detached: true, stdio: ['pipe', 'pipe', 'pipe']});
      const chunks = []; let size = 0, errors = 0, failure = null, dispatched = false, killTimer, drainTimer, settled = false;
      const killGroup = signal => {try {if (child.pid) process.kill(-child.pid, signal);} catch {child.kill(signal);}};
      const stop = code => {
        if (!failure) failure = code;
        killGroup('SIGTERM');
        killTimer ??= setTimeout(() => {
          killGroup('SIGKILL');
          // Descendant-held pipes must never turn a timeout into an infinite
          // wait. This fallback does not claim that a mutation was rolled back.
          drainTimer = setTimeout(() => {
            if (settled) return; settled = true; clearTimeout(timer);
            child.stdout.destroy(); child.stderr.destroy(); child.stdin.destroy(); child.unref();
            reject(new ClientError(failure, mutation && dispatched));
          }, 250);
        }, 250);
      };
      const timer = setTimeout(() => stop('AGENT_CLIENT_TIMEOUT'), this.#timeout);
      child.once('spawn', () => {dispatched = true; child.stdin.end(input);});
      child.stdout.on('data', chunk => {size += chunk.length; if (size > contract.MAX_RESPONSE_BYTES) stop('AGENT_CLIENT_OUTPUT_LIMIT'); else chunks.push(chunk);});
      child.stderr.on('data', chunk => {errors += chunk.length; if (errors > 8192) stop('AGENT_CLIENT_ERROR_LIMIT');});
      child.stdin.on('error', () => stop('AGENT_CLIENT_TRANSPORT'));
      child.once('error', () => {failure = 'AGENT_CLIENT_PROCESS_UNAVAILABLE';});
      child.once('close', (code, signal) => {
        clearTimeout(timer); clearTimeout(killTimer); clearTimeout(drainTimer);
        if (settled) return; settled = true;
        if (failure || signal || ![0, 1].includes(code)) return reject(new ClientError(failure ?? 'AGENT_CLIENT_TRANSPORT', mutation && dispatched));
        try {const text = new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks));
          const value = validator.parseToolResponse(text, tool);
          if ((code === 1) !== (value.status === 'REJECTED')) throw new Error('EXIT_MISMATCH');
          resolve(value);}
        catch {reject(new ClientError('AGENT_CLIENT_INVALID_RESPONSE', mutation && dispatched));}
      });
    });
    const identity = validator.responseIdentity(stdout);
    if (identity) {
      if (this.#identity && identity !== this.#identity) throw new ClientError('AGENT_CLIENT_IDENTITY_CONFLICT', mutation);
      this.#identity ??= identity;
    }
    return stdout;
  }
  get_capabilities() {return this.call('get_capabilities');}
  get_mandate() {return this.call('get_mandate');}
  get_capacity() {return this.call('get_capacity');}
  get_operation_status() {return this.call('get_operation_status');}
  get_evidence() {return this.call('get_evidence');}
  propose_swap(args) {return this.call('propose_swap', args);}
  assess_and_reserve(args) {return this.call('assess_and_reserve', args);}
}

/** Utility only. Amounts remain canonical uint256 strings on the wire. */
export function rawUnits(value) {
  if (typeof value !== 'string' || value.length > 78 || !/^(0|[1-9][0-9]*)$/.test(value) || BigInt(value) >= 1n << 256n)
    throw new ClientError('AGENT_CLIENT_RAW_UNITS');
  return BigInt(value);
}
