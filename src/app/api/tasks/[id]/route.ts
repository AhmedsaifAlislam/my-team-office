import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, tasksV2, runtimeEventsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { canTransitionTask, isTaskPriority, normalizeTaskPriority, normalizeTaskStatus } from '@/lib/tasks/workflow';
import { sql, desc } from 'drizzle-orm';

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
    const historyRows = await db.select().from(activityEvents)
      .where(sql`CASE WHEN json_valid(${activityEvents.payloadJson}) THEN json_extract(${activityEvents.payloadJson}, '$.taskId') ELSE NULL END = ${id}`)
      .orderBy(desc(activityEvents.createdAt)).limit(100);
    return NextResponse.json({ ok: true, task: {
      ...result.task,
      status: normalizeTaskStatus(result.task.status) ?? 'INBOX',
      priority: normalizeTaskPriority(result.task.priority),
    }, history: historyRows });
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

    if (!manager) {
      const allowedFields = new Set(['status', 'evidence', 'nextAction', 'reason']);
      if (Object.keys(body).some((field) => !allowedFields.has(field))) {
        return NextResponse.json({ ok: false, error: 'TASK_UPDATE_REQUIRES_MANAGER' }, { status: 403 });
      }
    }

    const reason = body.reason === undefined || body.reason === null ? null : typeof body.reason === 'string' ? body.reason.trim() : undefined;
    if (reason === undefined || (reason && reason.length > 1000)) {
      return NextResponse.json({ ok: false, error: 'INVALID_TASK_REASON' }, { status: 400 });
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

    const currentStatus = normalizeTaskStatus(current.status) ?? 'INBOX';
    let nextStatus = currentStatus;
    if (body.status !== undefined) {
      const requestedStatus = normalizeTaskStatus(body.status);
      if (!requestedStatus) return NextResponse.json({ ok: false, error: 'INVALID_TASK_STATUS' }, { status: 400 });
      nextStatus = requestedStatus;
    } else if (body.assigneeId !== undefined && currentStatus === 'INBOX' && nextAssignee) {
      nextStatus = 'ASSIGNED';
    } else if (body.assigneeId !== undefined && !nextAssignee && ['ASSIGNED', 'IN_PROGRESS'].includes(currentStatus)) {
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
    else if (currentStatus === 'DONE') patch.completedAt = null;

    const isExecutableStatus = (value: string) => value === 'ASSIGNED' || value === 'IN_PROGRESS';
    const assignmentChanged = nextAssignee !== current.assigneeId;
    const newlyExecutable = (isExecutableStatus(nextStatus) && !isExecutableStatus(currentStatus)) || (currentStatus === 'ASSIGNED' && nextStatus === 'IN_PROGRESS');
    const assignmentVersion = (current.assignmentVersion ?? 0) + (assignmentChanged || newlyExecutable ? 1 : 0);
    if (assignmentChanged || newlyExecutable) patch.assignmentVersion = assignmentVersion;
    const shouldEnqueueExecution = Boolean(nextAssignee && isExecutableStatus(nextStatus) && (assignmentChanged || newlyExecutable));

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
          actorId: session.userId,
          actorType: session.userType,
          reason,
        }),
        createdAt: now,
      });
      const runtimeEventType = rows[0].status === 'DONE' && current.status !== 'DONE' ? 'task_completed' : 'task_updated';
      await tx.insert(runtimeEventsV2).values({
        id: generateId('runtime-event'),
        eventType: runtimeEventType,
        payloadJson: JSON.stringify({
          taskId: rows[0].id,
          title: rows[0].title,
          assigneeId: rows[0].assigneeId,
          previousStatus: current.status,
          status: rows[0].status,
          priority: rows[0].priority,
          assignmentVersion: rows[0].assignmentVersion,
        }),
        correlationId: rows[0].id,
        dedupeKey: `task-change:${rows[0].id}:${rows[0].updatedAt}`,
        status: 'pending',
        attempts: 0,
        availableAt: now,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        createdAt: now,
        updatedAt: now,
        processedAt: null,
      }).onConflictDoNothing();
      if (shouldEnqueueExecution && rows[0].assigneeId) {
        await tx.insert(runtimeEventsV2).values({
          id: generateId('runtime-event'),
          eventType: 'task_assigned',
          payloadJson: JSON.stringify({
            taskId: rows[0].id,
            title: rows[0].title,
            assigneeId: rows[0].assigneeId,
            assignmentVersion: rows[0].assignmentVersion,
            priority: rows[0].priority,
            description: rows[0].description,
            project: rows[0].project,
            dueAt: rows[0].dueAt,
          }),
          correlationId: rows[0].id,
          dedupeKey: `task:${rows[0].id}:assignment:${rows[0].assignmentVersion}:${rows[0].assigneeId}`,
          status: 'pending',
          attempts: 0,
          availableAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
          createdAt: now,
          updatedAt: now,
          processedAt: null,
        }).onConflictDoNothing();
      }
      return rows[0];
    });

    if (!updated) {
      const [latest] = await db.select({ id: tasksV2.id }).from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
      return NextResponse.json({ ok: false, error: latest ? 'TASK_CONFLICT_RELOAD_AND_RETRY' : 'TASK_NOT_FOUND' }, { status: latest ? 409 : 404 });
    }
    return NextResponse.json({ ok: true, executionQueued: shouldEnqueueExecution, task: {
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
        .set({ status: 'ARCHIVED', assignmentVersion: (current.assignmentVersion ?? 0) + 1, updatedAt: now })
        .where(and(eq(tasksV2.id, id), eq(tasksV2.status, current.status), eq(tasksV2.updatedAt, current.updatedAt)))
        .returning();
      if (!task) return null;
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: actorAgentId,
        eventType: 'task_archived',
        zone: 'tasks',
        summary: `تمت أرشفة المهمة: ${task.title}`,
        payloadJson: JSON.stringify({ taskId: id, previousStatus: current.status, actorId: session.userId, actorType: session.userType }),
        createdAt: now,
      });
      await tx.insert(runtimeEventsV2).values({
        id: generateId('runtime-event'),
        eventType: 'task_updated',
        payloadJson: JSON.stringify({ taskId: task.id, title: task.title, fromStatus: current.status, toStatus: 'ARCHIVED', actorId: session.userId, actorType: session.userType }),
        correlationId: task.id,
        dedupeKey: `task-archive:${task.id}:${task.updatedAt}`,
        status: 'pending',
        attempts: 0,
        availableAt: now,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        createdAt: now,
        updatedAt: now,
        processedAt: null,
      }).onConflictDoNothing();
      return task;
    });

    if (!archived) return NextResponse.json({ ok: false, error: 'TASK_MODIFIED_CONCURRENTLY', message: 'تم تعديل المهمة من جلسة أخرى؛ أعد تحميلها قبل الأرشفة' }, { status: 409 });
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
