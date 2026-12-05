import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, runtimeEventsV2 } from '@/db/schema';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { generateId } from '@/lib/utils';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;
  const session = auth.session!;
  if (session.userType !== 'owner' && session.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'RUNTIME_RETRY_FORBIDDEN' }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const [event] = await db.select().from(runtimeEventsV2)
      .where(eq(runtimeEventsV2.id, id)).limit(1);
    if (!event) return NextResponse.json({ ok: false, error: 'RUNTIME_EVENT_NOT_FOUND' }, { status: 404 });
    if (event.status !== 'dead') {
      return NextResponse.json({ ok: false, error: 'RUNTIME_EVENT_NOT_DEAD', status: event.status }, { status: 409 });
    }
    if (event.eventType === 'task_assigned') {
      return NextResponse.json({ ok: false, error: 'TASK_REOPEN_OR_REASSIGN_TO_REQUEUE', message: 'أُغلقت المهمة بسبب استنفاد المحاولات؛ أعد فتحها أو أعد إسنادها لإنشاء إصدار تنفيذ جديد.' }, { status: 409 });
    }

    const now = new Date().toISOString();
    const retried = await db.transaction(async (tx) => {
      const [row] = await tx.update(runtimeEventsV2).set({
        status: 'pending',
        attempts: 0,
        availableAt: now,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        processedAt: null,
        updatedAt: now,
      }).where(and(eq(runtimeEventsV2.id, id), eq(runtimeEventsV2.status, 'dead'))).returning();
      if (!row) return null;
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: session.userId,
        action: 'runtime_event_retried',
        target: id,
        details: JSON.stringify({ eventType: event.eventType, previousAttempts: event.attempts }),
        createdAt: now,
      });
      return row;
    });

    if (!retried) return NextResponse.json({ ok: false, error: 'RUNTIME_EVENT_STATE_CHANGED' }, { status: 409 });
    return NextResponse.json({ ok: true, event: retried });
  } catch (error) {
    console.error('POST /api/runtime/events/[id]/retry error:', error);
    return NextResponse.json({ ok: false, error: 'RUNTIME_EVENT_RETRY_FAILED' }, { status: 500 });
  }
}
