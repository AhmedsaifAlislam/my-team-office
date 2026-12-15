import type { Point } from '@/lib/office/movement-planner';

type PersistedRoute = { waypointsJson: string };

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.x as number) >= 0 && (point.x as number) <= 1000
    && (point.y as number) >= 0 && (point.y as number) <= 1000;
}

/** Parse active persisted routes atomically; never bridge across a malformed waypoint. */
export function parseReservedMovementRoutes(rows: PersistedRoute[]): Point[][] {
  const routes: Point[][] = [];
  for (const row of rows) {
    try {
      const parsed: unknown = JSON.parse(row.waypointsJson);
      if (!Array.isArray(parsed) || parsed.length < 2 || !parsed.every(isPoint)) continue;
      routes.push(parsed as Point[]);
    } catch {
      // A malformed historical route must not block a new movement command.
    }
  }
  return routes;
}

function pointSegmentDistance(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function segmentIntersectsRect(start: Point, end: Point, rect: { minX: number; minY: number; maxX: number; maxY: number }): boolean {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  let low = 0;
  let high = 1;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const ratio = q / p;
    if (p < 0) {
      if (ratio > high) return false;
      if (ratio > low) low = ratio;
    } else {
      if (ratio < low) return false;
      if (ratio < high) high = ratio;
    }
    return true;
  };
  return clip(-dx, start.x - rect.minX) &&
    clip(dx, rect.maxX - start.x) &&
    clip(-dy, start.y - rect.minY) &&
    clip(dy, rect.maxY - start.y) && low <= high;
}

function pointRectDistance(point: Point, rect: { minX: number; minY: number; maxX: number; maxY: number }): number {
  const dx = Math.max(rect.minX - point.x, 0, point.x - rect.maxX);
  const dy = Math.max(rect.minY - point.y, 0, point.y - rect.maxY);
  return Math.hypot(dx, dy);
}

/** Minimum Euclidean distance between a route segment and an axis-aligned grid cell. */
function segmentRectDistance(
  start: Point,
  end: Point,
  rect: { minX: number; minY: number; maxX: number; maxY: number },
): number {
  if (segmentIntersectsRect(start, end, rect)) return 0;
  const corners = [
    { x: rect.minX, y: rect.minY }, { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY }, { x: rect.minX, y: rect.maxY },
  ];
  return Math.min(
    pointRectDistance(start, rect),
    pointRectDistance(end, rect),
    ...corners.map((corner) => pointSegmentDistance(corner, start, end)),
  );
}

/**
 * Rasterize the full swept character-clearance corridor into durable cells.
 * Every cell intersecting the route's 48px clearance capsule is reserved, not
 * only the cells containing sampled centerline points. This makes DB uniqueness
 * conflicts conservative across concurrent app instances as well as in-process planning.
 */
export function getMovementReservationKeys(points: Point[]): string[] {
  if (!Array.isArray(points) || points.length < 2 ||
      points.some((point) => !isPoint(point))) return [];

  const cellSize = 48;
  // Two 24px character radii combine to the 48px planner clearance.
  const clearance = 24;
  const keys = new Set<string>();

  for (let segmentIndex = 1; segmentIndex < points.length; segmentIndex += 1) {
    const start = points[segmentIndex - 1];
    const end = points[segmentIndex];
    const minCellX = Math.floor((Math.min(start.x, end.x) - clearance) / cellSize);
    const maxCellX = Math.floor((Math.max(start.x, end.x) + clearance) / cellSize);
    const minCellY = Math.floor((Math.min(start.y, end.y) - clearance) / cellSize);
    const maxCellY = Math.floor((Math.max(start.y, end.y) + clearance) / cellSize);

    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        const rect = {
          minX: cellX * cellSize,
          minY: cellY * cellSize,
          maxX: (cellX + 1) * cellSize,
          maxY: (cellY + 1) * cellSize,
        };
        if (segmentRectDistance(start, end, rect) < clearance) {
          keys.add(`office-grid:${cellX}:${cellY}`);
        }
      }
    }
  }

  return [...keys].sort();
}
