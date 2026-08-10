import * as THREE from 'three';

export class EntityPanel {
  constructor(element) {
    this.element = element;
    this.nameElement = element?.querySelector('#entity-name');
    this.typeElement = element?.querySelector('#entity-type');
    this.roomElement = element?.querySelector('#entity-room');
    this.dimensionsElement = element?.querySelector('#entity-dimensions');
  }

  show(object) {
    if (!this.element || !object) return false;
    object.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(object, true);
    const dimensions = bounds.getSize(new THREE.Vector3());
    const { displayName, entityId, entityType, roomId } = object.userData;

    this.nameElement.textContent = displayName || entityId || object.name || '未命名实体';
    this.typeElement.textContent = entityType || 'unknown';
    this.roomElement.textContent = roomId || 'unassigned';
    this.dimensionsElement.textContent = bounds.isEmpty()
      ? '不可用'
      : `${dimensions.x.toFixed(2)} × ${dimensions.y.toFixed(2)} × ${dimensions.z.toFixed(2)} m`;
    this.element.classList.remove('hidden');
    return true;
  }

  clear() {
    this.element?.classList.add('hidden');
  }
}
