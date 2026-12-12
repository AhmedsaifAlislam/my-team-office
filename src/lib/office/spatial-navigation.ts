import type { Point } from './movement-planner';

export type OfficeObstacle = { id: string; minX: number; minY: number; maxX: number; maxY: number };
export type OfficeAgentOccupancy = { id: string; x: number; y: number; radius?: number };

const GRID = 20;
const CLEARANCE = 18;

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

/**
 * Static collision map mirrored from the Three.js environment geometry.
 * Coordinates use the persisted 0..1000 office plane. Furniture is inflated
 * by CLEARANCE so the character capsule, not just its center, clears it.
 */
export const OFFICE_COLLISION_OBSTACLES: OfficeObstacle[] = [
  // Workstation desks and chairs (the same 2 x 4 layout used by the renderer).
  ...Array.from({ length: 8 }, (_, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 80 + 25 + col * 195 + 61;
    const y = 90 + 45 + row * 58 + 26;
    return fromScenePixels(`workstation-${index + 1}`, x - 57, y - 27, 114, 54);
  }),
  ...Array.from({ length: 8 }, (_, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 80 + 25 + col * 195 + 61;
    const y = 90 + 45 + row * 58 + 26 + 68;
    return fromScenePixels(`workstation-chair-${index + 1}`, x - 22, y - 22, 44, 44);
  }),
  // Boardroom table and six chairs.
  fromScenePixels('boardroom-table', 780 - 88, 185 - 88, 176, 176),
  ...Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2;
    const x = 780 + Math.cos(angle) * 107.5;
    const y = 185 + Math.sin(angle) * 70;
    return fromScenePixels(`boardroom-chair-${index + 1}`, x - 22, y - 22, 44, 44);
  }),
  // Cafeteria counter, table, and stools.
  fromScenePixels('cafeteria-counter', 730 - 56, 455 - 16, 112, 32),
  fromScenePixels('cafeteria-table', 860 - 42, 520 - 42, 84, 84),
  ...Array.from({ length: 3 }, (_, index) => {
    const angle = (index / 3) * Math.PI * 2;
    const x = 860 + Math.cos(angle) * 62.5;
    const y = 520 + Math.sin(angle) * 55;
    return fromScenePixels(`cafeteria-stool-${index + 1}`, x - 15, y - 15, 30, 30);
  }),
  // Lounge sofa, arm rests, and decorative plants.
  fromScenePixels('lounge-sofa', 390 - 66, 555 - 22, 132, 44),
  fromScenePixels('lounge-sofa-back', 390 - 66, 590 - 6, 132, 12),
  fromScenePixels('lounge-arm-left', 355 - 5, 555 - 22, 10, 44),
  fromScenePixels('lounge-arm-right', 425 - 5, 555 - 22, 10, 44),
  fromScenePixels('lounge-plant', 535 - 18, 590 - 18, 36, 36),
  fromScenePixels('boardroom-plant', 900 - 18, 270 - 18, 36, 36),
  // Glass dividers: leave the architectural end gaps open as actual doorways.
  fromScenePixels('desk-glass-divider', 530 - 3, 247 - 114, 6, 228),
  fromScenePixels('boardroom-glass-divider', 935 - 3, 185 - 80, 6, 160),
  fromScenePixels('cafeteria-glass-divider', 935 - 3, 488 - 71, 6, 142),
  fromScenePixels('lounge-glass-divider', 565 - 3, 558 - 53, 6, 106),
];

function reservedAt(x: number, y: number, routes: Point[][]): boolean {\n  return routes.some((route) => route.some((point, index) => {\n    if (index === 0) return Math.hypot(x - point.x, y - point.y) < 38;\n    const previous = route[index - 1];\n    const dx = point.x - previous.x, dy = point.y - previous.y;\n    const lengthSquared = dx * dx + dy * dy;\n    const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - previous.x) * dx + (y - previous.y) * dy) / lengthSquared));\n    return Math.hypot(x - (previous.x + projection * dx), y - (previous.y + projection * dy)) < 38;\n  }));\n}\n\nfunction blocked(x: number, y: number, obstacles: OfficeObstacle[], occupancies: OfficeAgentOccupancy[], ignoreAgentId?: string, reservedRoutes: Point[][] = []): boolean {
  if (x < 12 || y < 12 || x > 988 || y > 988) return true;
  if (obstacles.some((item) => x >= item.minX && x <= item.maxX && y >= item.minY && y <= item.maxY)) return true;
  return occupancies.some((agent) => {
    if (agent.id === ignoreAgentId) return false;
    const radius = Math.max(18, agent.radius ?? 28);
    return Math.hypot(x - agent.x, y - agent.y) < radius + CLEARANCE;
  });
}

function nearestFree(point: Point, obstacles: OfficeObstacle[], occupancies: OfficeAgentOccupancy[], ignoreAgentId?: string, reservedRoutes: Point[][] = []): Point | null {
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
    const found = candidates.find((candidate) => !blocked(candidate.x, candidate.y, obstacles, occupancies, ignoreAgentId, reservedRoutes));
    if (found) return found;
  }
  return null;
}

