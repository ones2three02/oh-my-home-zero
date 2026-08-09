#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
process.stdout.write(`ARGS ${JSON.stringify(args)}\n`);
process.stdout.write('fake blender stdout\n');
process.stderr.write('fake blender stderr\n');

const separator = args.indexOf('--');
const scriptArgs = separator >= 0 ? args.slice(separator + 1) : [];
const valueFor = (flag) => {
  const index = scriptArgs.indexOf(flag);
  return index >= 0 ? scriptArgs[index + 1] : undefined;
};

const inputPath = valueFor('--input');
const outputDir = valueFor('--output');
const buildId = valueFor('--build-id');

if (buildId === 'timeout') {
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 60_000));
}
if (buildId === 'fail') {
  process.exitCode = 7;
} else if (inputPath && outputDir && buildId) {
  const house = JSON.parse(await readFile(resolve(inputPath), 'utf8'));
  if (!house.project) {
    process.exitCode = 0;
  } else {
  if (house.project.name === 'slow') {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  await mkdir(resolve(outputDir), { recursive: true });
  const glb = Buffer.alloc(12);
  glb.write('glTF', 0, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  const preview = Buffer.from('\x89PNG\r\n\x1a\n', 'binary');
  await writeFile(resolve(outputDir, 'house.glb'), glb);
  await writeFile(resolve(outputDir, 'preview.png'), preview);
  const sha256 = (value) => createHash('sha256').update(value).digest('hex');
  const manifest = {
    schemaVersion: house.schemaVersion,
    projectId: house.project.id,
    buildId,
    status: 'success',
    blenderVersion: 'fake-4.5',
    startedAt: '2026-08-09T00:00:00.000Z',
    finishedAt: '2026-08-09T00:00:01.000Z',
    stats: { meshCount: 1, materialCount: 1, triangleCount: 1 },
    bounds: {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 1, y: 1, z: 1 }
    },
    hashes: {
      'house.glb': sha256(glb),
      'preview.png': sha256(preview)
    }
  };
  await writeFile(resolve(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(resolve(outputDir, 'blender.log'), 'fake build complete\n');
  }
}
