import type { Point2, Wall } from './types.js';

const SNAP_TOLERANCE_METERS = 0.001;

const pointsEqual = (left: Point2, right: Point2): boolean =>
  Math.abs(left.x - right.x) <= SNAP_TOLERANCE_METERS &&
  Math.abs(left.z - right.z) <= SNAP_TOLERANCE_METERS;

export function polygonArea(points: Point2[]): number {
  if (points.length < 3) {
    return 0;
  }

  let doubledArea = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    doubledArea += current.x * next.z - next.x * current.z;
  }
  return Math.abs(doubledArea) / 2;
}

interface ExteriorNode {
  point: Point2;
  edgeIndexes: number[];
}

const findOrCreateNode = (nodes: ExteriorNode[], point: Point2): number => {
  const existing = nodes.findIndex((node) => pointsEqual(node.point, point));
  if (existing >= 0) {
    return existing;
  }
  nodes.push({ point, edgeIndexes: [] });
  return nodes.length - 1;
};

export function calculateExteriorArea(walls: Wall[]): number {
  const exteriorWalls = walls.filter((wall) => wall.exterior);
  if (exteriorWalls.length < 3) {
    return 0;
  }

  const nodes: ExteriorNode[] = [];
  const edges = exteriorWalls.map((wall) => {
    const start = findOrCreateNode(nodes, wall.start);
    const end = findOrCreateNode(nodes, wall.end);
    return { start, end };
  });

  edges.forEach((edge, index) => {
    nodes[edge.start].edgeIndexes.push(index);
    nodes[edge.end].edgeIndexes.push(index);
  });

  if (nodes.some((node) => node.edgeIndexes.length !== 2) || edges.length !== nodes.length) {
    return 0;
  }

  const orderedNodeIndexes: number[] = [0];
  let previousEdgeIndex = -1;
  let currentNodeIndex = 0;
  for (let step = 0; step < edges.length; step += 1) {
    const edgeIndex = nodes[currentNodeIndex].edgeIndexes.find((index) => index !== previousEdgeIndex);
    if (edgeIndex === undefined) {
      return 0;
    }
    const edge = edges[edgeIndex];
    const nextNodeIndex = edge.start === currentNodeIndex ? edge.end : edge.start;
    previousEdgeIndex = edgeIndex;
    currentNodeIndex = nextNodeIndex;
    if (currentNodeIndex === 0) {
      break;
    }
    orderedNodeIndexes.push(currentNodeIndex);
  }

  if (currentNodeIndex !== 0 || orderedNodeIndexes.length !== nodes.length) {
    return 0;
  }

  return polygonArea(orderedNodeIndexes.map((index) => nodes[index].point));
}
