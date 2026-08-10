import * as THREE from 'three';

export class InteractionManager {
  constructor({
    sceneManager,
    deviceManager,
    houseLoader,
    store,
    onDeviceClick,
    onEntityClick,
    onClearSelection
  }) {
    this.sceneManager = sceneManager;
    this.deviceManager = deviceManager;
    this.houseLoader = houseLoader;
    this.store = store;
    this.onDeviceClick = onDeviceClick;
    this.onEntityClick = onEntityClick;
    this.onClearSelection = onClearSelection;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tooltipEl = typeof document === 'undefined'
      ? null
      : document.getElementById('device-tooltip');

    const canvas = this.sceneManager.renderer.domElement;
    canvas.addEventListener('pointermove', event => this.onPointerMove(event));
    canvas.addEventListener('click', event => this.onClick(event));
  }

  updatePointer(event) {
    const canvas = this.sceneManager.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.sceneManager.camera);
  }

  findTaggedAncestor(object, property) {
    let current = object;
    while (current) {
      if (current.userData?.[property]) return current;
      current = current.parent;
    }
    return null;
  }

  raycast(objects) {
    if (objects.length === 0) return [];
    return this.raycaster.intersectObjects(objects, true);
  }

  resolveHit() {
    const hotspotHits = this.raycast(this.deviceManager.hotspotGroup?.children ?? []);
    for (const hit of hotspotHits) {
      const tagged = this.findTaggedAncestor(hit.object, 'deviceId');
      if (tagged) return { kind: 'device', id: tagged.userData.deviceId };
    }

    const deviceEntries = Object.entries(this.deviceManager.deviceMeshes ?? {});
    const deviceHits = this.raycast(deviceEntries.map(([, object]) => object));
    for (const hit of deviceHits) {
      const tagged = this.findTaggedAncestor(hit.object, 'deviceId');
      if (tagged) return { kind: 'device', id: tagged.userData.deviceId };

      let current = hit.object;
      while (current) {
        const match = deviceEntries.find(([, root]) => root === current);
        if (match) return { kind: 'device', id: match[0] };
        current = current.parent;
      }
    }

    const entityRoots = this.houseLoader.root
      ? [this.houseLoader.root]
      : Array.from(this.houseLoader.getEntityObjects().values());
    const entityHits = this.raycast(entityRoots);
    if (entityHits.length > 0) {
      const tagged = this.findTaggedAncestor(entityHits[0].object, 'entityId');
      if (tagged) {
        return { kind: 'entity', id: tagged.userData.entityId, object: tagged };
      }
      return { kind: 'empty' };
    }

    return { kind: 'empty' };
  }

  onPointerMove(event) {
    this.updatePointer(event);
    const hit = this.resolveHit();
    const canvas = this.sceneManager.renderer.domElement;
    canvas.style.cursor = hit.kind === 'empty' ? 'default' : 'pointer';

    if (hit.kind === 'device') {
      const device = this.store.devices[hit.id];
      if (device) {
        this.showTooltip(event.clientX, event.clientY, device);
        return;
      }
    }
    this.hideTooltip();
  }

  onClick(event) {
    this.updatePointer(event);
    const hit = this.resolveHit();
    if (hit.kind === 'device') {
      this.onDeviceClick?.(hit.id);
      return;
    }
    if (hit.kind === 'entity') {
      this.onEntityClick?.(hit.id, hit.object);
      return;
    }
    this.onClearSelection?.();
  }

  showTooltip(x, y, device) {
    if (!this.tooltipEl) return;

    const titleEl = this.tooltipEl.querySelector('.tooltip-title');
    const statusEl = this.tooltipEl.querySelector('.tooltip-status');
    const detailEl = this.tooltipEl.querySelector('.tooltip-detail');
    titleEl.textContent = device.name;
    statusEl.textContent = device.power ? '运行中' : '已关机';
    statusEl.className = device.power ? 'tooltip-status badge-on' : 'tooltip-status badge';
    detailEl.textContent = `${device.roomName} · 点击进行智能操控`;
    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
    this.tooltipEl.classList.remove('hidden');
  }

  hideTooltip() {
    this.tooltipEl?.classList.add('hidden');
  }
}
