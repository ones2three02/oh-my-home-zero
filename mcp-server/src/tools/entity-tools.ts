import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { MutationResult, MutationService } from '../mutation-service.js';
import { HouseValidationError } from '../project-store.js';

export const TOOL_ERROR_CODES = [
  'SCHEMA_INVALID',
  'REFERENCE_INVALID',
  'GEOMETRY_INVALID',
  'RESOURCE_INVALID',
  'BUILD_BUSY',
  'BLENDER_FAILED',
  'BUILD_TIMEOUT',
  'EXPORT_INVALID'
] as const;

export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[number];

export interface ToolError {
  code: ToolErrorCode;
  message: string;
  path?: string;
  entityId?: string;
}

export interface StructuredToolResult extends Record<string, unknown> {
  ok: boolean;
  projectId: string;
  entityId: string | null;
  buildId: string | null;
  warnings: string[];
  artifacts: string[];
  error: ToolError | null;
}

export interface ToolServices {
  mutationService: MutationService;
}

export const toolOutputSchema = {
  ok: z.boolean(),
  projectId: z.string(),
  entityId: z.string().nullable(),
  buildId: z.string().nullable(),
  warnings: z.array(z.string()),
  artifacts: z.array(z.string()),
  error: z.object({
    code: z.enum(TOOL_ERROR_CODES),
    message: z.string(),
    path: z.string().optional(),
    entityId: z.string().optional()
  }).strict().nullable()
};

export const toolResponse = (
  summary: string,
  structuredContent: StructuredToolResult
) => ({
  content: [{ type: 'text' as const, text: summary }],
  structuredContent,
  ...(structuredContent.ok ? {} : { isError: true })
});

export const withStructuredFallback = <Shape extends z.ZodRawShape>(
  validSchema: z.ZodObject<Shape>
) => {
  const publicSchema = validSchema.strict();
  const runtimeParser = z.union([validSchema, z.object({}).passthrough()]);
  // MCP SDK 1.29 uses one Zod value for both public JSON Schema and runtime parsing.
  // Keep the strict object for listTools, but let malformed objects reach our handler
  // so it can return the required structured SCHEMA_INVALID result.
  Object.defineProperties(publicSchema, {
    safeParse: { value: runtimeParser.safeParse.bind(runtimeParser) },
    safeParseAsync: { value: runtimeParser.safeParseAsync.bind(runtimeParser) }
  });
  return publicSchema;
};

const projectIdSchema = z.string().min(1).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
const entityIdSchema = z.string().min(1);
const finite = z.number().finite();
const positive = finite.positive();
const unitInterval = finite.min(0).max(1);
const point2 = z.object({ x: finite, z: finite }).strict();
const vector3 = z.object({ x: finite, y: finite, z: finite }).strict();

const roomSchema = z.object({
  id: entityIdSchema,
  name: z.string().min(1),
  purpose: z.string().min(1),
  floorMaterialId: entityIdSchema,
  polygon: z.array(point2).min(3)
}).strict();

const wallSchema = z.object({
  id: entityIdSchema,
  start: point2,
  end: point2,
  thickness: positive,
  height: positive,
  exterior: z.boolean(),
  materialId: entityIdSchema.optional()
}).strict();

const doorSchema = z.object({
  id: entityIdSchema,
  wallId: entityIdSchema,
  offset: finite.nonnegative(),
  width: positive,
  height: positive,
  hinge: z.enum(['left', 'right']),
  swingDegrees: finite,
  materialId: entityIdSchema.optional()
}).strict();

const windowSchema = z.object({
  id: entityIdSchema,
  wallId: entityIdSchema,
  offset: finite.nonnegative(),
  width: positive,
  height: positive,
  sillHeight: finite.nonnegative(),
  glassMaterialId: entityIdSchema.optional()
}).strict();

const materialSchema = z.object({
  id: entityIdSchema,
  name: z.string().min(1),
  baseColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  roughness: unitInterval,
  metalness: unitInterval,
  opacity: finite.positive().max(1),
  transmission: unitInterval,
  baseColorTexture: z.string().min(1).regex(/^(?![\\/])(?![A-Za-z]:[\\/])(?!.*(?:^|[\\/])\.\.(?:[\\/]|$)).+$/).optional()
}).strict();

const furnitureSchema = z.object({
  id: entityIdSchema,
  catalogId: entityIdSchema,
  roomId: entityIdSchema,
  position: vector3,
  rotationY: finite,
  scale: z.object({ x: positive, y: positive, z: positive }).strict(),
  materialId: entityIdSchema.optional(),
  dimensions: z.object({ x: positive, y: positive, z: positive }).strict().optional()
}).strict();

