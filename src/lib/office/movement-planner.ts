export const OFFICE_ZONES = ['desk', 'boardroom', 'cafeteria', 'lazy_room'] as const;
export type OfficeZone = (typeof OFFICE_ZONES)[number];
export type Point = { x: number; y: number };

const ZONE_ANCHORS: Record<OfficeZone, Point> = {
  desk: { x: 300, y: 330 },
  boardroom: { x: 770, y: 230 },
  cafeteria: { x: 790, y: 720 },
  lazy_room: { x: 410, y: 800 },
};
const HUB: Point = { x: 540, y: 510 };
const TRAFFIC_HUBS: Point[] = [
  HUB,
  { x: 430, y: 430 }, { x: 540, y: 370 }, { x: 650, y: 430 },
  { x: 650, y: 590 }, { x: 540, y: 650 }, { x: 430, y: 590 },
  { x: 470, y: 510 }, { x: 610, y: 510 },
];

export function isOfficeZone(value: unknown): value is OfficeZone {
  return typeof value === 'string' && (OFFICE_ZONES as readonly string[]).includes(value);
}

export function getZoneAnchor(zone: OfficeZone): Point {
  return ZONE_ANCHORS[zone];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointToSegmentDistance(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, start);
  const projection = Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return distance(point, { x: start.x + projection * dx, y: start.y + projection * dy });
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const epsilon = 0.000001;
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  return ((o1 > epsilon && o2 < -epsilon) || (o1 < -epsilon && o2 > epsilon))
    && ((o3 > epsilon && o4 < -epsilon) || (o3 < -epsilon && o4 > epsilon));
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointToSegmentDistance(a, c, d),
    pointToSegmentDistance(b, c, d),
    pointToSegmentDistance(c, a, b),
    pointToSegmentDistance(d, a, b),
  );
}

function routeSeparation(route: Point[], reservedRoutes: Point[][]): number {
  if (reservedRoutes.length === 0) return Number.POSITIVE_INFINITY;
  let closest = Number.POSITIVE_INFINITY;
  for (const reserved of reservedRoutes) {
    for (let i = 1; i < route.length; i += 1) {
      for (let j = 1; j < reserved.length; j += 1) {
        closest = Math.min(closest, segmentDistance(route[i - 1], route[i], reserved[j - 1], reserved[j]));
      }
    }
  }
  return closest;
}

function buildRoute(sourceZone: OfficeZone, targetZone: OfficeZone, origin: Point, hub: Point) {
  const destination = getZoneAnchor(targetZone);
  const waypoints = sourceZone === targetZone ? [origin, destination] : [origin, hub, destination];
  const length = waypoints.slice(1).reduce((total, point, index) => total + distance(waypoints[index], point), 0);
  const durationMs = Math.max(2500, Math.min(20000, Math.round(length * 12)));
  return { origin, destination, waypoints, durationMs };
}

/** Server-owned deterministic route in normalized 0..1000 scene coordinates. */
export function planOfficeMovement(sourceZone: OfficeZone, targetZone: OfficeZone, origin?: Point) {
  return buildRoute(sourceZone, targetZone, origin ?? getZoneAnchor(sourceZone), HUB);
}

/**
 * Select a deterministic route through the clearest available corridor.
 * Existing persisted routes act as soft spatial reservations; endpoints remain
 * authoritative and route timing/lifecycle are unchanged.
 */
export function planOfficeMovementWithTraffic(
  sourceZone: OfficeZone,
  targetZone: OfficeZone,
  origin: Point | undefined,
  reservedRoutes: Point[][],
) {
  const start = origin ?? getZoneAnchor(sourceZone);
  if (sourceZone === targetZone || reservedRoutes.length === 0) {
    return buildRoute(sourceZone, targetZone, start, HUB);
  }
  let best = buildRoute(sourceZone, targetZone, start, TRAFFIC_HUBS[0]);
  let bestSeparation = routeSeparation(best.waypoints, reservedRoutes);
  for (const hub of TRAFFIC_HUBS.slice(1)) {
    const candidate = buildRoute(sourceZone, targetZone, start, hub);
    const separation = routeSeparation(candidate.waypoints, reservedRoutes);
    if (separation > bestSeparation) {
      best = candidate;
      bestSeparation = separation;
    }
  }
  return best;
}

export const ACTIVE_MOVEMENT_STATUSES = ['queued', 'moving'] as const;
export const TERMINAL_MOVEMENT_STATUSES = ['arrived', 'cancelled', 'failed'] as const;

export function canTransitionMovement(from: string, to: string): boolean {
  const allowed: Record<string, readonly string[]> = {
    queued: ['moving', 'cancelled', 'failed'],
    moving: ['arrived', 'cancelled', 'failed'],
    arrived: [],
    cancelled: [],
    failed: [],
  };
  return allowed[from]?.includes(to) ?? false;
}
