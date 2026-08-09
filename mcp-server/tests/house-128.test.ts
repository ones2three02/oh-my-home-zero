import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  calculateExteriorArea,
  polygonArea,
  validateHouseGeometry
} from '../src/domain/geometry-validation.js';
import type { HouseDocument } from '../src/domain/types.js';
import { validateHouseDocument } from '../src/schema-validator.js';

const housePath = fileURLToPath(
  new URL('../../examples/house-128/house.json', import.meta.url)
);

const expectedExteriorVertices = [
  { x: -4.95, z: -5.85 },
  { x: 4.95, z: -5.85 },
  { x: 4.95, z: -1.1 },
  { x: 7.05, z: -1.1 },
  { x: 7.05, z: 1.1 },
  { x: 4.95, z: 1.1 },
  { x: 4.95, z: 5.85 },
  { x: 2.85, z: 5.85 },
  { x: 2.85, z: 7.65 },
  { x: -1.35, z: 7.65 },
  { x: -1.35, z: 5.85 },
  { x: -4.95, z: 5.85 },
  { x: -4.95, z: -5.85 }
];

const expectedRoomAreas = {
  'bedroom-primary': 16.8,
  'bedroom-1': 11.2,
  'bedroom-2': 10.1,
  living: 20.5,
  dining: 13.4,
  'bathroom-primary': 4.2,
  'bathroom-guest': 4.5,
  kitchen: 7,
  foyer: 2.8,
  balcony: 7.56
};

const expectedCatalogCounts = {
  'bed-double': 1,
  'bed-single': 2,
  wardrobe: 1,
  'sofa-three-seat': 1,
  'coffee-table': 1,
  'tv-cabinet': 1,
  'dining-table': 1,
  'dining-chair': 6,
  'kitchen-base-cabinet': 1,
  sink: 1,
  toilet: 2,
  vanity: 2,
  'balcony-table': 1,
  'balcony-chair': 2
};

const wallLength = (wall: HouseDocument['walls'][number]): number =>
  Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);

describe('canonical house-128 project', () => {
  it('validates the required 128 square meter three-bedroom home', () => {
    const house = JSON.parse(readFileSync(housePath, 'utf8')) as HouseDocument;

    const result = validateHouseDocument(house);
    const geometryIssues = result.valid ? validateHouseGeometry(house) : [];

    expect(result.valid).toBe(true);
    expect(geometryIssues).toEqual([]);
    expect(house.project.expectedArea).toBe(128);
    expect(calculateExteriorArea(house.walls.filter((wall) => wall.exterior))).toBeCloseTo(
      128.01,
      2
    );
    expect(house.rooms.filter((room) => room.purpose === 'bedroom')).toHaveLength(3);
    expect(house.rooms.filter((room) => room.purpose === 'bathroom')).toHaveLength(2);
    expect([...new Set(house.rooms.map((room) => room.purpose))]).toEqual(
      expect.arrayContaining([
        'bedroom',
        'living',
        'dining',
        'bathroom',
        'kitchen',
        'foyer',
        'balcony'
      ])
    );

    const exteriorWalls = house.walls.filter((wall) => wall.exterior);
    expect(exteriorWalls).toHaveLength(12);
    expect([
      exteriorWalls[0].start,
      ...exteriorWalls.map((wall) => wall.end)
    ]).toEqual(expectedExteriorVertices);

    for (const [roomId, targetArea] of Object.entries(expectedRoomAreas)) {
      const room = house.rooms.find(({ id }) => id === roomId);
      expect(room, `missing room ${roomId}`).toBeDefined();
      expect(polygonArea(room!.polygon), roomId).toBeCloseTo(targetArea, 1);
    }
    expect(house.rooms.map(({ id }) => id)).toContain('circulation');

    const wallsById = new Map(house.walls.map((wall) => [wall.id, wall]));
    const interiorDoors = house.doors.filter((door) => !wallsById.get(door.wallId)?.exterior);
    const exteriorDoors = house.doors.filter((door) => wallsById.get(door.wallId)?.exterior);
    expect(interiorDoors).toHaveLength(7);
    expect(exteriorDoors).toHaveLength(1);
    expect(exteriorDoors[0].id).toBe('door-entrance');
    expect(exteriorDoors[0].wallId).toBe('wall-exterior-04');
    expect(house.windows).toHaveLength(6);
    expect(house.windows.every((window) => wallsById.get(window.wallId)?.exterior)).toBe(true);

    const openings = [...house.doors, ...house.windows];
    for (const opening of openings) {
      const wall = wallsById.get(opening.wallId)!;
      expect(opening.offset, `${opening.id} start clearance`).toBeGreaterThanOrEqual(0.15);
      expect(
        wallLength(wall) - opening.offset - opening.width,
        `${opening.id} end clearance`
      ).toBeGreaterThanOrEqual(0.15);
    }
    for (const wall of house.walls) {
      const wallOpenings = openings
        .filter((opening) => opening.wallId === wall.id)
        .sort((left, right) => left.offset - right.offset);
      for (let index = 1; index < wallOpenings.length; index += 1) {
        const previous = wallOpenings[index - 1];
        expect(
          wallOpenings[index].offset - previous.offset - previous.width,
          `${previous.id} to ${wallOpenings[index].id} clearance`
        ).toBeGreaterThanOrEqual(0.1);
      }
    }

    expect(house.materials.map(({ id }) => id).sort()).toEqual(
      [
        'fabric-beige',
        'glass-clear',
        'marble-light',
        'metal-dark',
        'sanitary-white',
        'tile-gray',
        'wall-warm-white',
        'wood-oak'
      ].sort()
    );
    expect(
      Object.fromEntries(
        [...new Set(house.furniture.map(({ catalogId }) => catalogId))].map((catalogId) => [
          catalogId,
          house.furniture.filter((item) => item.catalogId === catalogId).length
        ])
      )
    ).toEqual(expectedCatalogCounts);
    expect(house.furniture.map(({ id }) => id)).toContain('sofa-living');
  });
});
