import { calculateExteriorArea, SNAP_TOLERANCE_METERS } from './geometry-validation.js';
import type { Furniture, HouseDocument, Point2 } from './types.js';

const AREA_WARNING_THRESHOLD_RATIO = 0.001;

const formatNumber = (value: number): string => value.toFixed(4);

const orientation = (first: Point2, second: Point2, third: Point2): number =>
  (second.x - first.x) * (third.z - first.z) - (second.z - first.z) * (third.x - first.x);

const pointOnSegment = (point: Point2, start: Point2, end: Point2): boolean =>
  Math.abs(orientation(start, end, point)) <= SNAP_TOLERANCE_METERS &&
  point.x >= Math.min(start.x, end.x) - SNAP_TOLERANCE_METERS &&
  point.x <= Math.max(start.x, end.x) + SNAP_TOLERANCE_METERS &&
  point.z >= Math.min(start.z, end.z) - SNAP_TOLERANCE_METERS &&
  point.z <= Math.max(start.z, end.z) + SNAP_TOLERANCE_METERS;

const containsPointInclusive = (polygon: Point2[], point: Point2): boolean => {
  for (let index = 0; index < polygon.length; index += 1) {
    const next = (index + 1) % polygon.length;
    if (pointOnSegment(point, polygon[index], polygon[next])) {
      return true;
    }
  }

  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const before = polygon[previous];
    const intersects =
      (current.z > point.z) !== (before.z > point.z) &&
      point.x < ((before.x - current.x) * (point.z - current.z)) / (before.z - current.z) + current.x;
    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
};

const distanceToSegment = (point: Point2, start: Point2, end: Point2): number => {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx ** 2 + dz ** 2;
  if (lengthSquared <= SNAP_TOLERANCE_METERS ** 2) {
    return Math.hypot(point.x - start.x, point.z - start.z);
  }

  const projection = ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared;
  const clamped = Math.min(1, Math.max(0, projection));
  const closestX = start.x + dx * clamped;
  const closestZ = start.z + dz * clamped;
  return Math.hypot(point.x - closestX, point.z - closestZ);
};

const distanceOutsidePolygon = (polygon: Point2[], point: Point2): number => {
  let shortest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index += 1) {
    const next = (index + 1) % polygon.length;
    shortest = Math.min(shortest, distanceToSegment(point, polygon[index], polygon[next]));
  }
  return shortest;
};

const furnitureSamplePoints = (furniture: Furniture): Point2[] => {
  const center = { x: furniture.position.x, z: furniture.position.z };
  if (!furniture.dimensions) {
    return [center];
  }

  const halfWidth = (furniture.dimensions.x * furniture.scale.x) / 2;
  const halfDepth = (furniture.dimensions.z * furniture.scale.z) / 2;
  const angleRadians = (furniture.rotationY * Math.PI) / 180;
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);

  return [
    center,
    { x: center.x + halfWidth * cos - halfDepth * sin, z: center.z + halfWidth * sin + halfDepth * cos },
    { x: center.x + halfWidth * cos + halfDepth * sin, z: center.z + halfWidth * sin - halfDepth * cos },
    { x: center.x - halfWidth * cos - halfDepth * sin, z: center.z - halfWidth * sin + halfDepth * cos },
    { x: center.x - halfWidth * cos + halfDepth * sin, z: center.z - halfWidth * sin - halfDepth * cos }
  ];
};

const areaWarning = (house: HouseDocument): string | null => {
  const expectedArea = house.project.expectedArea;
  if (expectedArea <= 0) {
    return null;
  }

  const exteriorWalls = house.walls.filter((wall) => wall.exterior);
  if (exteriorWalls.length === 0) {
    return null;
  }

  const actualArea = calculateExteriorArea(exteriorWalls);
  const relativeDiff = Math.abs(actualArea - expectedArea) / expectedArea;
  if (relativeDiff + Number.EPSILON < AREA_WARNING_THRESHOLD_RATIO) {
    return null;
  }

  return [
    'AREA_DEVIATION',
    `entityId=${house.project.id}`,
    `expectedArea=${formatNumber(expectedArea)}`,
    `actualArea=${formatNumber(actualArea)}`,
    `relativeDiff=${formatNumber(relativeDiff)}`
  ].join('|');
};

const furnitureWarnings = (house: HouseDocument): string[] => {
  const roomPolygons = new Map(house.rooms.map((room) => [room.id, room.polygon]));
  const warnings: string[] = [];

  for (const furniture of house.furniture) {
    const polygon = roomPolygons.get(furniture.roomId);
    if (!polygon) {
      continue;
    }

    const outsideDistances = furnitureSamplePoints(furniture)
      .filter((point) => !containsPointInclusive(polygon, point))
      .map((point) => distanceOutsidePolygon(polygon, point));
    if (outsideDistances.length === 0) {
      continue;
    }

    warnings.push([
      'FURNITURE_OUTSIDE_ROOM',
      `entityId=${furniture.id}`,
      `roomId=${furniture.roomId}`,
      `outsidePoints=${outsideDistances.length}`,
      `maxOutsideDistance=${formatNumber(Math.max(...outsideDistances))}`
    ].join('|'));
  }

  return warnings;
};

export function calculateHouseWarnings(house: HouseDocument): string[] {
  const warnings = [
    areaWarning(house),
    ...furnitureWarnings(house)
  ].filter((warning): warning is string => warning !== null);

  return [...new Set(warnings)].sort((left, right) => left.localeCompare(right));
}
