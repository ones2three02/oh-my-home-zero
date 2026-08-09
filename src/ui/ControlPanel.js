import { createIcons, icons } from 'lucide';

export class ControlPanel {
  constructor(containerEl, store, onSelectDevice) {
    this.container = containerEl;
    this.store = store;
    this.onSelectDevice = onSelectDevice;

    this.render();

    this.store.subscribe(() => {
      this.render();
    });
  }

  render() {
    const devices = Object.values(this.store.devices);
    const filter = this.store.currentRoomFilter;

    const filtered = filter === 'all'
      ? devices
      : devices.filter(d => d.room === filter);

    this.container.innerHTML = '';

    filtered.forEach(dev => {
      const card = document.createElement('div');
      card.className = `device-card ${dev.power ? 'on' : ''}`;
      card.innerHTML = `
        <div class="device-info">
          <div class="device-icon-box">
            <i data-lucide="${dev.icon || 'power'}"></i>
          </div>
          <div class="device-meta">
            <div class="name">${dev.name}</div>
            <div class="sub">${dev.roomName} · ${dev.power ? (dev.watts ? dev.watts + 'W' : '开启') : '已关闭'}</div>
          </div>
        </div>
        <div class="toggle-switch ${dev.power ? 'checked' : ''}" data-toggle-id="${dev.id}"></div>
      `;

      // Click card -> open detailed modal
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('toggle-switch')) {
          this.store.toggleDevicePower(dev.id);
        } else {
          if (this.onSelectDevice) {
            this.onSelectDevice(dev.id);
          }
        }
      });

      this.container.appendChild(card);
    });

    createIcons({ icons });

    // Update label count
    const label = document.getElementById('device-filter-label');
    if (label) {
      label.textContent = `当前列表 (${filtered.length})`;
    }
  }
}
