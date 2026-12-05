import { and, asc, eq, gte, gt, inArray, isNull, lte, lt, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { agentJobsV2, runtimeLocksV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import type { AgentJobV2 } from '@/db/schema/runtime';

export type AgentJobKind = 'task_execution' | 'autonomous_tick' | 'event_handler';

export interface EnqueueAgentJobInput {
  kind: AgentJobKind;
  agentId?: string | null;
  taskId?: string | null;
  eventType?: string | null;
  payload?: Record<string, unknown>;
  idempotencyKey: string;
  priority?: number;
  maxAttempts?: number;
  availableAt?: string;
}

export async function enqueueAgentJob(input: EnqueueAgentJobInput): Promise<AgentJobV2> {
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey || idempotencyKey.length > 220) {
    throw new Error('INVALID_JOB_IDEMPOTENCY_KEY');
  }

  const now = new Date().toISOString();
  const [created] = await db.insert(agentJobsV2).values({
    id: generateId('job'),
    kind: input.kind,
    agentId: input.agentId ?? null,
    taskId: input.taskId ?? null,
    eventType: input.eventType ?? null,
    payloadJson: JSON.stringify(input.payload ?? {}),
    status: 'queued',
    priority: Number.isFinite(input.priority) ? Math.max(1, Math.min(10, Math.floor(input.priority!))) : 5,
    attempts: 0,
    maxAttempts: Number.isFinite(input.maxAttempts) ? Math.max(1, Math.min(10, Math.floor(input.maxAttempts!))) : 3,
    availableAt: input.availableAt ?? now,
    lockedBy: null,
    leaseExpiresAt: null,
    idempotencyKey,
    lastError: null,
    resultJson: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  }).onConflictDoNothing().returning();

  if (created) return created;

  const [existing] = await db.select().from(agentJobsV2)
    .where(eq(agentJobsV2.idempotencyKey, idempotencyKey)).limit(1);
  if (!existing) throw new Error('JOB_IDEMPOTENCY_LOOKUP_FAILED');
  if (existing.kind !== input.kind || existing.eventType !== (input.eventType ?? null) || existing.taskId !== (input.taskId ?? null) || existing.agentId !== (input.agentId ?? null)) {
    throw new Error('JOB_IDEMPOTENCY_KEY_CONFLICT');
  }
  return existing;
}

export async function enqueueTaskExecution(task: { id: string; assigneeId: string | null; assignmentVersion: number }) {
  if (!task.assigneeId) return null;
  return enqueueAgentJob({
    kind: 'task_execution',
    agentId: task.assigneeId,
    taskId: task.id,
    payload: { taskId: task.id, assigneeId: task.assigneeId, assignmentVersion: task.assignmentVersion },
    idempotencyKey: `task:${task.id}:assignment:${task.assignmentVersion}:${task.assigneeId}`,
    priority: 3,
    maxAttempts: 3,
  });
}

export async function claimNextAgentJob(workerId: string, leaseMs = 90_000): Promise<AgentJobV2 | null> {
  const nowDate = new Date();
  const now = nowDate.toISOString();

  await db.update(agentJobsV2).set({
    status: 'retry',
    availableAt: now,
    lockedBy: null,
    leaseExpiresAt: null,
    lastError: 'Worker lease expired; job returned to retry queue',
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.status, 'running'),
    or(isNull(agentJobsV2.leaseExpiresAt), lt(agentJobsV2.leaseExpiresAt, now)),
    lt(agentJobsV2.attempts, agentJobsV2.maxAttempts),
  ));

  await db.update(agentJobsV2).set({
    status: 'dead',
    lockedBy: null,
    leaseExpiresAt: null,
    lastError: 'Worker lease expired after maximum attempts',
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.status, 'running'),
    or(isNull(agentJobsV2.leaseExpiresAt), lt(agentJobsV2.leaseExpiresAt, now)),
    gte(agentJobsV2.attempts, agentJobsV2.maxAttempts),
  ));

  const [candidate] = await db.select().from(agentJobsV2)
    .where(and(
      inArray(agentJobsV2.status, ['queued', 'retry']),
      lte(agentJobsV2.availableAt, now),
    ))
    .orderBy(asc(agentJobsV2.priority), asc(agentJobsV2.createdAt))
    .limit(1);

  if (!candidate) return null;

  const leaseExpiresAt = new Date(nowDate.getTime() + leaseMs).toISOString();
  const [claimed] = await db.update(agentJobsV2).set({
    status: 'running',
    attempts: sql`${agentJobsV2.attempts} + 1`,
    lockedBy: workerId,
    leaseExpiresAt,
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, candidate.id),
    eq(agentJobsV2.status, candidate.status),
    lte(agentJobsV2.availableAt, now),
  )).returning();

  return claimed ?? null;
}

