import * as THREE from 'three';
import { describe, expect, test } from 'vitest';

import { InteractionManager } from '../InteractionManager.js';

class TestCanvas extends EventTarget {
  constructor() {
    super();
    this.listenerCounts = new Map();
  }

  addEventListener(type, listener, options) {
    super.addEventListener(type, listener, options);
    this.listenerCounts.set(type, (this.listenerCounts.get(type) ?? 0) + 1);
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
}

function taggedMesh(userData = {}, z = 0) {
  const root = new THREE.Group();
  root.userData = userData;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial()
  );
  mesh.position.z = z;
  root.add(mesh);
  root.updateWorldMatrix(true, true);
  return root;
}

function clickCenter(canvas) {
  const event = new Event('click');
  Object.defineProperties(event, {
    clientX: { value: 50 },
    clientY: { value: 50 }
  });
  canvas.dispatchEvent(event);
}

function makeInteraction({ hotspots = [], deviceMeshes = {}, entities = [], houseRoot = null }) {
  const canvas = new TestCanvas();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateWorldMatrix(true, true);

  const hotspotGroup = new THREE.Group();
  if (hotspots.length > 0) {
    hotspotGroup.add(...hotspots);
  }
  hotspotGroup.updateWorldMatrix(true, true);

  const selected = { devices: [], entities: [], entityObject: null, clears: 0 };
  const manager = new InteractionManager({
    sceneManager: { camera, renderer: { domElement: canvas } },
    deviceManager: { hotspotGroup, deviceMeshes },
    houseLoader: {
      root: houseRoot,
      getEntityObjects: () => new Map(entities.map(object => [object.uuid, object]))
    },
    store: { devices: {} },
    onDeviceClick: deviceId => selected.devices.push(deviceId),
    onEntityClick: (entityId, object) => {
      selected.entities.push(entityId);
      selected.entityObject = object;
    },
    onClearSelection: () => { selected.clears += 1; }
  });

  return { canvas, manager, selected };
}

describe('InteractionManager', () => {
  test('routes a device hit before a closer entity hit', () => {
    const device = taggedMesh({ deviceId: 'device-light' }, 0);
    const entity = taggedMesh({ entityId: 'sofa-living' }, 2);
    const { canvas, selected } = makeInteraction({ hotspots: [device], entities: [entity] });

    clickCenter(canvas);

    expect(selected).toEqual({ devices: ['device-light'], entities: [], entityObject: null, clears: 0 });
  });

  test('routes a non-device entity hit to entity selection', () => {
    const entity = taggedMesh({ entityId: 'sofa-living' });
    const { canvas, selected } = makeInteraction({ entities: [entity] });

    clickCenter(canvas);

    expect(selected.devices).toEqual([]);
    expect(selected.entities).toEqual(['sofa-living']);
    expect(selected.entityObject).toBe(entity);
    expect(selected.clears).toBe(0);
  });

  test('clears selection when the hit hierarchy has no device or entity ID', () => {
    const untagged = taggedMesh();
    const { canvas, selected } = makeInteraction({ entities: [untagged] });

    clickCenter(canvas);

    expect(selected).toEqual({ devices: [], entities: [], entityObject: null, clears: 1 });
  });

  test('returns the concrete hit segment when the entity map contains only its stable representative', () => {
    const representative = taggedMesh({ entityId: 'split-wall', entityType: 'wall' });
    representative.position.x = 4;
    const hitSegment = taggedMesh({ entityId: 'split-wall', entityType: 'wall' });
    const houseRoot = new THREE.Group();
    houseRoot.name = 'HouseRoot';
    houseRoot.add(representative, hitSegment);
    houseRoot.updateWorldMatrix(true, true);
    const { canvas, selected } = makeInteraction({ entities: [representative], houseRoot });

    clickCenter(canvas);

    expect(selected.entities).toEqual(['split-wall']);
    expect(selected.entityObject).toBe(hitSegment);
  });

  test('owns exactly one pointermove and one click listener', () => {
    const { canvas } = makeInteraction({});

    expect(canvas.listenerCounts.get('pointermove')).toBe(1);
    expect(canvas.listenerCounts.get('click')).toBe(1);
  });
});
