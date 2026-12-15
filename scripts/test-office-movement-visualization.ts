import assert from 'node:assert/strict';
import {
  interpolateOfficeMovement,
  officeMovementPosition,
  officeMovementDirection,
  parseOfficeWaypoints,
} from '../src/lib/office/movement-visualization';

const route = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }];
const start = '2026-12-08T12:00:00.000Z';
assert.deepEqual(
  interpolateOfficeMovement(route, start, 4000, Date.parse(start)),
  { x: 0, y: 0, progress: 0, complete: false },
);
assert.deepEqual(
  interpolateOfficeMovement(route, null, 4000, Date.parse(start) + 2000),
  { x: 0, y: 0, progress: 0, complete: false },
);
assert.deepEqual(
  interpolateOfficeMovement([{ x: 10, y: 10 }, { x: 10, y: 10 }], start, 2500, Date.parse(start) + 2500),
  { x: 10, y: 10, progress: 1, complete: true },
);
const midpoint = interpolateOfficeMovement(route, start, 4000, Date.parse(start) + 2000);
assert.equal(midpoint.x, 100);
assert.equal(midpoint.y, 100);
assert.equal(midpoint.progress, 0.5);
assert.equal(midpoint.complete, false);
assert.deepEqual(
  interpolateOfficeMovement(route, start, 4000, Date.parse(start) + 4000),
  { x: 100, y: 300, progress: 1, complete: true },
);
assert.deepEqual(parseOfficeWaypoints('{bad json', route[0], route[2]), [route[0], route[0]]);
assert.deepEqual(parseOfficeWaypoints('null', route[0], route[2]), [route[0], route[0]]);
assert.deepEqual(parseOfficeWaypoints('[]', route[0], route[2]), [route[0], route[0]]);
assert.deepEqual(parseOfficeWaypoints('[{"x":50,"y":50}]', route[0], route[2]), [route[0], route[0]]);
assert.deepEqual(parseOfficeWaypoints('[{"x":-1,"y":5},{"x":100,"y":100}]', route[0], route[2]), [route[0], route[0]]);
assert.deepEqual(parseOfficeWaypoints('[{"x":1,"y":0},{"x":100,"y":300}]', route[0], route[2]), [route[0], route[0]],
  'a route with a mismatched origin must fail closed rather than inventing a connector segment');
assert.deepEqual(parseOfficeWaypoints(JSON.stringify(route), route[0], route[2]), route,
  'a complete server-authored route must be preserved without modification');
const movingVisual = {
  id: 'm2', agentId: 'a2', status: 'moving', sourceZone: 'desk', targetZone: 'boardroom',
  originX: 0, originY: 0, destinationX: 100, destinationY: 300,
  waypointsJson: JSON.stringify(route), durationMs: 4000, startedAt: start, estimatedArrivalAt: null, arrivedAt: null,
};
assert.deepEqual(officeMovementDirection(movingVisual, Date.parse(start)), { x: 1, y: 0 });
assert.deepEqual(officeMovementDirection(movingVisual, Date.parse(start) + 2000), { x: 0, y: 1 });
assert.deepEqual(officeMovementDirection({ ...movingVisual, startedAt: null }, Date.parse(start)), { x: 1, y: 0 });

const visual = officeMovementPosition({
  id: 'm1', agentId: 'a1', status: 'arrived', sourceZone: 'desk', targetZone: 'boardroom',
  originX: 0, originY: 0, destinationX: 100, destinationY: 200,
  waypointsJson: '[]', durationMs: 1000, startedAt: start, estimatedArrivalAt: start, arrivedAt: start,
}, Date.parse(start));
assert.deepEqual(visual, { x: 100, y: 200, progress: 1, complete: true });
console.log('Office movement visualization interpolation tests passed.');
