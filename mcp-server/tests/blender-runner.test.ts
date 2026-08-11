import { chmod, mkdtemp, mkdir, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BlenderRunError, BlenderRunner } from '../src/blender-runner.js';

const fixtureExecutable = fileURLToPath(new URL('./fixtures/fake-blender.mjs', import.meta.url));

async function runnerFixture() {
  const repositoryRoot = await realpath(await mkdtemp(join(tmpdir(), 'oh-my-home-runner-')));
  const inputPath = join(repositoryRoot, 'examples', 'safe-project', 'house.json');
  const outputDir = join(repositoryRoot, 'build', 'safe-project', 'test.staging');
  const buildScriptPath = join(repositoryRoot, 'blender', 'build_house.py');
  await mkdir(dirname(inputPath), { recursive: true });
  await mkdir(dirname(buildScriptPath), { recursive: true });
  await writeFile(inputPath, '{}\n');
  await writeFile(buildScriptPath, '# fixed build entrypoint\n');
  await chmod(fixtureExecutable, 0o755);
  return {
    repositoryRoot,
    inputPath,
    outputDir,
    buildScriptPath,
    runner: new BlenderRunner({
      blenderBinary: fixtureExecutable,
      repositoryRoot
    })
  };
}

describe('BlenderRunner', () => {
  it('spawns the pre-resolved executable with only fixed Blender and controlled build arguments', async () => {
    const fixture = await runnerFixture();

    const result = await fixture.runner.run({
      projectId: 'safe-project',
      buildId: 'safe-build',
      inputPath: fixture.inputPath,
      outputDir: fixture.outputDir,
      timeoutMs: 2_000
    });

    const argsLine = result.stdout.split('\n').find((line) => line.startsWith('ARGS '));
    expect(argsLine).toBeDefined();
    expect(JSON.parse(argsLine!.slice(5))).toEqual([
      '--factory-startup',
      '--background',
      '--python',
      fixture.buildScriptPath,
      '--',
      '--input',
      fixture.inputPath,
      '--output',
      fixture.outputDir,
      '--build-id',
      'safe-build'
    ]);
    expect(result.stdout).toContain('fake blender stdout');
    expect(result.stderr).toContain('fake blender stderr');
    expect(result.exitCode).toBe(0);
  });

  it('rejects request paths that escape the repository before spawning', async () => {
    const fixture = await runnerFixture();

    await expect(
      fixture.runner.run({
        projectId: 'safe-project',
        buildId: 'safe-build',
        inputPath: resolve(fixture.repositoryRoot, '..', 'outside.json'),
        outputDir: fixture.outputDir,
        timeoutMs: 2_000
      })
    ).rejects.toMatchObject({ code: 'RESOURCE_INVALID' });
  });

  it('kills a timed-out process and returns BUILD_TIMEOUT', async () => {
    const fixture = await runnerFixture();

    await expect(
      fixture.runner.run({
        projectId: 'safe-project',
        buildId: 'timeout',
        inputPath: fixture.inputPath,
        outputDir: fixture.outputDir,
        timeoutMs: 50
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<BlenderRunError>>({
        code: 'BUILD_TIMEOUT'
      })
    );
  });

  it('maps a non-zero executable result to BLENDER_FAILED without merging stderr into stdout', async () => {
    const fixture = await runnerFixture();

    await expect(
      fixture.runner.run({
        projectId: 'safe-project',
        buildId: 'fail',
        inputPath: fixture.inputPath,
        outputDir: fixture.outputDir,
        timeoutMs: 2_000
      })
    ).rejects.toMatchObject({
      code: 'BLENDER_FAILED',
      exitCode: 7,
      stdout: expect.stringContaining('fake blender stdout'),
      stderr: expect.stringContaining('fake blender stderr')
    });
  });
});