export async function persistAgentJobResult(
  jobId: string,
  workerId: string,
  result: Record<string, unknown>,
): Promise<boolean> {
  const now = new Date().toISOString();
  const updated = await db.update(agentJobsV2).set({
    resultJson: JSON.stringify(result),
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    eq(agentJobsV2.status, 'running'),
    eq(agentJobsV2.lockedBy, workerId),
    gt(agentJobsV2.leaseExpiresAt, now),
  )).returning({ id: agentJobsV2.id });
  return updated.length > 0;
}

export async function completeAgentJob(
  jobId: string,
  workerId: string,
  result?: Record<string, unknown>,
): Promise<boolean> {
  const now = new Date().toISOString();
  const updated = await db.update(agentJobsV2).set({
    status: 'completed',
    ...(result ? { resultJson: JSON.stringify(result) } : {}),
    lockedBy: null,
    leaseExpiresAt: null,
    lastError: null,
    completedAt: now,
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    eq(agentJobsV2.status, 'running'),
    eq(agentJobsV2.lockedBy, workerId),
    gt(agentJobsV2.leaseExpiresAt, now),
  )).returning({ id: agentJobsV2.id });
  return updated.length > 0;
}

export async function failAgentJob(jobId: string, workerId: string, error: unknown): Promise<'retry' | 'dead' | 'lost'> {
  const [job] = await db.select().from(agentJobsV2).where(eq(agentJobsV2.id, jobId)).limit(1);
  if (!job || job.status !== 'running' || job.lockedBy !== workerId) return 'lost';

  const now = new Date();
  const dead = job.attempts >= job.maxAttempts;
  const delayMs = Math.min(5 * 60_000, 10_000 * (2 ** Math.max(0, job.attempts - 1)));
  const updated = await db.update(agentJobsV2).set({
    status: dead ? 'dead' : 'retry',
    availableAt: dead ? now.toISOString() : new Date(now.getTime() + delayMs).toISOString(),
    lockedBy: null,
    leaseExpiresAt: null,
    lastError: String(error instanceof Error ? error.message : error).slice(0, 1800),
    updatedAt: now.toISOString(),
  }).where(and(
    eq(agentJobsV2.id, jobId),
    eq(agentJobsV2.status, 'running'),
    eq(agentJobsV2.lockedBy, workerId),
    gt(agentJobsV2.leaseExpiresAt, now.toISOString()),
  )).returning({ id: agentJobsV2.id });

  return updated.length ? (dead ? 'dead' : 'retry') : 'lost';
}

export async function cancelClaimedAgentJob(jobId: string, workerId: string, reason: string): Promise<boolean> {
  const now = new Date().toISOString();
  const updated = await db.update(agentJobsV2).set({
    status: 'cancelled',
    lastError: reason.slice(0, 1800),
    lockedBy: null,
    leaseExpiresAt: null,
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    eq(agentJobsV2.status, 'running'),
    eq(agentJobsV2.lockedBy, workerId),
    gt(agentJobsV2.leaseExpiresAt, now),
  )).returning({ id: agentJobsV2.id });
  return updated.length > 0;
}

