import { createIcons, icons } from 'lucide';

export class Dashboard {
  constructor(store, sceneManager, deviceManager) {
    this.store = store;
    this.sceneManager = sceneManager;
    this.deviceManager = deviceManager;

    this.initUI();
    this.bindEvents();

    this.store.subscribe((event) => {
      this.updateStats();
    });
  }

  initUI() {
    createIcons({ icons });
    this.updateStats();
  }

  bindEvents() {
    // 1. Scene Mode Buttons
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const mode = btn.dataset.mode;
        this.store.setMode(mode);
        this.showToast(`已切换至「${btn.querySelector('span').textContent}」`);
      });
    });

    // 2. View Mode Buttons
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const view = btn.dataset.view;
        this.sceneManager.setCameraView(view);
      });
    });

    // 3. Room Selector Chips
    document.querySelectorAll('.room-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.room-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');

        const roomKey = chip.dataset.room;
        this.store.currentRoomFilter = roomKey;
        this.store.notify('room_filter_changed', { room: roomKey });

        // Smooth camera focus to specific room
        if (roomKey !== 'all' && this.deviceManager.scene.children) {
          const roomCenters = {
            living: { x: 1.2, y: 0.5, z: 2.5 },
            dining: { x: 1.2, y: 0.5, z: -1.8 },
            master_bed: { x: -3.15, y: 0.5, z: 2.25 },
            bed1: { x: -3.3, y: 0.5, z: -5.1 },
            bed2: { x: 1.65, y: 0.5, z: -5.1 },
            kitchen: { x: 4.05, y: 0.5, z: -4.8 },
            balcony: { x: 0.75, y: 0.5, z: 5.85 }
          };
          const pos = roomCenters[roomKey];
          if (pos) {
            this.sceneManager.setCameraView('first_person', pos);
          }
        } else {
          this.sceneManager.setCameraView('axonometric');
        }
      });
    });

    // 4. Hotspots Toggle
    const hotspotBtn = document.getElementById('btn-toggle-hotspots');
    if (hotspotBtn) {
      hotspotBtn.addEventListener('click', () => {
        hotspotBtn.classList.toggle('active');
        const visible = hotspotBtn.classList.contains('active');
        this.deviceManager.hotspotGroup.visible = visible;
      });
    }

    // 5. Reset Camera
    const resetBtn = document.getElementById('btn-reset-cam');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.sceneManager.setCameraView('axonometric');
      });
    }

    // 6. Quick Toggles
    document.getElementById('btn-all-lights')?.addEventListener('click', () => {
      this.store.toggleAllLights();
      this.showToast('已一键切换全屋灯光');
    });

    document.getElementById('btn-all-ac')?.addEventListener('click', () => {
      this.store.toggleAllAC();
      this.showToast('已一键切换全屋空调');
    });

    document.getElementById('btn-all-curtains')?.addEventListener('click', () => {
      this.store.toggleAllCurtains();
      this.showToast('已调控全屋窗帘');
    });
  }

  updateStats() {
    const powerEl = document.getElementById('stat-power');
    if (powerEl) {
      powerEl.textContent = `${this.store.getTotalPower()} W`;
    }

    const countEl = document.getElementById('active-devices-count');
    if (countEl) {
      const active = Object.values(this.store.devices).filter(d => d.power).length;
      const total = Object.keys(this.store.devices).length;
      countEl.textContent = `${active}/${total}`;
    }
  }

  showToast(msg) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;

    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2500);
  }
}
