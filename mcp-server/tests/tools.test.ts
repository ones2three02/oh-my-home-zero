import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { afterEach, describe, expect, it } from 'vitest';

import type { BlenderRunnerLike } from '../src/blender-runner.js';
import { BuildService } from '../src/build-service.js';
import { MutationService } from '../src/mutation-service.js';
import { ProjectStore } from '../src/project-store.js';
import { registerTools } from '../src/tools/register-tools.js';
import mcpToolsSchema from '../../schemas/mcp-tools.schema.json';

const validHousePath = fileURLToPath(new URL('./fixtures/minimal-valid-house.json', import.meta.url));
const expectedTools = [
  'create_room', 'create_wall', 'create_door', 'create_window',
  'add_material', 'add_furniture', 'export_glb', 'render_preview',
  'validate_house', 'build_house', 'get_build_status'
];
const entityKeysByTool = {
  create_room: 'room',
  create_wall: 'wall',
  create_door: 'door',
  create_window: 'window',
  add_material: 'material',
  add_furniture: 'furniture'
} as const;
const entityExtraCases = [
  ['create_room', 'room', {
    id: 'room-extra', name: 'Extra Room', purpose: 'living', floorMaterialId: 'floor',
    polygon: [{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 2, z: 2 }]
  }],
  ['create_wall', 'wall', {
    id: 'wall-extra', start: { x: 0, z: 0 }, end: { x: 2, z: 0 },
    thickness: 0.2, height: 2.8, exterior: false
  }],
  ['create_door', 'door', {
    id: 'door-extra', wallId: 'wall-1', offset: 1, width: 0.8, height: 2,
    hinge: 'left', swingDegrees: 90
  }],
  ['create_window', 'window', {
    id: 'window-extra', wallId: 'wall-1', offset: 1, width: 1, height: 1,
    sillHeight: 0.8
  }],
  ['add_material', 'material', {
    id: 'material-extra', name: 'Extra', baseColor: '#336699', roughness: 0.5,
    metalness: 0, opacity: 1, transmission: 0
  }],
  ['add_furniture', 'furniture', {
    id: 'furniture-extra', catalogId: 'chair', roomId: 'room-1',
    position: { x: 0, y: 0, z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 }
  }]
] as const;
const buildExtraCases = [
  'export_glb', 'render_preview', 'validate_house', 'build_house', 'get_build_status'
] as const;
const validateToolResultShape = (() => {
  const ajv = new Ajv2020({ strict: true });
  ajv.addSchema(mcpToolsSchema);
  return ajv.getSchema('https://oh-my-home.local/schemas/mcp-tools.schema.json#/$defs/toolResult');
})();

const connected: Array<{ client: Client; server: McpServer }> = [];

afterEach(async () => {
  await Promise.all(connected.splice(0).map(async ({ client, server }) => {
    await client.close();
    await server.close();
  }));
});

