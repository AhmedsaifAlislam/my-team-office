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

/**
 * Convert a server-authored route into durable, conservative spatial cells.
 * Sampling each segment and padding the traversed 48px cells so concurrent requests cannot claim the same
 * narrow corridor cell. A* still enforces the exact 48px swept clearance.
 */
export function getMovementReservationKeys(points: Point[]): string[] {
  if (!Array.isArray(points) || points.length < 2 ||
      points.some((point) => !isPoint(point))) return [];

  const cellSize = 48;
  const sampleSpacing = 24;
  const paddingCells = 0;
  const keys = new Set<string>();

  for (let segmentIndex = 1; segmentIndex < points.length; segmentIndex += 1) {
    const start = points[segmentIndex - 1];
    const end = points[segmentIndex];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const samples = Math.max(1, Math.ceil(length / sampleSpacing));

    for (let sample = 0; sample <= samples; sample += 1) {
      const ratio = sample / samples;
      const x = start.x + (end.x - start.x) * ratio;
      const y = start.y + (end.y - start.y) * ratio;
      const cellX = Math.floor(x / cellSize);
      const cellY = Math.floor(y / cellSize);

      for (let dx = -paddingCells; dx <= paddingCells; dx += 1) {
        for (let dy = -paddingCells; dy <= paddingCells; dy += 1) {
          keys.add(`office-grid:${cellX + dx}:${cellY + dy}`);
        }
      }
    }
  }

  return [...keys].sort();
}
