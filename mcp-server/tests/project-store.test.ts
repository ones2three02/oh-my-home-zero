import { access, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import type { HouseDocument, Wall } from '../src/domain/types.js';
import { ProjectStore } from '../src/project-store.js';

const temporaryRoots: string[] = [];

const validHouse = (): HouseDocument => {
  const walls: Wall[] = [
    { id: 'wall-1', start: { x: 0, z: 0 }, end: { x: 4, z: 0 }, thickness: 0.2, height: 2.8, exterior: true },
    { id: 'wall-2', start: { x: 4, z: 0 }, end: { x: 4, z: 4 }, thickness: 0.2, height: 2.8, exterior: true },
    { id: 'wall-3', start: { x: 4, z: 4 }, end: { x: 0, z: 4 }, thickness: 0.2, height: 2.8, exterior: true },
    { id: 'wall-4', start: { x: 0, z: 4 }, end: { x: 0, z: 0 }, thickness: 0.2, height: 2.8, exterior: true }
  ];
  return {
    schemaVersion: '1.0.0', project: { id: 'safe-project', name: 'Safe project', expectedArea: 16 }, units: 'meters', coordinateSystem: 'Y_UP_RIGHT_HANDED',
    defaults: { wallHeight: 2.8, wallThickness: 0.2, doorHeight: 2.1 },
    materials: [{ id: 'floor', name: 'Floor', baseColor: '#808080', roughness: 0.5, metalness: 0, opacity: 1, transmission: 0 }],
    rooms: [{ id: 'room-1', name: 'Room', purpose: 'living', floorMaterialId: 'floor', polygon: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] }],
    walls, doors: [], windows: [], furniture: []
  };
};

const createProjectsRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'oh-my-home-project-store-'));
  temporaryRoots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('ProjectStore', () => {
  it('rejects project traversal instead of resolving outside the projects root', async () => {
    const store = new ProjectStore(await createProjectsRoot());

    expect(() => store.resolveProjectDir('../outside')).toThrow(/projectId/i);
  });

  it('resolves a valid project only below the supplied projects root', async () => {
    const root = await createProjectsRoot();
    const store = new ProjectStore(root);
    const projectDirectory = store.resolveProjectDir('house-128');

    expect(relative(root, projectDirectory).startsWith('..')).toBe(false);
    expect(projectDirectory).toBe(join(root, 'house-128'));
  });

  it('rejects a project directory symlink instead of writing through it outside the projects root', async () => {
    const root = await createProjectsRoot();
    const outsideDirectory = await createProjectsRoot();
    const store = new ProjectStore(root);
    await symlink(outsideDirectory, store.resolveProjectDir('safe-project'), 'dir');

    await expect(store.writeHouseAtomic('safe-project', validHouse())).rejects.toThrow(/symlink|project/i);
    await expect(access(join(outsideDirectory, 'house.json'))).rejects.toThrow();
  });

  it('leaves the previously successful house bytes unchanged when validation fails', async () => {
    const root = await createProjectsRoot();
    const store = new ProjectStore(root);
    const projectDirectory = store.resolveProjectDir('safe-project');
    await mkdir(projectDirectory, { recursive: true });
    const original = '{"lastKnownGood":true}\n';
    await writeFile(join(projectDirectory, 'house.json'), original);
    const invalidHouse = validHouse();
    invalidHouse.walls[0].end = invalidHouse.walls[0].start;

    await expect(store.writeHouseAtomic('safe-project', invalidHouse)).rejects.toThrow(/validation/i);
    await expect(readFile(join(projectDirectory, 'house.json'), 'utf8')).resolves.toBe(original);
  });

  it('persists and reads a valid house document', async () => {
    const root = await createProjectsRoot();
    const store = new ProjectStore(root);
    await mkdir(store.resolveProjectDir('safe-project'), { recursive: true });
    const house = validHouse();

    await store.writeHouseAtomic('safe-project', house);

    await expect(store.readHouse('safe-project')).resolves.toEqual(house);
  });

  it('rejects a house.json symlink even when it points to valid JSON outside the projects root', async () => {
    const root = await createProjectsRoot();
    const outsideRoot = await createProjectsRoot();
    const store = new ProjectStore(root);
    const outsideHousePath = join(outsideRoot, 'outside-house.json');
    await mkdir(store.resolveProjectDir('safe-project'), { recursive: true });
    await writeFile(outsideHousePath, `${JSON.stringify(validHouse(), null, 2)}\n`);
    await rm(join(store.resolveProjectDir('safe-project'), 'house.json'), { force: true });
    await symlink(outsideHousePath, join(store.resolveProjectDir('safe-project'), 'house.json'));

    await expect(store.readHouse('safe-project')).rejects.toThrow(/house|regular|symbolic|resource|unsafe/i);
  });

  it('persists the snapshot that was validated before the first await', async () => {
    const root = await createProjectsRoot();
    const store = new ProjectStore(root);
    await mkdir(store.resolveProjectDir('safe-project'), { recursive: true });
    const house = validHouse();

    const write = store.writeHouseAtomic('safe-project', house);
    house.project.name = 'Mutated after write started';
    await write;

    await expect(store.readHouse('safe-project')).resolves.toEqual(expect.objectContaining({
      project: expect.objectContaining({ name: 'Safe project' })
    }));
  });
});
