import type {
  Door,
  Furniture,
  HouseDocument,
  Material,
  Point2,
  Room,
  Wall,
  Window
} from './types.js';
import type { ValidationIssue } from '../schema-validator.js';
import { calculateExteriorArea, polygonArea } from './exterior-area.js';

export { calculateExteriorArea, polygonArea } from './exterior-area.js';

export const SNAP_TOLERANCE_METERS = 0.001;

const distance = (start: Point2, end: Point2): number => Math.hypot(end.x - start.x, end.z - start.z);

const orientation = (first: Point2, second: Point2, third: Point2): number =>
  (second.x - first.x) * (third.z - first.z) - (second.z - first.z) * (third.x - first.x);

const pointOnSegment = (point: Point2, start: Point2, end: Point2): boolean =>
  Math.abs(orientation(start, end, point)) <= SNAP_TOLERANCE_METERS &&
  point.x >= Math.min(start.x, end.x) - SNAP_TOLERANCE_METERS &&
  point.x <= Math.max(start.x, end.x) + SNAP_TOLERANCE_METERS &&
  point.z >= Math.min(start.z, end.z) - SNAP_TOLERANCE_METERS &&
  point.z <= Math.max(start.z, end.z) + SNAP_TOLERANCE_METERS;

export function segmentsIntersect(a1: Point2, a2: Point2, b1: Point2, b2: Point2): boolean {
  const first = orientation(a1, a2, b1);
  const second = orientation(a1, a2, b2);
  const third = orientation(b1, b2, a1);
  const fourth = orientation(b1, b2, a2);

  if (
    ((first > SNAP_TOLERANCE_METERS && second < -SNAP_TOLERANCE_METERS) ||
      (first < -SNAP_TOLERANCE_METERS && second > SNAP_TOLERANCE_METERS)) &&
    ((third > SNAP_TOLERANCE_METERS && fourth < -SNAP_TOLERANCE_METERS) ||
      (third < -SNAP_TOLERANCE_METERS && fourth > SNAP_TOLERANCE_METERS))
  ) {
    return true;
  }

  return (
    pointOnSegment(b1, a1, a2) ||
    pointOnSegment(b2, a1, a2) ||
    pointOnSegment(a1, b1, b2) ||
    pointOnSegment(a2, b1, b2)
  );
}

const issue = (
  code: ValidationIssue['code'],
  path: string,
  message: string,
  entityId?: string
): ValidationIssue => ({ code, path, message, entityId });

const entityCollections = (house: HouseDocument): Array<[string, Array<{ id: string }>]> => [
  ['materials', house.materials],
  ['rooms', house.rooms],
  ['walls', house.walls],
  ['doors', house.doors],
  ['windows', house.windows],
  ['furniture', house.furniture]
];

const validateUniqueIds = (house: HouseDocument, issues: ValidationIssue[]): void => {
  const seen = new Set<string>();
  for (const [collectionName, entities] of entityCollections(house)) {
    entities.forEach((entity, index) => {
      if (seen.has(entity.id)) {
        issues.push(issue('REFERENCE_INVALID', `/${collectionName}/${index}/id`, 'entity id must be unique within a project', entity.id));
      }
      seen.add(entity.id);
    });
  }
};

const validateMaterialReference = (
  materialIds: Set<string>,
  materialId: string | undefined,
  path: string,
  entityId: string,
  issues: ValidationIssue[]
): void => {
  if (materialId !== undefined && !materialIds.has(materialId)) {
    issues.push(issue('REFERENCE_INVALID', path, 'material reference does not exist', entityId));
  }
};

const validateReferences = (house: HouseDocument, issues: ValidationIssue[]): void => {
  const materialIds = new Set(house.materials.map((material: Material) => material.id));
  const wallIds = new Set(house.walls.map((wall: Wall) => wall.id));
  const roomIds = new Set(house.rooms.map((room: Room) => room.id));

  house.rooms.forEach((room, index) =>
    validateMaterialReference(materialIds, room.floorMaterialId, `/rooms/${index}/floorMaterialId`, room.id, issues)
  );
  house.walls.forEach((wall, index) =>
    validateMaterialReference(materialIds, wall.materialId, `/walls/${index}/materialId`, wall.id, issues)
  );
  house.doors.forEach((door, index) => {
    if (!wallIds.has(door.wallId)) {
      issues.push(issue('REFERENCE_INVALID', `/doors/${index}/wallId`, 'wall reference does not exist', door.id));
    }
    validateMaterialReference(materialIds, door.materialId, `/doors/${index}/materialId`, door.id, issues);
  });
  house.windows.forEach((window, index) => {
    if (!wallIds.has(window.wallId)) {
      issues.push(issue('REFERENCE_INVALID', `/windows/${index}/wallId`, 'wall reference does not exist', window.id));
    }
    validateMaterialReference(materialIds, window.glassMaterialId, `/windows/${index}/glassMaterialId`, window.id, issues);
  });
  house.furniture.forEach((furniture: Furniture, index) => {
    if (!roomIds.has(furniture.roomId)) {
      issues.push(issue('REFERENCE_INVALID', `/furniture/${index}/roomId`, 'room reference does not exist', furniture.id));
    }
    validateMaterialReference(materialIds, furniture.materialId, `/furniture/${index}/materialId`, furniture.id, issues);
  });
};

