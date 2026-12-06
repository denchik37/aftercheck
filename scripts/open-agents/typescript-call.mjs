import {Client, ClientError} from '../../sdks/typescript/index.mjs';
import {parseJson} from '../../src/json-codec.ts';
const [rootFlag, aftercheckRoot, configFlag, configFile] = process.argv.slice(2);
try {
  if (rootFlag !== '--root' || configFlag !== '--config' || process.argv.length !== 6) throw new Error('USAGE');
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) {size += chunk.length; if (size > 8192) throw new Error('SIZE'); chunks.push(chunk);}
  const request = parseJson(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks)), 8192);
  const client = new Client({aftercheckRoot, configFile});
  const response = await client.call(request.tool, request.arguments);
  process.stdout.write(JSON.stringify({processId: process.pid, transport: 'TYPESCRIPT_SDK', response}) + '\n');
} catch (error) {
  process.stdout.write(JSON.stringify({error: error instanceof ClientError ? error.code : 'AGENT_TYPESCRIPT_QUALIFICATION_FAILED',
    mutationMayHaveCommitted: error instanceof ClientError && error.mutationMayHaveCommitted}) + '\n');
  process.exitCode = 1;
}
