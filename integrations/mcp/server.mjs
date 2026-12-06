#!/usr/bin/env node
// Optional local transport only. Identity is trusted startup configuration;
// the same F1/F3 service used by the JSON CLI owns every financial decision.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Server} from '@modelcontextprotocol/server';
import {serveStdio} from '@modelcontextprotocol/server/stdio';
import {invokeAgentTool} from '../../src/agent-tools/runtime.mjs';
import {REQUEST_SCHEMA, TOOLS, rejectedResponse} from '../../src/agent-tools/contract.mjs';
import {canonicalJson} from '../../src/json-codec.ts';
import {strictStdioTransport} from './strict-transport.mjs';

const schema = JSON.parse(await readFile(new URL('../../src/agent-tools/schemas.json', import.meta.url), 'utf8'));
const instructions = 'Use the seven scoped financial tools for the operator-assigned fixed-size operation. '
  + 'CURRENT is not financial approval; inspect nested findings and capital decisions. '
  + 'Accepted reservations are advisory and never authorize signing, approval, broadcast or custody. '
  + 'Timeout, cancellation and process loss do not prove a mutation was not committed. '
  + 'Never automatically retry a mutation; inspect current status and preserve its original idempotency key and payload. '
  + 'HISTORICAL_ONLY cannot authorize a fresh action. Operator credentials and execution remain outside these tools.';

export function createFinancialServer(configFile) {
  let inFlight = 0;
  const server = new Server({name: 'aftercheck-control-tower', version: '0.1.0'}, {
    capabilities: {tools: {}}, instructions,
    supportedProtocolVersions: ['2026-07-28', '2025-11-25'],
    inputRequired: {legacyShim: false},
  });
  server.setRequestHandler('tools/list', async () => ({tools: TOOLS.map(name => ({name,
    description: schema.tools[name].description, inputSchema: schema.tools[name].inputSchema,
    outputSchema: schema.response, annotations: schema.tools[name].annotations}))}));
  server.setRequestHandler('tools/call', async (request, context) => {
    let response, timer;
    if (inFlight >= 4) response = rejectedResponse(new Error('AGENT_MCP_BUSY'));
    else if (context.mcpReq.signal.aborted) response = rejectedResponse(new Error('AGENT_MCP_CANCELLED_BEFORE_START'));
    else {
      inFlight++;
      try {
        // As with the CLI, no favorable response is manufactured on timeout.
        // A killed process leaves an actual started receipt ambiguous.
        timer = setTimeout(() => {
          process.stderr.write('AGENT_MCP_PROCESS_TIMEOUT_COMMIT_MAY_BE_UNCERTAIN\n');
          process.exit(1);
        }, 90_000);
        timer.unref();
        const params = request.params;
        if (!params || Object.keys(params).some(k => !['name', 'arguments', '_meta'].includes(k)))
          throw new Error('AGENT_REQUEST_FIELDS');
        response = await invokeAgentTool(configFile, {schemaVersion: REQUEST_SCHEMA, tool: params.name, arguments: Object.hasOwn(params, 'arguments') ? params.arguments : {}});
      } catch (error) {response = rejectedResponse(error);}
      finally {clearTimeout(timer); inFlight--;}
    }
    // Cancellation suppresses the wire response through the official protocol.
    // It does not roll back, release or silently re-execute authoritative work.
    return server.projectCallToolResult({content: [{type: 'text', text: canonicalJson(response)}],
      structuredContent: response, isError: response.status === 'REJECTED'}, schema.response);
  });
  server.onerror = () => {};
  return server;
}

export async function startFinancialMcp(configFile, {input = process.stdin, output = process.stdout} = {}) {
  // Validate the assignment before advertising an operative server. This is a
  // normal scoped read and is not retained as a favorable financial assessment.
  await invokeAgentTool(configFile, {schemaVersion: REQUEST_SCHEMA, tool: 'get_capabilities', arguments: {}});
  const transport = strictStdioTransport(input, output, code => process.stderr.write(code + '\n'));
  return serveStdio(() => createFinancialServer(configFile), {transport, legacy: 'serve',
    onerror: () => {}});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--config') throw new Error('AGENT_MCP_USAGE');
    const handle = await startFinancialMcp(args[1]);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {handle.close().finally(() => process.exit(0));});
  } catch {process.stderr.write('AGENT_MCP_STARTUP_FAILED\n'); process.exitCode = 1;}
}
