import { open, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve, relative, sep } from 'node:path';

import { validateHouseGeometry } from './domain/geometry-validation.js';
import type { HouseDocument } from './domain/types.js';
import { type ValidationIssue, validateHouseDocument } from './schema-validator.js';

export class HouseValidationError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super(`house validation failed: ${issues.map((entry) => entry.message).join('; ')}`);
    this.name = 'HouseValidationError';
  }
}

const validateForPersistence = (value: unknown): HouseDocument => {
  const schemaResult = validateHouseDocument(value);
  if (!schemaResult.valid) {
    throw new HouseValidationError(schemaResult.errors);
  }
  const house = value as HouseDocument;
  const geometryIssues = validateHouseGeometry(house);
  if (geometryIssues.length > 0) {
    throw new HouseValidationError(geometryIssues);
  }
  return house;
};

export class ProjectStore {
  private readonly normalizedProjectsRoot: string;

  constructor(private readonly projectsRoot: string) {
    this.normalizedProjectsRoot = resolve(projectsRoot);
  }

  resolveProjectDir(projectId: string): string {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(projectId) || projectId === '.' || projectId === '..') {
      throw new Error('projectId must be a single safe directory name');
    }
    const projectDir = resolve(this.normalizedProjectsRoot, projectId);
    const projectRelativePath = relative(this.normalizedProjectsRoot, projectDir);
    if (projectRelativePath === '' || projectRelativePath === '..' || projectRelativePath.startsWith(`..${sep}`)) {
      throw new Error('projectId resolves outside the projects root');
    }
    return projectDir;
  }

  async readHouse(projectId: string): Promise<HouseDocument> {
    const housePath = join(this.resolveProjectDir(projectId), 'house.json');
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(housePath, 'utf8')) as unknown;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new HouseValidationError([{ code: 'SCHEMA_INVALID', path: '/', message: 'invalid JSON' }]);
      }
      throw error;
    }
    return validateForPersistence(parsed);
  }

  async writeHouseAtomic(projectId: string, house: HouseDocument): Promise<void> {
    const validatedHouse = validateForPersistence(house);
    const projectDir = this.resolveProjectDir(projectId);
    await mkdir(projectDir, { recursive: true });
    const housePath = join(projectDir, 'house.json');
    const temporaryPath = join(projectDir, `house.json.tmp-${randomUUID()}`);

    try {
      const file = await open(temporaryPath, 'w', 0o600);
      try {
        await file.writeFile(`${JSON.stringify(validatedHouse, null, 2)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporaryPath, housePath);
      const directory = await open(projectDir, 'r');
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
  }
}
