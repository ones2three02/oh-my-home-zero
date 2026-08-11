import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MAX_GLB_BYTES, validateBuildArtifacts } from '../src/artifact-validator.js';

const sha256 = (value: Buffer): string => createHash('sha256').update(value).digest('hex');

async function artifactFixture() {
  const outputDir = await mkdtemp(join(tmpdir(), 'oh-my-home-artifacts-'));
  const glb = Buffer.alloc(12);
  glb.write('glTF', 0, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  const preview = Buffer.from('\x89PNG\r\n\x1a\n', 'binary');
  const manifest = {
    schemaVersion: '1.0.0',
    projectId: 'safe-project',
    buildId: 'safe-build',
    status: 'success',
    blenderVersion: '4.5.0',
    startedAt: '2026-08-09T00:00:00.000Z',
    finishedAt: '2026-08-09T00:00:01.000Z',
    stats: { meshCount: 1, materialCount: 1, triangleCount: 12 },
    bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } },
    hashes: { 'house.glb': sha256(glb), 'preview.png': sha256(preview) }
  };
  await mkdir(outputDir, { recursive: true });
  await writeFile(join(outputDir, 'house.glb'), glb);
  await writeFile(join(outputDir, 'preview.png'), preview);
  await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(join(outputDir, 'blender.log'), 'build complete\n');
  return { outputDir, glb, preview, manifest };
}

const validate = (outputDir: string) =>
  validateBuildArtifacts(outputDir, { projectId: 'safe-project', buildId: 'safe-build' });

describe('validateBuildArtifacts', () => {
  it('returns EXPORT_INVALID for a truncated GLB header', async () => {
    const fixture = await artifactFixture();
    await writeFile(join(fixture.outputDir, 'house.glb'), fixture.glb.subarray(0, 8));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'house.glb' })])
    );
  });

  it('returns EXPORT_INVALID for invalid GLB magic', async () => {
    const fixture = await artifactFixture();
    const invalid = Buffer.from(fixture.glb);
    invalid.write('nope', 0, 'ascii');
    await writeFile(join(fixture.outputDir, 'house.glb'), invalid);

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'house.glb' })])
    );
  });

  it('returns EXPORT_INVALID when manifest hashes do not match the artifact bytes', async () => {
    const fixture = await artifactFixture();
    const mismatched = structuredClone(fixture.manifest);
    mismatched.hashes['house.glb'] = '0'.repeat(64);
    await writeFile(join(fixture.outputDir, 'manifest.json'), JSON.stringify(mismatched));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'manifest.json#/hashes/house.glb' })])
    );
  });

  it('returns EXPORT_INVALID when the GLB declared byte length is wrong', async () => {
    const fixture = await artifactFixture();
    const invalid = Buffer.from(fixture.glb);
    invalid.writeUInt32LE(24, 8);
    await writeFile(join(fixture.outputDir, 'house.glb'), invalid);

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'house.glb' })])
    );
  });

  it('returns EXPORT_INVALID unless manifest status is success', async () => {
    const fixture = await artifactFixture();
    const failed = structuredClone(fixture.manifest);
    failed.status = 'failed';
    await writeFile(join(fixture.outputDir, 'manifest.json'), JSON.stringify(failed));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'manifest.json#/status' })])
    );
  });

  it('returns EXPORT_INVALID when the manifest exceeds the triangle budget', async () => {
    const fixture = await artifactFixture();
    const oversized = structuredClone(fixture.manifest);
    oversized.stats.triangleCount = 150_001;
    await writeFile(join(fixture.outputDir, 'manifest.json'), JSON.stringify(oversized));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'EXPORT_INVALID', path: 'manifest.json#/stats/triangleCount' })
      ])
    );
  });

  it('returns EXPORT_INVALID for a GLB over 20 MB', async () => {
    const fixture = await artifactFixture();
    const oversized = Buffer.alloc(MAX_GLB_BYTES + 1);
    oversized.write('glTF', 0, 'ascii');
    oversized.writeUInt32LE(2, 4);
    oversized.writeUInt32LE(oversized.length, 8);
    await writeFile(join(fixture.outputDir, 'house.glb'), oversized);

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'house.glb' })])
    );
  });

  it('returns no issues for a valid GLB and matching successful manifest', async () => {
    const fixture = await artifactFixture();

    await expect(validate(fixture.outputDir)).resolves.toEqual([]);
  });

  it('rejects a symlinked artifact instead of reading outside the staging directory', async () => {
    const fixture = await artifactFixture();
    const outsidePath = join(await mkdtemp(join(tmpdir(), 'oh-my-home-outside-artifact-')), 'house.glb');
    await writeFile(outsidePath, fixture.glb);
    await rm(join(fixture.outputDir, 'house.glb'));
    await symlink(outsidePath, join(fixture.outputDir, 'house.glb'));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'house.glb' })])
    );
  });

  it('returns EXPORT_INVALID when blender.log is missing', async () => {
    const fixture = await artifactFixture();
    await rm(join(fixture.outputDir, 'blender.log'));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'blender.log' })])
    );
  });

  it('returns EXPORT_INVALID when blender.log is a symlink', async () => {
    const fixture = await artifactFixture();
    const outsidePath = join(await mkdtemp(join(tmpdir(), 'oh-my-home-outside-log-')), 'blender.log');
    await writeFile(outsidePath, 'outside log\n');
    await rm(join(fixture.outputDir, 'blender.log'));
    await symlink(outsidePath, join(fixture.outputDir, 'blender.log'));

    await expect(validate(fixture.outputDir)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'EXPORT_INVALID', path: 'blender.log' })])
    );
  });
});
