import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, tasksV2 } from '@/db/schema';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { requirePermission, Permission, sessionHasFreshPermission } from '@/lib/auth/permissions';

async function getTaskEvents(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const session = auth.session!;
    const manager = session.userType === 'owner' ||
      session.userType === 'system' ||
      await sessionHasFreshPermission(session, Permission.CAN_MANAGE_AGENTS);

    const [task] = await db.select({
      id: tasksV2.id,
      assigneeId: tasksV2.assigneeId,
      createdBy: tasksV2.createdBy,
    }).from(tasksV2).where(eq(tasksV2.id, id)).limit(1);
    if (!task) return NextResponse.json({ ok: false, error: 'TASK_NOT_FOUND' }, { status: 404 });

    if (!manager) {
      if (session.userType !== 'agent') {
        return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
      }
      const agentId = await requireCanonicalAgentId(session.userId);
      if (task.assigneeId !== agentId && task.createdBy !== agentId) {
        return NextResponse.json({ ok: false, error: 'TASK_ACCESS_FORBIDDEN' }, { status: 403 });
      }
    }

    const events = await db.select().from(activityEvents)
      .where(eq(activityEvents.correlationId, id))
      .orderBy(desc(activityEvents.createdAt))
      .limit(100);

    return NextResponse.json({ ok: true, events });
  } catch (error) {
    console.error('GET /api/tasks/[id]/events failed:', error);
    return NextResponse.json({ ok: false, error: 'TASK_EVENTS_UNAVAILABLE' }, { status: 500 });
  }
}

export const GET = withApiMetrics(getTaskEvents);
