import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, tasksV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { canTransitionTask, isTaskPriority, normalizeTaskPriority, normalizeTaskStatus } from '@/lib/tasks/workflow';
import { enqueueTaskExecution } from '@/lib/runtime/queue';
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

function nowIso(): string {
  return new Date().toISOString();
}

function canManageAllTasks(session: NonNullable<ReturnType<typeof requirePermission>['session']>): boolean {
  return session.userType === 'owner' ||
    session.userType === 'system' ||
    sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
}

async function getTaskForActor(id: string, session: NonNullable<ReturnType<typeof requirePermission>['session']>) {
  const [task] = await db.select().from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
  if (!task) return { task: null, forbidden: false };

  if (canManageAllTasks(session)) return { task, forbidden: false };
  if (session.userType !== 'agent') return { task: null, forbidden: true };

  const canonicalId = await requireCanonicalAgentId(session.userId);
  const allowed = task.assigneeId === canonicalId || task.createdBy === canonicalId;
  return { task: allowed ? task : null, forbidden: !allowed };
}

function normalizeDueAt(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const result = await getTaskForActor(id, auth.session!);
    if (result.forbidden) return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
    if (!result.task) return NextResponse.json({ ok: false, error: 'TASK_NOT_FOUND' }, { status: 404 });
    return NextResponse.json({ ok: true, task: {
      ...result.task,
      status: normalizeTaskStatus(result.task.status) ?? 'INBOX',
      priority: normalizeTaskPriority(result.task.priority),
    } });
  } catch (error) {
    console.error('GET /api/tasks/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch task' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const session = auth.session!;
    const manager = canManageAllTasks(session);
    const access = await getTaskForActor(id, session);
    if (access.forbidden) return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
    if (!access.task) return NextResponse.json({ ok: false, error: 'TASK_NOT_FOUND' }, { status: 404 });
    const current = access.task;
    const currentStatus = normalizeTaskStatus(current.status) ?? 'INBOX';

    if (!manager) {
      const allowedFields = new Set(['status', 'evidence', 'nextAction']);
      if (Object.keys(body).some((field) => !allowedFields.has(field))) {
        return NextResponse.json({ ok: false, error: 'TASK_UPDATE_REQUIRES_MANAGER' }, { status: 403 });
      }
    }

    const patch: Partial<typeof tasksV2.$inferInsert> = { updatedAt: nowIso() };
    let nextAssignee = current.assigneeId;
    if (body.assigneeId !== undefined) {
      if (!manager) return NextResponse.json({ ok: false, error: 'TASK_ASSIGNMENT_REQUIRES_MANAGER' }, { status: 403 });
      if (body.assigneeId === null || body.assigneeId === '') {
        nextAssignee = null;
      } else if (typeof body.assigneeId === 'string' && body.assigneeId.trim()) {
        nextAssignee = body.assigneeId.trim();
        const [assignee] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, nextAssignee)).limit(1);
        if (!assignee) return NextResponse.json({ ok: false, error: 'ASSIGNEE_NOT_FOUND', assigneeId: nextAssignee }, { status: 422 });
      } else {
        return NextResponse.json({ ok: false, error: 'INVALID_ASSIGNEE_ID' }, { status: 400 });
      }
      patch.assigneeId = nextAssignee;
    }

    if (body.title !== undefined) {
      if (!manager || typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 180) {
        return NextResponse.json({ ok: false, error: 'INVALID_TITLE' }, { status: 400 });
      }
      patch.title = body.title.trim();
    }
    for (const field of ['description', 'project', 'evidence', 'nextAction'] as const) {
      if (body[field] === undefined) continue;
      if (body[field] !== null && typeof body[field] !== 'string') {
        return NextResponse.json({ ok: false, error: `INVALID_${field.toUpperCase()}` }, { status: 400 });
      }
      const maxLength = field === 'description' ? 10000 : field === 'project' ? 160 : field === 'evidence' ? 5000 : 2000;
      if (typeof body[field] === 'string' && body[field].length > maxLength) {
        return NextResponse.json({ ok: false, error: `${field.toUpperCase()}_TOO_LONG`, maxLength }, { status: 400 });
      }
      patch[field] = typeof body[field] === 'string' ? body[field] : null;
    }

    if (body.priority !== undefined) {
      if (!manager || !isTaskPriority(body.priority)) {
        return NextResponse.json({ ok: false, error: 'INVALID_TASK_PRIORITY' }, { status: 400 });
      }
      patch.priority = normalizeTaskPriority(body.priority);
    }

    if (body.dueAt !== undefined) {
      if (!manager) return NextResponse.json({ ok: false, error: 'TASK_DUE_DATE_REQUIRES_MANAGER' }, { status: 403 });
      const dueAt = normalizeDueAt(body.dueAt);
      if (dueAt === undefined) return NextResponse.json({ ok: false, error: 'INVALID_DUE_DATE' }, { status: 400 });
      patch.dueAt = dueAt;
    }

    let nextStatus = normalizeTaskStatus(current.status) ?? 'INBOX';
    if (body.status !== undefined) {
      const requestedStatus = normalizeTaskStatus(body.status);
      if (!requestedStatus) return NextResponse.json({ ok: false, error: 'INVALID_TASK_STATUS' }, { status: 400 });
      nextStatus = requestedStatus;
    } else if (body.assigneeId !== undefined && currentStatus === 'INBOX' && nextAssignee) {
      nextStatus = 'ASSIGNED';
    } else if (body.assigneeId !== undefined && currentStatus === 'ASSIGNED' && !nextAssignee) {
      nextStatus = 'INBOX';
    }

    if ((['ASSIGNED', 'IN_PROGRESS'].includes(nextStatus) && !nextAssignee) || (nextStatus === 'INBOX' && nextAssignee)) {
      return NextResponse.json({ ok: false, error: 'TASK_ASSIGNEE_STATUS_MISMATCH' }, { status: 409 });
    }

    if (!canTransitionTask(normalizeTaskStatus(current.status) ?? 'INBOX', nextStatus)) {
      return NextResponse.json({
        ok: false,
        error: 'INVALID_TASK_TRANSITION',
        from: current.status,
        to: nextStatus,
      }, { status: 409 });
    }

    if (body.status !== undefined || nextStatus !== current.status) patch.status = nextStatus;
    if (nextStatus === 'DONE') patch.completedAt = current.completedAt ?? nowIso();
    else if (current.status === 'DONE') patch.completedAt = null;

    const isExecutableStatus = (value: string) => value === 'ASSIGNED' || value === 'IN_PROGRESS';
    const assignmentChanged = nextAssignee !== current.assigneeId;
    const newlyExecutable = isExecutableStatus(nextStatus) && !isExecutableStatus(currentStatus);
    const shouldEnqueueExecution = Boolean(
      nextAssignee && isExecutableStatus(nextStatus) && (assignmentChanged || newlyExecutable),
    );
    if (shouldEnqueueExecution) {
      patch.assignmentVersion = (current.assignmentVersion ?? 0) + 1;
    }

    const sessionAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const now = String(patch.updatedAt);
    const eventType = body.status !== undefined && nextStatus !== current.status
      ? 'task_status_changed'
      : body.assigneeId !== undefined
        ? 'task_assigned'
        : 'task_updated';

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.update(tasksV2).set(patch).where(and(
        eq(tasksV2.id, id),
        eq(tasksV2.status, current.status),
        eq(tasksV2.updatedAt, current.updatedAt),
      )).returning();
      if (!rows[0]) return null;
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: sessionAgentId,
        eventType,
        zone: 'tasks',
        summary: `تم تحديث المهمة: ${rows[0].title}`,
        payloadJson: JSON.stringify({
          taskId: id,
          fromStatus: current.status,
          toStatus: rows[0].status,
          previousAssigneeId: current.assigneeId,
          assigneeId: rows[0].assigneeId,
        }),
        createdAt: now,
      });
      return rows[0];
    });

    if (!updated) {
      const [latest] = await db.select({ id: tasksV2.id }).from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
      return NextResponse.json({ ok: false, error: latest ? 'TASK_CONFLICT_RELOAD_AND_RETRY' : 'TASK_NOT_FOUND' }, { status: latest ? 409 : 404 });
    }
    let executionQueued = false;
    if (updated.assigneeId && ['ASSIGNED', 'IN_PROGRESS'].includes(updated.status) && shouldEnqueueExecution) {
      try {
        await enqueueTaskExecution(updated);
        executionQueued = true;
      } catch (queueError) {
        console.error('[tasks] execution enqueue deferred to worker reconciliation', queueError);
      }
    }
    const emittedType = updated.status === 'DONE' ? 'task_completed' : 'task_updated';
    await emitAutonomousEvent(emittedType, { taskId: id, assigneeId: updated.assigneeId, status: updated.status }, `task:${id}:${updated.updatedAt}`).catch((eventError) => console.error('[tasks] event enqueue failed', eventError));
    return NextResponse.json({ ok: true, executionQueued, task: {
      ...updated,
      status: normalizeTaskStatus(updated.status) ?? 'INBOX',
      priority: normalizeTaskPriority(updated.priority),
    } });
  } catch (error) {
    console.error('PATCH /api/tasks/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update task' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_CREATE_TASKS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const session = auth.session!;
    const access = await getTaskForActor(id, session);
    if (access.forbidden) return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
    if (!access.task) return NextResponse.json({ ok: false, error: 'TASK_NOT_FOUND' }, { status: 404 });
    const current = access.task;
    if (current.status === 'ARCHIVED') return NextResponse.json({ ok: true, task: current, archived: true });
    const actorAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const now = nowIso();

    const archived = await db.transaction(async (tx) => {
      const [task] = await tx.update(tasksV2)
        .set({ status: 'ARCHIVED', updatedAt: now })
        .where(and(eq(tasksV2.id, id), eq(tasksV2.status, current.status), eq(tasksV2.updatedAt, current.updatedAt)))
        .returning();
      if (!task) return null;
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: actorAgentId,
        eventType: 'task_archived',
        zone: 'tasks',
        summary: `تمت أرشفة المهمة: ${task.title}`,
        payloadJson: JSON.stringify({ taskId: id, previousStatus: current.status }),
        createdAt: now,
      });
      return task;
    });

    if (!archived) return NextResponse.json({ ok: false, error: 'TASK_MODIFIED_CONCURRENTLY', message: 'تم تعديل المهمة من جلسة أخرى؛ أعد تحميلها قبل الأرشفة' }, { status: 409 });
    await emitAutonomousEvent('task_updated', { taskId: id, status: 'ARCHIVED' }, `task:${id}:${archived.updatedAt}`).catch((eventError) => console.error('[tasks] archive event enqueue failed', eventError));
    return NextResponse.json({ ok: true, task: {
      ...archived,
      status: normalizeTaskStatus(archived.status) ?? 'ARCHIVED',
      priority: normalizeTaskPriority(archived.priority),
    }, archived: true });
  } catch (error) {
    console.error('DELETE /api/tasks/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to archive task' }, { status: 500 });
  }
}
