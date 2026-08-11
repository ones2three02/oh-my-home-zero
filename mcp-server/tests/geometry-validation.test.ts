import { describe, expect, it } from 'vitest';

import type { HouseDocument, Point2, Wall } from '../src/domain/types.js';
import {
  calculateExteriorArea,
  validateHouseGeometry
} from '../src/domain/geometry-validation.js';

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

describe('house geometry validation', () => {
  it('computes a closed exterior wall loop with shoelace area', () => {
    expect(calculateExteriorArea(rectangleExteriorWalls(10, 12.8))).toBeCloseTo(128, 6);
  });

  it('rejects an exterior wall chain that does not return to its start', () => {
    const house = validHouse();
    house.walls = house.walls.slice(0, 3);

    expect(validateHouseGeometry(house)).toContainEqual(expect.objectContaining({
      code: 'GEOMETRY_INVALID',
      path: '/walls'
    }));
  });

  it('rejects overlapping openings on one wall', () => {
    const house = validHouse();
    house.doors.push({ id: 'door-1', wallId: 'wall-1', offset: 2, width: 1, height: 2.1, hinge: 'left', swingDegrees: 90 });
    house.windows.push({ id: 'window-1', wallId: 'wall-1', offset: 2.5, width: 1.2, height: 1.2, sillHeight: 0.8 });

    expect(validateHouseGeometry(house)).toContainEqual(expect.objectContaining({
      code: 'GEOMETRY_INVALID',
      entityId: 'window-1'
    }));
  });

  it('rejects an opening that extends past its wall or above its height', () => {
    const house = validHouse();
    house.windows.push({ id: 'window-1', wallId: 'wall-1', offset: 9.5, width: 1, height: 2, sillHeight: 1 });

    const issues = validateHouseGeometry(house);
    expect(issues.filter((issue) => issue.entityId === 'window-1')).toHaveLength(2);
  });

  it('rejects an opening that begins before its wall start', () => {
    const house = validHouse();
    house.doors.push({ id: 'door-1', wallId: 'wall-1', offset: -0.01, width: 0.9, height: 2.1, hinge: 'left', swingDegrees: 90 });

    expect(validateHouseGeometry(house)).toContainEqual(expect.objectContaining({
      code: 'GEOMETRY_INVALID',
      entityId: 'door-1'
    }));
  });

  it('rejects a self-intersecting room polygon', () => {
    const house = validHouse();
    house.rooms[0].polygon = [point(0, 0), point(10, 12.8), point(10, 0), point(0, 12.8)];

    expect(validateHouseGeometry(house).some((issue) => issue.path === '/rooms/0/polygon')).toBe(true);
  });

  it('rejects missing material, wall, and room references', () => {
    const house = validHouse();
    house.rooms[0].floorMaterialId = 'missing-floor';
    house.doors.push({ id: 'door-1', wallId: 'missing-wall', offset: 0, width: 0.9, height: 2.1, hinge: 'left', swingDegrees: 90 });
    house.furniture.push({ id: 'chair-1', catalogId: 'chair', roomId: 'missing-room', position: { x: 1, y: 0, z: 1 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } });

    const issues = validateHouseGeometry(house);
    expect(issues.filter((issue) => issue.code === 'REFERENCE_INVALID')).toHaveLength(3);
  });
});
