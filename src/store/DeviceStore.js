// Smart Home Device & Scene State Store
export class DeviceStore {
  constructor() {
    this.currentMode = 'home';
    this.currentRoomFilter = 'all';
    this.listeners = [];

    // Environment Sensor Data
    this.env = {
      temp: 24.5,
      humidity: 52,
      aqi: 15,
      aqiText: '优',
      todayKwh: 8.6
    };

    // 18 Smart Home Devices mapped to the 128m² Floorplan
    this.devices = {
      // --- Living Room (客厅 20.5m²) ---
      dev_living_tv: {
        id: 'dev_living_tv',
        name: '客厅 75寸 8K 智能电视',
        room: 'living',
        roomName: '客厅 (20.5m²)',
        icon: 'tv',
        type: 'tv',
        power: true,
        watts: 180,
        pos: { x: -0.4, y: 1.2, z: 2.5 }
      },
      dev_living_ac: {
        id: 'dev_living_ac',
        name: '客厅中央空调变频全温控',
        room: 'living',
        roomName: '客厅 (20.5m²)',
        icon: 'snowflake',
        type: 'ac',
        power: true,
        temp: 24,
        mode: 'cool', // cool, heat, fan
        speed: 2, // 1, 2, 3
        watts: 950,
        pos: { x: 1.5, y: 2.6, z: 0.5 }
      },
      dev_living_light: {
        id: 'dev_living_light',
        name: '客厅吸顶无极调光主灯',
        room: 'living',
        roomName: '客厅 (20.5m²)',
        icon: 'lightbulb',
        type: 'light',
        power: true,
        color: '#fffaed', // warm white
        brightness: 85,
        watts: 60,
        pos: { x: 1.2, y: 2.8, z: 2.5 }
      },
      dev_living_strip: {
        id: 'dev_living_strip',
        name: '客厅电视背景墙 RGB 氛围灯带',
        room: 'living',
        roomName: '客厅 (20.5m²)',
        icon: 'sparkles',
        type: 'rgb_light',
        power: true,
        color: '#3b82f6',
        brightness: 60,
        watts: 24,
        pos: { x: -0.4, y: 0.7, z: 2.5 }
      },
      dev_living_curtain: {
        id: 'dev_living_curtain',
        name: '客厅双层电动遮阳窗帘',
        room: 'living',
        roomName: '客厅 (20.5m²)',
        icon: 'columns',
        type: 'curtain',
        power: true,
        openPercent: 80, // 0 - 100%
        watts: 15,
        pos: { x: 3.5, y: 1.5, z: 4.8 }
      },

      // --- Dining Room (餐厅 13.4m²) ---
      dev_dining_pendant: {
        id: 'dev_dining_pendant',
        name: '餐厅北欧风氛围吊灯',
        room: 'dining',
        roomName: '餐厅 (13.4m²)',
        icon: 'sun',
        type: 'light',
        power: true,
        color: '#ffebc2',
        brightness: 90,
        watts: 45,
        pos: { x: 1.2, y: 2.2, z: -1.8 }
      },
      dev_refrigerator: {
        id: 'dev_refrigerator',
        name: '厨房/餐厅对开门智能冰箱',
        room: 'dining',
        roomName: '餐厅/厨房通道',
        icon: 'box',
        type: 'fridge',
        power: true,
        watts: 85,
        pos: { x: 3.0, y: 1.0, z: -2.7 }
      },

      // --- Kitchen (厨房 7.0m²) ---
      dev_kitchen_hood: {
        id: 'dev_kitchen_hood',
        name: '厨房大吸力智能油烟机',
        room: 'kitchen',
        roomName: '厨房 (7.0m²)',
        icon: 'wind',
        type: 'hood',
        power: false,
        speed: 0,
        watts: 220,
        pos: { x: 4.0, y: 1.8, z: -5.5 }
      },
      dev_kitchen_light: {
        id: 'dev_kitchen_light',
        name: '厨房防水防油平板凉霸灯',
        room: 'kitchen',
        roomName: '厨房 (7.0m²)',
        icon: 'lightbulb',
        type: 'light',
        power: true,
        color: '#ffffff',
        brightness: 100,
        watts: 30,
        pos: { x: 4.0, y: 2.8, z: -4.5 }
      },

      // --- Master Bedroom (主卧 16.8m²) ---
      dev_master_light: {
        id: 'dev_master_light',
        name: '主卧智能护眼羽毛主灯',
        room: 'master_bed',
        roomName: '主卧套房 (16.8m²)',
        icon: 'lightbulb',
        type: 'light',
        power: true,
        color: '#fff3e0',
        brightness: 70,
        watts: 40,
        pos: { x: -3.2, y: 2.8, z: 2.2 }
      },
      dev_master_ac: {
        id: 'dev_master_ac',
        name: '主卧壁挂静音温湿度空调',
        room: 'master_bed',
        roomName: '主卧套房 (16.8m²)',
        icon: 'snowflake',
        type: 'ac',
        power: true,
        temp: 25,
        mode: 'cool',
        speed: 1,
        watts: 650,
        pos: { x: -4.7, y: 2.2, z: 4.0 }
      },
      dev_master_purifier: {
        id: 'dev_master_purifier',
        name: '主卧除甲醛智能空气净化器',
        room: 'master_bed',
        roomName: '主卧套房 (16.8m²)',
        icon: 'fan',
        type: 'purifier',
        power: true,
        speed: 1,
        watts: 35,
        pos: { x: -1.6, y: 0.4, z: 4.5 }
      },

      // --- Bedroom 1 (次卧1 11.2m²) ---
      dev_bed1_light: {
        id: 'dev_bed1_light',
        name: '次卧1现代简约吸顶灯',
        room: 'bed1',
        roomName: '次卧1 (11.2m²)',
        icon: 'lightbulb',
        type: 'light',
        power: false,
        color: '#fff8e7',
        brightness: 75,
        watts: 32,
        pos: { x: -3.3, y: 2.8, z: -5.0 }
      },
      dev_bed1_ac: {
        id: 'dev_bed1_ac',
        name: '次卧1挂式空调',
        room: 'bed1',
        roomName: '次卧1 (11.2m²)',
        icon: 'snowflake',
        type: 'ac',
        power: false,
        temp: 26,
        watts: 550,
        pos: { x: -4.7, y: 2.2, z: -3.8 }
      },

      // --- Bedroom 2 (次卧2 10.1m²) ---
      dev_bed2_light: {
        id: 'dev_bed2_light',
        name: '次卧2智能圆形发光主灯',
        room: 'bed2',
        roomName: '次卧2 (10.1m²)',
        icon: 'lightbulb',
        type: 'light',
        power: true,
        color: '#ffffff',
        brightness: 80,
        watts: 32,
        pos: { x: 1.6, y: 2.8, z: -5.0 }
      },

      // --- Balcony (阳台 7.6m²) ---
      dev_balcony_washer: {
        id: 'dev_balcony_washer',
        name: '阳台柜智能洗烘一体机',
        room: 'balcony',
        roomName: '阳台 (7.6m²)',
        icon: 'disc',
        type: 'washer',
        power: false,
        watts: 1200,
        pos: { x: 2.4, y: 0.6, z: 5.8 }
      },
      dev_balcony_hanger: {
        id: 'dev_balcony_hanger',
        name: '阳台电动升降热风烘干晾衣架',
        room: 'balcony',
        roomName: '阳台 (7.6m²)',
        icon: 'arrow-down-up',
        type: 'hanger',
        power: false,
        heightPercent: 100, // 0 down, 100 up
        watts: 45,
        pos: { x: 0.5, y: 2.6, z: 5.8 }
      },

      // --- Foyer / Entry (玄关 2.8m²) ---
      dev_door_lock: {
        id: 'dev_door_lock',
        name: '玄关全自动人脸识别智能锁',
        room: 'foyer',
        roomName: '玄关 (2.8m²)',
        icon: 'lock',
        type: 'lock',
        locked: true,
        watts: 5,
        pos: { x: 4.8, y: 1.2, z: -1.2 }
      },

      // --- Sweeper Robot ---
      dev_sweeper: {
        id: 'dev_sweeper',
        name: '全屋雷达基站扫拖机器人',
        room: 'living',
        roomName: '全屋全巡游打扫',
        icon: 'bot',
        type: 'sweeper',
        power: true,
        status: 'cleaning', // cleaning, charging
        watts: 40,
        pos: { x: 0.5, y: 0.1, z: 0.5 }
      }
    };
  }

