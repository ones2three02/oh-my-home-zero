import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class SceneManager {
  constructor(containerEl) {
    this.container = containerEl;
    this.width = containerEl.clientWidth;
    this.height = containerEl.clientHeight;

    // 1. Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e131f);
    this.scene.fog = new THREE.FogExp2(0x0e131f, 0.01);

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(40, this.width / this.height, 0.1, 100);

    // 3. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.container.appendChild(this.renderer.domElement);

    // 4. OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 35;
    this.controls.target.set(0, 0.8, 0);
    this.setCameraView('axonometric');

    // 5. Lighting Setup
    this.setupLighting();

    // 6. Post-processing Bloom Pass
    this.setupPostProcessing();

    // 7. Resize Listener
    window.addEventListener('resize', this.onWindowResize.bind(this));

    this.animCallbacks = [];
  }

  setupLighting() {
    // Soft balanced ambient light
    const ambientLight = new THREE.AmbientLight(0xfff5ea, 0.85);
    this.scene.add(ambientLight);

    // Architectural Hemisphere Bounce
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x332211, 0.6);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    // Primary Sunlight casting soft interior window shadows
    const sunLight = new THREE.DirectionalLight(0xfff8ee, 1.4);
    sunLight.position.set(10, 18, 10);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 40;

    const d = 11;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0003;

    this.scene.add(sunLight);
    this.sunLight = sunLight;

    // Soft fill from opposite side
    const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.4);
    fillLight.position.set(-10, 12, -10);
    this.scene.add(fillLight);
  }

  setupPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    // Subtle Bloom (low strength to prevent blinding lightballs)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.12, // subtle strength
      0.3,  // radius
      0.9   // high threshold (only glowing screens/LEDs bloom)
    );
    this.composer.addPass(bloomPass);

    // EffectComposer renders through off-screen targets, so the renderer cannot
    // apply its tone mapping and output color-space conversion automatically.
    this.composer.addPass(new OutputPass());
  }

  setCameraView(viewType, roomPos = null) {
    const normalizedView = viewType === '3d' ? 'axonometric' : viewType;
    if (this.viewObject && (normalizedView === 'axonometric' || normalizedView === '2d')) {
      return this.fitToObject(this.viewObject, normalizedView);
    }

    const endPosition = new THREE.Vector3();
    const endTarget = new THREE.Vector3(0, 0.8, 0);

    if (normalizedView === 'axonometric') {
      endPosition.set(13, 14, 13);
      endTarget.set(0, 0.8, 0);
    } else if (normalizedView === '2d') {
      endPosition.set(0, 18, 0.001);
      endTarget.set(0, 0, 0);
    } else if (normalizedView === 'first_person' || roomPos) {
      if (roomPos) {
        endTarget.copy(roomPos);
        endPosition.set(roomPos.x + 3, roomPos.y + 4, roomPos.z + 4);
      } else {
        endTarget.set(0.5, 1.2, 1.5);
        endPosition.set(4, 3, 5);
      }
    }

    this.animateCameraTo(endPosition, endTarget);
    return true;
  }

  animateCameraTo(position, target, duration = 1000) {
    const animationToken = (this.cameraAnimationToken ?? 0) + 1;
    this.cameraAnimationToken = animationToken;
    const startTime = performance.now();
    const startPosition = this.camera.position.clone();
    const startTarget = this.controls.target.clone();

    const animateCamera = (now) => {
      if (this.cameraAnimationToken !== animationToken) return;

      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);

      this.camera.position.lerpVectors(startPosition, position, ease);
      this.controls.target.lerpVectors(startTarget, target, ease);
      this.controls.update();

      if (progress < 1) {
        requestAnimationFrame(animateCamera);
      }
    };

    requestAnimationFrame(animateCamera);
  }

  fitToObject(object, viewType = 'axonometric') {
    object.updateWorldMatrix?.(true, true);
    const bounds = new THREE.Box3().setFromObject(object, true);
    if (bounds.isEmpty()) return false;

    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = size.length() / 2;
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    const distance = Math.max(radius / Math.sin(limitingFov / 2) * 1.15, 1);
    const maxDimension = Math.max(size.x, size.y, size.z);

    const normalizedView = viewType === '3d' ? 'axonometric' : viewType;
    const position = normalizedView === '2d'
      ? new THREE.Vector3(center.x, center.y + distance, center.z + 0.001)
      : center.clone().addScaledVector(new THREE.Vector3(1, 1, 1).normalize(), distance);

    this.camera.near = Math.max(distance - radius * 2, maxDimension * 0.001, 0.01);
    this.camera.far = Math.max(distance + radius * 4, this.camera.near + maxDimension * 4);
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = Math.max(maxDimension * 0.02, 0.1);
    this.controls.maxDistance = Math.max(distance * 3, maxDimension * 4);
    this.viewObject = object;
    this.animateCameraTo(position, center);
    return true;
  }

  addAnimCallback(fn) {
    this.animCallbacks.push(fn);
  }

  onWindowResize() {
    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(this.width, this.height);
    this.composer.setSize(this.width, this.height);
  }

  render(time) {
    this.controls.update();

    for (const callback of this.animCallbacks) {
      callback(time);
    }

    this.composer.render();
  }
}
