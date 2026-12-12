import assert from 'node:assert/strict';
import { OFFICE_ZONE_BOUNDS, officePointToWorld, officeWorldPointToZone } from '../src/lib/office/scene-coordinates';

for (const zone of OFFICE_ZONE_BOUNDS) {
  const center = { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
  const world = officePointToWorld(center);
  assert.equal(officeWorldPointToZone(world.x, world.z), zone.id);
}
const center = officePointToWorld({ x: 500, y: 500 });
assert.ok(Math.abs(center.x) < 1);
assert.ok(Math.abs(center.z) < 1);
const offset = officePointToWorld({ x: 500, y: 500 }, 1);
assert.notEqual(offset.x, center.x);
assert.equal(officeWorldPointToZone(100, 100), null);
console.log('Office scene coordinate and zone hit-test tests passed.');
