import './style.css';
import { DeviceStore } from './store/DeviceStore.js';
import { SceneManager } from './3d/SceneManager.js';
import { HouseLoader } from './3d/HouseLoader.js';
import { RoomNavigator } from './3d/RoomNavigator.js';
import { DeviceManager } from './3d/DeviceManager.js';
import { RaycasterManager } from './3d/RaycasterManager.js';

import { ControlPanel } from './ui/ControlPanel.js';
import { Dashboard } from './ui/Dashboard.js';
import { DeviceDialog } from './ui/DeviceDialog.js';

export class App {
  constructor() {
    this.container = document.getElementById('canvas-container');
    if (!this.container) return;

    // 1. Initialize State Store
    this.store = new DeviceStore();

    // 2. Initialize Three.js SceneManager
    this.sceneManager = new SceneManager(this.container);

    // 3. Load the Blender-authored house and expose metadata-based navigation.
    this.houseLoader = new HouseLoader(this.sceneManager.scene);
    this.roomNavigator = new RoomNavigator(this.houseLoader, this.sceneManager);
    this.houseLoadError = this.createHouseLoadError();

    // 4. Construct 3D Smart Devices & Dynamic Effects
    this.deviceManager = new DeviceManager(this.sceneManager.scene, this.store);

    // 5. UI Modal Dialog
    this.deviceDialog = new DeviceDialog(this.store);

    // 6. Raycaster Manager (Click 3D Device -> Open Modal)
    this.raycasterManager = new RaycasterManager(
      this.sceneManager,
      this.deviceManager,
      this.store,
      (deviceId) => {
        this.deviceDialog.open(deviceId);
      }
    );

    // 7. Control Panel (Right Sidebar List)
    this.controlPanel = new ControlPanel(
      document.getElementById('device-cards-container'),
      this.store,
      (deviceId) => {
        this.deviceDialog.open(deviceId);
      }
    );

    // 8. Dashboard UI Controller (Header Modes, Views, Room Filters)
    this.dashboard = new Dashboard(this.store, this.sceneManager, this.deviceManager);

    // 9. Register Animation Loop
    this.sceneManager.addAnimCallback((time) => {
      this.deviceManager.updateAnimations(time);
    });

    // Start Rendering
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);

    void this.loadHouse();
  }

  createHouseLoadError() {
    const errorElement = document.createElement('div');
    errorElement.id = 'house-load-error';
    errorElement.className = 'toast house-load-error';
    errorElement.setAttribute('role', 'alert');
    errorElement.hidden = true;
    errorElement.innerHTML = `
      <span>3D 户型加载失败</span>
      <button type="button">重试</button>
    `;
    errorElement.querySelector('button').addEventListener('click', () => {
      void this.loadHouse();
    });
    document.getElementById('toast-container')?.appendChild(errorElement);
    return errorElement;
  }

  async loadHouse() {
    if (this.houseLoadPromise) return this.houseLoadPromise;

    this.houseLoadError.hidden = true;
    const attempt = (async () => {
      try {
        const root = await this.houseLoader.load('/models/house-128/house.glb');
        this.sceneManager.fitToObject(root, 'axonometric');
        return root;
      } catch (error) {
        console.error('Failed to load the house GLB', error);
        this.houseLoadError.hidden = false;
        return null;
      }
    })();

    this.houseLoadPromise = attempt;
    try {
      return await attempt;
    } finally {
      if (this.houseLoadPromise === attempt) {
        this.houseLoadPromise = null;
      }
    }
  }

  animate(time) {
    requestAnimationFrame(this.animate);
    this.sceneManager.render(time);
  }
}

// Launch Application when DOM is ready
window.addEventListener('DOMContentLoaded', () => {
  new App();
});