function key(point: Point): string {
  return `${point.x},${point.y}`;
}

function lineIntersectsRect(a: Point, b: Point, rect: OfficeObstacle): boolean {
  // Conservative segment sampling prevents diagonal corner-cutting through furniture.
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY) return true;
  }
  return false;
}

function simplify(path: Point[], obstacles: OfficeObstacle[]): Point[] {
  if (path.length <= 2) return path;
  const result = [path[0]];
  let anchor = 0;
  while (anchor < path.length - 1) {
    let next = path.length - 1;
    while (next > anchor + 1) {
      const intersects = obstacles.some((obstacle) => lineIntersectsRect(path[anchor], path[next], obstacle));
      if (!intersects) break;
      next -= 1;
    }
    result.push(path[next]);
    anchor = next;
  }
  return result;
}

/**
 * A* over a fixed 20-unit navigation grid. Diagonal corner cutting is forbidden;
 * occupied agents and active route reservations are hard collision volumes.
 * Returns null rather than inventing a straight line through an obstacle.
 */
export function findOfficePath(
  start: Point,
  destination: Point,
  options: {
    obstacles?: OfficeObstacle[];
    agents?: OfficeAgentOccupancy[];
    ignoreAgentId?: string;
    reservedRoutes?: Point[][];
  } = {},
): Point[] | null {
  const obstacles = options.obstacles ?? OFFICE_COLLISION_OBSTACLES;
  const agents = options.agents ?? [];
  const source = nearestFree(start, obstacles, agents, options.ignoreAgentId);
  const target = nearestFree(destination, obstacles, agents, options.ignoreAgentId);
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
  const maxVisited = 5000;

  while (open.size > 0 && visited < maxVisited) {
    let currentKey = '';
    let current: Point | undefined;
    let lowest = Number.POSITIVE_INFINITY;
    for (const [candidateKey, candidate] of open) {
      const score = fScore.get(candidateKey) ?? Number.POSITIVE_INFINITY;
      if (score < lowest) { lowest = score; currentKey = candidateKey; current = candidate; }
    }
    if (!current) break;
    if (Math.hypot(current.x - target.x, current.y - target.y) <= GRID * 0.75) {
      const path: Point[] = [target];
      let cursor = currentKey;
      while (cameFrom.has(cursor)) {
        const previous = cameFrom.get(cursor)!;
        const [x, y] = previous.split(',').map(Number);
        path.unshift({ x, y });
        cursor = previous;
      }
      if (key(source) !== key(path[0])) path.unshift(source);
      return options.reservedRoutes?.length ? path : simplify(path, obstacles);
    }

    open.delete(currentKey);
    visited += 1;
    for (const [dx, dy] of directions) {
      const neighbor = { x: current.x + dx, y: current.y + dy };
      if (blocked(neighbor.x, neighbor.y, obstacles, agents, options.ignoreAgentId, options.reservedRoutes)) continue;
      if (dx !== 0 && dy !== 0) {
        if (blocked(current.x + dx, current.y, obstacles, agents, options.ignoreAgentId) ||
            blocked(current.x, current.y + dy, obstacles, agents, options.ignoreAgentId)) continue;
      }
      const neighborKey = key(neighbor);
      const diagonal = dx !== 0 && dy !== 0;
      let trafficCost = 0;
      for (const route of options.reservedRoutes ?? []) {
        for (let index = 1; index < route.length; index += 1) {
          const a = route[index - 1], b = route[index];
          const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
          const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
            ((neighbor.x - a.x) * (b.x - a.x) + (neighbor.y - a.y) * (b.y - a.y)) / lengthSquared));
          const distance = Math.hypot(neighbor.x - (a.x + projection * (b.x - a.x)), neighbor.y - (a.y + projection * (b.y - a.y)));
          if (distance < 55) trafficCost += (55 - distance) * 0.12;
        }
      }
      const tentative = (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) + (diagonal ? GRID * Math.SQRT2 : GRID) + trafficCost;
      if (tentative >= (gScore.get(neighborKey) ?? Number.POSITIVE_INFINITY)) continue;
      cameFrom.set(neighborKey, currentKey);
      gScore.set(neighborKey, tentative);
      fScore.set(neighborKey, tentative + Math.hypot(target.x - neighbor.x, target.y - neighbor.y));
      open.set(neighborKey, neighbor);
    }
  }
  return null;
}

/** True when a point is outside the inflated furniture and agent collision volumes. */
export function isOfficePointWalkable(
  point: Point,
  options: { obstacles?: OfficeObstacle[]; agents?: OfficeAgentOccupancy[]; ignoreAgentId?: string } = {},
): boolean {
  return !blocked(point.x, point.y, options.obstacles ?? OFFICE_COLLISION_OBSTACLES, options.agents ?? [], options.ignoreAgentId);
}
