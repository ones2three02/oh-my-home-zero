import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises';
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

const isNotFound = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT';

const isSymlinkOpenError = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ELOOP';

const unsafeHouseFileError = (): Error =>
  new Error('house.json must be a regular file inside the project directory');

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
    const projectDir = await this.resolveSafeProjectDir(projectId, false);
    const housePath = join(projectDir, 'house.json');
    let parsed: unknown;
    let file;
    try {
      file = await open(housePath, constants.O_RDONLY | constants.O_NOFOLLOW);
      const stats = await file.stat();
      if (!stats.isFile()) {
        throw unsafeHouseFileError();
      }
      parsed = JSON.parse(await file.readFile('utf8')) as unknown;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new HouseValidationError([{ code: 'SCHEMA_INVALID', path: '/', message: 'invalid JSON' }]);
      }
      if (isSymlinkOpenError(error)) {
        throw unsafeHouseFileError();
      }
      throw error;
    } finally {
      await file?.close();
    }
    return validateForPersistence(parsed);
  }

  async writeHouseAtomic(projectId: string, house: HouseDocument): Promise<void> {
    const snapshot = structuredClone(house);
    const validatedHouse = validateForPersistence(snapshot);
    const serializedHouse = `${JSON.stringify(validatedHouse, null, 2)}\n`;
    const projectDir = await this.resolveSafeProjectDir(projectId, true);
    const housePath = join(projectDir, 'house.json');
    const temporaryPath = join(projectDir, `house.json.tmp-${randomUUID()}`);

    try {
      const file = await open(temporaryPath, 'w', 0o600);
      try {
        await file.writeFile(serializedHouse, 'utf8');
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

  private async resolveSafeProjectDir(projectId: string, createIfMissing: boolean): Promise<string> {
    this.resolveProjectDir(projectId);
    const projectsRoot = await this.resolveSafeProjectsRoot(createIfMissing);
    const projectDir = join(projectsRoot, projectId);

    let projectStats;
    try {
      projectStats = await lstat(projectDir);
    } catch (error) {
      if (!createIfMissing || !isNotFound(error)) {
        throw error;
      }
      await mkdir(projectDir);
      projectStats = await lstat(projectDir);
    }
    if (projectStats.isSymbolicLink() || !projectStats.isDirectory()) {
      throw new Error('project directory must be a real directory inside the projects root');
    }

    const realProjectDir = await realpath(projectDir);
    const projectRelativePath = relative(projectsRoot, realProjectDir);
    if (
      projectRelativePath === '' ||
      projectRelativePath === '..' ||
      projectRelativePath.startsWith(`..${sep}`)
    ) {
      throw new Error('project directory resolves outside the projects root');
    }
    return realProjectDir;
  }

  private async resolveSafeProjectsRoot(createIfMissing: boolean): Promise<string> {
    let rootStats;
    try {
      rootStats = await lstat(this.normalizedProjectsRoot);
    } catch (error) {
      if (!createIfMissing || !isNotFound(error)) {
        throw error;
      }
      await mkdir(this.normalizedProjectsRoot, { recursive: true });
      rootStats = await lstat(this.normalizedProjectsRoot);
    }
    if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
      throw new Error('projects root must be a real directory');
    }
    return realpath(this.normalizedProjectsRoot);
  }
}
