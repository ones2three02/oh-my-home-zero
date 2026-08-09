import * as THREE from 'three';

export class RaycasterManager {
  constructor(sceneManager, deviceManager, store, onDeviceClick) {
    this.sceneManager = sceneManager;
    this.deviceManager = deviceManager;
    this.store = store;
    this.onDeviceClick = onDeviceClick;

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.hoveredObjectId = null;

    this.tooltipEl = document.getElementById('device-tooltip');

    this.bindEvents();
  }

  bindEvents() {
    const dom = this.sceneManager.renderer.domElement;

    dom.addEventListener('pointermove', this.onPointerMove.bind(this));
    dom.addEventListener('click', this.onClick.bind(this));
  }

  onPointerMove(e) {
    const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.sceneManager.camera);

    const intersects = this.raycaster.intersectObjects(
      [...this.deviceManager.hotspotGroup.children, ...Object.values(this.deviceManager.deviceMeshes)],
      true
    );

    if (intersects.length > 0) {
      let obj = intersects[0].object;

      // Find top object with userData
      while (obj && !obj.userData.deviceId && obj.parent) {
        obj = obj.parent;
      }

      if (obj && obj.userData && obj.userData.deviceId) {
        const devId = obj.userData.deviceId;
        const dev = this.store.devices[devId];

        if (dev) {
          document.body.style.cursor = 'pointer';
          this.showTooltip(e.clientX, e.clientY, dev);
          return;
        }
      }
    }

    document.body.style.cursor = 'default';
    this.hideTooltip();
  }

  onClick(e) {
    this.raycaster.setFromCamera(this.mouse, this.sceneManager.camera);

    const intersects = this.raycaster.intersectObjects(
      [...this.deviceManager.hotspotGroup.children, ...Object.values(this.deviceManager.deviceMeshes)],
      true
    );

    if (intersects.length > 0) {
      let obj = intersects[0].object;

      while (obj && !obj.userData.deviceId && obj.parent) {
        obj = obj.parent;
      }

      if (obj && obj.userData && obj.userData.deviceId) {
        const devId = obj.userData.deviceId;
        if (this.onDeviceClick) {
          this.onDeviceClick(devId);
        }
      }
    }
  }

  showTooltip(x, y, dev) {
    if (!this.tooltipEl) return;

    const titleEl = this.tooltipEl.querySelector('.tooltip-title');
    const statusEl = this.tooltipEl.querySelector('.tooltip-status');
    const detailEl = this.tooltipEl.querySelector('.tooltip-detail');

    titleEl.textContent = dev.name;
    statusEl.textContent = dev.power ? '运行中' : '已关机';
    statusEl.className = dev.power ? 'badge-on' : 'badge';
    detailEl.textContent = `${dev.roomName} · 点击进行智能操控`;

    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
    this.tooltipEl.classList.remove('hidden');
  }

  hideTooltip() {
    if (this.tooltipEl) {
      this.tooltipEl.classList.add('hidden');
    }
  }
}
