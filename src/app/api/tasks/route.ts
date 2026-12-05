import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, or, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, tasksV2, runtimeEventsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requireFreshPermission, requirePermission, Permission, sessionHasFreshPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { isTaskPriority, normalizeTaskPriority, normalizeTaskStatus } from '@/lib/tasks/workflow';
import { hasSessionCapability } from '@/lib/governance/capabilities';

function nowIso(): string {
  return new Date().toISOString();
}

async function canManageAllTasks(session: NonNullable<ReturnType<typeof requirePermission>['session']>): Promise<boolean> {
  return session.userType === 'owner' ||
    session.userType === 'system' ||
    await sessionHasFreshPermission(session, Permission.CAN_MANAGE_AGENTS);
}

async function actorContext(session: NonNullable<ReturnType<typeof requirePermission>['session']>) {
  if (session.userType === 'agent') {
    const canonicalId = await requireCanonicalAgentId(session.userId);
    return { createdBy: canonicalId, actorAgentId: canonicalId };
  }
  return { createdBy: session.userId, actorAgentId: null as string | null };
}

function normalizeDueAt(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

async function gETHandler(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { searchParams } = new URL(req.url);
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'tasks.read', 'tasks/*'))) {
      return NextResponse.json({ ok: false, error: 'TASK_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const manager = await canManageAllTasks(session);
    const filters: SQL[] = [];

    if (!manager) {
      if (session.userType !== 'agent') {
        return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
      }
      const canonicalId = await requireCanonicalAgentId(session.userId);
      filters.push(or(eq(tasksV2.assigneeId, canonicalId), eq(tasksV2.createdBy, canonicalId))!);
    }

    const assigneeId = searchParams.get('assigneeId');
    const status = searchParams.get('status');
    const project = searchParams.get('project');
    const requested = Number(searchParams.get('limit') || 100);
    const limit = Number.isFinite(requested) ? Math.min(500, Math.max(1, Math.floor(requested))) : 100;

    if (assigneeId) filters.push(eq(tasksV2.assigneeId, assigneeId));
    if (status) {
      const normalized = normalizeTaskStatus(status);
      if (!normalized) return NextResponse.json({ ok: false, error: 'INVALID_TASK_STATUS' }, { status: 400 });
      filters.push(eq(tasksV2.status, normalized));
    }
    if (project) filters.push(eq(tasksV2.project, project));

    const tasks = await db
      .select()
      .from(tasksV2)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(tasksV2.createdAt))
      .limit(limit);

    const normalizedTasks = tasks.map((task) => ({
      ...task,
      status: normalizeTaskStatus(task.status) ?? 'INBOX',
      priority: normalizeTaskPriority(task.priority),
    }));
    return NextResponse.json({
      ok: true,
      tasks: normalizedTasks,
      canManageTasks: manager,
      canCreateTasks: sessionHasPermission(session, Permission.CAN_CREATE_TASKS),
    });
  } catch (error) {
    console.error('GET /api/tasks error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch tasks' }, { status: 500 });
  }
}

