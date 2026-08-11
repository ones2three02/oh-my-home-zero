import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  readValidatedBuildArtifacts,
  type ArtifactValidationIssue,
  type ValidatedBuildArtifactBytes
} from './artifact-validator.js';
import type { BlenderRunnerLike } from './blender-runner.js';
import { calculateHouseWarnings } from './domain/house-warnings.js';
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

export type BuildTransactionCheckpoint =
  | 'after-artifacts-validated'
  | 'before-latest-backup-fsync'
  | 'after-public-installed'
  | 'after-latest-installed';

export interface BuildServiceOptions {
  repositoryRoot: string;
  projectStore: ProjectStore;
  blenderRunner: BlenderRunnerLike;
  timeoutMs?: number;
  transactionCheckpoint?: (point: BuildTransactionCheckpoint) => void | Promise<void>;
}

interface PublishJournal {
  version: 1;
  projectId: string;
  buildId: string;
  hadPreviousPublic: boolean;
  hadPreviousLatest: boolean;
  publicBackupName: string;
  publicStagingName: string;
  latestBackupName: string;
  stagingName: string;
  finalizingName: string;
  finalName: string;
}

interface TransactionPaths {
  projectBuildRoot: string;
  modelsRoot: string;
  publicDir: string;
  publicBackup: string;
  publicStaging: string;
  latestPath: string;
  latestBackup: string;
  latestBackupTemp: string;
  journalPath: string;
  stagingDir: string;
  finalizingDir: string;
  finalDir: string;
}