export async function cancelAgentJob(jobId: string): Promise<boolean> {
  const now = new Date().toISOString();
  const updated = await db.update(agentJobsV2).set({
    status: 'cancelled',
    lockedBy: null,
    leaseExpiresAt: null,
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    inArray(agentJobsV2.status, ['queued', 'retry']),
  )).returning({ id: agentJobsV2.id });
  return updated.length > 0;
}

export async function retryDeadAgentJob(jobId: string): Promise<AgentJobV2 | null> {
  const now = new Date().toISOString();
  const [job] = await db.update(agentJobsV2).set({
    status: 'queued',
    attempts: 0,
    availableAt: now,
    lockedBy: null,
    leaseExpiresAt: null,
    lastError: null,
    resultJson: null,
    completedAt: null,
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    inArray(agentJobsV2.status, ['dead', 'cancelled']),
  )).returning();
  return job ?? null;
}

export async function getAgentJob(jobId: string): Promise<AgentJobV2 | null> {
  const [job] = await db.select().from(agentJobsV2).where(eq(agentJobsV2.id, jobId)).limit(1);
  return job ?? null;
}

export async function acquireRuntimeLease(workerId: string, leaseMs = 90_000): Promise<boolean> {
  const nowDate = new Date();
  const now = nowDate.toISOString();
  await db.insert(runtimeLocksV2).values({
    id: 'autonomous-worker',
    ownerId: null,
    leaseExpiresAt: null,
    updatedAt: now,
  }).onConflictDoNothing();

  const leaseExpiresAt = new Date(nowDate.getTime() + leaseMs).toISOString();
  const updated = await db.update(runtimeLocksV2).set({
    ownerId: workerId,
    leaseExpiresAt,
    updatedAt: now,
  }).where(and(
    eq(runtimeLocksV2.id, 'autonomous-worker'),
    or(
      isNull(runtimeLocksV2.ownerId),
      eq(runtimeLocksV2.ownerId, workerId),
      lte(runtimeLocksV2.leaseExpiresAt, now),
    ),
  )).returning({ id: runtimeLocksV2.id });
  return updated.length > 0;
}

export async function renewAgentJobLease(jobId: string, workerId: string, leaseMs = 90_000): Promise<boolean> {
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const updated = await db.update(agentJobsV2).set({
    leaseExpiresAt: new Date(nowDate.getTime() + leaseMs).toISOString(),
    updatedAt: now,
  }).where(and(
    eq(agentJobsV2.id, jobId),
    eq(agentJobsV2.status, 'running'),
    eq(agentJobsV2.lockedBy, workerId),
    gt(agentJobsV2.leaseExpiresAt, now),
  )).returning({ id: agentJobsV2.id });
  return updated.length > 0;
}

export async function renewRuntimeLease(workerId: string, leaseMs = 120_000): Promise<boolean> {
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const updated = await db.update(runtimeLocksV2).set({
    leaseExpiresAt: new Date(nowDate.getTime() + leaseMs).toISOString(),
    updatedAt: now,
  }).where(and(
    eq(runtimeLocksV2.id, 'autonomous-worker'),
    eq(runtimeLocksV2.ownerId, workerId),
    gt(runtimeLocksV2.leaseExpiresAt, now),
  )).returning({ id: runtimeLocksV2.id });
  return updated.length > 0;
}

export async function releaseRuntimeLease(workerId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.update(runtimeLocksV2).set({
    ownerId: null,
    leaseExpiresAt: null,
    updatedAt: now,
  }).where(and(
    eq(runtimeLocksV2.id, 'autonomous-worker'),
    eq(runtimeLocksV2.ownerId, workerId),
  ));
}

export async function getAgentJobQueueStats() {
  const rows = await db.select({
    status: agentJobsV2.status,
    count: sql<number>`COUNT(*)`,
  }).from(agentJobsV2).groupBy(agentJobsV2.status);
  return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
}
