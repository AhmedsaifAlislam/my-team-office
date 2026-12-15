import assert from 'node:assert/strict';
import {
  getTaskMovementIntent,
  isManualMovementOverride,
  selectTaskMovementIntent,
  taskMovementIdempotencyKey,
} from '../src/lib/office/task-movement-policy';

const base = {
  id: 'task-1', title: 'Test task', assigneeId: 'agent-1',
  status: 'IN_PROGRESS', priority: 'medium', dueAt: null,
  updatedAt: '2026-12-08T10:00:00.000Z',
};
assert.equal(getTaskMovementIntent(base)?.targetZone, 'desk');
assert.equal(getTaskMovementIntent({ ...base, status: 'ASSIGNED' })?.targetZone, 'desk');
assert.equal(getTaskMovementIntent({ ...base, status: 'BLOCKED' })?.targetZone, 'boardroom');
assert.equal(getTaskMovementIntent({ ...base, status: 'REVIEW' })?.targetZone, 'boardroom');
for (const status of ['INBOX', 'DONE', 'ARCHIVED', 'CANCELLED']) {
  assert.equal(getTaskMovementIntent({ ...base, status }), null);
}
assert.equal(getTaskMovementIntent({ ...base, assigneeId: null }), null);

const selected = selectTaskMovementIntent([
  { ...base, id: 'low', priority: 'low', dueAt: '2026-12-08T08:00:00.000Z' },
  { ...base, id: 'urgent-late', priority: 'urgent', dueAt: '2026-12-08T12:00:00.000Z' },
  { ...base, id: 'urgent-soon', priority: 'urgent', dueAt: '2026-12-08T09:00:00.000Z' },
]);
assert.equal(selected?.task.id, 'urgent-soon');

const taskUpdatedAt = '2026-12-08T10:00:00.000Z';
assert.equal(isManualMovementOverride(taskUpdatedAt, '2026-12-08T10:00:01.000Z'), true);
assert.equal(isManualMovementOverride(taskUpdatedAt, '2026-12-08T09:59:59.000Z'), false);
assert.equal(isManualMovementOverride(taskUpdatedAt, null), false);
assert.equal(
  taskMovementIdempotencyKey(base),
  taskMovementIdempotencyKey({ ...base, title: 'Changed title' }),
);
assert.notEqual(
  taskMovementIdempotencyKey(base),
  taskMovementIdempotencyKey({ ...base, status: 'BLOCKED' }),
);
console.log('Task-driven movement policy tests passed.');
