import { cp, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  BlenderRunError,
  type BlenderRunRequest,
  type BlenderRunResult,
  type BlenderRunnerLike
} from '../src/blender-runner.js';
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
    await expect(ownedBuildDirectories(fixture.repositoryRoot, fixture.projectId)).resolves.toEqual([]);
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

  it('returns only the requested artifact for export_glb and render_preview', async () => {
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

    const glb = await service.exportGlb(fixture.projectId);
    const preview = await service.renderPreview(fixture.projectId);

    expect(glb.artifacts).toEqual([`build/${fixture.projectId}/${glb.buildId}/house.glb`]);
    expect(preview.artifacts).toEqual([`build/${fixture.projectId}/${preview.buildId}/preview.png`]);
  });

  it('keeps warning calculation consistent across validate, build, export, render, and latest status', async () => {
    const fixture = await serviceFixture();
    const warningHouse = JSON.parse(await readFile(fixture.housePath, 'utf8'));
    warningHouse.rooms[0].polygon = [
      { x: -2, z: -2 },
      { x: 2.04, z: -2 },
      { x: 2.04, z: 2 },
      { x: -2, z: 2 }
    ];
    warningHouse.walls = [
      { ...warningHouse.walls[0], id: 'wall-1', start: { x: -2, z: -2 }, end: { x: 2.04, z: -2 } },
      { ...warningHouse.walls[0], id: 'wall-2', start: { x: 2.04, z: -2 }, end: { x: 2.04, z: 2 } },
      { ...warningHouse.walls[0], id: 'wall-3', start: { x: 2.04, z: 2 }, end: { x: -2, z: 2 } },
      { ...warningHouse.walls[0], id: 'wall-4', start: { x: -2, z: 2 }, end: { x: -2, z: -2 } }
    ];
    warningHouse.furniture = [{
      id: 'chair-warning',
      catalogId: 'chair',
      roomId: 'room-1',
      position: { x: 2.05, y: 0, z: 0 },
      rotationY: 0,
      scale: { x: 1, y: 1, z: 1 }
    }];
    await writeFile(fixture.housePath, `${JSON.stringify(warningHouse, null, 2)}\n`);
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
    const expectedWarnings = [
      'AREA_DEVIATION|entityId=safe-project|expectedArea=16.0000|actualArea=16.1600|relativeDiff=0.0100',
      'FURNITURE_OUTSIDE_ROOM|entityId=chair-warning|roomId=room-1|outsidePoints=1|maxOutsideDistance=0.0100'
    ];

    await expect(service.validateHouse(fixture.projectId)).resolves.toEqual({
      projectId: fixture.projectId,
      warnings: expectedWarnings
    });
    await expect(service.buildHouse(fixture.projectId)).resolves.toMatchObject({
      projectId: fixture.projectId,
      warnings: expectedWarnings
    });
    await expect(service.exportGlb(fixture.projectId)).resolves.toMatchObject({
      projectId: fixture.projectId,
      warnings: expectedWarnings
    });
    await expect(service.renderPreview(fixture.projectId)).resolves.toMatchObject({
      projectId: fixture.projectId,
      warnings: expectedWarnings
    });
    await expect(service.getBuildStatus(fixture.projectId)).resolves.toMatchObject({
      projectId: fixture.projectId,
      warnings: expectedWarnings
    });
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

  it.each([
    ['BLENDER_FAILED', 'non-zero exit'],
    ['BUILD_TIMEOUT', 'timeout']
  ] as const)('cleans the UUID staging directory after %s', async (code, message) => {
    const fixture = await serviceFixture();
    const runner: BlenderRunnerLike = {
      async run(request) {
        await writeFile(join(request.outputDir, 'partial.tmp'), 'partial');
        throw new BlenderRunError(code, message);
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    await expect(service.buildHouse(fixture.projectId)).rejects.toMatchObject({ code });
    await expect(ownedBuildDirectories(fixture.repositoryRoot, fixture.projectId)).resolves.toEqual([]);
  });

  it('passes an immutable validated snapshot to Blender when the source house changes after validation', async () => {
    const fixture = await serviceFixture('Validated snapshot');
    let capturedInput = '';
    let runnerInputPath = '';
    const runner: BlenderRunnerLike = {
      async run(request) {
        runnerInputPath = request.inputPath;
        await writeFile(fixture.housePath, '{"invalid":"replacement"}\n');
        capturedInput = await readFile(request.inputPath, 'utf8');
        await writeValidArtifacts(request, fixture.projectId);
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner
    });

    await service.buildHouse(fixture.projectId);

    expect(runnerInputPath).not.toBe(fixture.housePath);
    expect(JSON.parse(capturedInput).project.name).toBe('Validated snapshot');
  });

  it.each(['after-public-installed', 'after-latest-installed'] as const)(
    'restores previous latest and public artifacts when transaction failure is injected %s',
    async (failurePoint) => {
      const fixture = await serviceFixture();
      const previous = await installPreviousPublication(fixture.repositoryRoot, fixture.projectId);
      const runner: BlenderRunnerLike = {
        async run(request) {
          await writeValidArtifacts(request, fixture.projectId);
          return successResult();
        }
      };
      const service = new BuildService({
        repositoryRoot: fixture.repositoryRoot,
        projectStore: fixture.store,
        blenderRunner: runner,
        transactionCheckpoint(point) {
          if (point === failurePoint) throw new Error(`injected ${point}`);
        }
      });

      await expect(service.buildHouse(fixture.projectId)).rejects.toThrow(`injected ${failurePoint}`);
      await expect(readFile(previous.latestPath, 'utf8')).resolves.toBe(previous.latestBytes);
      await expect(readFile(previous.publicGlbPath, 'utf8')).resolves.toBe('previous glb');
      await expect(readFile(previous.publicManifestPath, 'utf8')).resolves.toBe(previous.publicManifestBytes);
      await expect(ownedBuildDirectories(fixture.repositoryRoot, fixture.projectId)).resolves.toEqual([]);
    }
  );

  it('keeps the previous publication intact when latest backup fsync fails', async () => {
    const fixture = await serviceFixture();
    const previous = await installPreviousPublication(fixture.repositoryRoot, fixture.projectId);
    const runner: BlenderRunnerLike = {
      async run(request) {
        await writeValidArtifacts(request, fixture.projectId);
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner,
      transactionCheckpoint(point) {
        if (point === 'before-latest-backup-fsync') {
          throw new Error('injected latest backup fsync failure');
        }
      }
    });

    await expect(service.buildHouse(fixture.projectId)).rejects.toThrow(
      'injected latest backup fsync failure'
    );
    await expect(readFile(previous.latestPath, 'utf8')).resolves.toBe(previous.latestBytes);
    await expect(readFile(previous.publicGlbPath, 'utf8')).resolves.toBe('previous glb');
    await expect(readFile(previous.publicManifestPath, 'utf8')).resolves.toBe(
      previous.publicManifestBytes
    );
    const buildEntries = await readdir(dirname(previous.latestPath));
    expect(
      buildEntries.filter((entry) => entry.includes('backup') || entry.includes('.tmp-'))
    ).toEqual([]);
    expect(buildEntries).not.toContain('.publish-journal.json');
    await expect(ownedBuildDirectories(fixture.repositoryRoot, fixture.projectId)).resolves.toEqual([]);
  });

  it('publishes the already-validated bytes even if artifact paths change before publication', async () => {
    const fixture = await serviceFixture();
    let outputDir = '';
    let validatedGlb = Buffer.alloc(0);
    const runner: BlenderRunnerLike = {
      async run(request) {
        outputDir = request.outputDir;
        await writeValidArtifacts(request, fixture.projectId);
        validatedGlb = await readFile(join(outputDir, 'house.glb'));
        return successResult();
      }
    };
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: runner,
      async transactionCheckpoint(point) {
        if (point === 'after-artifacts-validated') {
          await writeFile(join(outputDir, 'house.glb'), 'untrusted replacement');
        }
      }
    });

    await service.buildHouse(fixture.projectId);

    await expect(
      readFile(join(fixture.repositoryRoot, 'public', 'models', fixture.projectId, 'house.glb'))
    ).resolves.toEqual(validatedGlb);
  });

  it('recovers a journal left after public and latest were installed by a crashed service', async () => {
    const fixture = await serviceFixture();
    const previous = await installPreviousPublication(fixture.repositoryRoot, fixture.projectId);
    const buildId = '11111111-1111-4111-8111-111111111111';
    const projectBuildRoot = join(fixture.repositoryRoot, 'build', fixture.projectId);
    const modelsRoot = join(fixture.repositoryRoot, 'public', 'models');
    const publicDir = join(modelsRoot, fixture.projectId);
    const publicBackupName = `.${fixture.projectId}.${buildId}.backup`;
    const latestBackupName = `latest.json.backup-${buildId}`;
    await writeFile(join(projectBuildRoot, latestBackupName), previous.latestBytes);
    await mkdir(join(projectBuildRoot, buildId));
    await rename(publicDir, join(modelsRoot, publicBackupName));
    await mkdir(publicDir);
    await writeFile(join(publicDir, 'house.glb'), 'crashed new glb');
    await writeFile(join(publicDir, 'manifest.json'), '{"buildId":"crashed"}\n');
    await writeFile(previous.latestPath, JSON.stringify({
      projectId: fixture.projectId,
      buildId,
      status: 'success',
      warnings: [],
      artifacts: []
    }));
    await writeFile(join(projectBuildRoot, '.publish-journal.json'), JSON.stringify({
      version: 1,
      projectId: fixture.projectId,
      buildId,
      hadPreviousPublic: true,
      hadPreviousLatest: true,
      publicBackupName,
      publicStagingName: `.${fixture.projectId}.${buildId}.staging`,
      latestBackupName,
      stagingName: `${buildId}.staging`,
      finalizingName: `${buildId}.finalizing`,
      finalName: buildId
    }));
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: { async run() { return successResult(); } }
    });

    const recovered = await service.getBuildStatus(fixture.projectId);

    expect(recovered?.buildId).toBe('previous-build');
    await expect(readFile(previous.publicGlbPath, 'utf8')).resolves.toBe('previous glb');
    await expect(readFile(previous.publicManifestPath, 'utf8')).resolves.toBe(previous.publicManifestBytes);
    await expect(readFile(join(projectBuildRoot, '.publish-journal.json'), 'utf8')).rejects.toThrow();
    await expect(ownedBuildDirectories(fixture.repositoryRoot, fixture.projectId)).resolves.toEqual([]);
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

  it('rejects a house.json symlink through validateHouse without leaking the outside file contents', async () => {
    const fixture = await serviceFixture();
    const outsideRoot = await mkdtemp(join(tmpdir(), 'oh-my-home-outside-house-'));
    const outsideHousePath = join(outsideRoot, 'outside-house.json');
    await writeFile(outsideHousePath, `${JSON.stringify({
      schemaVersion: '1.0.0',
      project: { id: fixture.projectId, name: 'Outside secret house', expectedArea: 16 },
      units: 'meters',
      coordinateSystem: 'Y_UP_RIGHT_HANDED',
      defaults: { wallHeight: 2.8, wallThickness: 0.2, doorHeight: 2.1 },
      materials: [],
      rooms: [],
      walls: [],
      doors: [],
      windows: [],
      furniture: []
    }, null, 2)}\n`);
    await rm(fixture.housePath);
    await symlink(outsideHousePath, fixture.housePath);
    const service = new BuildService({
      repositoryRoot: fixture.repositoryRoot,
      projectStore: fixture.store,
      blenderRunner: { async run() { return successResult(); } }
    });

    await expect(service.validateHouse(fixture.projectId)).rejects.toThrow(/house|regular|symbolic|unsafe/i);
    await expect(service.validateHouse(fixture.projectId)).rejects.not.toThrow(
      /Outside secret house|outside-house\.json/
    );
  });
});