const DEFAULT_BUILD_TIMEOUT_MS = 120_000;
const JOURNAL_FILENAME = '.publish-journal.json';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  private readonly transactionCheckpoint?: BuildServiceOptions['transactionCheckpoint'];
  private readonly activeProjects = new Set<string>();

  constructor(options: BuildServiceOptions) {
    this.repositoryRoot = resolve(options.repositoryRoot);
    this.projectStore = options.projectStore;
    this.blenderRunner = options.blenderRunner;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS;
    this.transactionCheckpoint = options.transactionCheckpoint;
  }

  async validateHouse(projectId: string): Promise<HouseValidationResult> {
    const house = await this.readProjectHouse(projectId);
    return { projectId, warnings: calculateHouseWarnings(house) };
  }

  async buildHouse(projectId: string): Promise<BuildResult> {
    this.projectStore.resolveProjectDir(projectId);
    return this.withProjectLock(projectId, async () => {
      await this.recoverProjectTransaction(projectId);
      const house = await this.readProjectHouse(projectId);
      const warnings = calculateHouseWarnings(house);
      const snapshot = Buffer.from(`${JSON.stringify(house, null, 2)}\n`, 'utf8');
      return this.executeBuild(projectId, randomUUID(), snapshot, warnings);
    });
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
    return this.withProjectLock(projectId, async () => {
      await this.recoverProjectTransaction(projectId);
      return this.readLatestStatus(projectId);
    });
  }

  private async withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
    if (this.activeProjects.has(projectId)) {
      throw new BuildServiceError('BUILD_BUSY', 'another build operation is already active for this project');
    }
    this.activeProjects.add(projectId);
    try {
      return await operation();
    } finally {
      this.activeProjects.delete(projectId);
    }
  }

  private async executeBuild(
    projectId: string,
    buildId: string,
    snapshot: Buffer,
    warnings: string[]
  ): Promise<BuildResult> {
    const projectBuildRoot = join(this.repositoryRoot, 'build', projectId);
    this.assertRepositoryPath(projectBuildRoot, 'project build directory');
    await this.ensureDirectory(join(this.repositoryRoot, 'build'));
    await this.ensureDirectory(projectBuildRoot);
    const paths = this.transactionPaths(projectId, buildId);
    let finalOwned = false;
    let committed = false;

    await mkdir(paths.stagingDir);
    try {
      const snapshotPath = join(paths.stagingDir, 'input.house.json');
      await this.writeBytesSynced(snapshotPath, snapshot);
      await this.blenderRunner.run({
        projectId,
        buildId,
        inputPath: snapshotPath,
        outputDir: paths.stagingDir,
        timeoutMs: this.timeoutMs
      });

      const validation = await readValidatedBuildArtifacts(paths.stagingDir, { projectId, buildId });
      if (validation.issues.length > 0 || !validation.artifacts) {
        throw new BuildServiceError(
          'EXPORT_INVALID',
          'Blender output failed artifact validation',
          validation.issues
        );
      }
      await this.checkpoint('after-artifacts-validated');

      await this.writeTrustedFinalDirectory(paths.finalizingDir, snapshot, validation.artifacts);
      await rm(paths.stagingDir, { recursive: true, force: true });
      await rename(paths.finalizingDir, paths.finalDir);
      finalOwned = true;

      const result: BuildResult = {
        projectId,
        buildId,
        status: 'success',
        warnings,
        artifacts: [
          `build/${projectId}/${buildId}/house.glb`,
          `build/${projectId}/${buildId}/preview.png`,
          `build/${projectId}/${buildId}/manifest.json`,
          `build/${projectId}/${buildId}/blender.log`
        ]
      };
      await this.publishAndRecord(result, validation.artifacts, paths);
      committed = true;
      return result;
    } finally {
      await rm(paths.stagingDir, { recursive: true, force: true });
      await rm(paths.finalizingDir, { recursive: true, force: true });
      if (finalOwned && !committed) {
        await rm(paths.finalDir, { recursive: true, force: true });
      }
    }
  }

  private async publishAndRecord(
    result: BuildResult,
    artifacts: ValidatedBuildArtifactBytes,
    paths: TransactionPaths
  ): Promise<void> {
    await this.ensureDirectory(join(this.repositoryRoot, 'public'));
    await this.ensureDirectory(paths.modelsRoot);
    const hadPreviousPublic = await this.inspectOptionalDirectory(paths.publicDir, 'public project model');
    const hadPreviousLatest = await this.inspectOptionalFile(paths.latestPath, 'latest build status');
    const journal = this.createJournal(result.projectId, result.buildId, hadPreviousPublic, hadPreviousLatest);
    await this.writeJsonAtomic(paths.journalPath, journal);

    try {
      if (hadPreviousLatest) {
        await this.writeLatestBackupAtomic(
          paths,
          await this.readRegularFileNoFollow(paths.latestPath)
        );
      }
      await mkdir(paths.publicStaging);
      await this.writeBytesSynced(join(paths.publicStaging, 'house.glb'), artifacts.houseGlb);
      await this.writeBytesSynced(join(paths.publicStaging, 'manifest.json'), artifacts.manifestJson);
      await this.syncDirectory(paths.publicStaging);

      if (hadPreviousPublic) {
        await rename(paths.publicDir, paths.publicBackup);
      }
      await rename(paths.publicStaging, paths.publicDir);
      await this.syncDirectory(paths.modelsRoot);
      await this.checkpoint('after-public-installed');

      await this.writeJsonAtomic(paths.latestPath, result);
      await this.checkpoint('after-latest-installed');

      await rm(paths.journalPath, { force: true });
      await this.syncDirectory(paths.projectBuildRoot);
    } catch (error) {
      try {
        await this.rollbackTransaction(journal, paths);
      } catch (recoveryError) {
        throw new BuildServiceError(
          'RESOURCE_INVALID',
          `build publication failed and requires journal recovery: ${safeErrorMessage(recoveryError)}`
        );
      }
      throw error;
    }

    await rm(paths.publicBackup, { recursive: true, force: true }).catch(() => undefined);
    await rm(paths.latestBackup, { force: true }).catch(() => undefined);
  }

  private async recoverProjectTransaction(projectId: string): Promise<void> {
    const buildRoot = join(this.repositoryRoot, 'build');
    const projectBuildRoot = join(this.repositoryRoot, 'build', projectId);
    if (!(await this.inspectRecoveryDirectory(buildRoot, 'build root'))) return;
    if (!(await this.inspectRecoveryDirectory(projectBuildRoot, 'project build root'))) return;
    const journalPath = join(projectBuildRoot, JOURNAL_FILENAME);
    let journalBytes: Buffer;
    try {
      journalBytes = await this.readRegularFileNoFollow(journalPath);
    } catch (error) {
      if (isNotFound(error)) return;
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal is unreadable or unsafe');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(journalBytes.toString('utf8')) as unknown;
    } catch {
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal contains invalid JSON');
    }
    const journal = this.validateJournal(parsed, projectId);
    const publicRoot = join(this.repositoryRoot, 'public');
    const modelsRoot = join(publicRoot, 'models');
    if (!(await this.inspectRecoveryDirectory(publicRoot, 'public root'))) {
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal exists without a public root');
    }
    if (!(await this.inspectRecoveryDirectory(modelsRoot, 'public models root'))) {
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal exists without a models root');
    }
    await this.rollbackTransaction(journal, this.transactionPaths(projectId, journal.buildId));
  }

  private async rollbackTransaction(journal: PublishJournal, paths: TransactionPaths): Promise<void> {
    if (journal.hadPreviousPublic) {
      if (await this.inspectOptionalDirectory(paths.publicBackup, 'public backup')) {
        await rm(paths.publicDir, { recursive: true, force: true });
        await rename(paths.publicBackup, paths.publicDir);
      }
    } else if (!(await pathExists(paths.publicStaging))) {
      await rm(paths.publicDir, { recursive: true, force: true });
    }
    await rm(paths.publicStaging, { recursive: true, force: true });

    if (journal.hadPreviousLatest) {
      if (await this.inspectOptionalFile(paths.latestBackup, 'latest backup')) {
        await rm(paths.latestPath, { force: true });
        await rename(paths.latestBackup, paths.latestPath);
      }
    } else {
      await rm(paths.latestPath, { force: true });
    }

    await rm(paths.stagingDir, { recursive: true, force: true });
    await rm(paths.finalizingDir, { recursive: true, force: true });
    await rm(paths.finalDir, { recursive: true, force: true });
    await rm(paths.publicBackup, { recursive: true, force: true });
    await rm(paths.latestBackup, { force: true });
    await rm(paths.latestBackupTemp, { force: true });
    await rm(paths.journalPath, { force: true });
    await this.syncDirectory(paths.projectBuildRoot);
    if (await pathExists(paths.modelsRoot)) {
      await this.syncDirectory(paths.modelsRoot);
    }
  }

  private async readLatestStatus(projectId: string): Promise<BuildResult | null> {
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
      parsed = JSON.parse((await this.readRegularFileNoFollow(latestPath)).toString('utf8')) as unknown;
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

  private async writeTrustedFinalDirectory(
    finalizingDir: string,
    snapshot: Buffer,
    artifacts: ValidatedBuildArtifactBytes
  ): Promise<void> {
    await mkdir(finalizingDir);
    await this.writeBytesSynced(join(finalizingDir, 'input.house.json'), snapshot);
    await this.writeBytesSynced(join(finalizingDir, 'house.glb'), artifacts.houseGlb);
    await this.writeBytesSynced(join(finalizingDir, 'preview.png'), artifacts.previewPng);
    await this.writeBytesSynced(join(finalizingDir, 'manifest.json'), artifacts.manifestJson);
    await this.writeBytesSynced(join(finalizingDir, 'blender.log'), artifacts.blenderLog);
    await this.syncDirectory(finalizingDir);
  }

  private createJournal(
    projectId: string,
    buildId: string,
    hadPreviousPublic: boolean,
    hadPreviousLatest: boolean
  ): PublishJournal {
    return {
      version: 1,
      projectId,
      buildId,
      hadPreviousPublic,
      hadPreviousLatest,
      publicBackupName: `.${projectId}.${buildId}.backup`,
      publicStagingName: `.${projectId}.${buildId}.staging`,
      latestBackupName: `latest.json.backup-${buildId}`,
      stagingName: `${buildId}.staging`,
      finalizingName: `${buildId}.finalizing`,
      finalName: buildId
    };
  }

  private validateJournal(value: unknown, projectId: string): PublishJournal {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal has an invalid shape');
    }
    const candidate = value as Partial<PublishJournal>;
    if (
      candidate.version !== 1 ||
      candidate.projectId !== projectId ||
      typeof candidate.buildId !== 'string' ||
      !UUID_PATTERN.test(candidate.buildId) ||
      typeof candidate.hadPreviousPublic !== 'boolean' ||
      typeof candidate.hadPreviousLatest !== 'boolean'
    ) {
      throw new BuildServiceError('RESOURCE_INVALID', 'publish journal has invalid identity fields');
    }
    const expected = this.createJournal(
      projectId,
      candidate.buildId,
      candidate.hadPreviousPublic,
      candidate.hadPreviousLatest
    );
    for (const key of [
      'publicBackupName',
      'publicStagingName',
      'latestBackupName',
      'stagingName',
      'finalizingName',
      'finalName'
    ] as const) {
      if (candidate[key] !== expected[key]) {
        throw new BuildServiceError('RESOURCE_INVALID', 'publish journal contains unsafe path names');
      }
    }
    return expected;
  }

  private transactionPaths(projectId: string, buildId: string): TransactionPaths {
    if (!UUID_PATTERN.test(buildId)) {
      throw new BuildServiceError('RESOURCE_INVALID', 'buildId must be a UUID');
    }
    const projectBuildRoot = join(this.repositoryRoot, 'build', projectId);
    const modelsRoot = join(this.repositoryRoot, 'public', 'models');
    const publicDir = join(modelsRoot, projectId);
    const paths: TransactionPaths = {
      projectBuildRoot,
      modelsRoot,
      publicDir,
      publicBackup: join(modelsRoot, `.${projectId}.${buildId}.backup`),
      publicStaging: join(modelsRoot, `.${projectId}.${buildId}.staging`),
      latestPath: join(projectBuildRoot, 'latest.json'),
      latestBackup: join(projectBuildRoot, `latest.json.backup-${buildId}`),
      latestBackupTemp: join(projectBuildRoot, `latest.json.backup-${buildId}.tmp`),
      journalPath: join(projectBuildRoot, JOURNAL_FILENAME),
      stagingDir: join(projectBuildRoot, `${buildId}.staging`),
      finalizingDir: join(projectBuildRoot, `${buildId}.finalizing`),
      finalDir: join(projectBuildRoot, buildId)
    };
    for (const path of Object.values(paths)) {
      this.assertRepositoryPath(path, 'transaction path');
    }
    return paths;
  }

  private async checkpoint(point: BuildTransactionCheckpoint): Promise<void> {
    await this.transactionCheckpoint?.(point);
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

  private async inspectOptionalDirectory(path: string, label: string): Promise<boolean> {
    try {
      const stats = await lstat(path);
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new BuildServiceError('RESOURCE_INVALID', `${label} must be a real directory`);
      }
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  private async inspectOptionalFile(path: string, label: string): Promise<boolean> {
    try {
      const stats = await lstat(path);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new BuildServiceError('RESOURCE_INVALID', `${label} must be a regular file`);
      }
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  private async inspectRecoveryDirectory(path: string, label: string): Promise<boolean> {
    try {
      const stats = await lstat(path);
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new BuildServiceError('RESOURCE_INVALID', `${label} must be a real directory`);
      }
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  private async readRegularFileNoFollow(path: string): Promise<Buffer> {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stats = await file.stat();
      if (!stats.isFile()) {
        throw new BuildServiceError('RESOURCE_INVALID', 'transaction file must be regular');
      }
      return await file.readFile();
    } finally {
      await file.close();
    }
  }

  private async writeBytesSynced(path: string, bytes: Uint8Array): Promise<void> {
    const file = await open(path, 'wx', 0o600);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  }

  private async writeLatestBackupAtomic(paths: TransactionPaths, bytes: Uint8Array): Promise<void> {
    try {
      const file = await open(paths.latestBackupTemp, 'wx', 0o600);
      try {
        await file.writeFile(bytes);
        await this.checkpoint('before-latest-backup-fsync');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(paths.latestBackupTemp, paths.latestBackup);
      await this.syncDirectory(paths.projectBuildRoot);
    } catch (error) {
      await rm(paths.latestBackupTemp, { force: true });
      throw error;
    }
  }

  private async writeJsonAtomic(path: string, value: unknown): Promise<void> {
    const temporaryPath = `${path}.tmp-${randomUUID()}`;
    try {
      await this.writeBytesSynced(temporaryPath, Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8'));
      await rename(temporaryPath, path);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
    await this.syncDirectory(resolve(path, '..'));
  }

  private async syncDirectory(path: string): Promise<void> {
    const directory = await open(path, 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }
}

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
};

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

const safeErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'unknown recovery error';
