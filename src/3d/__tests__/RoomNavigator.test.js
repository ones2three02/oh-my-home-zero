import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { HouseLoader } from '../HouseLoader.js';
import { RoomNavigator } from '../RoomNavigator.js';
import { SceneManager } from '../SceneManager.js';

function makeLoadedHouse() {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = 'HouseRoot';
  const room = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6));
  room.position.set(5, 1, -3);
  room.userData = { entityId: 'living-floor', entityType: 'floor', roomId: 'living' };
  root.add(room);

  const gltfScene = new THREE.Group();
  gltfScene.add(root);
  const loader = new HouseLoader(scene, {
    loadAsync: vi.fn().mockResolvedValue({
      scene: gltfScene,
      scenes: [gltfScene],
      animations: [],
      cameras: [],
      asset: { version: '2.0' },
      parser: {},
      userData: {}
    })
  });

  return { loader, root };
}

function makeSceneManager() {
  const sceneManager = Object.create(SceneManager.prototype);
  sceneManager.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  sceneManager.camera.position.set(20, 20, 20);
  sceneManager.controls = {
    target: new THREE.Vector3(),
    minDistance: 0,
    maxDistance: 35,
    update: vi.fn()
  };
  return sceneManager;
}

describe('RoomNavigator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', callback => (
      setTimeout(() => callback(performance.now()), 16)
    ));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('focuses the camera on the room bounding-box center', async () => {
    const { loader } = makeLoadedHouse();
    await loader.load('/house.glb');
    const sceneManager = makeSceneManager();
    sceneManager.camera.near = 12;
    sceneManager.camera.updateProjectionMatrix();
    const navigator = new RoomNavigator(loader, sceneManager);

    expect(navigator.focusRoom('living')).toBe(true);
    await vi.advanceTimersByTimeAsync(1100);

    expect(sceneManager.controls.target.toArray()).toEqual([5, 1, -3]);
    expect(sceneManager.camera.position.equals(new THREE.Vector3(20, 20, 20))).toBe(false);
    expect(sceneManager.camera.near).toBeLessThan(12);
    expect(sceneManager.camera.far).toBeGreaterThan(sceneManager.camera.near);
  });

  test('does not move the camera for an unknown room', async () => {
    const { loader } = makeLoadedHouse();
    await loader.load('/house.glb');
    const sceneManager = makeSceneManager();
    const startPosition = sceneManager.camera.position.clone();
    const startTarget = sceneManager.controls.target.clone();
    const navigator = new RoomNavigator(loader, sceneManager);

    expect(navigator.focusRoom('unknown')).toBe(false);
    await vi.advanceTimersByTimeAsync(1100);

    expect(sceneManager.camera.position.equals(startPosition)).toBe(true);
    expect(sceneManager.controls.target.equals(startTarget)).toBe(true);
  });

  test('fits axonometric and 2D views from object bounds', () => {
    const sceneManager = makeSceneManager();
    sceneManager.animateCameraTo = vi.fn();
    const object = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 10));

    expect(sceneManager.fitToObject(object, 'axonometric')).toBe(true);
    const [axonPosition, axonTarget] = sceneManager.animateCameraTo.mock.calls[0];
    expect(axonTarget.toArray()).toEqual([0, 0, 0]);
    expect(axonPosition.x).toBeGreaterThan(0);
    expect(axonPosition.y).toBeGreaterThan(0);
    expect(axonPosition.z).toBeGreaterThan(0);
    expect(sceneManager.camera.near).toBeGreaterThan(0);
    expect(sceneManager.camera.far).toBeGreaterThan(sceneManager.camera.near);
    expect(sceneManager.controls.maxDistance).toBeGreaterThan(20);

    sceneManager.animateCameraTo.mockClear();
    expect(sceneManager.fitToObject(object, '2d')).toBe(true);
    const [topPosition, topTarget] = sceneManager.animateCameraTo.mock.calls[0];
    expect(topTarget.toArray()).toEqual([0, 0, 0]);
    expect(topPosition.x).toBe(0);
    expect(topPosition.y).toBeGreaterThan(0);
    expect(topPosition.z).toBeCloseTo(0.001);
  });
});
