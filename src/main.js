import './style.css';
import { DeviceStore } from './store/DeviceStore.js';
import { SceneManager } from './3d/SceneManager.js';
import { HouseLoader } from './3d/HouseLoader.js';
import { RoomNavigator } from './3d/RoomNavigator.js';
import { DeviceManager } from './3d/DeviceManager.js';
import { InteractionManager } from './3d/InteractionManager.js';
import { SelectionHighlighter } from './3d/SelectionHighlighter.js';

import { ControlPanel } from './ui/ControlPanel.js';
import { Dashboard } from './ui/Dashboard.js';
import { DeviceDialog } from './ui/DeviceDialog.js';
import { EntityPanel } from './ui/EntityPanel.js';

const HOUSE_MODEL_URL = '/models/house-128/house.glb';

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
    this.entityPanel = new EntityPanel(document.getElementById('entity-panel'));
    this.selectionHighlighter = new SelectionHighlighter(this.sceneManager.scene);

    // 6. One interaction path for devices first, then Blender entities.
    this.interactionManager = new InteractionManager({
      sceneManager: this.sceneManager,
      deviceManager: this.deviceManager,
      houseLoader: this.houseLoader,
      store: this.store,
      onDeviceClick: deviceId => this.deviceDialog.open(deviceId),
      onEntityClick: entityId => this.selectEntity(entityId),
      onClearSelection: () => this.clearEntitySelection()
    });

    // 7. Control Panel (Right Sidebar List)
    this.controlPanel = new ControlPanel(
      document.getElementById('device-cards-container'),
      this.store,
      (deviceId) => {
        this.deviceDialog.open(deviceId);
      }
    );

    // 8. Dashboard UI Controller (Header Modes, Views, Room Filters)
    this.dashboard = new Dashboard(
      this.store,
      this.sceneManager,
      this.deviceManager,
      this.houseLoader,
      this.roomNavigator
    );

    // 9. Register Animation Loop
    this.sceneManager.addAnimCallback((time) => {
      this.deviceManager.updateAnimations(time);
    });

    // Start Rendering
    this.animate = this.animate.bind(this);
    this.installTestHook();
    void this.loadHouse().finally(() => {
      requestAnimationFrame(this.animate);
    });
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

    this.modelLoadedAt = null;
    this.houseLoadError.hidden = true;
    const attempt = (async () => {
      try {
        const root = await this.houseLoader.load(HOUSE_MODEL_URL);
        this.modelLoadedAt = performance.now();
        this.sceneManager.fitToObject(root, 'axonometric');
        const roomIds = Array.from(new Set(
          Array.from(this.houseLoader.getEntityObjects().values())
            .map(object => object.userData.roomId)
            .filter(Boolean)
        ));
        this.dashboard.setRoomIds(roomIds);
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

  selectEntity(entityId) {
    const entity = this.houseLoader.getEntity(entityId);
    if (!entity) {
      this.clearEntitySelection();
      return false;
    }
    this.selectionHighlighter.highlight(entity);
    this.entityPanel.show(entity);
    return true;
  }

  clearEntitySelection() {
    this.selectionHighlighter.clear();
    this.entityPanel.clear();
  }

  installTestHook() {
    const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
    if (!localHosts.has(window.location.hostname)) return;

    const app = this;
    window.__OH_MY_HOME_TEST__ = {
      selectEntity(entityId) {
        return app.selectEntity(entityId);
      },
      getCameraTarget() {
        return app.sceneManager.controls.target.toArray();
      },
      get modelLoadedAt() {
        return app.houseLoader.root?.userData.loaded ? app.modelLoadedAt : null;
      },
      getModelResourceTiming() {
        const resourceUrl = new URL(HOUSE_MODEL_URL, window.location.origin).href;
        const entries = performance.getEntriesByName(resourceUrl, 'resource');
        const entry = entries.at(-1);
        if (!entry) return null;
        return entry.toJSON?.() ?? {
          name: entry.name,
          responseEnd: entry.responseEnd
        };
      }
    };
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
