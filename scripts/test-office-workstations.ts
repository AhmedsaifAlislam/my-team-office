import assert from 'node:assert/strict';
import { getWorkstationLayout, getWorkstationLayoutForDesk, getWorkstationSeat } from '../src/lib/office/workstations';
import { getAgentZoneAnchor, OFFICE_ZONES } from '../src/lib/office/movement-planner';
import { findOfficePath, isOfficePointWalkable } from '../src/lib/office/spatial-navigation';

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
  const routeToSeat = findOfficePath(layout.approachPoint, layout.seatPoint, { ignoreObstacleIds: [layout.collisionId] });
  assert.ok(routeToSeat, `workstation ${index} must have a collision-free approach into its own chair`);
}
// Persisted workstation slots must resolve identically regardless of API/query ordering.
const assignedDesks = [
  { id: 'desk-c', workstationSlot: 2 },
  { id: 'desk-a', workstationSlot: 0 },
  { id: 'desk-d', workstationSlot: 3 },
  { id: 'desk-b', workstationSlot: 1 },
];
const expectedByDesk = new Map(assignedDesks.map((desk) => [
  desk.id,
  getWorkstationLayout(desk.workstationSlot)?.seatPoint,
]));
for (const desk of [...assignedDesks].reverse()) {
  assert.deepEqual(getWorkstationLayoutForDesk(desk)?.seatPoint, expectedByDesk.get(desk.id),
    'desk identity must preserve its assigned seat when query order changes');
}
assert.equal(getWorkstationLayoutForDesk(null), null, 'missing desk assignment must not fall back to another seat');
assert.equal(getWorkstationLayoutForDesk({ workstationSlot: 8 }), null,
  'out-of-range persisted workstation slots must fail closed');

for (const zone of OFFICE_ZONES) {
  const parking = [];
  for (let index = 0; index < 9; index += 1) {
    const point = getAgentZoneAnchor(zone, index);
    if (!point) break;
    parking.push(point);
  }
  assert.ok(parking.length > 0, `${zone} must provide at least one safe parking slot`);
  const unique = new Set(parking.map((point) => `${point.x},${point.y}`));
  assert.equal(unique.size, parking.length, `${zone} must never allocate a duplicate parking position`);
  for (const point of parking) assert.equal(isOfficePointWalkable(point), true, `${zone} parking must avoid furniture and walls`);
  for (let left = 0; left < parking.length; left += 1) {
    for (let right = left + 1; right < parking.length; right += 1) {
      const separation = Math.hypot(parking[left].x - parking[right].x, parking[left].y - parking[right].y);
      assert.ok(separation >= 48, `${zone} parking slots must preserve collision clearance, got ${separation}`);
    }
  }
  assert.equal(getAgentZoneAnchor(zone, 9), null, `${zone} must report capacity exhaustion instead of reusing a point`);
}
assert.equal(getWorkstationLayout(-1), null);
assert.equal(getWorkstationLayout(8), null);
console.log('Office assigned workstation and approach-point tests passed.');
