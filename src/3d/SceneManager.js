import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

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
    this.setCameraView('axonometric');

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
  }

  setCameraView(viewType, roomPos = null) {
    const duration = 1000;
    const startTime = performance.now();

    const startPos = this.camera.position.clone();
    const startTarget = this.controls ? this.controls.target.clone() : new THREE.Vector3(0, 0, 0);

    let endPos = new THREE.Vector3();
    let endTarget = new THREE.Vector3(0, 0.8, 0);

    if (viewType === 'axonometric') {
      endPos.set(13, 14, 13);
      endTarget.set(0, 0.8, 0);
    } else if (viewType === '2d') {
      endPos.set(0, 18, 0.001);
      endTarget.set(0, 0, 0);
    } else if (viewType === 'first_person' || roomPos) {
      if (roomPos) {
        endTarget.copy(roomPos);
        endPos.set(roomPos.x + 3, roomPos.y + 4, roomPos.z + 4);
      } else {
        endTarget.set(0.5, 1.2, 1.5);
        endPos.set(4, 3, 5);
      }
    }

    const animateCamera = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);

      this.camera.position.lerpVectors(startPos, endPos, ease);
      this.controls.target.lerpVectors(startTarget, endTarget, ease);
      this.controls.update();

      if (progress < 1) {
        requestAnimationFrame(animateCamera);
      }
    };

    requestAnimationFrame(animateCamera);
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
