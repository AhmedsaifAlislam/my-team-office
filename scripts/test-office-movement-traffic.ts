import assert from 'node:assert/strict';
import { OFFICE_ZONES, OfficeRouteUnavailableError, planOfficeMovement, planOfficeMovementWithTraffic } from '../src/lib/office/movement-planner';
import { isOfficePointWalkable } from '../src/lib/office/spatial-navigation';
import { parseReservedMovementRoutes } from '../src/lib/office/movement-traffic';

for (const source of OFFICE_ZONES) {
  for (const target of OFFICE_ZONES) {
    const route = planOfficeMovement(source, target);
    assert.ok(route.durationMs >= 2500 && route.durationMs <= 30000);
    assert.ok(route.waypoints.every((point) => isOfficePointWalkable(point)));
  }
}

const firstRoute = planOfficeMovement('desk', 'cafeteria');
const reservations = parseReservedMovementRoutes([{ waypointsJson: JSON.stringify(firstRoute.waypoints) }]);
assert.equal(reservations.length, 1);
try {
  const alternateRoute = planOfficeMovementWithTraffic('boardroom', 'lazy_room', undefined, reservations);
  assert.ok(alternateRoute.waypoints.length >= 2);
  assert.ok(alternateRoute.waypoints.every((point) => isOfficePointWalkable(point)));
  assert.notDeepEqual(alternateRoute.waypoints, planOfficeMovement('boardroom', 'lazy_room').waypoints,
    'a route must choose a separate corridor when an active movement reserves the default corridor');
  for (const point of alternateRoute.waypoints) {
    for (const reserved of reservations) {
      for (let index = 1; index < reserved.length; index += 1) {
        const a = reserved[index - 1], b = reserved[index];
        const dx = b.x - a.x, dy = b.y - a.y;
        const lengthSquared = dx * dx + dy * dy;
        const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
          ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
        assert.ok(Math.hypot(point.x - (a.x + projection * dx), point.y - (a.y + projection * dy)) >= 48,
          'separate routes must preserve full character clearance');
      }
    }
  }
} catch (error) {
  assert.ok(error instanceof OfficeRouteUnavailableError,
    'if the active route blocks the only available corridor, movement must fail closed');
}

const openRoute = planOfficeMovement('desk', 'boardroom');
const parked = { id: 'parked-agent', x: openRoute.destination.x, y: openRoute.destination.y, radius: 30 };
try {
  const avoidParked = planOfficeMovementWithTraffic('desk', 'boardroom', undefined, [], [parked], 'incoming-agent');
  assert.ok(avoidParked.waypoints.every((point) => Math.hypot(point.x - parked.x, point.y - parked.y) >= 48),
    'a route must keep a full character clearance from a stationary teammate');
} catch (error) {
  assert.ok(error instanceof OfficeRouteUnavailableError,
    'when a parked teammate blocks every safe approach, movement must fail closed');
}

const malformed = parseReservedMovementRoutes([
  { waypointsJson: '{bad' }, { waypointsJson: 'null' },
  { waypointsJson: '[{"x":-1,"y":2},{"x":4,"y":5}]' },
]);
assert.equal(malformed.length, 0, 'invalid persisted routes must be ignored');
assert.deepEqual(
  planOfficeMovementWithTraffic('desk', 'boardroom', undefined, []),
  planOfficeMovement('desk', 'boardroom'),
  'traffic-free routing must preserve the deterministic route',
);
console.log('Office movement hard traffic-reservation tests passed.');
