import './style.css';
import { DeviceStore } from './store/DeviceStore.js';
import { SceneManager } from './3d/SceneManager.js';
import { HouseModel } from './3d/HouseModel.js';
import { FurnitureFactory } from './3d/FurnitureFactory.js';
import { DeviceManager } from './3d/DeviceManager.js';
import { RaycasterManager } from './3d/RaycasterManager.js';

import { ControlPanel } from './ui/ControlPanel.js';
import { Dashboard } from './ui/Dashboard.js';
import { DeviceDialog } from './ui/DeviceDialog.js';

class App {
  constructor() {
    this.container = document.getElementById('canvas-container');
    if (!this.container) return;

    // 1. Initialize State Store
    this.store = new DeviceStore();

    // 2. Initialize Three.js SceneManager
    this.sceneManager = new SceneManager(this.container);

    // 3. Construct 3D House Model (128m²)
    this.houseModel = new HouseModel(this.sceneManager.scene);

    // 4. Construct 3D Furniture
    this.furnitureFactory = new FurnitureFactory(this.sceneManager.scene);

    // 5. Construct 3D Smart Devices & Dynamic Effects
    this.deviceManager = new DeviceManager(this.sceneManager.scene, this.store);

    // 6. UI Modal Dialog
    this.deviceDialog = new DeviceDialog(this.store);

    // 7. Raycaster Manager (Click 3D Device -> Open Modal)
    this.raycasterManager = new RaycasterManager(
      this.sceneManager,
      this.deviceManager,
      this.store,
      (deviceId) => {
        this.deviceDialog.open(deviceId);
      }
    );

    // 8. Control Panel (Right Sidebar List)
    this.controlPanel = new ControlPanel(
      document.getElementById('device-cards-container'),
      this.store,
      (deviceId) => {
        this.deviceDialog.open(deviceId);
      }
    );

    // 9. Dashboard UI Controller (Header Modes, Views, Room Filters)
    this.dashboard = new Dashboard(this.store, this.sceneManager, this.deviceManager);

    // 10. Register Animation Loop
    this.sceneManager.addAnimCallback((time) => {
      this.deviceManager.updateAnimations(time);
    });

    // Start Rendering
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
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
