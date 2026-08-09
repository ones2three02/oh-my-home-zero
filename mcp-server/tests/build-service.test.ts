import { cp, mkdtemp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { BlenderRunRequest, BlenderRunResult, BlenderRunnerLike } from '../src/blender-runner.js';
import { BuildService } from '../src/build-service.js';
import { ProjectStore } from '../src/project-store.js';

const validHousePath = fileURLToPath(new URL('./fixtures/minimal-valid-house.json', import.meta.url));

async function serviceFixture(projectName = 'Test House') {
  const repositoryRoot = await mkdtemp(join(tmpdir(), 'oh-my-home-build-'));
  const projectId = 'safe-project';
  const housePath = join(repositoryRoot, 'examples', projectId, 'house.json');
  await mkdir(dirname(housePath), { recursive: true });
  const house = JSON.parse(await readFile(validHousePath, 'utf8'));
  house.project.id = projectId;
  house.project.name = projectName;
  house.walls = [
    { ...house.walls[0], id: 'wall-1', start: { x: -2, z: -2 }, end: { x: 2, z: -2 } },
    { ...house.walls[0], id: 'wall-2', start: { x: 2, z: -2 }, end: { x: 2, z: 2 } },
    { ...house.walls[0], id: 'wall-3', start: { x: 2, z: 2 }, end: { x: -2, z: 2 } },
    { ...house.walls[0], id: 'wall-4', start: { x: -2, z: 2 }, end: { x: -2, z: -2 } }
  ];
  await writeFile(housePath, `${JSON.stringify(house, null, 2)}\n`);
  return {
    repositoryRoot,
    projectId,
    housePath,
    store: new ProjectStore(join(repositoryRoot, 'examples'))
  };
}

const successResult = (): BlenderRunResult => ({
  exitCode: 0,
  stdout: '',
  stderr: '',
  durationMs: 1
});

describe('BuildService', () => {
  it('returns BUILD_BUSY while another build holds the same project lock', async () => {
    const fixture = await serviceFixture();
    let release!: () => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runner: BlenderRunnerLike = {
      async run(request) {
        markStarted();
        await blocked;
        await writeValidArtifacts(request, fixture.projectId);
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    const firstBuild = service.buildHouse(fixture.projectId);
    await started;
    await expect(service.buildHouse(fixture.projectId)).rejects.toMatchObject({ code: 'BUILD_BUSY' });
    release();
    await expect(firstBuild).resolves.toMatchObject({ projectId: fixture.projectId });
  });

  it('does not alter latest.json or public artifacts when staging validation fails', async () => {
    const fixture = await serviceFixture();
    const latestPath = join(fixture.repositoryRoot, 'build', fixture.projectId, 'latest.json');
    const publicGlbPath = join(fixture.repositoryRoot, 'public', 'models', fixture.projectId, 'house.glb');
    const publicManifestPath = join(fixture.repositoryRoot, 'public', 'models', fixture.projectId, 'manifest.json');
    await mkdir(dirname(latestPath), { recursive: true });
    await mkdir(dirname(publicGlbPath), { recursive: true });
    await writeFile(latestPath, '{"buildId":"previous"}\n');
    await writeFile(publicGlbPath, 'previous glb');
    await writeFile(publicManifestPath, '{"buildId":"previous"}\n');
    const runner: BlenderRunnerLike = {
      async run(request) {
        await mkdir(request.outputDir, { recursive: true });
        await writeFile(join(request.outputDir, 'house.glb'), Buffer.from('truncated'));
        await writeFile(join(request.outputDir, 'preview.png'), Buffer.from('preview'));
        await writeFile(join(request.outputDir, 'manifest.json'), '{"status":"success"}\n');
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    await expect(service.buildHouse(fixture.projectId)).rejects.toMatchObject({ code: 'EXPORT_INVALID' });
    await expect(readFile(latestPath, 'utf8')).resolves.toBe('{"buildId":"previous"}\n');
    await expect(readFile(publicGlbPath, 'utf8')).resolves.toBe('previous glb');
    await expect(readFile(publicManifestPath, 'utf8')).resolves.toBe('{"buildId":"previous"}\n');
  });

  it('publishes validated artifacts and atomically records the successful build', async () => {
    const fixture = await serviceFixture();
    const runner: BlenderRunnerLike = {
      async run(request) {
        await writeValidArtifacts(request, fixture.projectId);
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    const result = await service.buildHouse(fixture.projectId);

    expect(result.buildId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.artifacts).toEqual([
      `build/${fixture.projectId}/${result.buildId}/house.glb`,
      `build/${fixture.projectId}/${result.buildId}/preview.png`,
      `build/${fixture.projectId}/${result.buildId}/manifest.json`,
      `build/${fixture.projectId}/${result.buildId}/blender.log`
    ]);
    const latest = JSON.parse(
      await readFile(join(fixture.repositoryRoot, 'build', fixture.projectId, 'latest.json'), 'utf8')
    );
    expect(latest).toMatchObject({ projectId: fixture.projectId, buildId: result.buildId, status: 'success' });
    await expect(
      readFile(join(fixture.repositoryRoot, 'public', 'models', fixture.projectId, 'house.glb'))
    ).resolves.toEqual(await readFile(join(fixture.repositoryRoot, result.artifacts[0])));
  });

  it('validates the project before launching Blender', async () => {
    const fixture = await serviceFixture();
    await writeFile(fixture.housePath, '{"not":"a house"}\n');
    let launches = 0;
    const runner: BlenderRunnerLike = {
      async run() {
        launches += 1;
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    await expect(service.buildHouse(fixture.projectId)).rejects.toMatchObject({
      issues: expect.arrayContaining([expect.objectContaining({ code: 'SCHEMA_INVALID' })])
    });
    expect(launches).toBe(0);
  });

  it('rejects a build-status project symlink instead of reading outside the repository', async () => {
    const fixture = await serviceFixture();
    const buildRoot = join(fixture.repositoryRoot, 'build');
    const outsideRoot = await mkdtemp(join(tmpdir(), 'oh-my-home-outside-status-'));
    await mkdir(buildRoot, { recursive: true });
    await writeFile(join(outsideRoot, 'latest.json'), JSON.stringify({
      projectId: fixture.projectId,
      buildId: 'outside-build',
      status: 'success',
      warnings: [],
      artifacts: []
    }));
    await symlink(outsideRoot, join(buildRoot, fixture.projectId), 'dir');
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: { async run() { return successResult(); } }
    });

    await expect(service.getBuildStatus(fixture.projectId)).rejects.toMatchObject({
      code: 'RESOURCE_INVALID'
    });
  });
});

async function writeValidArtifacts(request: BlenderRunRequest, projectId: string): Promise<void> {
  const fixtureDir = await mkdtemp(join(tmpdir(), 'oh-my-home-valid-build-'));
  const executable = fileURLToPath(new URL('./fixtures/fake-blender.mjs', import.meta.url));
  const fakeInput = join(fixtureDir, 'house.json');
  const house = JSON.parse(await readFile(validHousePath, 'utf8'));
  house.project.id = projectId;
  house.walls = [
    { ...house.walls[0], id: 'wall-1', start: { x: -2, z: -2 }, end: { x: 2, z: -2 } },
    { ...house.walls[0], id: 'wall-2', start: { x: 2, z: -2 }, end: { x: 2, z: 2 } },
    { ...house.walls[0], id: 'wall-3', start: { x: 2, z: 2 }, end: { x: -2, z: 2 } },
    { ...house.walls[0], id: 'wall-4', start: { x: -2, z: 2 }, end: { x: -2, z: -2 } }
  ];
  await writeFile(fakeInput, JSON.stringify(house));
  const childProcess = await import('node:child_process');
  await new Promise<void>((resolvePromise, reject) => {
    const child = childProcess.spawn(executable, [
      '--factory-startup', '--background', '--python', 'fixed.py', '--',
      '--input', fakeInput, '--output', fixtureDir, '--build-id', request.buildId
    ]);
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`fixture exited ${code}`))));
  });
  await mkdir(request.outputDir, { recursive: true });
  await cp(fixtureDir, request.outputDir, { recursive: true });
}
