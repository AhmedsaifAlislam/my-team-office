import assert from 'node:assert/strict';
import { getWorkstationLayout, getWorkstationSeat } from '../src/lib/office/workstations';
import { isOfficePointWalkable } from '../src/lib/office/spatial-navigation';

const seats = new Set<string>();
for (let index = 0; index < 8; index += 1) {
  const layout = getWorkstationLayout(index);
  const seat = getWorkstationSeat(index);
  assert.ok(layout && seat, `workstation ${index} should exist`);
  const seatKey = `${seat.x.toFixed(3)},${seat.z.toFixed(3)}`;
  assert.equal(seats.has(seatKey), false, 'each employee must have a unique seat');
  seats.add(seatKey);
  assert.equal(isOfficePointWalkable(layout.approachPoint), true,
    'the side approach point must remain outside desk and chair collision volumes');
  assert.equal(isOfficePointWalkable(layout.seatPoint, { ignoreObstacleIds: [layout.collisionId] }), true,
    'an agent may enter only its own assigned chair volume');
  assert.equal(isOfficePointWalkable(layout.seatPoint), false,
    'another agent must not enter this employee chair volume');
}
assert.equal(getWorkstationLayout(-1), null);
assert.equal(getWorkstationLayout(8), null);
console.log('Office assigned workstation and approach-point tests passed.');
