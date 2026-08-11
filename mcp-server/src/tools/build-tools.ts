import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { BlenderRunError } from '../blender-runner.js';
import { BuildService, BuildServiceError, type BuildResult } from '../build-service.js';
import { HouseValidationError } from '../project-store.js';
import {
  toolOutputSchema,
  toolResponse,
  withStructuredFallback,
  type StructuredToolResult,
  type ToolError
} from './entity-tools.js';

export interface BuildToolServices {
  buildService: BuildService;
}

const safeProjectId = z.string().min(1).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
const validProjectInputSchema = z.object({ projectId: safeProjectId }).strict();
const projectInputSchema = withStructuredFallback(validProjectInputSchema);

const successResult = (result: BuildResult): StructuredToolResult => ({
  ok: true,
  projectId: result.projectId,
  entityId: null,
  buildId: result.buildId,
  warnings: result.warnings,
  artifacts: result.artifacts,
  error: null
});

const failedResult = (projectId: unknown, error: ToolError): StructuredToolResult => ({
  ok: false,
  projectId: typeof projectId === 'string' ? projectId : '',
  entityId: null,
  buildId: null,
  warnings: [],
  artifacts: [],
  error
});

const mapBuildError = (error: unknown): ToolError => {
  if (error instanceof HouseValidationError) {
    const issue = error.issues[0];
    return {
      code: issue?.code ?? 'SCHEMA_INVALID',
      message: issue?.message ?? 'house validation failed',
      path: issue?.path,
      entityId: issue?.entityId
    };
  }
  if (error instanceof BlenderRunError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof BuildServiceError) {
    return {
      code: error.code,
      message: error.message,
      path: error.issues[0]?.path
    };
  }
  return { code: 'RESOURCE_INVALID', message: 'build data could not be read or written' };
};

const handleProjectOperation = async (
  rawInput: unknown,
  summary: string,
  operation: (projectId: string) => Promise<BuildResult>
) => {
  const projectIdValue = projectIdFromRawInput(rawInput);
  const parsed = validProjectInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return toolResponse(
      `${summary} input is invalid`,
      failedResult(projectIdValue, {
        code: 'SCHEMA_INVALID',
        message: 'projectId failed schema validation',
        path: '/projectId'
      })
    );
  }
  try {
    const result = await operation(parsed.data.projectId);
    return toolResponse(`${summary} completed`, successResult(result));
  } catch (error) {
    return toolResponse(
      `${summary} failed`,
      failedResult(parsed.data.projectId, mapBuildError(error))
    );
  }
};

const projectIdFromRawInput = (rawInput: unknown): unknown =>
  rawInput && typeof rawInput === 'object'
    ? (rawInput as Record<string, unknown>).projectId
    : undefined;

export function registerBuildTools(server: McpServer, services: BuildToolServices): void {
  server.registerTool('export_glb', {
    description: 'Run the deterministic pipeline and return the GLB artifact',
    inputSchema: projectInputSchema,
    outputSchema: toolOutputSchema
  }, (input) => handleProjectOperation(
    input,
    'GLB export',
    (id) => services.buildService.exportGlb(id)
  ));

  server.registerTool('render_preview', {
    description: 'Run the deterministic pipeline and return the preview image',
    inputSchema: projectInputSchema,
    outputSchema: toolOutputSchema
  }, (input) => handleProjectOperation(
    input,
    'Preview render',
    (id) => services.buildService.renderPreview(id)
  ));

  server.registerTool('validate_house', {
    description: 'Validate project schema, references, and geometry without Blender',
    inputSchema: projectInputSchema,
    outputSchema: toolOutputSchema
  }, async (input) => {
    const projectId = projectIdFromRawInput(input);
    const parsed = validProjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return toolResponse('House validation input is invalid', failedResult(projectId, {
        code: 'SCHEMA_INVALID',
        message: 'projectId failed schema validation',
        path: '/projectId'
      }));
    }
    try {
      const result = await services.buildService.validateHouse(parsed.data.projectId);
      return toolResponse('House validation passed', {
        ok: true,
        projectId: result.projectId,
        entityId: null,
        buildId: null,
        warnings: result.warnings,
        artifacts: [],
        error: null
      });
    } catch (error) {
      return toolResponse(
        'House validation failed',
        failedResult(parsed.data.projectId, mapBuildError(error))
      );
    }
  });

  server.registerTool('build_house', {
    description: 'Build and atomically publish all validated house artifacts',
    inputSchema: projectInputSchema,
    outputSchema: toolOutputSchema
  }, (input) => handleProjectOperation(
    input,
    'House build',
    (id) => services.buildService.buildHouse(id)
  ));

  server.registerTool('get_build_status', {
    description: 'Return the latest successful build status for a project',
    inputSchema: projectInputSchema,
    outputSchema: toolOutputSchema
  }, async (input) => {
    const projectId = projectIdFromRawInput(input);
    const parsed = validProjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return toolResponse('Build status input is invalid', failedResult(projectId, {
        code: 'SCHEMA_INVALID',
        message: 'projectId failed schema validation',
        path: '/projectId'
      }));
    }
    try {
      const status = await services.buildService.getBuildStatus(parsed.data.projectId);
      return toolResponse(status ? 'Latest build found' : 'No successful build recorded', status
        ? successResult(status)
        : {
            ok: true,
            projectId: parsed.data.projectId,
            entityId: null,
            buildId: null,
            warnings: [],
            artifacts: [],
            error: null
          });
    } catch (error) {
      return toolResponse(
        'Build status failed',
        failedResult(parsed.data.projectId, mapBuildError(error))
      );
    }
  });
}
