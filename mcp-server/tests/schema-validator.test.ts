import { describe, expect, it } from 'vitest';
import { Ajv2020 } from 'ajv/dist/2020.js';
import valid from './fixtures/minimal-valid-house.json';
import invalid from './fixtures/invalid-door-house.json';
import houseSchema from '../../schemas/house.schema.json';
import materialSchema from '../../schemas/material.schema.json';
import furnitureSchema from '../../schemas/furniture.schema.json';
import mcpToolsSchema from '../../schemas/mcp-tools.schema.json';
import { validateHouseDocument } from '../src/schema-validator.js';
import { TOOL_ERROR_CODES } from '../src/tools/entity-tools.js';

const createToolResultValidator = () => {
  const ajv = new Ajv2020({ strict: true });
  ajv.addSchema(materialSchema);
  ajv.addSchema(furnitureSchema);
  ajv.addSchema(houseSchema);
  ajv.addSchema(mcpToolsSchema);
  return ajv.getSchema(
    'https://oh-my-home.local/schemas/mcp-tools.schema.json#/$defs/toolResult'
  );
};

describe('validateHouseDocument', () => {
  it('accepts a closed one-room house', () => {
    expect(validateHouseDocument(valid)).toEqual({ valid: true, errors: [] });
  });

  it('accepts a valid JSON house document', () => {
    expect(validateHouseDocument(JSON.stringify(valid))).toEqual({ valid: true, errors: [] });
  });

  it('returns a stable schema issue for malformed JSON', () => {
    expect(validateHouseDocument('{"schemaVersion":')).toEqual({
      valid: false,
      errors: [
        {
          code: 'SCHEMA_INVALID',
          path: '/',
          message: 'invalid JSON'
        }
      ]
    });
  });

  it('rejects a door without a wallId', () => {
    const result = validateHouseDocument(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.path.includes('wallId'))).toBe(true);
  });

  it('rejects an incomplete room passed to create_room', () => {
    const ajv = new Ajv2020({ strict: true });
    ajv.addSchema(materialSchema);
    ajv.addSchema(furnitureSchema);
    ajv.addSchema(houseSchema);
    ajv.addSchema(mcpToolsSchema);
    const validateCreateRoom = ajv.getSchema(
      'https://oh-my-home.local/schemas/mcp-tools.schema.json#/$defs/create_roomInput'
    );

    expect(validateCreateRoom?.({ projectId: 'single-room', room: { id: 'room-2' } })).toBe(false);
  });
});

describe('mcp tool result schema', () => {
  it('accepts the runtime structured success and failure result shapes', () => {
    const validateToolResult = createToolResultValidator();

    expect(validateToolResult?.({
      ok: true,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: null
    })).toBe(true);
    expect(validateToolResult?.({
      ok: false,
      projectId: 'house-128',
      entityId: 'wall-1',
      buildId: null,
      warnings: [],
      artifacts: [],
      error: {
        code: 'SCHEMA_INVALID',
        message: 'tool input failed schema validation',
        path: '/room/id',
        entityId: 'wall-1'
      }
    })).toBe(true);
  });

  it('requires the error field even when the tool succeeded', () => {
    const validateToolResult = createToolResultValidator();

    expect(validateToolResult?.({
      ok: true,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: []
    })).toBe(false);
  });

  it('rejects malformed or non-strict error payloads', () => {
    const validateToolResult = createToolResultValidator();

    expect(validateToolResult?.({
      ok: false,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: { code: 'SCHEMA_INVALID' }
    })).toBe(false);
    expect(validateToolResult?.({
      ok: false,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: {
        code: 'SCHEMA_INVALID',
        message: 'tool input failed schema validation',
        extra: true
      }
    })).toBe(false);
  });

  it.each(TOOL_ERROR_CODES)('accepts the runtime tool error code %s', (code) => {
    const validateToolResult = createToolResultValidator();

    expect(validateToolResult?.({
      ok: false,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: {
        code,
        message: `${code} message`
      }
    })).toBe(true);
  });

  it('rejects unknown tool error codes', () => {
    const validateToolResult = createToolResultValidator();

    expect(validateToolResult?.({
      ok: false,
      projectId: 'house-128',
      entityId: null,
      buildId: null,
      warnings: [],
      artifacts: [],
      error: {
        code: 'NOT_A_REAL_ERROR_CODE',
        message: 'bad'
      }
    })).toBe(false);
  });
});
