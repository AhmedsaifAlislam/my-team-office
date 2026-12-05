import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { agents, tasksV2 } from '@/db/schema';
import { eq, desc, and, type SQL } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import crypto from 'node:crypto';

function newId(prefix = ''): string {
  return `${prefix}${crypto.randomUUID()}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { searchParams } = new URL(req.url);
    const assigneeId = searchParams.get('assigneeId');
    const status = searchParams.get('status');
    const project = searchParams.get('project');
    const requested = parseInt(searchParams.get('limit') || '100', 10);
    const limit = Number.isFinite(requested) ? Math.min(500, Math.max(1, requested)) : 100;

    const filters: SQL[] = [];
    if (assigneeId) filters.push(eq(tasksV2.assigneeId, assigneeId));
    if (status) filters.push(eq(tasksV2.status, status));
    if (project) filters.push(eq(tasksV2.project, project));

    const tasks = await db
      .select()
      .from(tasksV2)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(tasksV2.createdAt))
      .limit(limit);

    return NextResponse.json({ ok: true, tasks });
  } catch (error) {
    console.error('GET /api/tasks error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to fetch tasks', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_CREATE_TASKS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as any;

    if (!body.title || typeof body.title !== 'string') {
      return NextResponse.json({ ok: false, error: 'TITLE_REQUIRED' }, { status: 400 });
    }

    let assigneeId: string | null = null;
    if (body.assigneeId !== undefined && body.assigneeId !== null && body.assigneeId !== '') {
      if (typeof body.assigneeId !== 'string') {
        return NextResponse.json({ ok: false, error: 'INVALID_ASSIGNEE_ID' }, { status: 400 });
      }
      assigneeId = body.assigneeId.trim();
      const assignee = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, assigneeId)).limit(1);
      if (!assignee[0]) {
        return NextResponse.json({ ok: false, error: 'ASSIGNEE_NOT_FOUND', assigneeId }, { status: 422 });
      }
    }

    const now = nowIso();
    const task = {
      id: newId('task_'),
      title: body.title,
      description: body.description ?? null,
      project: body.project ?? null,
      assigneeId,
      status: body.status ?? 'INBOX',
      priority: body.priority ?? 'medium',
      dueAt: body.dueAt ?? null,
      createdBy: auth.session?.agentId ?? auth.session?.userId ?? 'owner',
      evidence: body.evidence ?? null,
      nextAction: body.nextAction ?? null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    await db.insert(tasksV2).values(task);
    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch (error) {
    console.error('POST /api/tasks error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to create task', details: String(error) },
      { status: 500 }
    );
  }
}