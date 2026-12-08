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

export function isOfficeZone(value: unknown): value is OfficeZone {
  return typeof value === 'string' && (OFFICE_ZONES as readonly string[]).includes(value);
}

export function getZoneAnchor(zone: OfficeZone): Point {
  return ZONE_ANCHORS[zone];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Server-owned deterministic route in normalized 0..1000 scene coordinates. */
export function planOfficeMovement(sourceZone: OfficeZone, targetZone: OfficeZone, origin?: Point) {
  const start = origin ?? getZoneAnchor(sourceZone);
  const destination = getZoneAnchor(targetZone);
  const waypoints = sourceZone === targetZone
    ? [start, destination]
    : [start, HUB, destination];
  const length = waypoints.slice(1).reduce((total, point, index) => total + distance(waypoints[index], point), 0);
  const durationMs = Math.max(2500, Math.min(20000, Math.round(length * 12)));
  return { origin: start, destination, waypoints, durationMs };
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
