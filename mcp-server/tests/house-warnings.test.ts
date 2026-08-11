import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  calculateHouseWarnings
} from '../src/domain/house-warnings.js';
import { validateHouseGeometry } from '../src/domain/geometry-validation.js';
import type { HouseDocument, Point2, Wall } from '../src/domain/types.js';

const canonicalHousePath = fileURLToPath(
  new URL('../../examples/house-128/house.json', import.meta.url)
);

const point = (x: number, z: number): Point2 => ({ x, z });

const rectangleExteriorWalls = (width: number, depth: number): Wall[] => [
  { id: 'wall-1', start: point(0, 0), end: point(width, 0), thickness: 0.2, height: 2.8, exterior: true },
  { id: 'wall-2', start: point(width, 0), end: point(width, depth), thickness: 0.2, height: 2.8, exterior: true },
  { id: 'wall-3', start: point(width, depth), end: point(0, depth), thickness: 0.2, height: 2.8, exterior: true },
  { id: 'wall-4', start: point(0, depth), end: point(0, 0), thickness: 0.2, height: 2.8, exterior: true }
];

const validHouse = (): HouseDocument => ({
  schemaVersion: '1.0.0',
  project: { id: 'project-1', name: 'Project', expectedArea: 128 },
  units: 'meters',
  coordinateSystem: 'Y_UP_RIGHT_HANDED',
  defaults: { wallHeight: 2.8, wallThickness: 0.2, doorHeight: 2.1 },
  materials: [{ id: 'floor', name: 'Floor', baseColor: '#808080', roughness: 0.5, metalness: 0, opacity: 1, transmission: 0 }],
  rooms: [{ id: 'room-1', name: 'Room', purpose: 'living', floorMaterialId: 'floor', polygon: [point(0, 0), point(10, 0), point(10, 12.8), point(0, 12.8)] }],
  walls: rectangleExteriorWalls(10, 12.8),
  doors: [],
  windows: [],
  furniture: []
});

describe('calculateHouseWarnings', () => {
  it('does not warn for the canonical 128.01 square meter example footprint', () => {
    const house = JSON.parse(readFileSync(canonicalHousePath, 'utf8')) as HouseDocument;

    expect(calculateHouseWarnings(house)).toEqual([]);
  });

  it('warns when the exterior area drifts by at least one percent without failing geometry', () => {
    const house = validHouse();
    house.rooms[0].polygon = [point(0, 0), point(10, 0), point(10, 12.928), point(0, 12.928)];
    house.walls = rectangleExteriorWalls(10, 12.928);

    expect(validateHouseGeometry(house)).toEqual([]);
    expect(calculateHouseWarnings(house)).toEqual([
      'AREA_DEVIATION|entityId=project-1|expectedArea=128.0000|actualArea=129.2800|relativeDiff=0.0100'
    ]);
  });

  it('warns when a rotated furniture footprint extends slightly outside its room without blocking the save', () => {
    const house = validHouse();
    house.furniture.push({
      id: 'chair-1',
      catalogId: 'chair',
      roomId: 'room-1',
      position: { x: 9.99, y: 0, z: 6.4 },
      rotationY: 45,
      scale: { x: 1, y: 1, z: 1 },
      dimensions: { x: 0.4, y: 0.8, z: 0.4 }
    });

    expect(validateHouseGeometry(house)).toEqual([]);
    expect(calculateHouseWarnings(house)).toEqual([
      'FURNITURE_OUTSIDE_ROOM|entityId=chair-1|roomId=room-1|outsidePoints=1|maxOutsideDistance=0.2728'
    ]);
  });
});
