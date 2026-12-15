import assert from 'node:assert/strict';
import { OFFICE_ZONES, OfficeRouteUnavailableError, planOfficeMovement, planOfficeMovementWithTraffic } from '../src/lib/office/movement-planner';
import { isOfficePointWalkable } from '../src/lib/office/spatial-navigation';
import { getMovementReservationKeys, parseReservedMovementRoutes } from '../src/lib/office/movement-traffic';

for (const source of OFFICE_ZONES) {
  for (const target of OFFICE_ZONES) {
    const route = planOfficeMovement(source, target);
    assert.ok(route.durationMs >= 2500 && route.durationMs <= 30000);
    assert.ok(route.waypoints.every((point) => isOfficePointWalkable(point)));
  }
}

const horizontalCells = getMovementReservationKeys([{ x: 24, y: 120 }, { x: 240, y: 120 }]);
const verticalCells = getMovementReservationKeys([{ x: 120, y: 24 }, { x: 120, y: 240 }]);
assert.ok(horizontalCells.length > 0 && verticalCells.length > 0);
assert.ok(horizontalCells.some((key) => verticalCells.includes(key)),
  'crossing paths must contend for at least one durable corridor cell');
assert.deepEqual(horizontalCells, [...horizontalCells].sort(), 'reservation keys must be deterministic');
assert.equal(new Set(horizontalCells).size, horizontalCells.length, 'reservation keys must be unique per route');

const closeParallelCells = getMovementReservationKeys([{ x: 24, y: 120 }, { x: 240, y: 120 }]);
const closeParallelNeighborCells = getMovementReservationKeys([{ x: 24, y: 160 }, { x: 240, y: 160 }]);
assert.ok(closeParallelCells.some((key) => closeParallelNeighborCells.includes(key)),
  'parallel routes with less than the 48px character clearance must contend even when centerlines occupy neighboring grid rows');
const distantParallelCells = getMovementReservationKeys([{ x: 24, y: 260 }, { x: 240, y: 260 }]);
assert.equal(closeParallelCells.some((key) => distantParallelCells.includes(key)), false,
  'well-separated parallel routes must not reserve the same clearance cells');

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
const brokenMiddleWaypoint = parseReservedMovementRoutes([{
  waypointsJson: JSON.stringify([{ x: 10, y: 10 }, { x: 'broken', y: 50 }, { x: 90, y: 90 }]),
}]);
assert.equal(brokenMiddleWaypoint.length, 0,
  'a malformed middle waypoint must invalidate the entire route instead of connecting the surrounding points');
assert.deepEqual(
  planOfficeMovementWithTraffic('desk', 'boardroom', undefined, []),
  planOfficeMovement('desk', 'boardroom'),
  'traffic-free routing must preserve the deterministic route',
);
console.log('Office movement hard traffic-reservation tests passed.');
