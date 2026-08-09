import * as THREE from 'three';

export class FurnitureFactory {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.materials = {
      sofaFabric: new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.85 }),
      cushionFabric: new THREE.MeshStandardMaterial({ color: 0x4c566a, roughness: 0.9 }),
      throwFabric: new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.95 }),
      pillowPattern: new THREE.MeshStandardMaterial({ color: 0xe5e9f0, roughness: 0.9 }),
      woodWalnut: new THREE.MeshStandardMaterial({ color: 0x2e2319, roughness: 0.4 }),
      woodOak: new THREE.MeshStandardMaterial({ color: 0xc89b65, roughness: 0.45 }),
      metalBlack: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25, metalness: 0.85 }),
      metalChrome: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.1, metalness: 0.95 }),
      marbleTop: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.05 }),
      pillowWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
      duvetGrey: new THREE.MeshStandardMaterial({ color: 0x8892b0, roughness: 0.95 }),
      rugTexture: new THREE.MeshStandardMaterial({ color: 0x434c5e, roughness: 1.0 }),
      plantGreen: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 }),
      potWhite: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.2 }),
      sanitaryWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.1, metalness: 0.1 }),
      glassClear: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, transmission: 0.9, roughness: 0.05 }),
      mirrorMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.05, metalness: 0.95 }),
      lampShade: new THREE.MeshStandardMaterial({ color: 0xfff8e7, emissive: 0xffe8b3, emissiveIntensity: 0.4, roughness: 0.6 })
    };

    this.buildLivingRoom();
    this.buildDiningRoom();
    this.buildKitchen();
    this.buildMasterBedroom();
    this.buildBedrooms();
    this.buildBathrooms();
    this.buildBalcony();
  }

  buildLivingRoom() {
    // 1. 客厅织物羊毛混纺大地毯 (Carpet Rug)
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.02, 2.7),
      this.materials.rugTexture
    );
    rug.position.set(1.2, 0.01, 2.5);
    rug.receiveShadow = true;
    this.group.add(rug);

    // 2. 现代意式 L 型精装沙发 (L-shaped Sofa)
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(2.4, 0, 2.5);

    // 沙发底部脚踏板与脚跟
    const baseBoard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 2.6), this.materials.woodWalnut);
    baseBoard.position.set(-0.1, 0.06, 0);
    baseBoard.castShadow = true;
    sofaGroup.add(baseBoard);

    // 主靠背
    const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.7, 2.6), this.materials.sofaFabric);
    backRest.position.set(0.6, 0.52, 0);
    backRest.castShadow = true;
    sofaGroup.add(backRest);

    // 独立舒适厚座垫
    [[-0.7], [0.1], [0.9]].forEach(([zPos]) => {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.28, 0.8), this.materials.cushionFabric);
      cushion.position.set(-0.1, 0.26, zPos);
      cushion.castShadow = true;
      sofaGroup.add(cushion);
    });

    // 贵妃榻延展
    const loungeCushion = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.28, 0.95), this.materials.cushionFabric);
    loungeCushion.position.set(-1.15, 0.26, 0.825);
    loungeCushion.castShadow = true;
    sofaGroup.add(loungeCushion);

    // 双侧斜度扶手
    const armRest = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.22), this.materials.sofaFabric);
    armRest.position.set(-0.35, 0.38, -1.25);
    armRest.castShadow = true;
    sofaGroup.add(armRest);

    // 装饰靠枕与休闲搭毯
    [[-0.2, -0.7], [0.1, 0.1], [-0.7, 0.8]].forEach(([cx, cz]) => {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.14), this.materials.pillowPattern);
      pillow.position.set(cx, 0.52, cz);
      pillow.rotation.y = Math.PI / 7;
      pillow.castShadow = true;
      sofaGroup.add(pillow);
    });

    const throwMesh = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.03, 0.85), this.materials.throwFabric);
    throwMesh.position.set(-0.7, 0.42, -0.35);
    throwMesh.rotation.z = -0.12;
    sofaGroup.add(throwMesh);

    this.group.add(sofaGroup);

    // 3. 大理石双层子母茶几 (Marble Coffee Table)
    const tableGroup = new THREE.Group();
    tableGroup.position.set(1.0, 0, 2.5);

    const topMesh = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.75), this.materials.marbleTop);
    topMesh.position.set(0, 0.36, 0);
    topMesh.castShadow = true;
    tableGroup.add(topMesh);

    const legGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.33);
    [[-0.55, -0.28], [0.55, -0.28], [-0.55, 0.28], [0.55, 0.28]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, this.materials.metalBlack);
      leg.position.set(lx, 0.165, lz);
      tableGroup.add(leg);
    });

    // 茶几透明玻璃花瓶与枯枝摆件
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.24), this.materials.glassClear);
    vase.position.set(-0.35, 0.51, 0.12);
    tableGroup.add(vase);

    this.group.add(tableGroup);

    // 4. 悬空黑胡桃木电视柜
    const tvCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 2.3), this.materials.woodWalnut);
    tvCabinet.position.set(-0.4, 0.19, 2.5);
    tvCabinet.castShadow = true;
    this.group.add(tvCabinet);
  }

  buildDiningRoom() {
    const diningGroup = new THREE.Group();
    diningGroup.position.set(1.2, 0, -1.8);

    // 原木餐桌
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.06, 0.95), this.materials.woodOak);
    tableTop.position.set(0, 0.75, 0);
    tableTop.castShadow = true;
    diningGroup.add(tableTop);

    const legGeo = new THREE.CylinderGeometry(0.035, 0.025, 0.72);
    [[-0.72, -0.38], [0.72, -0.38], [-0.72, 0.38], [0.72, 0.38]].forEach(([x, z]) => {
      const leg = new THREE.Mesh(legGeo, this.materials.metalBlack);
      leg.position.set(x, 0.36, z);
      diningGroup.add(leg);
    });

    // 6把带靠背餐椅
    const chairPositions = [
      [-0.5, -0.68, 0], [0.5, -0.68, 0],
      [-0.5, 0.68, Math.PI], [0.5, 0.68, Math.PI],
      [-0.98, 0, Math.PI / 2], [0.98, 0, -Math.PI / 2]
    ];

    chairPositions.forEach(([cx, cz, rot]) => {
      const chair = new THREE.Group();
      chair.position.set(cx, 0, cz);
      chair.rotation.y = rot;

      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), this.materials.cushionFabric);
      seat.position.y = 0.45;
      seat.castShadow = true;
      chair.add(seat);

      const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.04), this.materials.woodOak);
      back.position.set(0, 0.65, -0.19);
      back.castShadow = true;
      chair.add(back);

      const chairLeg = new THREE.CylinderGeometry(0.02, 0.02, 0.43);
      [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(chairLeg, this.materials.metalBlack);
        leg.position.set(lx, 0.215, lz);
        chair.add(leg);
      });
      diningGroup.add(chair);
    });

    this.group.add(diningGroup);
  }

  buildKitchen() {
    const kitchenGroup = new THREE.Group();
    kitchenGroup.position.set(4.05, 0, -4.8);

    // L型厨房整体橱柜
    const baseCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 0.75), this.materials.marbleTop);
    baseCabinet.position.set(0, 0.425, -0.9);
    baseCabinet.castShadow = true;
    kitchenGroup.add(baseCabinet);

    // 不锈钢双水槽与水龙头
    const sink = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.42), this.materials.metalChrome);
    sink.position.set(-0.25, 0.86, -0.9);
    kitchenGroup.add(sink);

    const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22), this.materials.metalChrome);
    faucet.position.set(-0.25, 0.97, -1.05);
    kitchenGroup.add(faucet);

    // 燃气灶
    const cooktop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.35), this.materials.metalBlack);
    cooktop.position.set(0.35, 0.86, -0.9);
    kitchenGroup.add(cooktop);

    this.group.add(kitchenGroup);
  }

  buildMasterBedroom() {
    const masterGroup = new THREE.Group();
    masterGroup.position.set(-3.15, 0, 2.25);

    // 双人软包大床 (King Size Bed)
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.32, 2.15), this.materials.woodWalnut);
    bedFrame.position.set(-0.7, 0.16, 0);
    bedFrame.castShadow = true;
    masterGroup.add(bedFrame);

    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.26, 2.05), this.materials.pillowWhite);
    mattress.position.set(-0.7, 0.43, 0);
    mattress.castShadow = true;
    masterGroup.add(mattress);

    const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 1.45), this.materials.duvetGrey);
    duvet.position.set(-0.7, 0.58, 0.28);
    duvet.castShadow = true;
    masterGroup.add(duvet);

    // 软包头枕靠背
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 2.3), this.materials.sofaFabric);
    headboard.position.set(-1.68, 0.58, 0);
    headboard.castShadow = true;
    masterGroup.add(headboard);

    // 4个舒适羽绒枕头
    [[-0.45, 0.2], [0.45, 0.2], [-0.45, -0.2], [0.45, -0.2]].forEach(([pz, pxOffset]) => {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.62), this.materials.pillowWhite);
      pillow.position.set(-1.3 + pxOffset, 0.62, pz);
      pillow.castShadow = true;
      masterGroup.add(pillow);
    });

    // 双侧对称床头柜与温馨床头台灯
    [-1.28, 1.28].forEach(nz => {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.46, 0.45), this.materials.woodWalnut);
      stand.position.set(-1.48, 0.23, nz);
      stand.castShadow = true;
      masterGroup.add(stand);

      // 床头罩灯 (Nightstand Lamp)
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18), this.materials.metalBlack);
      lampBase.position.set(-1.48, 0.55, nz);
      masterGroup.add(lampBase);

      const lampShadeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.22), this.materials.lampShade);
      lampShadeMesh.position.set(-1.48, 0.72, nz);
      masterGroup.add(lampShadeMesh);
    });

    // 大衣柜
    const wardrobe = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.25, 1.9), this.materials.woodOak);
    wardrobe.position.set(1.1, 1.125, -1.2);
    wardrobe.castShadow = true;
    masterGroup.add(wardrobe);

    this.group.add(masterGroup);
  }

  buildBedrooms() {
    // 次卧1
    const bed1Group = new THREE.Group();
    bed1Group.position.set(-3.3, 0, -5.1);

    const bed1 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 2.05), this.materials.woodOak);
    bed1.position.set(-0.6, 0.17, 0);
    bed1.castShadow = true;
    bed1Group.add(bed1);

    this.group.add(bed1Group);

    // 次卧2
    const bed2Group = new THREE.Group();
    bed2Group.position.set(1.65, 0, -5.1);

    const bed2 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 2.05), this.materials.woodOak);
    bed2.position.set(0.6, 0.17, 0);
    bed2.castShadow = true;
    bed2Group.add(bed2);

    this.group.add(bed2Group);
  }

  buildBathrooms() {
    const vanityGroup = new THREE.Group();
    vanityGroup.position.set(-4.5, 0, -1.2);

    // 悬空洗手柜
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.9), this.materials.woodWalnut);
    cabinet.position.y = 0.44;
    cabinet.castShadow = true;
    vanityGroup.add(cabinet);

    // 台上盆
    const basin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.6), this.materials.sanitaryWhite);
    basin.position.y = 0.74;
    vanityGroup.add(basin);

    // 独立发光智能圆角镜
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 0.8), this.materials.mirrorMat);
    mirror.position.set(-0.25, 1.4, 0);
    vanityGroup.add(mirror);

    this.group.add(vanityGroup);

    // 马桶
    const toilet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.65), this.materials.sanitaryWhite);
    toilet.position.set(-4.2, 0.22, -2.5);
    toilet.castShadow = true;
    this.group.add(toilet);
  }

  buildBalcony() {
    const balconyGroup = new THREE.Group();
    balconyGroup.position.set(-0.5, 0, 5.85);

    // 阳台圆桌
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05), this.materials.woodWalnut);
    table.position.y = 0.68;
    balconyGroup.add(table);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65), this.materials.metalBlack);
    leg.position.y = 0.33;
    balconyGroup.add(leg);

    // 龟背竹绿植
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.5), this.materials.potWhite);
    pot.position.set(1.5, 0.25, 0);
    pot.castShadow = true;
    balconyGroup.add(pot);

    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), this.materials.plantGreen);
      leaf.scale.set(1.2, 2.2, 0.2);
      leaf.rotation.set((Math.random() - 0.5) * 0.4, (i * Math.PI) / 3, (Math.random() - 0.5) * 0.4);
      leaf.position.set(1.5 + (Math.random() - 0.5) * 0.1, 0.6 + i * 0.1, (Math.random() - 0.5) * 0.1);
      balconyGroup.add(leaf);
    }

    this.group.add(balconyGroup);
  }
}
