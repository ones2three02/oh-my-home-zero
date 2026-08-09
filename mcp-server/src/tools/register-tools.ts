import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { BuildService } from '../build-service.js';
import type { MutationService } from '../mutation-service.js';
import { registerBuildTools } from './build-tools.js';
import { registerEntityTools } from './entity-tools.js';

export interface RegisteredToolServices {
  mutationService: MutationService;
  buildService: BuildService;
}

export function registerTools(server: McpServer, services: RegisteredToolServices): void {
  registerEntityTools(server, services);
  registerBuildTools(server, services);
}
