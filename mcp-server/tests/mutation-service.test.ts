import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import type { HouseDocument, Wall } from '../src/domain/types.js';
import { MutationService } from '../src/mutation-service.js';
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

const createService = async (): Promise<{ root: string; service: MutationService; store: ProjectStore }> => {
  const root = await mkdtemp(join(tmpdir(), 'oh-my-home-mutation-service-'));
  temporaryRoots.push(root);
  const store = new ProjectStore(root);
  await mkdir(store.resolveProjectDir('safe-project'), { recursive: true });
  await store.writeHouseAtomic('safe-project', validHouse());
  return { root, service: new MutationService(store), store };
};

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('MutationService', () => {
  it('adds an entity and returns its project, id, and warnings', async () => {
    const { service, store } = await createService();

    await expect(service.addMaterial('safe-project', {
      id: 'wall-paint', name: 'Wall paint', baseColor: '#F0F0F0', roughness: 0.8, metalness: 0, opacity: 1, transmission: 0
    })).resolves.toEqual({ projectId: 'safe-project', entityId: 'wall-paint', warnings: [] });
    await expect(store.readHouse('safe-project')).resolves.toEqual(expect.objectContaining({
      materials: expect.arrayContaining([expect.objectContaining({ id: 'wall-paint' })])
    }));
  });

  it('returns candidate warnings for a furniture position that drifts just outside its room', async () => {
    const { service, store } = await createService();

    await expect(service.addFurniture('safe-project', {
      id: 'chair-warning',
      catalogId: 'chair',
      roomId: 'room-1',
      position: { x: 4.01, y: 0, z: 2 },
      rotationY: 0,
      scale: { x: 1, y: 1, z: 1 }
    })).resolves.toEqual({
      projectId: 'safe-project',
      entityId: 'chair-warning',
      warnings: [
        'FURNITURE_OUTSIDE_ROOM|entityId=chair-warning|roomId=room-1|outsidePoints=1|maxOutsideDistance=0.0100'
      ]
    });
    await expect(store.readHouse('safe-project')).resolves.toEqual(expect.objectContaining({
      furniture: expect.arrayContaining([expect.objectContaining({ id: 'chair-warning' })])
    }));
  });

  it('rejects a duplicate entity id with a reference issue without changing the house', async () => {
    const { root, service } = await createService();
    const housePath = join(root, 'safe-project', 'house.json');
    const before = await readFile(housePath, 'utf8');

    await expect(service.createDoor('safe-project', {
      id: 'wall-1', wallId: 'wall-1', offset: 1, width: 0.9, height: 2.1, hinge: 'left', swingDegrees: 90
    })).rejects.toMatchObject({ issues: [expect.objectContaining({ code: 'REFERENCE_INVALID', entityId: 'wall-1' })] });
    await expect(readFile(housePath, 'utf8')).resolves.toBe(before);
  });

  it('does not persist a geometry-invalid mutation', async () => {
    const { root, service } = await createService();
    const housePath = join(root, 'safe-project', 'house.json');
    const before = await readFile(housePath, 'utf8');

    await expect(service.createWindow('safe-project', {
      id: 'window-1', wallId: 'wall-1', offset: 3.8, width: 1, height: 1.2, sillHeight: 0.8
    })).rejects.toMatchObject({ issues: [expect.objectContaining({ code: 'GEOMETRY_INVALID', entityId: 'window-1' })] });
    await expect(readFile(housePath, 'utf8')).resolves.toBe(before);
  });

  it.each([
    ['createRoom', 'room-2', { id: 'room-2', name: 'Study', purpose: 'study', floorMaterialId: 'floor', polygon: [{ x: 0.5, z: 0.5 }, { x: 1.5, z: 0.5 }, { x: 1.5, z: 1.5 }, { x: 0.5, z: 1.5 }] }],
    ['createWall', 'wall-5', { id: 'wall-5', start: { x: 1, z: 1 }, end: { x: 2, z: 1 }, thickness: 0.2, height: 2.8, exterior: false }],
    ['createDoor', 'door-1', { id: 'door-1', wallId: 'wall-1', offset: 1, width: 0.9, height: 2.1, hinge: 'left', swingDegrees: 90 }],
    ['createWindow', 'window-1', { id: 'window-1', wallId: 'wall-2', offset: 1, width: 1, height: 1.2, sillHeight: 0.8 }],
    ['addFurniture', 'chair-1', { id: 'chair-1', catalogId: 'chair', roomId: 'room-1', position: { x: 1, y: 0, z: 1 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } }]
  ] as const)('%s persists a valid entity', async (method, entityId, entity) => {
    const { service } = await createService();

    const result = await service[method]('safe-project', entity);

    expect(result).toEqual({ projectId: 'safe-project', entityId, warnings: [] });
  });
});
