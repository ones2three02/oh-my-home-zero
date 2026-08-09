import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const expectedToolNames = [
  'create_room', 'create_wall', 'create_door', 'create_window',
  'add_material', 'add_furniture', 'export_glb', 'render_preview',
  'validate_house', 'build_house', 'get_build_status'
];
const timeoutMs = 15_000;
const serverPath = fileURLToPath(new URL('../dist/server.js', import.meta.url));

function withTimeout(promise, operation) {
  let timeout;
  const timed = new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([promise, timed]).finally(() => clearTimeout(timeout));
}

async function main() {
  let client;
  let transport;
  let serverStderr = '';

  try {
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      stderr: 'pipe'
    });
    transport.stderr?.on('data', (chunk) => {
      serverStderr += chunk.toString();
    });

    client = new Client({ name: 'oh-my-home-smoke-client', version: '1.0.0' });
    await withTimeout(client.connect(transport), 'MCP initialization');

    const listed = await withTimeout(client.listTools(), 'MCP tools/list');
    assert.deepEqual(listed.tools.map((tool) => tool.name), expectedToolNames);

    const validation = await withTimeout(client.callTool({
      name: 'validate_house',
      arguments: { projectId: 'house-128' }
    }), 'MCP tools/call validate_house');
    assert.equal(validation.isError, undefined);
    assert.equal(validation.structuredContent?.ok, true);
    assert.equal(validation.structuredContent?.error, null);

    process.stdout.write('MCP STDIO smoke passed: initialized, 11 tools listed, validate_house(house-128) ok\n');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const detail = serverStderr.trim();
    throw new Error(`MCP STDIO smoke failed: ${message}${detail ? `\nServer stderr: ${detail}` : ''}`);
  } finally {
    await Promise.allSettled([
      client?.close(),
      transport?.close()
    ]);
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
