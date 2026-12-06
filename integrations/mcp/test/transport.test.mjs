import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {StrictMcpInput, MAX_MCP_MESSAGE_BYTES, strictStdioTransport} from '../strict-transport.mjs';
import {parseToolRequest, TOOLS} from '../../../src/agent-tools/contract.mjs';

const schema = JSON.parse(await readFile(new URL('../../../src/agent-tools/schemas.json', import.meta.url), 'utf8'));

test('shared seven-tool discovery preserves legacy calls and rejects unscoped top-level authority arguments', () => {
  assert.deepEqual(Object.keys(schema.tools), TOOLS);
  for (const [tool, spec] of Object.entries(schema.tools)) {
    assert.equal(spec.inputSchema.additionalProperties, false);
    const args = ['propose_swap', 'assess_and_reserve'].includes(tool)
      ? {idempotencyKey: 'schema-check', expectedLaneRevision: 0, expectedJournalHead: '0x' + 'ab'.repeat(32),
        ...(tool === 'propose_swap' ? {preparation: 'OWNER_FLOOR'} : {})} : {};
    assert.doesNotThrow(() => parseToolRequest({schemaVersion: schema.requestSchema, tool, arguments: args}));
    assert.deepEqual(Object.keys(args), spec.inputSchema.required);
    for (const injected of ['actorId', 'operationId', 'laneId', 'account', 'credentialFile', 'configuration', 'calldata', 'rpc', 'shell'])
      assert.throws(() => parseToolRequest({schemaVersion: schema.requestSchema, tool, arguments: {...args, [injected]: 'untrusted'}}));
  }
});

test('strict MCP framing rejects ambiguous, invalid, oversized and lossy messages', async () => {
  const invalid = [Buffer.from('{"jsonrpc":"2.0","id":1,"id":2,"method":"tools/list"}\n'),
    Buffer.from('{"jsonrpc":"2.0","id":1.5,"method":"tools/list"}\n'),
    Buffer.from('{"jsonrpc":"2.0","id":9007199254740993,"method":"tools/list"}\n'),
    Buffer.from('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"arguments":{"__proto__":{}}}}\n'),
    Buffer.from('{broken}\n'), Buffer.from([0xc3, 0x28, 10]), Buffer.from('x'.repeat(MAX_MCP_MESSAGE_BYTES + 1)),
    Buffer.from('{"jsonrpc":"2.0","id":1}')];
  for (const input of invalid) {
    const gate = new StrictMcpInput(), output = [];
    gate.on('data', chunk => output.push(chunk));
    const failed = once(gate, 'error');
    gate.end(input);
    const [error] = await failed;
    assert.equal(error.message, 'AGENT_MCP_INPUT_REJECTED');
    assert.equal(output.length, 0);
  }
});

test('bounded fragmented frames and multiple frames preserve the same JSON meaning', async () => {
  const gate = new StrictMcpInput(), output = [];
  gate.on('data', chunk => output.push(chunk));
  const end = once(gate, 'end');
  gate.write('{"jsonrpc":"2.0",');
  gate.write('"id":1,"method":"tools/list"}\n{"jsonrpc":"2.0","id":2,');
  gate.end('"method":"tools/list"}\n');
  await end;
  assert.deepEqual(Buffer.concat(output).toString().trim().split('\n').map(JSON.parse), [
    {jsonrpc: '2.0', id: 1, method: 'tools/list'}, {jsonrpc: '2.0', id: 2, method: 'tools/list'}]);
});

test('protocol errors retain standard code without echoing attacker-controlled text', async () => {
  const input = new PassThrough(), output = new PassThrough(), chunks = [];
  output.on('data', chunk => chunks.push(chunk));
  const transport = strictStdioTransport(input, output);
  await transport.start();
  await transport.send({jsonrpc: '2.0', id: 2, error: {code: -32602, message: 'secret-like-untrusted-text', data: {unsafe: 'untrusted'}}});
  assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), {jsonrpc: '2.0', id: 2, error: {code: -32602, message: 'AGENT_MCP_PROTOCOL_ERROR'}});
  await transport.close();
});
