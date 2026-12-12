import assert from 'node:assert/strict';
import { OFFICE_ZONES, getZoneAnchor, planOfficeMovement, planOfficeMovementWithTraffic } from '../src/lib/office/movement-planner';
import { parseReservedMovementRoutes } from '../src/lib/office/movement-traffic';

for (const source of OFFICE_ZONES) {
  for (const target of OFFICE_ZONES) {
    const route = planOfficeMovement(source, target);
    assert.deepEqual(route.origin, getZoneAnchor(source));
    assert.deepEqual(route.destination, getZoneAnchor(target));
    assert.ok(route.durationMs >= 2500 && route.durationMs <= 20000);
    assert.ok(route.waypoints.every((point) => point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 1000));
  }
}

const reserved = [{ waypointsJson: JSON.stringify([
  { x: 300, y: 330 }, { x: 540, y: 510 }, { x: 790, y: 720 },
]) }];
const reservations = parseReservedMovementRoutes(reserved);
assert.equal(reservations.length, 1);
const clearRoute = planOfficeMovementWithTraffic('boardroom', 'lazy_room', undefined, reservations);
const defaultRoute = planOfficeMovement('boardroom', 'lazy_room');
assert.deepEqual(clearRoute.origin, defaultRoute.origin);
assert.deepEqual(clearRoute.destination, defaultRoute.destination);
assert.ok(clearRoute.waypoints.every((point) => Number.isInteger(point.x) && Number.isInteger(point.y)));
assert.ok(clearRoute.waypoints.every((point) => point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 1000));
assert.notDeepEqual(clearRoute.waypoints, defaultRoute.waypoints,
  'a competing crossing route should select a different corridor');

const malformed = parseReservedMovementRoutes([
  { waypointsJson: '{bad' }, { waypointsJson: 'null' },
  { waypointsJson: '[{"x":-1,"y":2},{"x":4,"y":5}]' },
]);
assert.equal(malformed.length, 0, 'invalid persisted routes must be ignored');
assert.deepEqual(
  planOfficeMovementWithTraffic('desk', 'boardroom', undefined, []),
  planOfficeMovement('desk', 'boardroom'),
  'traffic-free routing must preserve the established default route',
);
console.log('Office movement traffic coordination tests passed.');
