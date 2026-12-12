import type { OfficeAgentOccupancy } from './spatial-navigation';
import { findOfficePath } from './spatial-navigation';

export const OFFICE_ZONES = ['desk', 'boardroom', 'cafeteria', 'lazy_room'] as const;
export type OfficeZone = (typeof OFFICE_ZONES)[number];
export type Point = { x: number; y: number };

const ZONE_PARKING_CACHE = new Map<string, Point>();

const ZONE_ANCHORS: Record<OfficeZone, Point> = {
  desk: { x: 300, y: 420 },
  boardroom: { x: 600, y: 300 },
  cafeteria: { x: 700, y: 800 },
  lazy_room: { x: 250, y: 850 },
};

export class OfficeRouteUnavailableError extends Error {
  constructor() {
    super('لا يوجد مسار آمن متاح إلى الوجهة المطلوبة');
    this.name = 'OfficeRouteUnavailableError';
  }
}

export function isOfficeZone(value: unknown): value is OfficeZone {
  return typeof value === 'string' && (OFFICE_ZONES as readonly string[]).includes(value);
}

export function getZoneAnchor(zone: OfficeZone): Point {
  return ZONE_ANCHORS[zone];
}

/** Stable, non-overlapping visual parking offset for agents outside their desks. */
export function getAgentZoneAnchor(zone: OfficeZone, agentIndex: number): Point {
  const targetIndex = Math.max(0, Math.min(8, Math.floor(agentIndex)));
  const targetKey = `${zone}:${targetIndex}`;
  const cached = ZONE_PARKING_CACHE.get(targetKey);
  if (cached) return { ...cached };

  const anchor = getZoneAnchor(zone);
  const occupied: OfficeAgentOccupancy[] = [];
  let selected: Point | null = null;
  for (let index = 0; index <= targetIndex; index += 1) {
    const cacheKey = `${zone}:${index}`;
    const prior = ZONE_PARKING_CACHE.get(cacheKey);
    if (prior) {
      occupied.push({ id: cacheKey, x: prior.x, y: prior.y, radius: 28 });
      if (index === targetIndex) selected = prior;
      continue;
    }
    const offsetX = ((index % 3) - 1) * 18;
    const offsetY = ((Math.floor(index / 3) % 3) - 1) * 12;
    const candidate = { x: anchor.x + offsetX / 1.04, y: anchor.y + offsetY / 0.69 };
    const safe = findOfficePath(candidate, candidate, { agents: occupied })?.[0] ?? candidate;
    ZONE_PARKING_CACHE.set(cacheKey, safe);
    occupied.push({ id: cacheKey, x: safe.x, y: safe.y, radius: 28 });
    if (index === targetIndex) selected = safe;
  }
  return { ...(selected ?? anchor) };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function buildRoute(
  sourceZone: OfficeZone,
  targetZone: OfficeZone,
  origin: Point,
  reservedRoutes: Point[][] = [],
  agents: OfficeAgentOccupancy[] = [],
  ignoreAgentId?: string,
  destinationOverride?: Point,
  ignoreObstacleIds: string[] = [],
) {
  const requestedDestination = destinationOverride ?? getZoneAnchor(targetZone);
  const path = findOfficePath(origin, requestedDestination, {
    reservedRoutes,
    agents,
    ignoreAgentId,
    ignoreObstacleIds,
  });
  if (!path || path.length === 0) throw new OfficeRouteUnavailableError();
  if (path.length === 1) path.push({ ...path[0] });
  const start = path[0];
  const destination = path[path.length - 1];
  const length = path.slice(1).reduce((total, point, index) => total + distance(path[index], point), 0);
  const durationMs = Math.max(2500, Math.min(30000, Math.round(length * 14)));
  return { origin: start, destination, waypoints: path, durationMs, sourceZone, targetZone };
}

/** Server-owned A* route through the office's furniture-aware navigation mesh. */
export function planOfficeMovement(sourceZone: OfficeZone, targetZone: OfficeZone, origin?: Point) {
  return buildRoute(sourceZone, targetZone, origin ?? getZoneAnchor(sourceZone));
}

/**
 * Active persisted routes become hard spatial reservations, not merely route
 * scoring hints. If every corridor is occupied, the caller must wait/retry
 * rather than send an agent through another character.
 */
export function planOfficeMovementWithTraffic(
  sourceZone: OfficeZone,
  targetZone: OfficeZone,
  origin: Point | undefined,
  reservedRoutes: Point[][],
  agents: OfficeAgentOccupancy[] = [],
  ignoreAgentId?: string,
  destinationOverride?: Point,
  ignoreObstacleIds: string[] = [],
) {
  return buildRoute(
    sourceZone,
    targetZone,
    origin ?? getZoneAnchor(sourceZone),
    reservedRoutes,
    agents,
    ignoreAgentId,
    destinationOverride,
    ignoreObstacleIds,
  );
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
