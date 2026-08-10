import * as THREE from 'three';
import { describe, expect, test, vi } from 'vitest';

import { HouseLoader } from '../HouseLoader.js';

function makeGltf(scene) {
  return {
    scene,
    scenes: [scene],
    animations: [],
    cameras: [],
    asset: { version: '2.0' },
    parser: {},
    userData: {}
  };
}

function makeEntity({ entityId, entityType = 'furniture', roomId, x = 0 }) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
  mesh.position.x = x;
  mesh.userData = { entityId, entityType, roomId };
  return mesh;
}

function makeHouse() {
  const gltfScene = new THREE.Group();
  gltfScene.name = 'BlenderScene';

  const wrapper = new THREE.Group();
  wrapper.name = 'ExportWrapper';
  gltfScene.add(wrapper);

  const houseRoot = new THREE.Group();
  houseRoot.name = 'HouseRoot';
  houseRoot.position.x = 10;
  wrapper.add(houseRoot);

  houseRoot.add(makeEntity({ entityId: 'sofa-living', roomId: 'living', x: -3 }));
  houseRoot.add(makeEntity({ entityId: 'table-living', roomId: 'living', x: 0 }));
  houseRoot.add(makeEntity({ entityId: 'lamp-living', entityType: 'device', roomId: 'living', x: 3 }));
  houseRoot.add(makeEntity({ entityId: 'bed-master', roomId: 'master_bed', x: 8 }));

  return { gltfScene, houseRoot };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function makeSingleEntityHouse({ entityId, roomId, rootX }) {
  const gltfScene = new THREE.Group();
  const houseRoot = new THREE.Group();
  houseRoot.name = 'HouseRoot';
  houseRoot.position.x = rootX;
  houseRoot.add(makeEntity({ entityId, roomId }));
  gltfScene.add(houseRoot);
  return { gltfScene, houseRoot };
}

describe('HouseLoader', () => {
  test('indexes nested HouseRoot metadata and computes room world bounds', async () => {
    const targetScene = new THREE.Scene();
    const { gltfScene, houseRoot } = makeHouse();
    const loader = new HouseLoader(targetScene, {
      loadAsync: vi.fn().mockResolvedValue(makeGltf(gltfScene))
    });

    const loadedRoot = await loader.load('/models/house-128/house.glb');

    expect(loadedRoot).toBe(houseRoot);
    expect(targetScene.children).toContain(houseRoot);
    expect(loader.getEntity('sofa-living').userData.entityType).toBe('furniture');
    expect(loader.getEntityObjects().size).toBe(4);
    expect(loader.getRoomObjects('living')).toHaveLength(3);

    const livingBounds = loader.getRoomBounds('living');
    expect(livingBounds.isEmpty()).toBe(false);
    expect(livingBounds.min.toArray()).toEqual([6, -1, -1]);
    expect(livingBounds.max.toArray()).toEqual([14, 1, 1]);
    expect(loader.getModelBounds().min.toArray()).toEqual([6, -1, -1]);
    expect(loader.getModelBounds().max.toArray()).toEqual([19, 1, 1]);
    expect(houseRoot.userData.loaded).toBe(true);
  });

  test('replaces the previous root and rebuilds metadata indexes on reload', async () => {
    const targetScene = new THREE.Scene();
    const first = makeHouse();
    const secondScene = new THREE.Group();
    const secondRoot = new THREE.Group();
    secondRoot.name = 'HouseRoot';
    secondRoot.add(makeEntity({ entityId: 'desk-office', roomId: 'office' }));
    secondScene.add(secondRoot);

    const gltfLoader = {
      loadAsync: vi.fn()
        .mockResolvedValueOnce(makeGltf(first.gltfScene))
        .mockResolvedValueOnce(makeGltf(secondScene))
    };
    const loader = new HouseLoader(targetScene, gltfLoader);

    await loader.load('/first.glb');
    await loader.load('/second.glb');

    expect(targetScene.children).not.toContain(first.houseRoot);
    expect(targetScene.children).toContain(secondRoot);
    expect(loader.getEntity('sofa-living')).toBeUndefined();
    expect(loader.getEntity('desk-office')).toBe(secondRoot.children[0]);
    expect(loader.getRoomObjects('living')).toEqual([]);
    expect(loader.getRoomObjects('office')).toEqual([secondRoot.children[0]]);
  });

  test('keeps the latest request published when an earlier load finishes last', async () => {
    const targetScene = new THREE.Scene();
    const firstDeferred = deferred();
    const secondDeferred = deferred();
    const first = makeSingleEntityHouse({
      entityId: 'sofa-stale',
      roomId: 'living',
      rootX: 10
    });
    const second = makeSingleEntityHouse({
      entityId: 'desk-current',
      roomId: 'office',
      rootX: 50
    });
    const loader = new HouseLoader(targetScene, {
      loadAsync: vi.fn()
        .mockReturnValueOnce(firstDeferred.promise)
        .mockReturnValueOnce(secondDeferred.promise)
    });

    const firstLoad = loader.load('/first.glb');
    const secondLoad = loader.load('/second.glb');
    secondDeferred.resolve(makeGltf(second.gltfScene));

    expect(await secondLoad).toBe(second.houseRoot);

    firstDeferred.resolve(makeGltf(first.gltfScene));
    expect(await firstLoad).toBe(second.houseRoot);

    expect(targetScene.children).toEqual([second.houseRoot]);
    expect(loader.root).toBe(second.houseRoot);
    expect(loader.getEntity('desk-current')).toBe(second.houseRoot.children[0]);
    expect(loader.getEntity('sofa-stale')).toBeUndefined();
    expect(loader.getRoomObjects('office')).toEqual([second.houseRoot.children[0]]);
    expect(loader.getRoomObjects('living')).toEqual([]);
    expect(loader.getModelBounds().min.toArray()).toEqual([49, -1, -1]);
    expect(loader.getModelBounds().max.toArray()).toEqual([51, 1, 1]);
    expect(second.houseRoot.userData.loaded).toBe(true);
    expect(first.houseRoot.userData.loaded).not.toBe(true);
  });

  test.each([
    ['a missing scene', makeGltf(null)],
    ['a scene without HouseRoot', makeGltf(new THREE.Group())]
  ])('rejects %s without publishing loaded state', async (_label, gltf) => {
    const loader = new HouseLoader(new THREE.Scene(), {
      loadAsync: vi.fn().mockResolvedValue(gltf)
    });

    await expect(loader.load('/invalid.glb')).rejects.toThrow();
    expect(loader.root).toBeNull();
    expect(loader.getEntityObjects().size).toBe(0);
  });

  test('uses the first node as the stable representative for a split logical entity', async () => {
    const gltfScene = new THREE.Group();
    const root = new THREE.Group();
    root.name = 'HouseRoot';
    const firstSegment = makeEntity({ entityId: 'split-wall', entityType: 'wall', roomId: 'living', x: -2 });
    const secondSegment = makeEntity({ entityId: 'split-wall', entityType: 'wall', roomId: 'living', x: 2 });
    root.add(firstSegment, secondSegment);
    gltfScene.add(root);
    const loader = new HouseLoader(new THREE.Scene(), {
      loadAsync: vi.fn().mockResolvedValue(makeGltf(gltfScene))
    });

    await expect(loader.load('/split-wall.glb')).resolves.toBe(root);
    expect(loader.getEntity('split-wall')).toBe(firstSegment);
    expect(loader.getEntityObjects().size).toBe(1);
    expect(loader.getRoomObjects('living')).toEqual([firstSegment, secondSegment]);
  });

  test.each([
    ['entityType', { entityType: 'furniture', roomId: 'living' }],
    ['roomId', { entityType: 'wall', roomId: 'dining' }]
  ])('rejects conflicting %s metadata for one logical entity ID', async (_field, conflict) => {
    const gltfScene = new THREE.Group();
    const root = new THREE.Group();
    root.name = 'HouseRoot';
    root.add(makeEntity({ entityId: 'conflict', entityType: 'wall', roomId: 'living' }));
    root.add(makeEntity({ entityId: 'conflict', ...conflict }));
    gltfScene.add(root);
    const loader = new HouseLoader(new THREE.Scene(), {
      loadAsync: vi.fn().mockResolvedValue(makeGltf(gltfScene))
    });

    await expect(loader.load('/conflict.glb')).rejects.toThrow();
    expect(loader.root).toBeNull();
    expect(loader.getEntityObjects().size).toBe(0);
  });
});
