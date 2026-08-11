import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class HouseLoader {
  constructor(scene, gltfLoader = new GLTFLoader()) {
    this.scene = scene;
    this.gltfLoader = gltfLoader;
    this.root = null;
    this.entityObjects = new Map();
    this.roomObjects = new Map();
    this.modelBounds = new THREE.Box3();
    this.loadGeneration = 0;
  }

  async load(url) {
    const generation = ++this.loadGeneration;
    let gltf;
    try {
      gltf = await this.gltfLoader.loadAsync(url);
    } catch (error) {
      if (generation !== this.loadGeneration) return this.root;
      throw error;
    }

    if (generation !== this.loadGeneration) return this.root;

    if (!gltf?.scene) {
      throw new Error('House GLB does not contain a scene');
    }

    const root = gltf.scene.getObjectByName('HouseRoot');
    if (!root) {
      throw new Error('House GLB does not contain a HouseRoot node');
    }

    const nextEntityObjects = new Map();
    const nextRoomObjects = new Map();
    root.traverse(object => {
      const { entityId, roomId } = object.userData;
      if (entityId) {
        const representative = nextEntityObjects.get(entityId);
        if (representative) {
          for (const property of ['entityType', 'roomId']) {
            if (representative.userData[property] !== object.userData[property]) {
              throw new Error(`Conflicting ${property} for entityId in house GLB: ${entityId}`);
            }
          }
        } else {
          nextEntityObjects.set(entityId, object);
        }
      }

      if (roomId) {
        if (!nextRoomObjects.has(roomId)) {
          nextRoomObjects.set(roomId, new Set());
        }
        nextRoomObjects.get(roomId).add(object);
      }
    });

    if (this.root) {
      this.root.userData.loaded = false;
      this.scene.remove(this.root);
    }

    this.scene.add(root);
    root.updateWorldMatrix(true, true);

    this.root = root;
    this.entityObjects = nextEntityObjects;
    this.roomObjects = nextRoomObjects;
    this.modelBounds = new THREE.Box3().setFromObject(root, true);
    root.userData.loaded = true;

    return root;
  }

  getEntity(entityId) {
    return this.entityObjects.get(entityId);
  }

  getEntityObjects() {
    return new Map(this.entityObjects);
  }

  getRoomObjects(roomId) {
    return Array.from(this.roomObjects.get(roomId) ?? []);
  }

  getRoomBounds(roomId) {
    const bounds = new THREE.Box3();
    for (const object of this.getRoomObjects(roomId)) {
      object.updateWorldMatrix(true, true);
      bounds.union(new THREE.Box3().setFromObject(object, true));
    }
    return bounds;
  }

  getModelBounds() {
    return this.modelBounds.clone();
  }
}
