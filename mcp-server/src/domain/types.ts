export interface Point2 {
  x: number;
  z: number;
}

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface Project {
  id: string;
  name: string;
  expectedArea: number;
}

export interface HouseDefaults {
  wallHeight: number;
  wallThickness: number;
  doorHeight: number;
}

export interface Material {
  id: string;
  name: string;
  baseColor: string;
  roughness: number;
  metalness: number;
  opacity: number;
  transmission: number;
  baseColorTexture?: string;
}

export interface Room {
  id: string;
  name: string;
  purpose: string;
  floorMaterialId: string;
  polygon: Point2[];
}

export interface Wall {
  id: string;
  start: Point2;
  end: Point2;
  thickness: number;
  height: number;
  exterior: boolean;
  materialId?: string;
}

export interface Door {
  id: string;
  wallId: string;
  offset: number;
  width: number;
  height: number;
  hinge: 'left' | 'right';
  swingDegrees: number;
  materialId?: string;
}

export interface Window {
  id: string;
  wallId: string;
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  glassMaterialId?: string;
}

export interface Furniture {
  id: string;
  catalogId: string;
  roomId: string;
  position: Vector3;
  rotationY: number;
  scale: Vector3;
  materialId?: string;
  dimensions?: Vector3;
}

export interface HouseDocument {
  schemaVersion: '1.0.0';
  project: Project;
  units: 'meters';
  coordinateSystem: 'Y_UP_RIGHT_HANDED';
  defaults: HouseDefaults;
  materials: Material[];
  rooms: Room[];
  walls: Wall[];
  doors: Door[];
  windows: Window[];
  furniture: Furniture[];
}