async function toolFixture() {
  const repositoryRoot = await mkdtemp(join(tmpdir(), 'oh-my-home-tools-'));
  const projectId = 'safe-project';
  const housePath = join(repositoryRoot, 'examples', projectId, 'house.json');
  await mkdir(dirname(housePath), { recursive: true });
  const house = JSON.parse(await readFile(validHousePath, 'utf8'));
  house.project.id = projectId;
  house.walls = [
    { ...house.walls[0], id: 'wall-1', start: { x: -2, z: -2 }, end: { x: 2, z: -2 } },
    { ...house.walls[0], id: 'wall-2', start: { x: 2, z: -2 }, end: { x: 2, z: 2 } },
    { ...house.walls[0], id: 'wall-3', start: { x: 2, z: 2 }, end: { x: -2, z: 2 } },
    { ...house.walls[0], id: 'wall-4', start: { x: -2, z: 2 }, end: { x: -2, z: -2 } }
  ];
  await writeFile(housePath, `${JSON.stringify(house, null, 2)}\n`);
  let blenderLaunches = 0;
  const runner: BlenderRunnerLike = {
    async run() {
      blenderLaunches += 1;
      throw new Error('Blender must not launch in these tool contract tests');
    }
  };
  const store = new ProjectStore(join(repositoryRoot, 'examples'));
  const mutationService = new MutationService(store);
  const buildService = new BuildService({
    repositoryRoot,
    projectStore: store,
    blenderRunner: runner
  });
  const server = new McpServer({ name: 'oh-my-home-test', version: '1.0.0' });
  registerTools(server, { mutationService, buildService });
  const client = new Client({ name: 'oh-my-home-test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  connected.push({ client, server });
  return { client, projectId, housePath, getBlenderLaunches: () => blenderLaunches };
}

describe('MCP tool registry', () => {
  it('exposes exactly the eleven required tools through MCP listTools', async () => {
    const fixture = await toolFixture();

    const listed = await fixture.client.listTools();

    expect(listed.tools.map((tool) => tool.name)).toEqual(expectedTools);
  });

  it('publishes strict valid input branches in listTools while retaining structured fallback handling', async () => {
    const fixture = await toolFixture();

    const listed = await fixture.client.listTools();
    const createRoom = listed.tools.find((tool) => tool.name === 'create_room');
    const buildHouse = listed.tools.find((tool) => tool.name === 'build_house');
    const roomBranch = findRequiredSchemaBranch(createRoom?.inputSchema, ['projectId', 'room']);
    const buildBranch = findRequiredSchemaBranch(buildHouse?.inputSchema, ['projectId']);

    for (const tool of listed.tools) {
      const entityKey = entityKeysByTool[tool.name as keyof typeof entityKeysByTool];
      const required = entityKey ? ['projectId', entityKey] : ['projectId'];
      const validBranch = findRequiredSchemaBranch(tool.inputSchema, required);
      expect(validBranch, `${tool.name} must publish its strict valid schema`).toMatchObject({
        additionalProperties: false,
        properties: { projectId: { type: 'string' } }
      });
      if (entityKey) {
        expect(validBranch?.properties).toMatchObject({
          [entityKey]: {
            type: 'object',
            additionalProperties: false,
            required: expect.any(Array),
            properties: expect.any(Object)
          }
        });
      }
    }

    expect(roomBranch).toMatchObject({
      additionalProperties: false,
      properties: {
        projectId: { type: 'string' },
        room: {
          type: 'object',
          additionalProperties: false,
          required: expect.arrayContaining(['id', 'name', 'purpose', 'floorMaterialId', 'polygon'])
        }
      }
    });
    expect(buildBranch).toMatchObject({
      additionalProperties: false,
      properties: { projectId: { type: 'string' } }
    });
  });

  it('maps duplicate entity IDs to REFERENCE_INVALID with the stable structured result', async () => {
    const fixture = await toolFixture();
    const existing = JSON.parse(await readFile(validHousePath, 'utf8')).materials[0];

    const result = await fixture.client.callTool({
      name: 'add_material',
      arguments: { projectId: fixture.projectId, material: existing }
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      ok: false,
      projectId: fixture.projectId,
      entityId: existing.id,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: { code: 'REFERENCE_INVALID' }
    });
    expect(fixture.getBlenderLaunches()).toBe(0);
  });

  it('accepts schema-valid entity IDs that are not filesystem path segments', async () => {
    const fixture = await toolFixture();

    const result = await fixture.client.callTool({
      name: 'add_material',
      arguments: {
        projectId: fixture.projectId,
        material: {
          id: 'material:accent',
          name: 'Accent',
          baseColor: '#336699',
          roughness: 0.5,
          metalness: 0,
          opacity: 1,
          transmission: 0
        }
      }
    });

    expect(result.structuredContent).toMatchObject({
      ok: true,
      projectId: fixture.projectId,
      entityId: 'material:accent',
      error: null
    });
    expect(fixture.getBlenderLaunches()).toBe(0);
  });

  it('maps malformed tool input to SCHEMA_INVALID without launching Blender', async () => {
    const fixture = await toolFixture();

    const result = await fixture.client.callTool({
      name: 'create_room',
      arguments: { projectId: fixture.projectId, room: { id: 'partial-room' } }
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      ok: false,
      projectId: fixture.projectId,
      entityId: 'partial-room',
      buildId: null,
      warnings: [],
      artifacts: [],
      error: expect.objectContaining({ code: 'SCHEMA_INVALID' })
    });
    expect(validateToolResultShape?.(result.structuredContent)).toBe(true);
    expect(fixture.getBlenderLaunches()).toBe(0);
  });

  it.each(entityExtraCases)(
    'rejects top-level extra input before %s can mutate the project',
    async (toolName, entityKey, entity) => {
      const fixture = await toolFixture();
      const before = await readFile(fixture.housePath, 'utf8');

      const result = await fixture.client.callTool({
        name: toolName,
        arguments: {
          projectId: fixture.projectId,
          [entityKey]: entity,
          unexpected: true
        }
      });

      expect(result.structuredContent).toMatchObject({
        ok: false,
        error: { code: 'SCHEMA_INVALID' }
      });
      await expect(readFile(fixture.housePath, 'utf8')).resolves.toBe(before);
      expect(fixture.getBlenderLaunches()).toBe(0);
    }
  );

  it.each(buildExtraCases)(
    'rejects top-level extra input before %s can dispatch',
    async (toolName) => {
      const fixture = await toolFixture();

      const result = await fixture.client.callTool({
        name: toolName,
        arguments: { projectId: fixture.projectId, unexpected: true }
      });

      expect(result.structuredContent).toMatchObject({
        ok: false,
        error: { code: 'SCHEMA_INVALID' }
      });
      expect(fixture.getBlenderLaunches()).toBe(0);
    }
  );

  it('maps a non-string projectId to SCHEMA_INVALID instead of an unstructured SDK error', async () => {
    const fixture = await toolFixture();

    const result = await fixture.client.callTool({
      name: 'create_room',
      arguments: { projectId: 42, room: { id: 'partial-room' } }
    });

    expect(result.structuredContent).toMatchObject({
      ok: false,
      projectId: '',
      error: { code: 'SCHEMA_INVALID', path: '/projectId' }
    });
    expect(fixture.getBlenderLaunches()).toBe(0);
  });

  it('validate_house returns the stable shape without launching Blender', async () => {
    const fixture = await toolFixture();

    const result = await fixture.client.callTool({
      name: 'validate_house',
      arguments: { projectId: fixture.projectId }
    });

    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({
      ok: true,
      projectId: fixture.projectId,
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: null
    });
    expect(validateToolResultShape?.(result.structuredContent)).toBe(true);
    expect(fixture.getBlenderLaunches()).toBe(0);
  });

  it('maps an unsafe house.json symlink to RESOURCE_INVALID without exposing outside data', async () => {
    const fixture = await toolFixture();
    const outsideRoot = await mkdtemp(join(tmpdir(), 'oh-my-home-tools-outside-'));
    const outsideHousePath = join(outsideRoot, 'outside-house.json');
    await writeFile(outsideHousePath, `${JSON.stringify({
      schemaVersion: '1.0.0',
      project: { id: fixture.projectId, name: 'Outside secret house', expectedArea: 16 },
      units: 'meters',
      coordinateSystem: 'Y_UP_RIGHT_HANDED',
      defaults: { wallHeight: 2.8, wallThickness: 0.2, doorHeight: 2.1 },
      materials: [],
      rooms: [],
      walls: [],
      doors: [],
      windows: [],
      furniture: []
    }, null, 2)}\n`);
    await rm(fixture.housePath);
    await symlink(outsideHousePath, fixture.housePath);

    const result = await fixture.client.callTool({
      name: 'validate_house',
      arguments: { projectId: fixture.projectId }
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      ok: false,
      projectId: fixture.projectId,
      error: {
        code: 'RESOURCE_INVALID',
        message: 'build data could not be read or written'
      }
    });
    expect(JSON.stringify(result.structuredContent)).not.toContain('Outside secret house');
    expect(JSON.stringify(result.structuredContent)).not.toContain('outside-house.json');
    expect(validateToolResultShape?.(result.structuredContent)).toBe(true);
    expect(fixture.getBlenderLaunches()).toBe(0);
  });
});

function findRequiredSchemaBranch(value: unknown, required: string[]): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    Array.isArray(candidate.required) &&
    required.every((key) => (candidate.required as unknown[]).includes(key))
  ) {
    return candidate;
  }
  for (const nested of Object.values(candidate)) {
    if (Array.isArray(nested)) {
      for (const entry of nested) {
        const found = findRequiredSchemaBranch(entry, required);
        if (found) return found;
      }
    } else {
      const found = findRequiredSchemaBranch(nested, required);
      if (found) return found;
    }
  }
  return undefined;
}
