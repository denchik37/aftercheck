#!/usr/bin/env node
// One bounded request per process; all paths are trusted startup configuration.
import {invokeAgentTool} from '../src/agent-tools/runtime.mjs';
import {MAX_REQUEST_BYTES, rejectedResponse} from '../src/agent-tools/contract.mjs';
import {canonicalJson} from '../src/json-codec.ts';
let response;
try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--config') throw new Error('AGENT_CLI_USAGE');
  const timer = setTimeout(() => {process.stderr.write('AGENT_PROCESS_TIMEOUT_COMMIT_MAY_BE_UNCERTAIN\n'); process.exit(1);}, 90_000);
  timer.unref();
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw new Error('AGENT_REQUEST_LIMIT');
    chunks.push(chunk);
  }
  let input;
  try {input = new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks));}
  catch {throw new Error('AGENT_REQUEST_UTF8');}
  response = await invokeAgentTool(args[1], input);
  clearTimeout(timer);
} catch (error) {response = rejectedResponse(error);}
process.stdout.write(canonicalJson(response) + '\n');
if (response.status === 'REJECTED') process.exitCode = 1;