type EntitySchema =
  | typeof roomSchema
  | typeof wallSchema
  | typeof doorSchema
  | typeof windowSchema
  | typeof materialSchema
  | typeof furnitureSchema;

const entityToolInput = (entityKey: string, schema: EntitySchema) =>
  withStructuredFallback(z.object({ projectId: projectIdSchema, [entityKey]: schema }).strict());

const structuredFailure = (
  projectId: unknown,
  entity: unknown,
  error: ToolError
): StructuredToolResult => ({
  ok: false,
  projectId: typeof projectId === 'string' ? projectId : '',
  entityId:
    entity && typeof entity === 'object' && 'id' in entity && typeof entity.id === 'string'
      ? entity.id
      : error.entityId ?? null,
  buildId: null,
  warnings: [],
  artifacts: [],
  error
});

const handleEntity = async (
  rawInput: unknown,
  entityKey: string,
  schema: EntitySchema,
  mutate: (projectId: string, entity: never) => Promise<MutationResult>,
  label: string
) => {
  const rawRecord = rawInput && typeof rawInput === 'object'
    ? rawInput as Record<string, unknown>
    : {};
  const projectIdValue = rawRecord.projectId;
  const entityValue = rawRecord[entityKey];
  const parsed = z.object({ projectId: projectIdSchema, [entityKey]: schema })
    .strict()
    .safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return toolResponse(
      `${label} input is invalid`,
      structuredFailure(projectIdValue, entityValue, {
        code: 'SCHEMA_INVALID',
        message: 'tool input failed schema validation',
        path: `/${firstIssue.path.join('/')}`
      })
    );
  }

  const parsedRecord = parsed.data as Record<string, unknown>;
  const projectId = parsedRecord.projectId as string;
  const entity = parsedRecord[entityKey];

  try {
    const result = await mutate(projectId, entity as never);
    return toolResponse(`${label} ${result.entityId} saved`, {
      ok: true,
      projectId: result.projectId,
      entityId: result.entityId,
      buildId: null,
      warnings: result.warnings,
      artifacts: [],
      error: null
    });
  } catch (error) {
    if (error instanceof HouseValidationError) {
      const firstIssue = error.issues[0];
      return toolResponse(
        `${label} was rejected`,
        structuredFailure(projectId, entity, {
          code: firstIssue?.code ?? 'SCHEMA_INVALID',
          message: firstIssue?.message ?? 'house validation failed',
          path: firstIssue?.path,
          entityId: firstIssue?.entityId
        })
      );
    }
    return toolResponse(
      `${label} could not be saved`,
      structuredFailure(projectId, entity, {
        code: 'RESOURCE_INVALID',
        message: 'project data could not be read or written'
      })
    );
  }
};

export function registerEntityTools(server: McpServer, services: ToolServices): void {
  server.registerTool('create_room', {
    description: 'Create a validated room in a house project',
    inputSchema: entityToolInput('room', roomSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'room',
    roomSchema,
    (id, entity) => services.mutationService.createRoom(id, entity),
    'Room'
  ));

  server.registerTool('create_wall', {
    description: 'Create a validated wall in a house project',
    inputSchema: entityToolInput('wall', wallSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'wall',
    wallSchema,
    (id, entity) => services.mutationService.createWall(id, entity),
    'Wall'
  ));

  server.registerTool('create_door', {
    description: 'Create a validated door on a project wall',
    inputSchema: entityToolInput('door', doorSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'door',
    doorSchema,
    (id, entity) => services.mutationService.createDoor(id, entity),
    'Door'
  ));

  server.registerTool('create_window', {
    description: 'Create a validated window on a project wall',
    inputSchema: entityToolInput('window', windowSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'window',
    windowSchema,
    (id, entity) => services.mutationService.createWindow(id, entity),
    'Window'
  ));

  server.registerTool('add_material', {
    description: 'Add a validated PBR material to a house project',
    inputSchema: entityToolInput('material', materialSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'material',
    materialSchema,
    (id, entity) => services.mutationService.addMaterial(id, entity),
    'Material'
  ));

  server.registerTool('add_furniture', {
    description: 'Add a validated low-poly furniture item to a room',
    inputSchema: entityToolInput('furniture', furnitureSchema),
    outputSchema: toolOutputSchema
  }, (input) => handleEntity(
    input,
    'furniture',
    furnitureSchema,
    (id, entity) => services.mutationService.addFurniture(id, entity),
    'Furniture'
  ));
}
