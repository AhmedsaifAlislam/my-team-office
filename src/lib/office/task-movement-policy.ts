import { createHash } from 'node:crypto';
import { normalizeTaskPriority, normalizeTaskStatus, type TaskStatus, type TaskPriority } from '@/lib/tasks/workflow';

export type TaskMovementCandidate = {
  id: string;
  title?: string | null;
  assigneeId: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  updatedAt: string;
};

export type TaskMovementIntent = {
  task: TaskMovementCandidate;
  status: TaskStatus;
  priority: TaskPriority;
  targetZone: 'desk' | 'boardroom';
};

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function dueTime(value: string | null): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

export function getTaskMovementIntent(task: TaskMovementCandidate): TaskMovementIntent | null {
  if (!task.assigneeId) return null;
  const status = normalizeTaskStatus(task.status);
  if (status === 'ASSIGNED' || status === 'IN_PROGRESS') {
    return { task, status, priority: normalizeTaskPriority(task.priority), targetZone: 'desk' };
  }
  if (status === 'BLOCKED' || status === 'REVIEW') {
    return { task, status, priority: normalizeTaskPriority(task.priority), targetZone: 'boardroom' };
  }
  return null;
}

export function selectTaskMovementIntent(tasks: TaskMovementCandidate[]): TaskMovementIntent | null {
  const intents = tasks
    .map(getTaskMovementIntent)
    .filter((intent): intent is TaskMovementIntent => intent !== null);
  intents.sort((a, b) => {
    const priorityDelta = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (priorityDelta !== 0) return priorityDelta;
    const dueDelta = dueTime(a.task.dueAt) - dueTime(b.task.dueAt);
    if (dueDelta !== 0) return dueDelta;
    const updatedDelta = Date.parse(b.task.updatedAt) - Date.parse(a.task.updatedAt);
    if (Number.isFinite(updatedDelta) && updatedDelta !== 0) return updatedDelta;
    return a.task.id.localeCompare(b.task.id);
  });
  return intents[0] ?? null;
}

export function isManualMovementOverride(
  taskUpdatedAt: string,
  latestManualMovementCreatedAt: string | null | undefined,
): boolean {
  if (!latestManualMovementCreatedAt) return false;
  const taskUpdated = Date.parse(taskUpdatedAt);
  const manualCreated = Date.parse(latestManualMovementCreatedAt);
  return Number.isFinite(taskUpdated) && Number.isFinite(manualCreated) && manualCreated >= taskUpdated;
}

export function taskMovementIdempotencyKey(task: Pick<TaskMovementCandidate, 'id' | 'status' | 'updatedAt'>): string {
  const fingerprint = `${task.id}|${normalizeTaskStatus(task.status) ?? task.status}|${task.updatedAt}`;
  return `task-office:${createHash('sha256').update(fingerprint).digest('hex').slice(0, 48)}`;
}
