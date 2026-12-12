import type { Point } from '@/lib/office/movement-planner';

type PersistedRoute = { waypointsJson: string };

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.x as number) >= 0 && (point.x as number) <= 1000
    && (point.y as number) >= 0 && (point.y as number) <= 1000;
}

/** Parse active persisted routes as soft spatial reservations; malformed rows are ignored. */
export function parseReservedMovementRoutes(rows: PersistedRoute[]): Point[][] {
  const routes: Point[][] = [];
  for (const row of rows) {
    try {
      const parsed: unknown = JSON.parse(row.waypointsJson);
      if (!Array.isArray(parsed)) continue;
      const points = parsed.filter(isPoint);
      if (points.length >= 2) routes.push(points);
    } catch {
      // A malformed historical route must not block a new movement command.
    }
  }
  return routes;
}
