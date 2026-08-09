import { createIcons, icons } from 'lucide';

export class DeviceDialog {
  constructor(store) {
    this.store = store;
    this.overlayEl = document.getElementById('device-modal-overlay');
    this.closeBtn = document.getElementById('modal-close-btn');
    this.currentDevId = null;

    this.bindEvents();
  }

  bindEvents() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', () => this.hide());
    }

    if (this.overlayEl) {
      this.overlayEl.addEventListener('click', (e) => {
        if (e.target === this.overlayEl) this.hide();
      });
    }
  }

  open(deviceId) {
    const dev = this.store.devices[deviceId];
    if (!dev) return;

    this.currentDevId = deviceId;

    const iconEl = document.getElementById('modal-device-icon');
    const nameEl = document.getElementById('modal-device-name');
    const roomEl = document.getElementById('modal-device-room');
    const bodyEl = document.getElementById('modal-controls-container');

    if (iconEl) iconEl.innerHTML = `<i data-lucide="${dev.icon || 'cpu'}"></i>`;
    if (nameEl) nameEl.textContent = dev.name;
    if (roomEl) roomEl.textContent = `${dev.roomName} · ${dev.watts ? dev.watts + 'W 功率' : '智慧硬件'}`;

    bodyEl.innerHTML = '';

    // Power Toggle Switch
    const powerRow = document.createElement('div');
    powerRow.className = 'control-group';
    powerRow.innerHTML = `
      <label>
        <span>电源开/关状态</span>
        <strong id="modal-power-txt">${dev.power ? '已开启' : '已关闭'}</strong>
      </label>
      <div style="display:flex; align-items:center; justify-content:space-between; margin-top:4px;">
        <span style="font-size:0.8rem; color:var(--text-muted)">一键开关此设备</span>
        <div class="toggle-switch ${dev.power ? 'checked' : ''}" id="modal-power-btn"></div>
      </div>
    `;

    powerRow.querySelector('#modal-power-btn').addEventListener('click', () => {
      this.store.toggleDevicePower(deviceId);
      const updatedDev = this.store.devices[deviceId];
      this.open(deviceId); // re-render modal controls
    });

    bodyEl.appendChild(powerRow);

    // Light Controls (Brightness & Color)
    if (dev.type === 'light' || dev.type === 'rgb_light') {
      const brightRow = document.createElement('div');
      brightRow.className = 'control-group';
      brightRow.innerHTML = `
        <label>
          <span>灯光亮度调节</span>
          <span>${dev.brightness || 80}%</span>
        </label>
        <input type="range" class="control-slider" min="10" max="100" value="${dev.brightness || 80}" id="modal-bright-slider" />
      `;
      brightRow.querySelector('#modal-bright-slider').addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        this.store.updateDevice(deviceId, { brightness: val, power: true });
        brightRow.querySelector('label span:last-child').textContent = `${val}%`;
      });
      bodyEl.appendChild(brightRow);

      // Color preset palette
      const colorRow = document.createElement('div');
      colorRow.className = 'control-group';
      colorRow.innerHTML = `
        <label><span>光效色温预设</span></label>
        <div class="color-presets">
          <div class="color-dot" style="background:#fffaed;" data-color="#fffaed" title="暖白光 3000K"></div>
          <div class="color-dot" style="background:#ffffff;" data-color="#ffffff" title="冷白光 5000K"></div>
          <div class="color-dot" style="background:#3b82f6;" data-color="#3b82f6" title="极光蓝"></div>
          <div class="color-dot" style="background:#8b5cf6;" data-color="#8b5cf6" title="梦幻紫"></div>
          <div class="color-dot" style="background:#f59e0b;" data-color="#f59e0b" title="夕阳金"></div>
        </div>
      `;

      colorRow.querySelectorAll('.color-dot').forEach(dot => {
        dot.addEventListener('click', () => {
          const color = dot.dataset.color;
          this.store.updateDevice(deviceId, { color, power: true });
          this.open(deviceId);
        });
      });
      bodyEl.appendChild(colorRow);
    }

    // AC Controls (Temperature)
    if (dev.type === 'ac') {
      const tempRow = document.createElement('div');
      tempRow.className = 'control-group';
      tempRow.innerHTML = `
        <label>
          <span>设定目标温度</span>
          <span>${dev.temp || 24}°C</span>
        </label>
        <input type="range" class="control-slider" min="16" max="30" value="${dev.temp || 24}" id="modal-temp-slider" />
      `;
      tempRow.querySelector('#modal-temp-slider').addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        this.store.updateDevice(deviceId, { temp: val, power: true });
        tempRow.querySelector('label span:last-child').textContent = `${val}°C`;
      });
      bodyEl.appendChild(tempRow);
    }

    // Curtain Controls
    if (dev.type === 'curtain') {
      const curtainRow = document.createElement('div');
      curtainRow.className = 'control-group';
      curtainRow.innerHTML = `
        <label>
          <span>窗帘开合比例</span>
          <span>${dev.openPercent}%</span>
        </label>
        <input type="range" class="control-slider" min="0" max="100" value="${dev.openPercent}" id="modal-curtain-slider" />
      `;
      curtainRow.querySelector('#modal-curtain-slider').addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        this.store.updateDevice(deviceId, { openPercent: val });
        curtainRow.querySelector('label span:last-child').textContent = `${val}%`;
      });
      bodyEl.appendChild(curtainRow);
    }

    createIcons({ icons });
    this.overlayEl.classList.remove('hidden');
  }

  hide() {
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
    }
  }
}
