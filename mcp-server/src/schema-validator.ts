import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import * as formatsModule from 'ajv-formats';

import type { HouseDocument } from './domain/types.js';

export type ValidationCode =
  | 'SCHEMA_INVALID'
  | 'REFERENCE_INVALID'
  | 'GEOMETRY_INVALID'
  | 'RESOURCE_INVALID';

export interface ValidationIssue {
  code: ValidationCode;
  path: string;
  message: string;
  entityId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
}

const repositorySchemaPath = (filename: string): string =>
  fileURLToPath(new URL(`../../schemas/${filename}`, import.meta.url));

const loadSchema = (filename: string): object =>
  JSON.parse(readFileSync(repositorySchemaPath(filename), 'utf8')) as object;

const ajv = new Ajv2020({ allErrors: true, strict: true });
const addFormats = formatsModule.default as unknown as (instance: Ajv2020) => void;
addFormats(ajv);

for (const filename of [
  'material.schema.json',
  'furniture.schema.json',
  'mcp-tools.schema.json',
  'house.schema.json'
]) {
  ajv.addSchema(loadSchema(filename));
}

const validateHouse = ajv.getSchema<HouseDocument>(
  'https://oh-my-home.local/schemas/house.schema.json'
) as ValidateFunction<HouseDocument>;

const toIssue = (error: ErrorObject): ValidationIssue => ({
  code: 'SCHEMA_INVALID',
  path:
    error.keyword === 'required'
      ? `${error.instancePath}/${(error.params as { missingProperty: string }).missingProperty}`
      : error.instancePath || '/',
  message: error.message ?? 'schema validation failed'
});

export function validateHouseDocument(value: unknown): ValidationResult {
  let document = value;

  if (typeof value === 'string') {
    try {
      document = JSON.parse(value) as unknown;
    } catch {
      return {
        valid: false,
        errors: [{ code: 'SCHEMA_INVALID', path: '/', message: 'invalid JSON' }]
      };
    }
  }

  const valid = validateHouse(document);
  return {
    valid: Boolean(valid),
    errors: valid ? [] : (validateHouse.errors ?? []).map(toIssue)
  };
}