async function pOSTHandler(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_CREATE_TASKS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    if (typeof body.title !== 'string' || !body.title.trim()) {
      return NextResponse.json({ ok: false, error: 'TITLE_REQUIRED' }, { status: 400 });
    }
    if (body.title.trim().length > 180) {
      return NextResponse.json({ ok: false, error: 'TITLE_TOO_LONG', maxLength: 180 }, { status: 400 });
    }

    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'tasks.write', 'tasks/*'))) {
      return NextResponse.json({ ok: false, error: 'TASK_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const manager = await canManageAllTasks(session);
    let assigneeId: string | null = null;
    if (body.assigneeId !== undefined && body.assigneeId !== null && body.assigneeId !== '') {
      if (typeof body.assigneeId !== 'string' || !body.assigneeId.trim()) {
        return NextResponse.json({ ok: false, error: 'INVALID_ASSIGNEE_ID' }, { status: 400 });
      }
      assigneeId = body.assigneeId.trim();
      if (!manager) {
        if (session.userType !== 'agent') return NextResponse.json({ ok: false, error: 'TASK_ASSIGNMENT_REQUIRES_MANAGER' }, { status: 403 });
        const actorId = await requireCanonicalAgentId(session.userId);
        if (assigneeId !== actorId) return NextResponse.json({ ok: false, error: 'TASK_ASSIGNMENT_REQUIRES_MANAGER' }, { status: 403 });
      }
      const [assignee] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, assigneeId)).limit(1);
      if (!assignee) return NextResponse.json({ ok: false, error: 'ASSIGNEE_NOT_FOUND', assigneeId }, { status: 422 });
    }

    const status = body.status === undefined
      ? (assigneeId ? 'ASSIGNED' : 'INBOX')
      : normalizeTaskStatus(body.status);
    if (!status) return NextResponse.json({ ok: false, error: 'INVALID_TASK_STATUS' }, { status: 400 });
    if (status !== 'INBOX' && status !== 'ASSIGNED') {
      return NextResponse.json({ ok: false, error: 'TASK_MUST_START_IN_INBOX_OR_ASSIGNED' }, { status: 400 });
    }
    if ((status === 'ASSIGNED' && !assigneeId) || (status === 'INBOX' && assigneeId)) {
      return NextResponse.json({ ok: false, error: 'TASK_ASSIGNEE_STATUS_MISMATCH' }, { status: 400 });
    }
    const requestedPriority = body.priority === undefined ? 'medium' : body.priority;
    if (!isTaskPriority(requestedPriority)) return NextResponse.json({ ok: false, error: 'INVALID_TASK_PRIORITY' }, { status: 400 });
    const priority = normalizeTaskPriority(requestedPriority);

    const dueAt = body.dueAt === undefined ? null : normalizeDueAt(body.dueAt);
    if (body.dueAt !== undefined && dueAt === undefined) {
      return NextResponse.json({ ok: false, error: 'INVALID_DUE_DATE' }, { status: 400 });
    }
    for (const field of ['description', 'project', 'evidence', 'nextAction'] as const) {
      if (body[field] !== undefined && body[field] !== null && typeof body[field] !== 'string') {
        return NextResponse.json({ ok: false, error: `INVALID_${field.toUpperCase()}` }, { status: 400 });
      }
      const maxLength = field === 'description' ? 10000 : field === 'project' ? 160 : field === 'evidence' ? 5000 : 2000;
      if (typeof body[field] === 'string' && body[field].length > maxLength) {
        return NextResponse.json({ ok: false, error: `${field.toUpperCase()}_TOO_LONG`, maxLength }, { status: 400 });
      }
    }

    const actor = await actorContext(session);
    const now = nowIso();
    const task = {
      id: generateId('task'),
      title: body.title.trim(),
      description: typeof body.description === 'string' ? body.description.trim() || null : null,
      project: typeof body.project === 'string' ? body.project.trim() || null : null,
      assigneeId,
      status,
      priority,
      dueAt: dueAt ?? null,
      createdBy: actor.createdBy,
      evidence: typeof body.evidence === 'string' ? body.evidence : null,
      nextAction: typeof body.nextAction === 'string' ? body.nextAction : null,
      createdAt: now,
      updatedAt: now,
      completedAt: status === 'DONE' ? now : null,
    };

    await db.transaction(async (tx) => {
      await tx.insert(tasksV2).values(task);
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: actor.actorAgentId,
        eventType: 'task_created',
        zone: 'tasks',
        summary: `تم إنشاء المهمة: ${task.title}`,
        payloadJson: JSON.stringify({ taskId: task.id, assigneeId, status, priority }),
        createdAt: now,
      });
      await tx.insert(runtimeEventsV2).values({
        id: generateId('runtime-event'),
        eventType: 'task_created',
        payloadJson: JSON.stringify({ taskId: task.id, title: task.title, assigneeId, status, priority }),
        correlationId: task.id,
        dedupeKey: `task-created:${task.id}`,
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
    });

    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch (error) {
    console.error('POST /api/tasks error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to create task' }, { status: 500 });
  }
}


export const GET = withApiMetrics(gETHandler);
export const POST = withApiMetrics(pOSTHandler);
