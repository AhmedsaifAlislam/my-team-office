export const TASK_STATUSES = [
  'INBOX',
  'ASSIGNED',
  'IN_PROGRESS',
  'BLOCKED',
  'REVIEW',
  'DONE',
  'ARCHIVED',
  'CANCELLED',
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  INBOX: ['ASSIGNED', 'IN_PROGRESS', 'CANCELLED', 'ARCHIVED'],
  ASSIGNED: ['IN_PROGRESS', 'BLOCKED', 'INBOX', 'CANCELLED', 'ARCHIVED'],
  IN_PROGRESS: ['BLOCKED', 'REVIEW', 'DONE', 'ASSIGNED', 'INBOX', 'CANCELLED', 'ARCHIVED'],
  BLOCKED: ['IN_PROGRESS', 'ASSIGNED', 'CANCELLED', 'ARCHIVED'],
  REVIEW: ['IN_PROGRESS', 'DONE', 'BLOCKED', 'ARCHIVED'],
  DONE: ['IN_PROGRESS', 'ARCHIVED'],
  ARCHIVED: ['INBOX'],
  CANCELLED: ['INBOX', 'ARCHIVED'],
};

export function normalizeTaskStatus(value: unknown): TaskStatus | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  const compatible = normalized === 'COMPLETED' ? 'DONE' : normalized;
  return TASK_STATUSES.includes(compatible as TaskStatus) ? compatible as TaskStatus : null;
}

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return from === to || TASK_TRANSITIONS[from].includes(to);
}

export function normalizeTaskPriority(value: unknown): TaskPriority {
  if (typeof value !== 'string') return 'medium';
  const normalized = value.trim().toLowerCase();
  if (normalized === 'normal') return 'medium';
  if (normalized === 'critical') return 'urgent';
  return TASK_PRIORITIES.includes(normalized as TaskPriority) ? normalized as TaskPriority : 'medium';
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return typeof value === 'string' && TASK_PRIORITIES.includes(value.trim().toLowerCase() as TaskPriority);
}

export function getAllowedTaskTransitions(status: unknown): TaskStatus[] {
  const normalized = normalizeTaskStatus(status);
  return normalized ? [...TASK_TRANSITIONS[normalized]] : [];
}

export function isInitialTaskStatus(status: TaskStatus, hasAssignee: boolean): boolean {
  return status === 'INBOX' || (status === 'ASSIGNED' && hasAssignee);
}
