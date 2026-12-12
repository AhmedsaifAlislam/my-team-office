import type { OfficeAgentOccupancy } from './spatial-navigation';
import { findOfficePath, isOfficePointWalkable } from './spatial-navigation';

export const OFFICE_ZONES = ['desk', 'boardroom', 'cafeteria', 'lazy_room'] as const;
export type OfficeZone = (typeof OFFICE_ZONES)[number];
export type Point = { x: number; y: number };

const ZONE_PARKING_CACHE = new Map<string, Point | null>();

const ZONE_PARKING_BOUNDS: Record<OfficeZone, { left: number; top: number; right: number; bottom: number }> = {
  desk: { left: 80, top: 90, right: 530, bottom: 405 },
  boardroom: { left: 625, top: 75, right: 935, bottom: 295 },
  cafeteria: { left: 665, top: 390, right: 935, bottom: 585 },
  lazy_room: { left: 255, top: 485, right: 565, bottom: 630 },
};

const PARKING_SPACING_PX = 72;
const PARKING_AGENT_RADIUS = 30;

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

/**
 * Stable, collision-checked parking slot for agents outside their assigned desks.
 * Slots are allocated in scene-pixel space so their spacing matches the rendered
 * character footprint. If a zone has no free safe slot, return null rather than
 * silently stacking agents at a shared fallback anchor.
 */
export function getAgentZoneAnchor(zone: OfficeZone, agentIndex: number): Point | null {
  if (!Number.isInteger(agentIndex) || agentIndex < 0 || agentIndex > 8) return null;
  const targetKey = `${zone}:${agentIndex}`;
  if (ZONE_PARKING_CACHE.has(targetKey)) {
    const cached = ZONE_PARKING_CACHE.get(targetKey);
    return cached ? { ...cached } : null;
  }

  const bounds = ZONE_PARKING_BOUNDS[zone];
  const anchor = getZoneAnchor(zone);
  const anchorPixel = { x: 20 + anchor.x * 1.04, y: 20 + anchor.y * 0.69 };
  const candidates: Point[] = [];
  for (let y = bounds.top + 34; y <= bounds.bottom - 28; y += PARKING_SPACING_PX) {
    for (let x = bounds.left + 34; x <= bounds.right - 28; x += PARKING_SPACING_PX) {
      candidates.push({ x: (x - 20) / 1.04, y: (y - 20) / 0.69 });
    }
  }
  candidates.sort((a, b) => {
    const da = Math.hypot(20 + a.x * 1.04 - anchorPixel.x, 20 + a.y * 0.69 - anchorPixel.y);
    const db = Math.hypot(20 + b.x * 1.04 - anchorPixel.x, 20 + b.y * 0.69 - anchorPixel.y);
    return da - db || a.y - b.y || a.x - b.x;
  });

  const occupied: OfficeAgentOccupancy[] = [];
  let selected: Point | null = null;
  for (let index = 0; index <= agentIndex; index += 1) {
    const cacheKey = `${zone}:${index}`;
    const cached = ZONE_PARKING_CACHE.get(cacheKey);
    if (cached) {
      selected = cached;
      occupied.push({ id: cacheKey, x: cached.x, y: cached.y, radius: PARKING_AGENT_RADIUS });
      continue;
    }
    const candidate = candidates.find((point) => isOfficePointWalkable(point, { agents: occupied }));
    ZONE_PARKING_CACHE.set(cacheKey, candidate ? { ...candidate } : null);
    if (!candidate) {
      selected = null;
      break;
    }
    selected = candidate;
    occupied.push({ id: cacheKey, x: candidate.x, y: candidate.y, radius: PARKING_AGENT_RADIUS });
  }
  return selected ? { ...selected } : null;
}