const validateRooms = (rooms: Room[], issues: ValidationIssue[]): void => {
  rooms.forEach((room, roomIndex) => {
    const points = room.polygon;
    if (points.length < 3 || polygonArea(points) <= SNAP_TOLERANCE_METERS ** 2) {
      issues.push(issue('GEOMETRY_INVALID', `/rooms/${roomIndex}/polygon`, 'room polygon must enclose area', room.id));
      return;
    }
    for (let first = 0; first < points.length; first += 1) {
      const firstNext = (first + 1) % points.length;
      for (let second = first + 1; second < points.length; second += 1) {
        const secondNext = (second + 1) % points.length;
        if (first === second || firstNext === second || secondNext === first) {
          continue;
        }
        if (segmentsIntersect(points[first], points[firstNext], points[second], points[secondNext])) {
          issues.push(issue('GEOMETRY_INVALID', `/rooms/${roomIndex}/polygon`, 'room polygon must not self-intersect', room.id));
          return;
        }
      }
    }
  });
};

const validateWalls = (walls: Wall[], issues: ValidationIssue[]): void => {
  walls.forEach((wall, index) => {
    if (distance(wall.start, wall.end) < SNAP_TOLERANCE_METERS) {
      issues.push(issue('GEOMETRY_INVALID', `/walls/${index}`, 'wall length must be at least 0.001 m', wall.id));
    }
  });
  const exteriorWalls = walls.filter((wall) => wall.exterior);
  if (exteriorWalls.length > 0 && calculateExteriorArea(exteriorWalls) <= SNAP_TOLERANCE_METERS ** 2) {
    issues.push(issue('GEOMETRY_INVALID', '/walls', 'exterior walls must form one closed loop'));
  }
};

type Opening = (Door | Window) & { id: string; wallId: string; offset: number; width: number; height: number };

const isWindow = (opening: Opening): opening is Window => 'sillHeight' in opening;

const validateOpenings = (house: HouseDocument, issues: ValidationIssue[]): void => {
  const walls = new Map(house.walls.map((wall) => [wall.id, wall]));
  const openings: Array<{ opening: Opening; path: string }> = [
    ...house.doors.map((door, index) => ({ opening: door, path: `/doors/${index}` })),
    ...house.windows.map((window, index) => ({ opening: window, path: `/windows/${index}` }))
  ];
  const openingsByWall = new Map<string, Array<{ opening: Opening; path: string }>>();

  for (const entry of openings) {
    const wall = walls.get(entry.opening.wallId);
    if (!wall) {
      continue;
    }
    const wallLength = distance(wall.start, wall.end);
    if (
      entry.opening.offset < -SNAP_TOLERANCE_METERS ||
      entry.opening.offset + entry.opening.width > wallLength + SNAP_TOLERANCE_METERS
    ) {
      issues.push(issue('GEOMETRY_INVALID', `${entry.path}/offset`, 'opening extends beyond wall length', entry.opening.id));
    }
    const top = isWindow(entry.opening) ? entry.opening.sillHeight + entry.opening.height : entry.opening.height;
    if (top > wall.height + SNAP_TOLERANCE_METERS) {
      issues.push(issue('GEOMETRY_INVALID', `${entry.path}/height`, 'opening extends above wall height', entry.opening.id));
    }
    const entries = openingsByWall.get(entry.opening.wallId) ?? [];
    entries.push(entry);
    openingsByWall.set(entry.opening.wallId, entries);
  }

  for (const entries of openingsByWall.values()) {
    for (let left = 0; left < entries.length; left += 1) {
      for (let right = left + 1; right < entries.length; right += 1) {
        const first = entries[left].opening;
        const second = entries[right].opening;
        if (Math.max(first.offset, second.offset) < Math.min(first.offset + first.width, second.offset + second.width) - SNAP_TOLERANCE_METERS) {
          issues.push(issue('GEOMETRY_INVALID', entries[right].path, 'openings on the same wall must not overlap', second.id));
        }
      }
    }
  }
};

export function validateHouseGeometry(house: HouseDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  validateUniqueIds(house, issues);
  validateReferences(house, issues);
  validateRooms(house.rooms, issues);
  validateWalls(house.walls, issues);
  validateOpenings(house, issues);
  return issues;
}
