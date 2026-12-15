import type { Point } from '@/lib/office/movement-planner';

type PersistedRoute = { waypointsJson: string };

export class InvalidPersistedMovementRouteError extends Error {
  constructor() {
    super('An active office movement contains invalid persisted waypoints');
    this.name = 'InvalidPersistedMovementRouteError';
  }
}

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.x as number) >= 0 && (point.x as number) <= 1000
    && (point.y as number) >= 0 && (point.y as number) <= 1000;
}

/** Parse active routes atomically; malformed routes block new planning rather than disappearing. */
export function parseReservedMovementRoutes(rows: PersistedRoute[]): Point[][] {
  const routes: Point[][] = [];
  for (const row of rows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.waypointsJson);
    } catch {
      throw new InvalidPersistedMovementRouteError();
    }
    if (!Array.isArray(parsed) || parsed.length < 2 || !parsed.every(isPoint)) {
      throw new InvalidPersistedMovementRouteError();
    }
    routes.push(parsed as Point[]);
  }
  return routes;
}

/**
 * Convert a route centerline into durable 48px grid-cell claims.
 * The planner separately enforces 48px swept character clearance. This
 * persistence grid is a coarse cross-transaction conflict guard, not a
 * replacement for geometric path planning or a queued traffic scheduler.
 */
export function getMovementReservationKeys(points: Point[]): string[] {
  if (!Array.isArray(points) || points.length < 2 ||
      points.some((point) => !isPoint(point))) return [];

  const cellSize = 48;
  const sampleSpacing = 24;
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
      keys.add(`office-grid:${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}`);
    }
  }

  return [...keys].sort();
}
