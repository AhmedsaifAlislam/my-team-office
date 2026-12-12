import assert from 'node:assert/strict';
import {
  OFFICE_ZONES,
  canTransitionMovement,
  isOfficeZone,
  planOfficeMovement,
} from '../src/lib/office/movement-planner';
import { findOfficePath, isOfficePointWalkable } from '../src/lib/office/spatial-navigation';

assert.deepEqual(OFFICE_ZONES, ['desk', 'boardroom', 'cafeteria', 'lazy_room']);
assert.equal(isOfficeZone('desk'), true);
assert.equal(isOfficeZone('unknown'), false);

function assertClearPath(points: { x: number; y: number }[]) {
  for (const point of points) assert.equal(isOfficePointWalkable(point), true, `blocked waypoint ${JSON.stringify(point)}`);
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1], b = points[index];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      assert.equal(isOfficePointWalkable({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }), true,
        `route segment intersects collision geometry: ${JSON.stringify({ a, b })}`);
    }
  }
}

for (const source of OFFICE_ZONES) {
  for (const target of OFFICE_ZONES) {
    let route;
    try {
      route = planOfficeMovement(source, target);
    } catch (error) {
      throw new Error(`No collision-free route for ${source} -> ${target}: ${String(error)}`);
    }
    assert.ok(route.durationMs >= 2500 && route.durationMs <= 30000);
    assert.ok(route.waypoints.length >= 2);
    assert.ok(route.waypoints.every((point) =>
      Number.isInteger(point.x) && Number.isInteger(point.y) &&
      point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 1000
    ));
    assertClearPath(route.waypoints);
  }
}


const occupiedAgent = { id: 'stationary-teammate', x: 200, y: 200, radius: 30 };
const routeAroundTeammate = findOfficePath(
  { x: 100, y: 200 },
  { x: 300, y: 200 },
  { obstacles: [], agents: [occupiedAgent] },
);
assert.ok(routeAroundTeammate, 'a route should be found around a stationary teammate');
for (let index = 1; index < routeAroundTeammate.length; index += 1) {
  const a = routeAroundTeammate[index - 1], b = routeAroundTeammate[index];
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    assert.ok(Math.hypot(x - occupiedAgent.x, y - occupiedAgent.y) >= 48,
      'simplified route segments must not cut through stationary teammates');
  }
}

assert.equal(canTransitionMovement('queued', 'moving'), true);
assert.equal(canTransitionMovement('moving', 'arrived'), true);
assert.equal(canTransitionMovement('moving', 'cancelled'), true);
assert.equal(canTransitionMovement('arrived', 'moving'), false);
assert.equal(canTransitionMovement('cancelled', 'arrived'), false);
assert.equal(canTransitionMovement('failed', 'queued'), false);

console.log('Office movement planner, furniture collision and lifecycle tests passed.');
