import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

import { validateBuildArtifacts, type ArtifactValidationIssue } from './artifact-validator.js';
import type { BlenderRunnerLike } from './blender-runner.js';
import type { HouseDocument } from './domain/types.js';
import { HouseValidationError, ProjectStore } from './project-store.js';

export type BuildServiceErrorCode = 'RESOURCE_INVALID' | 'BUILD_BUSY' | 'EXPORT_INVALID';

export class BuildServiceError extends Error {
  constructor(
    readonly code: BuildServiceErrorCode,
    message: string,
    readonly issues: ArtifactValidationIssue[] = []
  ) {
    super(message);
    this.name = 'BuildServiceError';
  }
}

export interface BuildResult {
  projectId: string;
  buildId: string;
  status: 'success';
  warnings: string[];
  artifacts: string[];
}

export interface HouseValidationResult {
  projectId: string;
  warnings: string[];
}

export interface BuildServiceOptions {
  repositoryRoot: string;
  projectStore: ProjectStore;
  blenderRunner: BlenderRunnerLike;
  timeoutMs?: number;
}

const DEFAULT_BUILD_TIMEOUT_MS = 120_000;

const isContained = (root: string, candidate: string): boolean => {
  const path = relative(root, candidate);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

const isNotFound = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT';

export class BuildService {
  private readonly repositoryRoot: string;
  private readonly projectStore: ProjectStore;
  private readonly blenderRunner: BlenderRunnerLike;
  private readonly timeoutMs: number;
  private readonly activeProjects = new Set<string>();

  constructor(options: BuildServiceOptions) {
    this.repositoryRoot = resolve(options.repositoryRoot);
    this.projectStore = options.projectStore;
    this.blenderRunner = options.blenderRunner;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS;
  }

  async validateHouse(projectId: string): Promise<HouseValidationResult> {
    await this.readProjectHouse(projectId);
    return { projectId, warnings: [] };
  }

  async buildHouse(projectId: string): Promise<BuildResult> {
    await this.readProjectHouse(projectId);
    const buildId = randomUUID();
    if (this.activeProjects.has(projectId)) {
      throw new BuildServiceError('BUILD_BUSY', 'another build is already active for this project');
    }
    this.activeProjects.add(projectId);
    try {
      return await this.executeBuild(projectId, buildId);
    } finally {
      this.activeProjects.delete(projectId);
    }
  }

  async exportGlb(projectId: string): Promise<BuildResult> {
    const result = await this.buildHouse(projectId);
    return {
      ...result,
      artifacts: result.artifacts.filter((artifact) => artifact.endsWith('/house.glb'))
    };
  }

  async renderPreview(projectId: string): Promise<BuildResult> {
    const result = await this.buildHouse(projectId);
    return {
      ...result,
      artifacts: result.artifacts.filter((artifact) => artifact.endsWith('/preview.png'))
    };
  }

  async getBuildStatus(projectId: string): Promise<BuildResult | null> {
    this.projectStore.resolveProjectDir(projectId);
    const buildRoot = join(this.repositoryRoot, 'build');
    const projectBuildRoot = join(buildRoot, projectId);
    const latestPath = join(projectBuildRoot, 'latest.json');
    this.assertRepositoryPath(latestPath, 'latest build status');
    for (const directoryPath of [buildRoot, projectBuildRoot]) {
      let stats;
      try {
        stats = await lstat(directoryPath);
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new BuildServiceError('RESOURCE_INVALID', 'build status paths must be real directories');
      }
    }
    let parsed: unknown;
    try {
      const latestStats = await lstat(latestPath);
      if (latestStats.isSymbolicLink() || !latestStats.isFile()) {
        throw new BuildServiceError('RESOURCE_INVALID', 'latest build status must be a regular file');
      }
      parsed = JSON.parse(await readFile(latestPath, 'utf8')) as unknown;
    } catch (error) {
      if (isNotFound(error)) return null;
      if (error instanceof BuildServiceError) throw error;
      throw new BuildServiceError('RESOURCE_INVALID', 'latest build status is not valid JSON');
    }
    if (!isBuildResult(parsed) || parsed.projectId !== projectId) {
      throw new BuildServiceError('RESOURCE_INVALID', 'latest build status has an invalid shape');
    }
    return parsed;
  }

  private async executeBuild(projectId: string, buildId: string): Promise<BuildResult> {
    const inputPath = join(this.projectStore.resolveProjectDir(projectId), 'house.json');
    this.assertRepositoryPath(inputPath, 'project input');
    const projectBuildRoot = join(this.repositoryRoot, 'build', projectId);
    this.assertRepositoryPath(projectBuildRoot, 'project build directory');
    await this.ensureDirectory(join(this.repositoryRoot, 'build'));
    await this.ensureDirectory(projectBuildRoot);

    const stagingDir = join(projectBuildRoot, `${buildId}.staging`);
    const finalDir = join(projectBuildRoot, buildId);
    await mkdir(stagingDir);

    await this.blenderRunner.run({
      projectId,
      buildId,
      inputPath,
      outputDir: stagingDir,
      timeoutMs: this.timeoutMs
    });

    const issues = await validateBuildArtifacts(stagingDir, { projectId, buildId });
    if (issues.length > 0) {
      throw new BuildServiceError('EXPORT_INVALID', 'Blender output failed artifact validation', issues);
    }

    await rename(stagingDir, finalDir);
    const artifacts = [
      `build/${projectId}/${buildId}/house.glb`,
      `build/${projectId}/${buildId}/preview.png`,
      `build/${projectId}/${buildId}/manifest.json`,
      `build/${projectId}/${buildId}/blender.log`
    ];
    const result: BuildResult = {
      projectId,
      buildId,
      status: 'success',
      warnings: [],
      artifacts
    };

    await this.publishAndRecord(projectId, buildId, finalDir, projectBuildRoot, result);
    return result;
  }

  private async publishAndRecord(
    projectId: string,
    buildId: string,
    finalDir: string,
    projectBuildRoot: string,
    result: BuildResult
  ): Promise<void> {
    const modelsRoot = join(this.repositoryRoot, 'public', 'models');
    const publicDir = join(modelsRoot, projectId);
    const publicStaging = join(modelsRoot, `.${projectId}.${buildId}.staging`);
    const publicBackup = join(modelsRoot, `.${projectId}.${buildId}.backup`);
    this.assertRepositoryPath(publicDir, 'public model directory');
    await this.ensureDirectory(join(this.repositoryRoot, 'public'));
    await this.ensureDirectory(modelsRoot);
    await mkdir(publicStaging);
    try {
      await copyFile(join(finalDir, 'house.glb'), join(publicStaging, 'house.glb'));
      await copyFile(join(finalDir, 'manifest.json'), join(publicStaging, 'manifest.json'));
    } catch (error) {
      await rm(publicStaging, { recursive: true, force: true });
      throw error;
    }

    let hadPrevious = false;
    try {
      const stats = await lstat(publicDir);
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new BuildServiceError('RESOURCE_INVALID', 'public project model path must be a real directory');
      }
      hadPrevious = true;
      await rename(publicDir, publicBackup);
    } catch (error) {
      if (!isNotFound(error)) {
        await rm(publicStaging, { recursive: true, force: true });
        throw error;
      }
    }

    let newPublicInstalled = false;
    try {
      await rename(publicStaging, publicDir);
      newPublicInstalled = true;
      await this.writeJsonAtomic(join(projectBuildRoot, 'latest.json'), result);
    } catch (error) {
      if (newPublicInstalled) {
        await rm(publicDir, { recursive: true, force: true });
      } else {
        await rm(publicStaging, { recursive: true, force: true });
      }
      if (hadPrevious) {
        await rename(publicBackup, publicDir);
      }
      throw error;
    }
    if (hadPrevious) {
      await rm(publicBackup, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async writeJsonAtomic(path: string, value: unknown): Promise<void> {
    const temporaryPath = `${path}.tmp-${randomUUID()}`;
    try {
      const file = await open(temporaryPath, 'wx', 0o600);
      try {
        await file.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporaryPath, path);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
    const directory = await open(resolve(path, '..'), 'r');
    try {
      await directory.sync().catch(() => undefined);
    } finally {
      await directory.close();
    }
  }

  private async readProjectHouse(projectId: string): Promise<HouseDocument> {
    const house = await this.projectStore.readHouse(projectId);
    if (house.project.id !== projectId) {
      throw new HouseValidationError([
        {
          code: 'REFERENCE_INVALID',
          path: '/project/id',
          message: 'project.id must match the project directory',
          entityId: house.project.id
        }
      ]);
    }
    return house;
  }

  private assertRepositoryPath(path: string, label: string): void {
    if (!isContained(this.repositoryRoot, resolve(path))) {
      throw new BuildServiceError('RESOURCE_INVALID', `${label} must remain inside the repository`);
    }
  }

  private async ensureDirectory(path: string): Promise<void> {
    this.assertRepositoryPath(path, 'directory');
    await mkdir(path, { recursive: true });
    const stats = await lstat(path);
    if (stats.isSymbolicLink() || !stats.isDirectory()) {
      throw new BuildServiceError('RESOURCE_INVALID', 'build paths must be real directories');
    }
  }
}

const isBuildResult = (value: unknown): value is BuildResult => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<BuildResult>;
  return (
    typeof candidate.projectId === 'string' &&
    typeof candidate.buildId === 'string' &&
    candidate.status === 'success' &&
    Array.isArray(candidate.warnings) &&
    candidate.warnings.every((warning) => typeof warning === 'string') &&
    Array.isArray(candidate.artifacts) &&
    candidate.artifacts.every((artifact) => typeof artifact === 'string')
  );
};
