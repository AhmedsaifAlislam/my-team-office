import type { Point } from './movement-planner';
import { WORKSTATION_GEOMETRY } from './workstations';

export type OfficeObstacle = { id: string; minX: number; minY: number; maxX: number; maxY: number };
export type OfficeAgentOccupancy = { id: string; x: number; y: number; radius?: number };

const GRID = 20;
export const OFFICE_COLLISION_CLEARANCE_PX = 18;
const CLEARANCE = OFFICE_COLLISION_CLEARANCE_PX;

function fromScenePixels(id: string, left: number, top: number, width: number, height: number): OfficeObstacle {
  const x = (value: number) => (value - 20) / 1.04;
  const y = (value: number) => (value - 20) / 0.69;
  return {
    id,
    minX: x(left) - CLEARANCE,
    minY: y(top) - CLEARANCE,
    maxX: x(left + width) + CLEARANCE,
    maxY: y(top + height) + CLEARANCE,
  };
}

/** Inflated collision volumes mirrored from the current Three.js environment. */
export const OFFICE_COLLISION_OBSTACLES: OfficeObstacle[] = [
  ...Array.from({ length: 8 }, (_, index) => {
    const x = index % 2 === 0 ? 190 : 420;
    const y = 112 + Math.floor(index / 2) * 78;
    const geometry = WORKSTATION_GEOMETRY.deskTop;
    const widthPx = geometry.width * 50;
    const depthPx = geometry.depth * 50;
    return fromScenePixels(`workstation-${index + 1}`, x - widthPx / 2, y - depthPx / 2, widthPx, depthPx);
  }),
  ...Array.from({ length: 8 }, (_, index) => {
    const x = index % 2 === 0 ? 190 : 420;
    const y = 112 + Math.floor(index / 2) * 78;
    const seat = WORKSTATION_GEOMETRY.chairSeat;
    const back = WORKSTATION_GEOMETRY.chairBack;
    const seatWidth = seat.width * 50;
    const seatDepth = seat.depth * 50;
    const backWidth = back.width * 50;
    const backDepth = back.depth * 50;
    return [
      fromScenePixels(`workstation-chair-${index + 1}`,
        x - seatWidth / 2, y + seat.offsetZ * 50 - seatDepth / 2, seatWidth, seatDepth),
      fromScenePixels(`workstation-chair-${index + 1}`,
        x - backWidth / 2, y + back.offsetZ * 50 - backDepth / 2, backWidth, backDepth),
    ];
  }).flat(),
  fromScenePixels('boardroom-table', 780 - 88, 185 - 88, 176, 176),
  ...Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2;
    const x = 780 + Math.cos(angle) * 107.5;
    const y = 185 + Math.sin(angle) * 70;
    return fromScenePixels(`boardroom-chair-${index + 1}`, x - 22, y - 22, 44, 44);
  }),
  fromScenePixels('cafeteria-counter', 730 - 56, 455 - 16, 112, 32),
  fromScenePixels('cafeteria-table', 860 - 42, 520 - 42, 84, 84),
  ...Array.from({ length: 3 }, (_, index) => {
    const angle = (index / 3) * Math.PI * 2;
    const x = 860 + Math.cos(angle) * 62.5;
    const y = 520 + Math.sin(angle) * 55;
    return fromScenePixels(`cafeteria-stool-${index + 1}`, x - 15, y - 15, 30, 30);
  }),
  fromScenePixels('lounge-sofa', 390 - 66, 555 - 22, 132, 44),
  fromScenePixels('lounge-sofa-back', 390 - 66, 590 - 6, 132, 12),
  fromScenePixels('lounge-arm-left', 355 - 5, 555 - 22, 10, 44),
  fromScenePixels('lounge-arm-right', 425 - 5, 555 - 22, 10, 44),
  fromScenePixels('lounge-plant', 535 - 18, 590 - 18, 36, 36),
  fromScenePixels('boardroom-plant', 900 - 18, 270 - 18, 36, 36),
  // Low architectural back and right walls from the rendered room geometry.
  fromScenePixels('desk-back-wall', 80, 90 - 4, 450, 8),
  fromScenePixels('boardroom-back-wall', 625, 75 - 4, 310, 8),
  fromScenePixels('cafeteria-back-wall', 665, 390 - 4, 270, 8),
  fromScenePixels('lounge-back-wall', 255, 485 - 4, 310, 8),
  // Match the rendered divider's actual center and 72% depth. The former
  // hand-entered rectangles were shifted down by 16–25px, leaving a false
  // doorway in the collider while the visible glass remained in the route.
  fromScenePixels('desk-glass-divider', 530 - 3, 222 - 113, 6, 227),
  fromScenePixels('boardroom-glass-divider', 935 - 3, 167 - 79, 6, 158),
  fromScenePixels('cafeteria-glass-divider', 935 - 3, 472 - 70, 6, 140),
  fromScenePixels('lounge-glass-divider', 565 - 3, 546 - 52, 6, 104),
];

