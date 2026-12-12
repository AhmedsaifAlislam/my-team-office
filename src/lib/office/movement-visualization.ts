export type OfficeScenePoint = { x: number; y: number };
export type OfficeMovementVisual = {
  id: string;
  agentId: string;
  status: string;
  sourceZone: string;
  targetZone: string;
  originX: number;
  originY: number;
  destinationX: number;
  destinationY: number;
  waypointsJson: string;
  durationMs: number;
  startedAt: string | null;
  estimatedArrivalAt: string | null;
  arrivedAt: string | null;
};

const validPoint = (value: unknown): value is OfficeScenePoint => {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.x as number) >= 0 && (point.x as number) <= 1000
    && (point.y as number) >= 0 && (point.y as number) <= 1000;
};

export function parseOfficeWaypoints(
  raw: string,
  origin: OfficeScenePoint,
  destination: OfficeScenePoint,
): OfficeScenePoint[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    // Never invent a straight-line route when persisted waypoints are missing,
    // malformed, or disconnected from the command's canonical endpoints.
    // A direct segment can cross walls/furniture, so hold at origin until a
    // valid server-authored route exists.
    if (!Array.isArray(parsed) || parsed.length < 2 || !parsed.every(validPoint)) {
      return [origin, origin];
    }
    const points = parsed as OfficeScenePoint[];
    const first = points[0];
    const last = points[points.length - 1];
    if (first.x !== origin.x || first.y !== origin.y ||
        last.x !== destination.x || last.y !== destination.y) {
      return [origin, origin];
    }
    return points;
  } catch {
    return [origin, origin];
  }
}

function distance(a: OfficeScenePoint, b: OfficeScenePoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Distance-weighted interpolation over the persisted server-authored route. */
export function interpolateOfficeMovement(
  waypoints: OfficeScenePoint[],
  startedAt: string | null,
  durationMs: number,
  nowMs: number,
): OfficeScenePoint & { progress: number; complete: boolean } {
  const points = waypoints.length >= 2 ? waypoints : [waypoints[0] ?? { x: 0, y: 0 }, waypoints[0] ?? { x: 0, y: 0 }];
  const startMs = startedAt ? Date.parse(startedAt) : Number.NaN;
  const progress = Number.isFinite(startMs)
    ? Math.max(0, Math.min(1, (nowMs - startMs) / Math.max(1, durationMs)))
    : 0;
  const lengths = points.slice(1).map((point, index) => distance(points[index], point));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (progress >= 1) {
    return { ...points[points.length - 1], progress: 1, complete: true };
  }
  if (progress <= 0 || total <= 0) {
    return { ...points[0], progress, complete: false };
  }
  let remaining = total * progress;
  for (let index = 0; index < lengths.length; index += 1) {
    const segmentLength = lengths[index];
    if (segmentLength <= 0) continue;
    if (remaining <= segmentLength || index === lengths.length - 1) {
      const ratio = segmentLength <= 0 ? 1 : Math.max(0, Math.min(1, remaining / segmentLength));
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
        y: points[index].y + (points[index + 1].y - points[index].y) * ratio,
        progress,
        complete: false,
      };
    }
    remaining -= segmentLength;
  }
  return { ...points[points.length - 1], progress: 1, complete: true };
}

/** Direction of travel along the persisted route at the requested time. */
export function officeMovementDirection(
  movement: OfficeMovementVisual,
  nowMs: number,
): OfficeScenePoint {
  const current = officeMovementPosition(movement, nowMs);
  const sampleWindow = Math.max(16, Math.min(120, movement.durationMs * 0.02));
  const next = officeMovementPosition(movement, nowMs + sampleWindow);
  let dx = next.x - current.x;
  let dy = next.y - current.y;

  if (Math.hypot(dx, dy) < 0.000001) {
    const origin = { x: movement.originX, y: movement.originY };
    const destination = { x: movement.destinationX, y: movement.destinationY };
    const route = parseOfficeWaypoints(movement.waypointsJson, origin, destination);
    const nextWaypoint = route.find((point) =>
      Math.hypot(point.x - current.x, point.y - current.y) > 0.000001
    );
    if (nextWaypoint) {
      dx = nextWaypoint.x - current.x;
      dy = nextWaypoint.y - current.y;
    }
  }

  const length = Math.hypot(dx, dy);
  return length > 0.000001 ? { x: dx / length, y: dy / length } : { x: 0, y: 0 };
}

export function officeMovementPosition(
  movement: OfficeMovementVisual,
  nowMs: number,
): OfficeScenePoint & { progress: number; complete: boolean } {
  const origin = { x: movement.originX, y: movement.originY };
  const destination = { x: movement.destinationX, y: movement.destinationY };
  const waypoints = parseOfficeWaypoints(movement.waypointsJson, origin, destination);
  if (movement.status === 'arrived') {
    return { ...destination, progress: 1, complete: true };
  }
  return interpolateOfficeMovement(waypoints, movement.startedAt, movement.durationMs, nowMs);
}
