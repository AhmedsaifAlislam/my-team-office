import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { agents, tasksV2 } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';

function nowIso(): string {
  return new Date().toISOString();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const task = await db.select().from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
    if (!task[0]) {
      return NextResponse.json({ ok: false, error: 'Task not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, task: task[0] });
  } catch (error) {
    console.error('GET /api/tasks/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to fetch task', details: String(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_CREATE_TASKS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({})) as any;

    if (body.assigneeId !== undefined) {
      const assigneeId = typeof body.assigneeId === 'string' ? body.assigneeId.trim() : body.assigneeId;
      if (assigneeId !== null && assigneeId !== '') {
        if (typeof assigneeId !== 'string') {
          return NextResponse.json({ ok: false, error: 'Invalid assigneeId' }, { status: 400 });
        }
        const assignee = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, assigneeId)).limit(1);
        if (!assignee[0]) {
          return NextResponse.json({ ok: false, error: 'Assignee not found', assigneeId }, { status: 422 });
        }
        body.assigneeId = assigneeId;
      } else {
        body.assigneeId = null;
      }
    }

    const patch: Record<string, unknown> = { updatedAt: nowIso() };
    const allowedFields = [
      'title', 'description', 'project', 'assigneeId', 'status', 'priority',
      'dueAt', 'evidence', 'nextAction'
    ];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        patch[field] = body[field];
      }
    }

    if (body.status === 'DONE' || body.status === 'COMPLETED') {
      patch.completedAt = nowIso();
    }

    await db.update(tasksV2).set(patch).where(eq(tasksV2.id, id));

    const updated = await db.select().from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
    if (!updated[0]) {
      return NextResponse.json({ ok: false, error: 'Task not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, task: updated[0] });
  } catch (error) {
    console.error('PATCH /api/tasks/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to update task', details: String(error) },
      { status: 500 }
    );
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
    const result = await db.delete(tasksV2).where(eq(tasksV2.id, id));
    if ((result as any).changes === 0) {
      return NextResponse.json({ ok: false, error: 'Task not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deleted: true });
  } catch (error) {
    console.error('DELETE /api/tasks/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to delete task', details: String(error) },
      { status: 500 }
    );
  }
}