function reservedAt(x: number, y: number, routes: Point[][]): boolean {
  return routes.some((route) => {
    for (let index = 1; index < route.length; index += 1) {
      const a = route[index - 1];
      const b = route[index];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
        ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
      if (Math.hypot(x - (a.x + projection * dx), y - (a.y + projection * dy)) < 48) return true;
    }
    return route.length === 1 && Math.hypot(x - route[0].x, y - route[0].y) < 48;
  });
}

function blocked(
  x: number,
  y: number,
  obstacles: OfficeObstacle[],
  occupancies: OfficeAgentOccupancy[],
  ignoreAgentId?: string,
  reservedRoutes: Point[][] = [],
  ignoreObstacleIds: string[] = [],
): boolean {
  if (x < 12 || y < 12 || x > 988 || y > 988) return true;
  if (obstacles.some((item) => !ignoreObstacleIds.includes(item.id) && x >= item.minX && x <= item.maxX && y >= item.minY && y <= item.maxY)) return true;
  if (reservedAt(x, y, reservedRoutes)) return true;
  return occupancies.some((agent) => {
    if (agent.id === ignoreAgentId) return false;
    const radius = Math.max(18, agent.radius ?? 28);
    return Math.hypot(x - agent.x, y - agent.y) < radius + CLEARANCE;
  });
}

function nearestFree(
  point: Point,
  obstacles: OfficeObstacle[],
  occupancies: OfficeAgentOccupancy[],
  ignoreAgentId?: string,
  reservedRoutes: Point[][] = [],
  ignoreObstacleIds: string[] = [],
): Point | null {
  const baseX = Math.round(point.x / GRID) * GRID;
  const baseY = Math.round(point.y / GRID) * GRID;
  for (let ring = 0; ring <= 12; ring += 1) {
    const candidates: Point[] = [];
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        candidates.push({ x: baseX + dx * GRID, y: baseY + dy * GRID });
      }
    }
    candidates.sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y));
    const found = candidates.find((candidate) =>
      !blocked(candidate.x, candidate.y, obstacles, occupancies, ignoreAgentId, reservedRoutes, ignoreObstacleIds));
    if (found) return found;
  }
  return null;
}

function key(point: Point): string {
  return `${point.x},${point.y}`;
}

type NavigationOptions = {
  obstacles: OfficeObstacle[];
  agents: OfficeAgentOccupancy[];
  ignoreAgentId?: string;
  reservedRoutes: Point[][];
  ignoreObstacleIds?: string[];
};

function segmentIntersectsRect(a: Point, b: Point, rect: OfficeObstacle): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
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
  return clip(-dx, a.x - rect.minX) &&
    clip(dx, rect.maxX - a.x) &&
    clip(-dy, a.y - rect.minY) &&
    clip(dy, rect.maxY - a.y) && low <= high;
}

function pointSegmentDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const epsilon = 1e-9;
  const onSegment = (p: Point, q: Point, r: Point) =>
    q.x >= Math.min(p.x, r.x) - epsilon && q.x <= Math.max(p.x, r.x) + epsilon &&
    q.y >= Math.min(p.y, r.y) - epsilon && q.y <= Math.max(p.y, r.y) + epsilon;
  const o1 = orientation(a, b, c), o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a), o4 = orientation(c, d, b);
  if (((o1 > epsilon && o2 < -epsilon) || (o1 < -epsilon && o2 > epsilon)) &&
      ((o3 > epsilon && o4 < -epsilon) || (o3 < -epsilon && o4 > epsilon))) return true;
  if (Math.abs(o1) <= epsilon && onSegment(a, c, b)) return true;
  if (Math.abs(o2) <= epsilon && onSegment(a, d, b)) return true;
  if (Math.abs(o3) <= epsilon && onSegment(c, a, d)) return true;
  if (Math.abs(o4) <= epsilon && onSegment(c, b, d)) return true;
  return false;
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

/** Exact swept-segment clearance for furniture, stationary agents and traffic reservations. */
function segmentIsClear(a: Point, b: Point, options: NavigationOptions): boolean {
  if ([a, b].some((point) => point.x < 12 || point.y < 12 || point.x > 988 || point.y > 988)) return false;
  if (options.obstacles.some((item) => !options.ignoreObstacleIds?.includes(item.id) &&
    segmentIntersectsRect(a, b, item))) return false;
  for (const agent of options.agents) {
    if (agent.id === options.ignoreAgentId) continue;
    if (pointSegmentDistance(agent, a, b) < Math.max(18, agent.radius ?? 28) + CLEARANCE) return false;
  }
  for (const route of options.reservedRoutes) {
    if (route.length === 1 && pointSegmentDistance(route[0], a, b) < 48) return false;
    for (let index = 1; index < route.length; index += 1) {
      if (segmentDistance(a, b, route[index - 1], route[index]) < 48) return false;
    }
  }
  return true;
}

