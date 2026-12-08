import assert from 'node:assert/strict';
import {
  OFFICE_ZONES,
  canTransitionMovement,
  getZoneAnchor,
  isOfficeZone,
  planOfficeMovement,
} from '../src/lib/office/movement-planner';

assert.deepEqual(OFFICE_ZONES, ['desk', 'boardroom', 'cafeteria', 'lazy_room']);
assert.equal(isOfficeZone('desk'), true);
assert.equal(isOfficeZone('unknown'), false);

for (const source of OFFICE_ZONES) {
  for (const target of OFFICE_ZONES) {
    const route = planOfficeMovement(source, target);
    assert.deepEqual(route.origin, getZoneAnchor(source));
    assert.deepEqual(route.destination, getZoneAnchor(target));
    assert.ok(route.durationMs >= 2500 && route.durationMs <= 20000);
    assert.ok(route.waypoints.length >= 2);
    assert.ok(route.waypoints.every((point) =>
      Number.isInteger(point.x) && Number.isInteger(point.y) &&
      point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 1000
    ));
  }
}

assert.equal(canTransitionMovement('queued', 'moving'), true);
assert.equal(canTransitionMovement('moving', 'arrived'), true);
assert.equal(canTransitionMovement('moving', 'cancelled'), true);
assert.equal(canTransitionMovement('arrived', 'moving'), false);
assert.equal(canTransitionMovement('cancelled', 'arrived'), false);
assert.equal(canTransitionMovement('failed', 'queued'), false);

console.log('Office movement planner and lifecycle tests passed.');
