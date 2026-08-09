import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

export interface BlenderRunRequest {
  projectId: string;
  buildId: string;
  inputPath: string;
  outputDir: string;
  timeoutMs: number;
}

export interface BlenderRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface BlenderRunnerLike {
  run(request: BlenderRunRequest): Promise<BlenderRunResult>;
}

export type BlenderRunErrorCode = 'RESOURCE_INVALID' | 'BUILD_TIMEOUT' | 'BLENDER_FAILED';

export class BlenderRunError extends Error {
  constructor(
    readonly code: BlenderRunErrorCode,
    message: string,
    readonly details: {
      exitCode?: number;
      stdout?: string;
      stderr?: string;
      durationMs?: number;
    } = {}
  ) {
    super(message);
    this.name = 'BlenderRunError';
  }

  get exitCode(): number | undefined {
    return this.details.exitCode;
  }

  get stdout(): string {
    return this.details.stdout ?? '';
  }

  get stderr(): string {
    return this.details.stderr ?? '';
  }
}

export interface BlenderRunnerOptions {
  blenderBinary: string;
  repositoryRoot: string;
}

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const contained = (root: string, candidate: string): boolean => {
  const path = relative(root, candidate);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

const assertSafeSegment = (value: string, label: string): void => {
  if (!SAFE_SEGMENT.test(value) || value === '.' || value === '..') {
    throw new BlenderRunError('RESOURCE_INVALID', `${label} must be a single safe path segment`);
  }
};

export class BlenderRunner implements BlenderRunnerLike {
  private readonly blenderBinary: string;
  private readonly repositoryRoot: string;
  private readonly buildScriptPath: string;

  constructor(options: BlenderRunnerOptions) {
    if (!isAbsolute(options.blenderBinary)) {
      throw new BlenderRunError('RESOURCE_INVALID', 'Blender binary must be pre-resolved to an absolute path');
    }
    this.blenderBinary = options.blenderBinary;
    this.repositoryRoot = resolve(options.repositoryRoot);
    this.buildScriptPath = join(this.repositoryRoot, 'blender', 'build_house.py');
  }

  async run(request: BlenderRunRequest): Promise<BlenderRunResult> {
    assertSafeSegment(request.projectId, 'projectId');
    assertSafeSegment(request.buildId, 'buildId');
    if (!Number.isSafeInteger(request.timeoutMs) || request.timeoutMs <= 0) {
      throw new BlenderRunError('RESOURCE_INVALID', 'timeoutMs must be a positive integer');
    }

    const repositoryRoot = await realpath(this.repositoryRoot).catch(() => {
      throw new BlenderRunError('RESOURCE_INVALID', 'repository root must exist');
    });
    const inputPath = await this.resolveContainedFile(repositoryRoot, request.inputPath, 'input path');
    const buildScriptPath = await this.resolveContainedFile(
      repositoryRoot,
      this.buildScriptPath,
      'Blender build script'
    );
    const outputDir = await this.resolveContainedOutput(repositoryRoot, request.outputDir);
    const blenderBinary = await realpath(this.blenderBinary).catch(() => {
      throw new BlenderRunError('RESOURCE_INVALID', 'resolved Blender binary does not exist');
    });
    await access(blenderBinary, constants.X_OK).catch(() => {
      throw new BlenderRunError('RESOURCE_INVALID', 'resolved Blender binary is not executable');
    });

    const args = [
      '--factory-startup',
      '--background',
      '--python',
      buildScriptPath,
      '--',
      '--input',
      inputPath,
      '--output',
      outputDir,
      '--build-id',
      request.buildId
    ];
    const startedAt = Date.now();

    return new Promise<BlenderRunResult>((resolvePromise, reject) => {
      const child = spawn(blenderBinary, args, {
        cwd: repositoryRoot,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      let settled = false;

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdout += chunk;
      });
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });

      const timeout = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, request.timeoutMs);

      child.once('error', (error) => {
        clearTimeout(timeout);
        if (settled) return;
        settled = true;
        reject(
          new BlenderRunError('BLENDER_FAILED', 'unable to start Blender', {
            stdout,
            stderr: stderr || error.message,
            durationMs: Date.now() - startedAt
          })
        );
      });
      child.once('close', (code) => {
        clearTimeout(timeout);
        if (settled) return;
        settled = true;
        const durationMs = Date.now() - startedAt;
        if (timedOut) {
          reject(
            new BlenderRunError('BUILD_TIMEOUT', 'Blender build exceeded its timeout', {
              stdout,
              stderr,
              durationMs
            })
          );
          return;
        }
        if (code !== 0) {
          reject(
            new BlenderRunError('BLENDER_FAILED', 'Blender exited with a non-zero status', {
              exitCode: code ?? undefined,
              stdout,
              stderr,
              durationMs
            })
          );
          return;
        }
        resolvePromise({ exitCode: 0, stdout, stderr, durationMs });
      });
    });
  }

  private async resolveContainedFile(root: string, path: string, label: string): Promise<string> {
    const lexicalPath = resolve(path);
    const stats = await lstat(lexicalPath).catch(() => {
      throw new BlenderRunError('RESOURCE_INVALID', `${label} must be an existing regular file`);
    });
    if (stats.isSymbolicLink() || !stats.isFile()) {
      throw new BlenderRunError('RESOURCE_INVALID', `${label} must be an existing regular file`);
    }
    const actualPath = await realpath(lexicalPath);
    if (!contained(root, actualPath)) {
      throw new BlenderRunError('RESOURCE_INVALID', `${label} resolves outside the repository`);
    }
    return actualPath;
  }

  private async resolveContainedOutput(root: string, path: string): Promise<string> {
    const outputPath = resolve(path);
    if (!contained(root, outputPath)) {
      throw new BlenderRunError('RESOURCE_INVALID', 'output directory must remain inside the repository');
    }
    const pathFromRoot = relative(root, outputPath).split(sep);
    let current = root;
    for (const segment of pathFromRoot) {
      current = join(current, segment);
      const stats = await lstat(current).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      });
      if (!stats) break;
      if (stats.isSymbolicLink()) {
        throw new BlenderRunError('RESOURCE_INVALID', 'output directory may not traverse a symlink');
      }
    }
    return outputPath;
  }
}
