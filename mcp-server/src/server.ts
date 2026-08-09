import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { BlenderRunner } from './blender-runner.js';
import { BuildService } from './build-service.js';
import { MutationService } from './mutation-service.js';
import { ProjectStore } from './project-store.js';
import { registerTools } from './tools/register-tools.js';

const PINNED_BLENDER_PATH = '/Applications/Blender-4.5.app/Contents/MacOS/Blender';

export interface ServerOptions {
  repositoryRoot?: string;
  blenderBinary?: string;
}

export function createServer(options: ServerOptions = {}): McpServer {
  const repositoryRoot = options.repositoryRoot ?? fileURLToPath(new URL('../..', import.meta.url));
  const blenderBinary = options.blenderBinary ?? process.env.BLENDER_BIN ?? PINNED_BLENDER_PATH;
  const projectStore = new ProjectStore(join(repositoryRoot, 'examples'));
  const mutationService = new MutationService(projectStore);
  const blenderRunner = new BlenderRunner({ repositoryRoot, blenderBinary });
  const buildService = new BuildService({ repositoryRoot, projectStore, blenderRunner });
  const server = new McpServer({ name: 'oh-my-home-blender', version: '1.0.0' });
  registerTools(server, { mutationService, buildService });
  return server;
}

async function main(): Promise<void> {
  const server = createServer();
  process.stderr.write('oh-my-home-blender MCP server starting on stdio\n');
  await server.connect(new StdioServerTransport());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'unknown startup failure';
    process.stderr.write(`oh-my-home-blender failed to start: ${message}\n`);
    process.exitCode = 1;
  });
}