  // Subscribe to state changes
  subscribe(fn) {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter(l => l !== fn);
    };
  }

  notify(event, data) {
    this.listeners.forEach(fn => fn(event, data, this));
  }

  // Calculate total power (W)
  getTotalPower() {
    let total = 0;
    Object.values(this.devices).forEach(dev => {
      if (dev.power) {
        total += dev.watts || 0;
      }
    });
    return total;
  }

  // Toggle single device power
  toggleDevicePower(id, forceState = null) {
    const dev = this.devices[id];
    if (!dev) return;

    if (forceState !== null) {
      dev.power = forceState;
    } else {
      dev.power = !dev.power;
    }

    this.notify('device_updated', { deviceId: id, device: dev });
  }

  // Update arbitrary properties of a device
  updateDevice(id, patch) {
    const dev = this.devices[id];
    if (!dev) return;

    Object.assign(dev, patch);
    this.notify('device_updated', { deviceId: id, device: dev });
  }

  // Set Scene Mode ('home', 'away', 'cinema', 'sleep')
  setMode(modeKey) {
    this.currentMode = modeKey;

    if (modeKey === 'home') {
      // 回家模式
      this.devices.dev_living_light.power = true;
      this.devices.dev_living_light.brightness = 90;
      this.devices.dev_dining_pendant.power = true;
      this.devices.dev_living_ac.power = true;
      this.devices.dev_living_ac.temp = 24;
      this.devices.dev_living_curtain.openPercent = 100;
      this.devices.dev_living_tv.power = true;
      this.devices.dev_master_light.power = true;
      this.devices.dev_door_lock.locked = false;
    } else if (modeKey === 'away') {
      // 离家模式
      Object.values(this.devices).forEach(d => {
        if (d.type === 'light' || d.type === 'rgb_light' || d.type === 'tv' || d.type === 'ac') {
          d.power = false;
        }
      });
      this.devices.dev_living_curtain.openPercent = 0;
      this.devices.dev_door_lock.locked = true;
      this.devices.dev_sweeper.power = true;
      this.devices.dev_sweeper.status = 'cleaning';
    } else if (modeKey === 'cinema') {
      // 观影模式
      this.devices.dev_living_light.power = false;
      this.devices.dev_living_strip.power = true;
      this.devices.dev_living_strip.color = '#3b82f6'; // Deep blue
      this.devices.dev_living_strip.brightness = 70;
      this.devices.dev_living_tv.power = true;
      this.devices.dev_living_curtain.openPercent = 10;
      this.devices.dev_dining_pendant.power = false;
    } else if (modeKey === 'sleep') {
      // 睡眠模式
      Object.values(this.devices).forEach(d => {
        if (d.room === 'living' || d.room === 'dining' || d.room === 'kitchen') {
          d.power = false;
        }
      });
      this.devices.dev_master_light.power = true;
      this.devices.dev_master_light.brightness = 15; // Soft night light
      this.devices.dev_master_light.color = '#ffaa44';
      this.devices.dev_master_ac.power = true;
      this.devices.dev_master_ac.temp = 26;
      this.devices.dev_master_purifier.power = true;
    }

    this.notify('mode_changed', { mode: modeKey });
  }

  // Quick Toggles
  toggleAllLights() {
    const anyOn = Object.values(this.devices).some(d => (d.type === 'light' || d.type === 'rgb_light') && d.power);
    Object.values(this.devices).forEach(d => {
      if (d.type === 'light' || d.type === 'rgb_light') {
        d.power = !anyOn;
      }
    });
    this.notify('bulk_update', {});
  }

  toggleAllAC() {
    const anyOn = Object.values(this.devices).some(d => d.type === 'ac' && d.power);
    Object.values(this.devices).forEach(d => {
      if (d.type === 'ac') {
        d.power = !anyOn;
      }
    });
    this.notify('bulk_update', {});
  }

  toggleAllCurtains() {
    const isOpen = this.devices.dev_living_curtain.openPercent > 50;
    this.devices.dev_living_curtain.openPercent = isOpen ? 0 : 100;
    this.notify('bulk_update', {});
  }
}
