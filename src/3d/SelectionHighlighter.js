import * as THREE from 'three';

const isGlass = material => (
  (material.transparent && material.opacity < 1)
  || (material.transmission ?? 0) > 0
);

const canUseEmissive = material => (
  material?.emissive?.isColor === true && !isGlass(material)
);

export class SelectionHighlighter {
  constructor(scene, color = 0x3b82f6) {
    this.scene = scene;
    this.color = color;
    this.selectedObject = null;
    this.materialAssignments = [];
    this.highlightMaterials = new Set();
    this.boundsHelper = null;
  }

  highlight(object) {
    if (!object || object === this.selectedObject) return;
    this.clear();

    const clones = new Map();
    let needsBoundsHelper = false;
    let meshCount = 0;

    object.traverse(current => {
      if (!current.isMesh || !current.material) return;
      meshCount += 1;
      const original = current.material;
      const sourceMaterials = Array.isArray(original) ? original : [original];
      let changed = false;
      const highlighted = sourceMaterials.map(material => {
        if (!canUseEmissive(material)) {
          needsBoundsHelper = true;
          return material;
        }

        let clone = clones.get(material);
        if (!clone) {
          clone = material.clone();
          clone.emissive.setHex(this.color);
          clone.emissiveIntensity = Math.max(material.emissiveIntensity ?? 1, 0.85);
          clones.set(material, clone);
          this.highlightMaterials.add(clone);
        }
        changed = true;
        return clone;
      });

      if (changed) {
        this.materialAssignments.push({ mesh: current, material: original });
        current.material = Array.isArray(original) ? highlighted : highlighted[0];
      }
    });

    if (meshCount === 0 || needsBoundsHelper) {
      const bounds = new THREE.Box3().setFromObject(object, true);
      if (!bounds.isEmpty()) {
        this.boundsHelper = new THREE.Box3Helper(bounds, this.color);
        this.scene.add(this.boundsHelper);
      }
    }

    this.selectedObject = object;
  }

  clear() {
    for (const { mesh, material } of this.materialAssignments) {
      mesh.material = material;
    }
    this.materialAssignments = [];

    for (const material of this.highlightMaterials) {
      material.dispose();
    }
    this.highlightMaterials.clear();

    if (this.boundsHelper) {
      this.scene.remove(this.boundsHelper);
      this.boundsHelper.geometry?.dispose();
      this.boundsHelper.material?.dispose();
      this.boundsHelper = null;
    }
    this.selectedObject = null;
  }
}
