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

const expectedRooms = [
  {
    id: 'bedroom-primary',
    purpose: 'bedroom',
    polygon: [
      { x: -4.95, z: 1.1833 },
      { x: -1.35, z: 1.1833 },
      { x: -1.35, z: 5.85 },
      { x: -4.95, z: 5.85 }
    ]
  },
  {
    id: 'bedroom-1',
    purpose: 'bedroom',
    polygon: [
      { x: -4.95, z: -5.85 },
      { x: -1.65, z: -5.85 },
      { x: -1.65, z: -2.45 },
      { x: -4.95, z: -2.45 }
    ]
  },
  {
    id: 'bedroom-2',
    purpose: 'bedroom',
    polygon: [
      { x: 0.15, z: -5.85 },
      { x: 3.15, z: -5.85 },
      { x: 3.15, z: -2.4833 },
      { x: 0.15, z: -2.4833 }
    ]
  },
  {
    id: 'living',
    purpose: 'living',
    polygon: [
      { x: -1.35, z: 0.969 },
      { x: 2.85, z: 0.969 },
      { x: 2.85, z: 5.85 },
      { x: -1.35, z: 5.85 }
    ]
  },
  {
    id: 'dining',
    purpose: 'dining',
    polygon: [
      { x: -1.35, z: -2.45 },
      { x: 2.85, z: -2.45 },
      { x: 2.85, z: 0.7405 },
      { x: -1.35, z: 0.7405 }
    ]
  },
  {
    id: 'bathroom-primary',
    purpose: 'bathroom',
    polygon: [
      { x: -4.95, z: -2.45 },
      { x: -3.15, z: -2.45 },
      { x: -3.15, z: -0.1167 },
      { x: -4.95, z: -0.1167 }
    ]
  },
  {
    id: 'bathroom-guest',
    purpose: 'bathroom',
    polygon: [
      { x: -1.65, z: -5.85 },
      { x: 0.15, z: -5.85 },
      { x: 0.15, z: -3.35 },
      { x: -1.65, z: -3.35 }
    ]
  },
  {
    id: 'kitchen',
    purpose: 'kitchen',
    polygon: [
      { x: 3.15, z: -5.85 },
      { x: 4.95, z: -5.85 },
      { x: 4.95, z: -1.9611 },
      { x: 3.15, z: -1.9611 }
    ]
  },
  {
    id: 'foyer',
    purpose: 'foyer',
    polygon: [
      { x: 5.2, z: -0.875 },
      { x: 6.8, z: -0.875 },
      { x: 6.8, z: 0.875 },
      { x: 5.2, z: 0.875 }
    ]
  },
  {
    id: 'balcony',
    purpose: 'balcony',
    polygon: [
      { x: -1.35, z: 5.85 },
      { x: 2.85, z: 5.85 },
      { x: 2.85, z: 7.65 },
      { x: -1.35, z: 7.65 }
    ]
  },
  {
    id: 'circulation',
    purpose: 'circulation',
    polygon: [
      { x: -3.15, z: -2.45 },
      { x: -1.35, z: -2.45 },
      { x: -1.35, z: 0.7405 },
      { x: 2.85, z: 0.7405 },
      { x: 2.85, z: -1.9611 },
      { x: 4.95, z: -1.9611 },
      { x: 4.95, z: 5.85 },
      { x: 2.85, z: 5.85 },
      { x: 2.85, z: 0.969 },
      { x: -1.35, z: 0.969 },
      { x: -1.35, z: 1.1833 },
      { x: -3.15, z: 1.1833 }
    ]
  }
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

const expectedFurniture = [
  { id: 'bed-primary', catalogId: 'bed-double', roomId: 'bedroom-primary' },
  { id: 'bed-bedroom-1', catalogId: 'bed-single', roomId: 'bedroom-1' },
  { id: 'bed-bedroom-2', catalogId: 'bed-single', roomId: 'bedroom-2' },
  { id: 'wardrobe-primary', catalogId: 'wardrobe', roomId: 'bedroom-primary' },
  { id: 'sofa-living', catalogId: 'sofa-three-seat', roomId: 'living' },
  { id: 'coffee-table-living', catalogId: 'coffee-table', roomId: 'living' },
  { id: 'tv-cabinet-living', catalogId: 'tv-cabinet', roomId: 'living' },
  { id: 'dining-table-main', catalogId: 'dining-table', roomId: 'dining' },
  { id: 'dining-chair-1', catalogId: 'dining-chair', roomId: 'dining' },
  { id: 'dining-chair-2', catalogId: 'dining-chair', roomId: 'dining' },
  { id: 'dining-chair-3', catalogId: 'dining-chair', roomId: 'dining' },
  { id: 'dining-chair-4', catalogId: 'dining-chair', roomId: 'dining' },
  { id: 'dining-chair-5', catalogId: 'dining-chair', roomId: 'dining' },
  { id: 'dining-chair-6', catalogId: 'dining-chair', roomId: 'dining' },
  {
    id: 'kitchen-base-cabinets',
    catalogId: 'kitchen-base-cabinet',
    roomId: 'kitchen'
  },
  { id: 'kitchen-sink', catalogId: 'sink', roomId: 'kitchen' },
  { id: 'toilet-primary', catalogId: 'toilet', roomId: 'bathroom-primary' },
  { id: 'toilet-guest', catalogId: 'toilet', roomId: 'bathroom-guest' },
  { id: 'vanity-primary', catalogId: 'vanity', roomId: 'bathroom-primary' },
  { id: 'vanity-guest', catalogId: 'vanity', roomId: 'bathroom-guest' },
  { id: 'balcony-table', catalogId: 'balcony-table', roomId: 'balcony' },
  { id: 'balcony-chair-1', catalogId: 'balcony-chair', roomId: 'balcony' },
  { id: 'balcony-chair-2', catalogId: 'balcony-chair', roomId: 'balcony' }
];

const expectedInteriorPartitions = [
  {
    id: 'wall-primary-south-west',
    start: { x: -4.95, z: 1.1833 },
    end: { x: -3.15, z: 1.1833 }
  },
  {
    id: 'wall-primary-circulation',
    start: { x: -3.15, z: 1.1833 },
    end: { x: -1.35, z: 1.1833 }
  },
  {
    id: 'wall-primary-living',
    start: { x: -1.35, z: 1.1833 },
    end: { x: -1.35, z: 5.85 }
  },
  {
    id: 'wall-bedroom-1-bath-primary',
    start: { x: -4.95, z: -2.45 },
    end: { x: -3.15, z: -2.45 }
  },
  {
    id: 'wall-bedroom-1-circulation',
    start: { x: -3.15, z: -2.45 },
    end: { x: -1.65, z: -2.45 }
  },
  {
    id: 'wall-bedroom-1-bath-guest',
    start: { x: -1.65, z: -5.85 },
    end: { x: -1.65, z: -3.35 }
  },
  {
    id: 'wall-bedroom-1-east-upper',
    start: { x: -1.65, z: -3.35 },
    end: { x: -1.65, z: -2.45 }
  },
  {
    id: 'wall-bedroom-2-north',
    start: { x: 0.15, z: -2.4833 },
    end: { x: 3.15, z: -2.4833 }
  },
  {
    id: 'wall-bedroom-2-bath-guest',
    start: { x: 0.15, z: -5.85 },
    end: { x: 0.15, z: -3.35 }
  },
  {
    id: 'wall-bedroom-2-west-upper',
    start: { x: 0.15, z: -3.35 },
    end: { x: 0.15, z: -2.4833 }
  },
  {
    id: 'wall-bedroom-2-kitchen',
    start: { x: 3.15, z: -5.85 },
    end: { x: 3.15, z: -2.4833 }
  },
  {
    id: 'wall-kitchen-west-upper',
    start: { x: 3.15, z: -2.4833 },
    end: { x: 3.15, z: -1.9611 }
  },
  {
    id: 'wall-bath-primary-circulation',
    start: { x: -3.15, z: -2.45 },
    end: { x: -3.15, z: -0.1167 }
  },
  {
    id: 'wall-bath-primary-north',
    start: { x: -4.95, z: -0.1167 },
    end: { x: -3.15, z: -0.1167 }
  },
  {
    id: 'wall-bath-guest-north',
    start: { x: -1.65, z: -3.35 },
    end: { x: 0.15, z: -3.35 }
  },
  {
    id: 'wall-kitchen-circulation',
    start: { x: 3.15, z: -1.9611 },
    end: { x: 4.95, z: -1.9611 }
  },
  {
    id: 'wall-dining-south',
    start: { x: -1.35, z: -2.45 },
    end: { x: 2.85, z: -2.45 }
  },
  {
    id: 'wall-living-balcony',
    start: { x: -1.35, z: 5.85 },
    end: { x: 2.85, z: 5.85 }
  }
];

const expectedSplitPointWalls = [
  {
    point: { x: -3.15, z: 1.1833 },
    wallIds: ['wall-primary-circulation', 'wall-primary-south-west']
  },
  {
    point: { x: -3.15, z: -2.45 },
    wallIds: [
      'wall-bath-primary-circulation',
      'wall-bedroom-1-bath-primary',
      'wall-bedroom-1-circulation'
    ]
  },
  {
    point: { x: -1.65, z: -3.35 },
    wallIds: [
      'wall-bath-guest-north',
      'wall-bedroom-1-bath-guest',
      'wall-bedroom-1-east-upper'
    ]
  },
  {
    point: { x: 0.15, z: -3.35 },
    wallIds: [
      'wall-bath-guest-north',
      'wall-bedroom-2-bath-guest',
      'wall-bedroom-2-west-upper'
    ]
  },
  {
    point: { x: 3.15, z: -2.4833 },
    wallIds: [
      'wall-bedroom-2-kitchen',
      'wall-bedroom-2-north',
      'wall-kitchen-west-upper'
    ]
  }
];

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
    expect(
      house.rooms.map(({ id, purpose, polygon }) => ({ id, purpose, polygon }))
    ).toEqual(expectedRooms);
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

    const interiorWalls = house.walls.filter((wall) => !wall.exterior);
    expect(
      interiorWalls.map(({ id, start, end }) => ({ id, start, end }))
    ).toEqual(expectedInteriorPartitions);
    for (const { point, wallIds } of expectedSplitPointWalls) {
      expect(
        interiorWalls
          .filter(
            ({ start, end }) =>
              (start.x === point.x && start.z === point.z) ||
              (end.x === point.x && end.z === point.z)
          )
          .map(({ id }) => id)
          .sort(),
        `partition split at (${point.x}, ${point.z})`
      ).toEqual(wallIds);
    }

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
      house.furniture.map(({ id, catalogId, roomId }) => ({ id, catalogId, roomId }))
    ).toEqual(expectedFurniture);
    expect(
      Object.fromEntries(
        [...new Set(house.furniture.map(({ catalogId }) => catalogId))].map((catalogId) => [
          catalogId,
          house.furniture.filter((item) => item.catalogId === catalogId).length
        ])
      )
    ).toEqual(expectedCatalogCounts);
  });
});
