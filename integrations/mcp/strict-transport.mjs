// Framing hardening around the official MCP stdio transport. The SDK owns the
// protocol; this gate preserves the financial contract's strict JSON boundary.
import {Transform} from 'node:stream';
import {StdioServerTransport} from '@modelcontextprotocol/server/stdio';
import {parseJson, canonicalJson} from '../../src/json-codec.ts';

export const MAX_MCP_MESSAGE_BYTES = 16_384;
// The structured envelope is <=8 MB; JSON-escaping its text copy can double
// those bytes. Bound the total wire envelope, including protocol overhead.
export const MAX_MCP_RESPONSE_BYTES = 24_100_000;

export class StrictMcpInput extends Transform {
  #buffer = Buffer.alloc(0);
  _transform(chunk, _encoding, done) {
    try {
      // Process chunks incrementally, allowing multiple bounded frames in one
      // OS read without accepting one oversized frame or an unbounded buffer.
      let offset = 0;
      while (offset < chunk.length) {
        const newline = chunk.indexOf(10, offset);
        const end = newline < 0 ? chunk.length : newline;
        const part = chunk.subarray(offset, end);
        if (this.#buffer.length + part.length > MAX_MCP_MESSAGE_BYTES) throw new Error('AGENT_MCP_INPUT_LIMIT');
        this.#buffer = Buffer.concat([this.#buffer, part]);
        if (newline < 0) break;
        const text = new TextDecoder('utf-8', {fatal: true}).decode(this.#buffer);
        const message = parseJson(text, MAX_MCP_MESSAGE_BYTES);
        if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0')
          throw new Error('AGENT_MCP_PROTOCOL_INPUT');
        if (Object.hasOwn(message, 'id') && !(Number.isSafeInteger(message.id) ||
            typeof message.id === 'string' && Buffer.byteLength(message.id) <= 128))
          throw new Error('AGENT_MCP_PROTOCOL_INPUT');
        this.push(canonicalJson(message) + '\n');
        this.#buffer = Buffer.alloc(0);
        offset = newline + 1;
      }
      done();
    } catch {done(new Error('AGENT_MCP_INPUT_REJECTED'));}
  }
  _flush(done) {
    // A final incomplete frame never becomes an action when the client closes.
    if (this.#buffer.length) done(new Error('AGENT_MCP_INPUT_REJECTED'));
    else done();
  }
}

export function strictStdioTransport(input = process.stdin, output = process.stdout, onFailure = () => {}) {
  const gate = new StrictMcpInput();
  const transport = new StdioServerTransport(gate, output, {maxBufferSize: MAX_MCP_MESSAGE_BYTES * 2});
  let closed = false;
  const originalClose = transport.close.bind(transport);
  transport.close = async () => {
    if (closed) return;
    closed = true;
    input.unpipe(gate);
    input.pause();
    gate.destroy();
    await originalClose();
  };
  gate.on('error', () => {
    onFailure('AGENT_MCP_INPUT_REJECTED');
    transport.close().catch(() => {});
  });
  const originalStart = transport.start.bind(transport);
  transport.start = async () => {
    await originalStart();
    input.pipe(gate);
  };
  const originalSend = transport.send.bind(transport);
  transport.send = async (message) => {
    // SDK validation diagnostics can include untrusted caller material. Keep
    // only the standard code and an application-controlled error string.
    const safe = message.error ? {...message, error: {code: message.error.code, message: 'AGENT_MCP_PROTOCOL_ERROR'}} : message;
    if (Buffer.byteLength(JSON.stringify(safe)) > MAX_MCP_RESPONSE_BYTES) {
      onFailure('AGENT_MCP_OUTPUT_LIMIT');
      await transport.close();
      throw new Error('AGENT_MCP_OUTPUT_LIMIT');
    }
    return originalSend(safe);
  };
  return transport;
}
