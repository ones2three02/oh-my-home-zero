import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const expectedToolNames = [
  'create_room', 'create_wall', 'create_door', 'create_window',
  'add_material', 'add_furniture', 'export_glb', 'render_preview',
  'validate_house', 'build_house', 'get_build_status'
];
const protocolTimeoutMs = 15_000;
const blenderBuildTimeoutMs = 180_000;
const serverPath = fileURLToPath(new URL('../dist/server.js', import.meta.url));

function withTimeout(promise, operation, timeoutMs = protocolTimeoutMs) {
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

    const build = await withTimeout(client.callTool({
      name: 'build_house',
      arguments: { projectId: 'house-128' }
    }), 'MCP tools/call build_house', blenderBuildTimeoutMs);
    assert.equal(build.isError, undefined);
    assert.equal(build.structuredContent?.ok, true);
    assert.equal(build.structuredContent?.projectId, 'house-128');
    assert.match(build.structuredContent?.buildId, /^[0-9a-f-]{36}$/i);
    assert.equal(build.structuredContent?.error, null);
    assert.equal(build.structuredContent?.artifacts?.length, 4);

    const status = await withTimeout(client.callTool({
      name: 'get_build_status',
      arguments: { projectId: 'house-128' }
    }), 'MCP tools/call get_build_status');
    assert.equal(status.isError, undefined);
    assert.equal(status.structuredContent?.ok, true);
    assert.equal(status.structuredContent?.projectId, 'house-128');
    assert.equal(status.structuredContent?.buildId, build.structuredContent.buildId);
    assert.deepEqual(status.structuredContent?.artifacts, build.structuredContent.artifacts);
    assert.equal(status.structuredContent?.error, null);

    process.stdout.write(
      `MCP STDIO smoke passed: initialized, 11 tools listed, validate_house(house-128) ok, `
      + `build_house published ${build.structuredContent.buildId}, get_build_status matched\n`
    );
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