async function ownedBuildDirectories(repositoryRoot: string, projectId: string): Promise<string[]> {
  const root = join(repositoryRoot, 'build', projectId);
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries
      .filter((entry) =>
        entry.isDirectory() && /^[0-9a-f-]{36}(?:\.staging|\.finalizing)?$/.test(entry.name)
      )
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

async function installPreviousPublication(repositoryRoot: string, projectId: string) {
  const latestPath = join(repositoryRoot, 'build', projectId, 'latest.json');
  const publicGlbPath = join(repositoryRoot, 'public', 'models', projectId, 'house.glb');
  const publicManifestPath = join(repositoryRoot, 'public', 'models', projectId, 'manifest.json');
  const latestBytes = `${JSON.stringify({
    projectId,
    buildId: 'previous-build',
    status: 'success',
    warnings: [],
    artifacts: [`build/${projectId}/previous-build/house.glb`]
  }, null, 2)}\n`;
  const publicManifestBytes = '{"buildId":"previous-build"}\n';
  await mkdir(dirname(latestPath), { recursive: true });
  await mkdir(dirname(publicGlbPath), { recursive: true });
  await writeFile(latestPath, latestBytes);
  await writeFile(publicGlbPath, 'previous glb');
  await writeFile(publicManifestPath, publicManifestBytes);
  return { latestPath, publicGlbPath, publicManifestPath, latestBytes, publicManifestBytes };
}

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
