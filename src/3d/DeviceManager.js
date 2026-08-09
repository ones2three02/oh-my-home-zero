import * as THREE from 'three';

export class DeviceManager {
  constructor(scene, store) {
    this.scene = scene;
    this.store = store;
    this.deviceMeshes = {};
    this.deviceLights = {};
    this.particleSystems = {};
    this.hotspotGroup = new THREE.Group();
    this.scene.add(this.hotspotGroup);

    this.initDeviceModels();
    this.initHotspots();

    this.store.subscribe((event, data) => {
      this.onStoreUpdate(event, data);
    });
  }

  initDeviceModels() {
    const devices = this.store.devices;

    // 1. 客厅 75寸 8K 智能电视 (dev_living_tv)
    const tvGroup = new THREE.Group();
    tvGroup.position.set(devices.dev_living_tv.pos.x, devices.dev_living_tv.pos.y, devices.dev_living_tv.pos.z);

    const tvFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.96, 1.68),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.85 })
    );
    tvGroup.add(tvFrame);

    const tvCanvas = document.createElement('canvas');
    tvCanvas.width = 1024;
    tvCanvas.height = 576;
    this.tvCtx = tvCanvas.getContext('2d');
    this.tvTexture = new THREE.CanvasTexture(tvCanvas);

    this.tvScreenMat = new THREE.MeshStandardMaterial({
      map: this.tvTexture,
      emissiveMap: this.tvTexture,
      emissive: 0xffffff,
      emissiveIntensity: devices.dev_living_tv.power ? 0.6 : 0.0,
      roughness: 0.1
    });

    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 0.92), this.tvScreenMat);
    tvScreen.rotation.y = Math.PI / 2;
    tvScreen.position.x = 0.023;
    tvGroup.add(tvScreen);

    const tvLight = new THREE.PointLight(0x60a5fa, devices.dev_living_tv.power ? 0.8 : 0, 4);
    tvLight.position.set(0.4, 0, 0);
    tvGroup.add(tvLight);

    this.deviceMeshes.dev_living_tv = tvGroup;
    this.deviceLights.dev_living_tv = { light: tvLight, mesh: tvScreen };
    this.scene.add(tvGroup);
    this.updateTvScreen(devices.dev_living_tv.power);

    // 2. 变频空调系统 (dev_living_ac, dev_master_ac, dev_bed1_ac)
    ['dev_living_ac', 'dev_master_ac', 'dev_bed1_ac'].forEach(id => {
      const dev = devices[id];
      if (!dev) return;

      const acGroup = new THREE.Group();
      acGroup.position.set(dev.pos.x, dev.pos.y, dev.pos.z);

      const acMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.32, 0.95),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
      );
      acMesh.castShadow = true;
      acGroup.add(acMesh);

      // Compact LED status line
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.33, 0.02, 0.85),
        new THREE.MeshStandardMaterial({
          color: 0x3b82f6,
          emissive: 0x3b82f6,
          emissiveIntensity: dev.power ? 0.8 : 0
        })
      );
      ledStrip.position.set(0, -0.11, 0);
      acGroup.add(ledStrip);

      this.deviceMeshes[id] = acGroup;
      this.deviceLights[id] = { light: null, mesh: ledStrip };
      this.scene.add(acGroup);

      this.setupAcParticles(id, dev.pos);
    });

    // 3. 灯具类（内嵌式精细射灯/吊灯，消除庞大巨型发光球）
    const lightConfigs = [
      { id: 'dev_living_light', color: 0xfffaed, intensity: 1.2, radius: 6 },
      { id: 'dev_dining_pendant', color: 0xffebc2, intensity: 1.5, radius: 4 },
      { id: 'dev_master_light', color: 0xfff3e0, intensity: 1.0, radius: 5 },
      { id: 'dev_bed1_light', color: 0xfff8e7, intensity: 0.9, radius: 4 },
      { id: 'dev_bed2_light', color: 0xffffff, intensity: 0.9, radius: 4 },
      { id: 'dev_kitchen_light', color: 0xffffff, intensity: 1.0, radius: 4 }
    ];

    lightConfigs.forEach(cfg => {
      const dev = devices[cfg.id];
      if (!dev) return;

      const lampGroup = new THREE.Group();
      lampGroup.position.set(dev.pos.x, dev.pos.y, dev.pos.z);

      // 内嵌式隐形射灯边框 (Small recessed ceiling downlight ring)
      const ringMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.14, 0.03, 24),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.8 })
      );
      lampGroup.add(ringMesh);

      // 射灯内发光透镜 (Recessed Lens)
      const lensMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.031, 24),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: dev.power ? cfg.color : 0x000000,
          emissiveIntensity: dev.power ? 0.7 : 0,
          roughness: 0.1
        })
      );
      lampGroup.add(lensMesh);

      // 向下聚光 SpotLight
      const spotLight = new THREE.SpotLight(cfg.color, dev.power ? cfg.intensity : 0);
      spotLight.position.set(0, -0.02, 0);
      spotLight.target.position.set(0, -3, 0);
      spotLight.angle = Math.PI / 4;
      spotLight.penumbra = 0.5;
      spotLight.castShadow = true;
      spotLight.shadow.bias = -0.001;

      lampGroup.add(spotLight);
      lampGroup.add(spotLight.target);

      this.deviceMeshes[cfg.id] = lampGroup;
      this.deviceLights[cfg.id] = { light: spotLight, mesh: lensMesh };
      this.scene.add(lampGroup);
    });

    // 4. 客厅背景墙 RGB 氛围灯带 (dev_living_strip)
    const stripDev = devices.dev_living_strip;
    const stripGroup = new THREE.Group();
    stripGroup.position.set(stripDev.pos.x, stripDev.pos.y, stripDev.pos.z);

    const stripMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.82, 1.8),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: stripDev.power ? 0.8 : 0
      })
    );
    stripGroup.add(stripMesh);

    const stripLight = new THREE.PointLight(0x3b82f6, stripDev.power ? 1.0 : 0, 3);
    stripLight.position.set(0.1, 0, 0);
    stripGroup.add(stripLight);

    this.deviceMeshes.dev_living_strip = stripGroup;
    this.deviceLights.dev_living_strip = { light: stripLight, mesh: stripMesh };
    this.scene.add(stripGroup);

    // 5. 扫地机器人 (dev_sweeper)
    const robotGroup = new THREE.Group();
    robotGroup.position.set(devices.dev_sweeper.pos.x, devices.dev_sweeper.pos.y, devices.dev_sweeper.pos.z);

    const robotBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.07, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 })
    );
    robotBody.position.y = 0.035;
    robotGroup.add(robotBody);

    const turret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.8 })
    );
    turret.position.set(0, 0.08, 0.05);
    robotGroup.add(turret);

    this.deviceMeshes.dev_sweeper = robotGroup;
    this.scene.add(robotGroup);
  }

  setupAcParticles(id, pos) {
    const particleCount = 35;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);

    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 1] = -Math.random() * 1.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: 0x60a5fa,
      size: 0.06,
      transparent: true,
      opacity: 0.6
    });

    const particles = new THREE.Points(geometry, material);
    particles.position.set(pos.x, pos.y, pos.z);
    particles.visible = this.store.devices[id].power;
    this.scene.add(particles);

    this.particleSystems[id] = particles;
  }

  initHotspots() {
    Object.values(this.store.devices).forEach(dev => {
      const group = new THREE.Group();
      group.position.set(dev.pos.x, dev.pos.y + 0.35, dev.pos.z);

      // Translucent floating dot icon
      const ringGeo = new THREE.RingGeometry(0.07, 0.1, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: dev.power ? 0x3b82f6 : 0x64748b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);

      const coreGeo = new THREE.SphereGeometry(0.045, 16, 16);
      const coreMat = new THREE.MeshStandardMaterial({
        color: dev.power ? 0x60a5fa : 0x94a3b8,
        emissive: dev.power ? 0x3b82f6 : 0x000000,
        emissiveIntensity: dev.power ? 0.8 : 0
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.userData = { deviceId: dev.id, isHotspot: true };
      group.add(core);

      this.hotspotGroup.add(group);
    });
  }

  updateTvScreen(isPowerOn) {
    if (!this.tvCtx) return;

    if (!isPowerOn) {
      this.tvCtx.fillStyle = '#070a12';
      this.tvCtx.fillRect(0, 0, 1024, 576);
    } else {
      const grad = this.tvCtx.createLinearGradient(0, 0, 1024, 576);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1e1b4b');
      this.tvCtx.fillStyle = grad;
      this.tvCtx.fillRect(0, 0, 1024, 576);

      this.tvCtx.fillStyle = '#3b82f6';
      this.tvCtx.fillRect(40, 40, 240, 12);

      this.tvCtx.fillStyle = '#ffffff';
      this.tvCtx.font = 'bold 44px Inter, sans-serif';
      this.tvCtx.fillText('SMART HOME 3D', 40, 110);

      this.tvCtx.fillStyle = '#94a3b8';
      this.tvCtx.font = '24px Inter, sans-serif';
      this.tvCtx.fillText('Live Digital Twin System · 128m²', 40, 150);

      this.tvCtx.fillStyle = '#1e293b';
      this.tvCtx.strokeStyle = '#60a5fa';
      this.tvCtx.lineWidth = 4;
      this.tvCtx.strokeRect(500, 50, 480, 280);
      this.tvCtx.fillRect(500, 50, 480, 280);

      this.tvCtx.fillStyle = '#60a5fa';
      this.tvCtx.font = '32px Inter, sans-serif';
      this.tvCtx.fillText('4K HDR Cinema', 620, 200);

      this.tvCtx.fillStyle = 'rgba(30, 41, 59, 0.8)';
      this.tvCtx.fillRect(40, 370, 940, 150);

      this.tvCtx.fillStyle = '#10b981';
      this.tvCtx.font = 'bold 32px Inter';
      this.tvCtx.fillText('Power: 420 W', 80, 455);
      this.tvCtx.fillStyle = '#f59e0b';
      this.tvCtx.fillText('Temp: 24.5°C', 400, 455);
      this.tvCtx.fillStyle = '#3b82f6';
      this.tvCtx.fillText('AQI: 15 Excellent', 700, 455);
    }

    if (this.tvScreenMat) {
      this.tvScreenMat.emissiveIntensity = isPowerOn ? 0.6 : 0.0;
    }
    this.tvTexture.needsUpdate = true;
  }

  onStoreUpdate(event, data) {
    if (event === 'device_updated') {
      const dev = data.device;

      if (dev.id === 'dev_living_tv') {
        this.updateTvScreen(dev.power);
      }

      if (this.deviceLights[dev.id]) {
        const { light, mesh } = this.deviceLights[dev.id];
        if (light) {
          light.intensity = dev.power ? (dev.brightness ? dev.brightness / 70 : 1.2) : 0;
          if (dev.color) light.color.set(dev.color);
        }
        if (mesh && mesh.material) {
          if (dev.color && mesh.material.emissive) mesh.material.emissive.set(dev.color);
          mesh.material.emissiveIntensity = dev.power ? 0.7 : 0;
        }
      }

      if (this.particleSystems[dev.id]) {
        this.particleSystems[dev.id].visible = dev.power;
      }
    } else if (event === 'mode_changed' || event === 'bulk_update') {
      Object.values(this.store.devices).forEach(dev => {
        this.onStoreUpdate('device_updated', { deviceId: dev.id, device: dev });
      });
    }
  }

  updateAnimations(time) {
    const sweeper = this.deviceMeshes.dev_sweeper;
    const sweeperDev = this.store.devices.dev_sweeper;

    if (sweeper && sweeperDev.power && sweeperDev.status === 'cleaning') {
      const t = time * 0.0008;
      sweeper.position.x = 1.0 + Math.sin(t) * 1.8;
      sweeper.position.z = 1.0 + Math.cos(t * 0.7) * 2.2;
      sweeper.rotation.y = t * 1.5;
    }

    Object.entries(this.particleSystems).forEach(([id, particles]) => {
      if (particles.visible) {
        const posAttr = particles.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          let y = posAttr.getY(i);
          y -= 0.02;
          if (y < -1.5) y = 0;
          posAttr.setY(i, y);
        }
        posAttr.needsUpdate = true;
      }
    });

    this.hotspotGroup.children.forEach((group, idx) => {
      group.rotation.y += 0.02;
      const s = 1 + Math.sin(time * 0.004 + idx) * 0.1;
      group.scale.set(s, s, s);
    });
  }
}
