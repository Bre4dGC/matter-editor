import type {
  AnchorBinding,
  AnchorPort,
  BoardObject,
  ConnectorObject,
  ShapeObject,
} from '@/canvas/schema';

export interface Point {
  x: number;
  y: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function isShapeObject(obj: BoardObject): obj is ShapeObject {
  return (
    obj.type === 'rect' ||
    obj.type === 'roundRect' ||
    obj.type === 'ellipse' ||
    obj.type === 'diamond'
  );
}

export function snapCoord(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 1) return Math.round(value * 100) / 100;
  return Math.round(value / gridSize) * gridSize;
}

export function getShapeAnchorPoint(shape: ShapeObject, port: AnchorPort): Point {
  switch (port) {
    case 'top':
      return { x: shape.x + shape.width / 2, y: shape.y };
    case 'right':
      return { x: shape.x + shape.width, y: shape.y + shape.height / 2 };
    case 'bottom':
      return { x: shape.x + shape.width / 2, y: shape.y + shape.height };
    case 'left':
      return { x: shape.x, y: shape.y + shape.height / 2 };
  }
}

export function findNearestShapeAnchor(
  objects: BoardObject[],
  pt: Point,
  maxDistance = 24,
  excludeId?: string,
): { binding: AnchorBinding; point: Point } | null {
  let best: { binding: AnchorBinding; point: Point; dist: number } | null = null;
  const ports: AnchorPort[] = ['top', 'right', 'bottom', 'left'];

  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i]!;
    if (!isShapeObject(obj) || obj.id === excludeId) continue;
    for (const port of ports) {
      const candidate = getShapeAnchorPoint(obj, port);
      const dist = Math.hypot(candidate.x - pt.x, candidate.y - pt.y);
      if (dist <= maxDistance && (!best || dist < best.dist)) {
        best = { binding: { objectId: obj.id, port }, point: candidate, dist };
      }
    }
  }
  return best ? { binding: best.binding, point: best.point } : null;
}

export function resolveConnectorEndpoints(
  conn: ConnectorObject,
  objectsById: Map<string, BoardObject>,
): { x1: number; y1: number; x2: number; y2: number } {
  let { x1, y1, x2, y2 } = conn;
  if (conn.fromAnchor) {
    const target = objectsById.get(conn.fromAnchor.objectId);
    if (target && isShapeObject(target)) {
      const p = getShapeAnchorPoint(target, conn.fromAnchor.port);
      x1 = p.x;
      y1 = p.y;
    }
  }
  if (conn.toAnchor) {
    const target = objectsById.get(conn.toAnchor.objectId);
    if (target && isShapeObject(target)) {
      const p = getShapeAnchorPoint(target, conn.toAnchor.port);
      x2 = p.x;
      y2 = p.y;
    }
  }
  return { x1, y1, x2, y2 };
}

export function getObjectBounds(
  obj: BoardObject,
  objectsById: Map<string, BoardObject>,
): BoundingBox {
  if (isShapeObject(obj) || obj.type === 'text') {
    return { x: obj.x, y: obj.y, width: obj.width, height: obj.height };
  }
  if (obj.type === 'line' || obj.type === 'arrow') {
    const { x1, y1, x2, y2 } = resolveConnectorEndpoints(obj, objectsById);
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    return {
      x: minX,
      y: minY,
      width: Math.max(4, Math.abs(x2 - x1)),
      height: Math.max(4, Math.abs(y2 - y1)),
    };
  }
  if (obj.type === 'freehand') {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of obj.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    if (!Number.isFinite(minX)) {
      return { x: 0, y: 0, width: 10, height: 10 };
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
    };
  }
  return { x: 0, y: 0, width: 10, height: 10 };
}

