// Independent official MCP client used by the executable qualifications. This
// has no financial logic, execution tools or automatic mutation retry loop.
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {parseToolResponse} from '../../src/agent-tools/response.mjs';
import {canonicalJson} from '../../src/json-codec.ts';
import {MAX_MCP_RESPONSE_BYTES} from './strict-transport.mjs';

export async function connectControlTowerMcp(configFile, {era = 'legacy'} = {}) {
  if (!['legacy', 'modern'].includes(era)) throw new Error('AGENT_MCP_ERA');
  const transport = new StdioClientTransport({command: process.execPath,
    args: ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', fileURLToPath(new URL('./server.mjs', import.meta.url)), '--config', configFile],
    cwd: fileURLToPath(new URL('../..', import.meta.url)), env: {}, stderr: 'pipe', maxBufferSize: MAX_MCP_RESPONSE_BYTES});
  // Never relay process stderr or SDK exception text into financial evidence.
  const diagnostics = [];
  transport.stderr?.on('data', chunk => {
    if (diagnostics.length < 16) diagnostics.push({bytes: chunk.length, classification: 'PROCESS_DIAGNOSTIC_NOT_RETAINED'});
  });
  const client = new Client({name: 'aftercheck-independent-mcp-client', version: '0.1.0'}, {
    versionNegotiation: {mode: era === 'legacy' ? 'legacy' : {pin: '2026-07-28'}},
    supportedProtocolVersions: ['2026-07-28', '2025-11-25'],
  });
  client.onerror = () => {};
  try {await client.connect(transport, {timeout: 10_000});}
  catch {await transport.close().catch(() => {}); throw new Error('AGENT_MCP_CONNECT_UNAVAILABLE');}
  const call = async (tool, args = {}, options = {}) => {
    try {
      const result = await client.callTool({name: tool, arguments: args}, {timeout: 90_000, ...options});
      const response = parseToolResponse(JSON.stringify(result.structuredContent), tool);
      const text = result.content?.find(item => item.type === 'text')?.text;
      if (text === undefined || canonicalJson(parseToolResponse(text, tool)) !== canonicalJson(response)) throw new Error('AGENT_MCP_RESPONSE_CONFLICT');
      return response;
    } catch {throw new Error(['propose_swap', 'assess_and_reserve'].includes(tool) ? 'AGENT_MCP_COMMIT_UNCERTAIN' : 'AGENT_MCP_READ_UNAVAILABLE');}
  };
  return {client, transport, diagnostics, call, close: () => client.close()};
}
