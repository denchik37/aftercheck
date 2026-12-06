// Bounded one-request independent official MCP client for conformance runs.
import {connectControlTowerMcp} from '../../integrations/mcp/client.mjs';
import {MAX_REQUEST_BYTES, parseToolRequest, rejectedResponse} from '../../src/agent-tools/contract.mjs';
import {canonicalJson} from '../../src/json-codec.ts';

let connection, response, request;
try {
  const [flag, configFile, era = 'legacy', ...extra] = process.argv.slice(2);
  if (flag !== '--config' || !configFile || extra.length) throw new Error('AGENT_MCP_CLIENT_USAGE');
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw new Error('AGENT_REQUEST_LIMIT');
    chunks.push(chunk);
  }
  request = parseToolRequest(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks)));
  connection = await connectControlTowerMcp(configFile, {era});
  response = await connection.call(request.tool, request.arguments);
} catch (error) {
  if (error?.message === 'AGENT_MCP_COMMIT_UNCERTAIN') {
    // A transport helper must not manufacture a financial rejection when the
    // authoritative mutation may have committed. No response is asserted.
    process.stderr.write('AGENT_MCP_COMMIT_UNCERTAIN\n'); process.exitCode = 1;
  } else response = rejectedResponse(error);
}
finally {await connection?.close();}
if (response) {
  process.stdout.write(canonicalJson(response) + '\n');
  if (response.status === 'REJECTED') process.exitCode = 1;
}
