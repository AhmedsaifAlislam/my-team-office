import assert from 'node:assert/strict';
import {
  OFFICE_ZONES,
  canTransitionMovement,
  isOfficeZone,
  planOfficeMovement,
} from '../src/lib/office/movement-planner';
import { findOfficePath, isOfficePointWalkable, OFFICE_COLLISION_OBSTACLES, OFFICE_COLLISION_CLEARANCE_PX } from '../src/lib/office/spatial-navigation';
import { WORKSTATION_GEOMETRY } from '../src/lib/office/workstations';

assert.deepEqual(OFFICE_ZONES, ['desk', 'boardroom', 'cafeteria', 'lazy_room']);
assert.equal(isOfficeZone('desk'), true);

assert.equal(isOfficeZone('unknown'), false);

// Regression: the rendered desk top and chair mesh footprints must drive the
// navigation colliders from the same shared geometry specification.
const firstDesk = OFFICE_COLLISION_OBSTACLES.find((item) => item.id === 'workstation-1');
assert.ok(firstDesk, 'first workstation desk collider must exist');
const deskGeometry = WORKSTATION_GEOMETRY.deskTop;
const deskCenterX = 190;
const deskCenterY = 112;
const expectedDeskMinX = (deskCenterX - deskGeometry.width * 25 - 20) / 1.04 - OFFICE_COLLISION_CLEARANCE_PX;
const expectedDeskMinY = (deskCenterY - deskGeometry.depth * 25 - 20) / 0.69 - OFFICE_COLLISION_CLEARANCE_PX;
assert.ok(Math.abs(firstDesk.minX - expectedDeskMinX) < 1e-9, 'desk collider X must derive from rendered desk width');
assert.ok(Math.abs(firstDesk.minY - expectedDeskMinY) < 1e-9, 'desk collider Y must derive from rendered desk depth');
const firstChairParts = OFFICE_COLLISION_OBSTACLES.filter((item) => item.id === 'workstation-chair-1');
assert.equal(firstChairParts.length, 2, 'chair seat and backrest must both have collision volumes');
assert.equal(isOfficePointWalkable({ x: (deskCenterX - 20) / 1.04, y: (deskCenterY - 20) / 0.69 }), false,
  'the rendered desk footprint must be blocked for character navigation');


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
