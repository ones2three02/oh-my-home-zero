import { createIcons, icons } from 'lucide';

export class Dashboard {
  constructor(store, sceneManager, deviceManager, houseLoader, roomNavigator) {
    this.store = store;
    this.sceneManager = sceneManager;
    this.deviceManager = deviceManager;
    this.houseLoader = houseLoader;
    this.roomNavigator = roomNavigator;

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
    document.getElementById('room-list')?.addEventListener('click', event => {
      const chip = event.target.closest('.room-chip');
      if (!chip) return;
      document.querySelectorAll('.room-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');

      const roomKey = chip.dataset.room;
      this.store.currentRoomFilter = roomKey;
      this.store.notify('room_filter_changed', { room: roomKey });

      if (roomKey === 'all') {
        this.resetHouseView();
      } else {
        this.roomNavigator.focusRoom(roomKey);
      }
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
        this.resetHouseView();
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

  setRoomIds(roomIds) {
    const roomList = document.getElementById('room-list');
    if (!roomList) return;

    const allRooms = document.createElement('button');
    allRooms.type = 'button';
    allRooms.className = 'room-chip active';
    allRooms.dataset.room = 'all';
    allRooms.textContent = '全屋视图';

    const roomButtons = Array.from(new Set(roomIds))
      .sort((left, right) => left.localeCompare(right))
      .map(roomId => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'room-chip';
        button.dataset.room = roomId;
        button.textContent = roomId
          .split(/[-_]/)
          .filter(Boolean)
          .map(part => part[0].toUpperCase() + part.slice(1))
          .join(' ');
        return button;
      });

    roomList.replaceChildren(allRooms, ...roomButtons);
  }

  resetHouseView() {
    if (this.houseLoader.root) {
      return this.sceneManager.fitToObject(this.houseLoader.root, 'axonometric');
    }
    return false;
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