export function getSceneBounds(objects: BoardObject[]): BoundingBox | null {
  if (objects.length === 0) return null;
  const byId = new Map(objects.map((o) => [o.id, o]));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of objects) {
    const b = getObjectBounds(obj, byId);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitTestObject(
  obj: BoardObject,
  pt: Point,
  objectsById: Map<string, BoardObject>,
  tolerance = 7,
): boolean {
  if (obj.type === 'rect' || obj.type === 'roundRect' || obj.type === 'text') {
    return (
      pt.x >= obj.x - tolerance &&
      pt.x <= obj.x + obj.width + tolerance &&
      pt.y >= obj.y - tolerance &&
      pt.y <= obj.y + obj.height + tolerance
    );
  }
  if (obj.type === 'ellipse') {
    const rx = obj.width / 2 + tolerance;
    const ry = obj.height / 2 + tolerance;
    const cx = obj.x + obj.width / 2;
    const cy = obj.y + obj.height / 2;
    const norm = ((pt.x - cx) ** 2) / (rx * rx) + ((pt.y - cy) ** 2) / (ry * ry);
    return norm <= 1;
  }
  if (obj.type === 'diamond') {
    const cx = obj.x + obj.width / 2;
    const cy = obj.y + obj.height / 2;
    const rx = obj.width / 2 + tolerance;
    const ry = obj.height / 2 + tolerance;
    return Math.abs(pt.x - cx) / rx + Math.abs(pt.y - cy) / ry <= 1;
  }
  if (obj.type === 'line' || obj.type === 'arrow') {
    const { x1, y1, x2, y2 } = resolveConnectorEndpoints(obj, objectsById);
    return distToSegment(pt, { x: x1, y: y1 }, { x: x2, y: y2 }) <= tolerance + obj.strokeWidth;
  }
  if (obj.type === 'freehand') {
    for (let i = 0; i < obj.points.length; i++) {
      const cur = obj.points[i]!;
      if (i === 0) {
        if (Math.hypot(pt.x - cur[0], pt.y - cur[1]) <= tolerance + obj.strokeWidth) return true;
        continue;
      }
      const prev = obj.points[i - 1]!;
      if (
        distToSegment(pt, { x: prev[0], y: prev[1] }, { x: cur[0], y: cur[1] }) <=
        tolerance + obj.strokeWidth
      ) {
        return true;
      }
    }
  }
  return false;
}

export function hitTestScene(objects: BoardObject[], pt: Point, tolerance = 7): BoardObject | null {
  const byId = new Map(objects.map((o) => [o.id, o]));
  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i]!;
    if (hitTestObject(obj, pt, byId, tolerance)) {
      return obj;
    }
  }
  return null;
}

export function rectIntersects(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function applyResizeHandle(
  bounds: BoundingBox,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minSize = 16,
): BoundingBox {
  let left = bounds.x;
  let top = bounds.y;
  let right = bounds.x + bounds.width;
  let bottom = bounds.y + bounds.height;

  if (handle.includes('w')) left = Math.min(right - minSize, left + dx);
  if (handle.includes('e')) right = Math.max(left + minSize, right + dx);
  if (handle.includes('n')) top = Math.min(bottom - minSize, top + dy);
  if (handle.includes('s')) bottom = Math.max(top + minSize, bottom + dy);

  return {
    x: left,
    y: top,
    width: Math.max(minSize, right - left),
    height: Math.max(minSize, bottom - top),
  };
}

export function translateObject(obj: BoardObject, dx: number, dy: number): BoardObject {
  if (isShapeObject(obj) || obj.type === 'text') {
    return { ...obj, x: obj.x + dx, y: obj.y + dy };
  }
  if (obj.type === 'line' || obj.type === 'arrow') {
    return {
      ...obj,
      x1: obj.x1 + dx,
      y1: obj.y1 + dy,
      x2: obj.x2 + dx,
      y2: obj.y2 + dy,
      // Moving a connector independently detaches its anchored endpoints unless anchored shapes also move
    };
  }
  if (obj.type === 'freehand') {
    return {
      ...obj,
      points: obj.points.map(([px, py]) => [px + dx, py + dy]),
    };
  }
  return obj;
}

function perpendicularDistance(pt: [number, number], start: [number, number], end: [number, number]): number {
  return distToSegment(
    { x: pt[0], y: pt[1] },
    { x: start[0], y: start[1] },
    { x: end[0], y: end[1] },
  );
}

export function simplifyFreehandPoints(
  points: Array<[number, number]>,
  epsilon = 1.2,
): Array<[number, number]> {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i]!, first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyFreehandPoints(points.slice(0, index + 1), epsilon);
    const right = simplifyFreehandPoints(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export type StackOrderOp = 'front' | 'back' | 'forward' | 'backward';

export function reorderStack(
  objects: BoardObject[],
  selectedIds: string[],
  op: StackOrderOp,
): BoardObject[] {
  const selected = new Set(selectedIds);
  if (selected.size === 0 || objects.length < 2) return objects;

  if (op === 'front') {
    const rest = objects.filter((o) => !selected.has(o.id));
    const moved = objects.filter((o) => selected.has(o.id));
    return [...rest, ...moved];
  }
  if (op === 'back') {
    const rest = objects.filter((o) => !selected.has(o.id));
    const moved = objects.filter((o) => selected.has(o.id));
    return [...moved, ...rest];
  }

  const next = [...objects];
  if (op === 'forward') {
    for (let i = next.length - 2; i >= 0; i--) {
      if (selected.has(next[i]!.id) && !selected.has(next[i + 1]!.id)) {
        const tmp = next[i]!;
        next[i] = next[i + 1]!;
        next[i + 1] = tmp;
      }
    }
    return next;
  }

  for (let i = 1; i < next.length; i++) {
    if (selected.has(next[i]!.id) && !selected.has(next[i - 1]!.id)) {
      const tmp = next[i]!;
      next[i] = next[i - 1]!;
      next[i - 1] = tmp;
    }
  }
  return next;
}