/** Shortcut only when the entire swept segment remains collision-free. */
function simplify(path: Point[], options: NavigationOptions): Point[] | null {
  if (path.length <= 1) return path;
  const result = [path[0]];
  let anchor = 0;
  while (anchor < path.length - 1) {
    let next = path.length - 1;
    while (next > anchor + 1 && !segmentIsClear(path[anchor], path[next], options)) next -= 1;
    if (!segmentIsClear(path[anchor], path[next], options)) return null;
    result.push(path[next]);
    anchor = next;
  }
  return result;
}

/** A* navigation with furniture clearance, occupied-agent clearance, and hard route reservations. */
export function findOfficePath(
  start: Point,
  destination: Point,
  options: {
    obstacles?: OfficeObstacle[];
    agents?: OfficeAgentOccupancy[];
    ignoreAgentId?: string;
    reservedRoutes?: Point[][];
    ignoreObstacleIds?: string[];
  } = {},
): Point[] | null {
  const obstacles = options.obstacles ?? OFFICE_COLLISION_OBSTACLES;
  const agents = options.agents ?? [];
  const reservedRoutes = options.reservedRoutes ?? [];
  const source = nearestFree(start, obstacles, agents, options.ignoreAgentId, reservedRoutes, options.ignoreObstacleIds);
  const target = nearestFree(destination, obstacles, agents, options.ignoreAgentId, reservedRoutes, options.ignoreObstacleIds);
  if (!source || !target) return null;

  const open = new Map<string, Point>([[key(source), source]]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[key(source), 0]]);
  const fScore = new Map<string, number>([[key(source), Math.hypot(target.x - source.x, target.y - source.y)]]);
  const directions = [
    [0, -GRID], [GRID, 0], [0, GRID], [-GRID, 0],
    [GRID, -GRID], [GRID, GRID], [-GRID, GRID], [-GRID, -GRID],
  ] as const;
  let visited = 0;

  while (open.size > 0 && visited < 5000) {
    let currentKey = '';
    let current: Point | undefined;
    let lowest = Number.POSITIVE_INFINITY;
    for (const [candidateKey, candidate] of open) {
      const score = fScore.get(candidateKey) ?? Number.POSITIVE_INFINITY;
      if (score < lowest) { lowest = score; currentKey = candidateKey; current = candidate; }
    }
    if (!current) break;
    if (Math.hypot(current.x - target.x, current.y - target.y) <= GRID * 0.75) {
      // Keep the actual A* terminal node. Omitting it would connect its
      // predecessor directly to the requested target and could cut through furniture.
      const path: Point[] = [{ ...current }, target];
      let cursor = currentKey;
      while (cameFrom.has(cursor)) {
        const previous = cameFrom.get(cursor)!;
        const [x, y] = previous.split(',').map(Number);
        path.unshift({ x, y });
        cursor = previous;
      }
      if (key(source) !== key(path[0])) path.unshift(source);
      return simplify(path, { obstacles, agents, ignoreAgentId: options.ignoreAgentId, reservedRoutes, ignoreObstacleIds: options.ignoreObstacleIds });
    }

    open.delete(currentKey);
    visited += 1;
    for (const [dx, dy] of directions) {
      const neighbor = { x: current.x + dx, y: current.y + dy };
      if (blocked(neighbor.x, neighbor.y, obstacles, agents, options.ignoreAgentId, reservedRoutes, options.ignoreObstacleIds)) continue;
      if (!segmentIsClear(current, neighbor, { obstacles, agents, ignoreAgentId: options.ignoreAgentId, reservedRoutes, ignoreObstacleIds: options.ignoreObstacleIds })) continue;
      if (dx !== 0 && dy !== 0) {
        if (blocked(current.x + dx, current.y, obstacles, agents, options.ignoreAgentId, reservedRoutes, options.ignoreObstacleIds) ||
            blocked(current.x, current.y + dy, obstacles, agents, options.ignoreAgentId, reservedRoutes, options.ignoreObstacleIds)) continue;
      }
      const neighborKey = key(neighbor);
      const tentative = (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) +
        (dx !== 0 && dy !== 0 ? GRID * Math.SQRT2 : GRID);
      if (tentative >= (gScore.get(neighborKey) ?? Number.POSITIVE_INFINITY)) continue;
      cameFrom.set(neighborKey, currentKey);
      gScore.set(neighborKey, tentative);
      fScore.set(neighborKey, tentative + Math.hypot(target.x - neighbor.x, target.y - neighbor.y));
      open.set(neighborKey, neighbor);
    }
  }
  return null;
}

export function isOfficePointWalkable(
  point: Point,
  options: { obstacles?: OfficeObstacle[]; agents?: OfficeAgentOccupancy[]; ignoreAgentId?: string; ignoreObstacleIds?: string[] } = {},
): boolean {
  return !blocked(point.x, point.y, options.obstacles ?? OFFICE_COLLISION_OBSTACLES, options.agents ?? [], options.ignoreAgentId, [], options.ignoreObstacleIds);
}
