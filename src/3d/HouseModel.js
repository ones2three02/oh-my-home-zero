import * as THREE from 'three';

export class HouseModel {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // High quality procedural PBR textures
    this.textures = this.createPbrTextures();
    this.materials = this.createMaterials();

    // Build architectural elements
    this.buildGroundAndPlinth();
    this.buildFloors();
    this.buildWalls();
    this.buildBaseboards();
    this.buildWindowsAndDoors();
    this.buildRoomLabels();
  }

  createPbrTextures() {
    // 1. High-Res Italian Calacatta Marble Texture (Living/Dining/Foyer)
    const createMarbleTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      // Base warm cream-white marble
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#f5f0eb');
      grad.addColorStop(0.5, '#eae3da');
      grad.addColorStop(1, '#f0e9e1');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // Organic marble veins
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        ctx.strokeStyle = `rgba(180, 165, 150, ${0.15 + Math.random() * 0.25})`;
        ctx.beginPath();
        let x = Math.random() * 512;
        let y = Math.random() * 512;
        ctx.moveTo(x, y);
        for (let j = 0; j < 6; j++) {
          x += (Math.random() - 0.5) * 160;
          y += (Math.random() - 0.3) * 160;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Tile Grout Grid lines (800mm x 800mm tiles)
      ctx.strokeStyle = 'rgba(160, 150, 140, 0.4)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 512; x += 128) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
      }
      for (let y = 0; y <= 512; y += 128) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };

    // 2. Herringbone / Plank Hardwood Floor Texture (Bedrooms)
    const createWoodTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#b8834a';
      ctx.fillRect(0, 0, 512, 512);

      // Plank variations
      const plankH = 32;
      const plankW = 128;
      for (let y = 0; y < 512; y += plankH) {
        const offset = (y / plankH % 2) * (plankW / 2);
        for (let x = -plankW; x < 512 + plankW; x += plankW) {
          const shade = (Math.random() - 0.5) * 20;
          ctx.fillStyle = `rgb(${184 + shade}, ${131 + shade}, ${74 + shade})`;
          ctx.fillRect(x + offset, y, plankW - 2, plankH - 2);

          // Fine wood grain lines inside plank
          ctx.strokeStyle = 'rgba(100, 60, 20, 0.12)';
          ctx.lineWidth = 1;
          for (let g = 2; g < plankH - 2; g += 4) {
            ctx.beginPath();
            ctx.moveTo(x + offset, y + g);
            ctx.lineTo(x + offset + plankW, y + g + (Math.random() - 0.5) * 3);
            ctx.stroke();
          }
        }
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };

    // 3. Gray Slate Ceramic Tile (Kitchen & Bathroom)
    const createTileTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#949ba2';
      ctx.fillRect(0, 0, 256, 256);

      // Subtle noise texture
      const imgData = ctx.getImageData(0, 0, 256, 256);
      for (let i = 0; i < imgData.data.length; i += 4) {
        const noise = (Math.random() - 0.5) * 15;
        imgData.data[i] = Math.min(255, Math.max(0, imgData.data[i] + noise));
        imgData.data[i+1] = Math.min(255, Math.max(0, imgData.data[i+1] + noise));
        imgData.data[i+2] = Math.min(255, Math.max(0, imgData.data[i+2] + noise));
      }
      ctx.putImageData(imgData, 0, 0);

      // Tile grout
      ctx.strokeStyle = '#6c737c';
      ctx.lineWidth = 3;
      for (let x = 0; x <= 256; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
      }
      for (let y = 0; y <= 256; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };

    // 4. Balcony Outdoor Teak Decking
    const createDeckTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#7a6047';
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = '#4e3b2a';
      ctx.lineWidth = 4;
      for (let y = 0; y <= 256; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };

    return {
      marble: createMarbleTexture(),
      wood: createWoodTexture(),
      tile: createTileTexture(),
      deck: createDeckTexture()
    };
  }

  createMaterials() {
    this.textures.marble.repeat.set(6, 8);
    this.textures.wood.repeat.set(3, 4);
    this.textures.tile.repeat.set(4, 4);
    this.textures.deck.repeat.set(4, 2);

    return {
      marbleFloor: new THREE.MeshStandardMaterial({
        map: this.textures.marble,
        roughness: 0.15,
        metalness: 0.08,
        envMapIntensity: 1.2
      }),
      woodFloor: new THREE.MeshStandardMaterial({
        map: this.textures.wood,
        roughness: 0.35,
        metalness: 0.02
      }),
      tileFloor: new THREE.MeshStandardMaterial({
        map: this.textures.tile,
        roughness: 0.25,
        metalness: 0.05
      }),
      deckFloor: new THREE.MeshStandardMaterial({
        map: this.textures.deck,
        roughness: 0.6,
        metalness: 0.0
      }),
      wallInterior: new THREE.MeshStandardMaterial({
        color: 0xf7f5f0,
        roughness: 0.8,
        metalness: 0.0
      }),
      wallExterior: new THREE.MeshStandardMaterial({
        color: 0xe8e4dc,
        roughness: 0.85
      }),
      wallTopTrim: new THREE.MeshStandardMaterial({
        color: 0x22262e,
        roughness: 0.2,
        metalness: 0.5
      }),
      baseboardMat: new THREE.MeshStandardMaterial({
        color: 0x3d3126, // Warm dark walnut baseboard
        roughness: 0.4
      }),
      doorMat: new THREE.MeshStandardMaterial({
        color: 0x5a4433, // Natural oak wood door
        roughness: 0.4
      }),
      doorFrameMat: new THREE.MeshStandardMaterial({
        color: 0x2c221a,
        roughness: 0.3
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.25,
        roughness: 0.05,
        transmission: 0.9,
        thickness: 0.1,
        reflectivity: 0.9
      })
    };
  }

  buildGroundAndPlinth() {
    // Ground Shadow Plane
    const groundGeo = new THREE.PlaneGeometry(30, 30);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0a0e17,
      roughness: 0.9,
      metalness: 0.1
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.21;
    ground.receiveShadow = true;
    this.group.add(ground);

    // Architectural Plinth / Foundation Base
    const baseGeo = new THREE.BoxGeometry(10.5, 0.2, 14.1);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.6,
      metalness: 0.2
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set(0, -0.2, 0.3);
    baseMesh.receiveShadow = true;
    this.group.add(baseMesh);
  }

  buildFloors() {
    const rooms = [
      { name: 'living_dining', x: 0.6, z: 0.5, w: 5.7, d: 8.4, mat: this.materials.marbleFloor },
      { name: 'master_bed', x: -3.15, z: 2.25, w: 3.6, d: 5.4, mat: this.materials.woodFloor },
      { name: 'bed1', x: -3.3, z: -5.1, w: 3.3, d: 3.3, mat: this.materials.woodFloor },
      { name: 'bed2', x: 1.65, z: -5.1, w: 3.0, d: 3.3, mat: this.materials.woodFloor },
      { name: 'master_bath', x: -4.05, z: -1.95, w: 1.8, d: 3.0, mat: this.materials.tileFloor },
      { name: 'guest_bath', x: -0.75, z: -5.25, w: 1.8, d: 3.0, mat: this.materials.tileFloor },
      { name: 'kitchen', x: 4.05, z: -4.8, w: 1.8, d: 3.9, mat: this.materials.tileFloor },
      { name: 'balcony', x: 0.75, z: 5.85, w: 4.2, d: 1.8, mat: this.materials.deckFloor }
    ];

    rooms.forEach(r => {
      const geo = new THREE.BoxGeometry(r.w, 0.1, r.d);
      const mesh = new THREE.Mesh(geo, r.mat);
      mesh.position.set(r.x, -0.05, r.z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
  }

  buildWalls() {
    const wallH = 2.4;
    const wallThick = 0.2;

    const wallConfigs = [
      // 北侧外墙
      [-1.65, -6.75, 6.6, true],
      [3.15, -6.75, 3.6, true],
      // 南侧外墙 (阳台)
      [0.75, 6.75, 4.6, true],
      // 西侧外墙
      [-4.95, 0.3, 12.9, false],
      // 东侧外墙
      [4.95, -0.9, 11.7, false],

      // 内部隔墙
      [-1.65, -5.1, 3.3, false],
      [-3.15, -3.45, 3.6, true],
      [-3.15, -0.45, 3.6, true],
      [0.15, -5.1, 3.3, false],
      [3.15, -3.45, 3.6, true],
      [3.15, -2.85, 1.8, false],
      [-1.35, 4.95, 2.4, true],
      [2.85, 4.95, 2.4, true],
      [-1.35, 2.25, 5.4, false]
    ];

    wallConfigs.forEach(([x, z, len, isHoriz]) => {
      const w = isHoriz ? len : wallThick;
      const d = isHoriz ? wallThick : len;

      const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), this.materials.wallInterior);
      wallMesh.position.set(x, wallH / 2, z);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.group.add(wallMesh);

      // 深色切面墙顶边线 (Axonometric trim)
      const trimMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.06, d + 0.03), this.materials.wallTopTrim);
      trimMesh.position.set(x, wallH + 0.03, z);
      this.group.add(trimMesh);
    });
  }

  buildBaseboards() {
    // 墙根 踢脚线 (Baseboard Molding)
    const baseboardH = 0.12;
    const baseboardD = 0.02;

    const baseboardConfigs = [
      // 主卧内部踢脚线
      [-4.8, 2.25, 5.2, false],
      [-3.15, 4.8, 3.4, true],
      // 次卧1内部踢脚线
      [-4.8, -5.1, 3.1, false],
      [-3.3, -6.6, 3.1, true],
      // 次卧2内部踢脚线
      [3.0, -5.1, 3.1, false],
      [1.65, -6.6, 2.8, true],
      // 客厅踢脚线
      [3.4, 2.5, 4.6, false],
      [0.6, -3.3, 5.4, true]
    ];

    baseboardConfigs.forEach(([x, z, len, isHoriz]) => {
      const w = isHoriz ? len : baseboardD;
      const d = isHoriz ? baseboardD : len;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, baseboardH, d), this.materials.baseboardMat);
      mesh.position.set(x, baseboardH / 2, z);
      mesh.castShadow = true;
      this.group.add(mesh);
    });
  }

  buildWindowsAndDoors() {
    // 1. 客厅阳台重型铝合金落地推拉窗框
    const balconyFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.12), this.materials.doorFrameMat);
    balconyFrame.position.set(0.75, 1.1, 4.95);
    balconyFrame.castShadow = true;
    this.group.add(balconyFrame);

    const balconyGlass = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 0.04), this.materials.glass);
    balconyGlass.position.set(0.75, 1.1, 4.95);
    this.group.add(balconyGlass);

    // 2. 室内实木套装门 (含金属门锁把手)
    const doorPositions = [
      { x: -1.35, z: -0.45, rot: 0, label: '主卧门' },
      { x: -1.65, z: -3.45, rot: 0, label: '次卧1门' },
      { x: 0.15, z: -3.45, rot: 0, label: '次卧2门' },
      { x: -3.15, z: -0.45, rot: Math.PI / 2, label: '主卫门' },
      { x: -0.75, z: -3.75, rot: Math.PI / 2, label: '客卫门' }
    ];

    doorPositions.forEach(d => {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(d.x, 0, d.z);
      doorGroup.rotation.y = d.rot;

      // 门框
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.14), this.materials.doorFrameMat);
      frame.position.set(0, 1.05, 0);
      frame.castShadow = true;
      doorGroup.add(frame);

      // 半开木门扇 (Open 35 degrees)
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.82, 2.02, 0.05), this.materials.doorMat);
      panel.position.set(0.38, 1.01, 0.25);
      panel.rotation.y = 0.6;
      panel.castShadow = true;
      doorGroup.add(panel);

      // 金属拉手
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.15), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }));
      handle.position.set(0.7, 1.0, 0.32);
      handle.rotation.z = Math.PI / 2;
      doorGroup.add(handle);

      this.group.add(doorGroup);
    });
  }

  buildRoomLabels() {
    this.roomCenters = {
      master_bed: new THREE.Vector3(-3.15, 0.5, 2.25),
      bed1: new THREE.Vector3(-3.3, 0.5, -5.1),
      bed2: new THREE.Vector3(1.65, 0.5, -5.1),
      living: new THREE.Vector3(1.2, 0.5, 2.5),
      dining: new THREE.Vector3(1.2, 0.5, -1.8),
      kitchen: new THREE.Vector3(4.05, 0.5, -4.8),
      balcony: new THREE.Vector3(0.75, 0.5, 5.85),
      foyer: new THREE.Vector3(4.05, 0.5, -1.2)
    };
  }
}
