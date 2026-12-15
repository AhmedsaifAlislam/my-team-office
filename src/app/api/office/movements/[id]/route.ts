import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, officeMovementsV2, officeMovementReservationsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { canTransitionMovement } from '@/lib/office/movement-planner';
import { generateId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/movements'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  const { id } = await context.params;
  if (!id || id.length > 128) return NextResponse.json({ error: 'معرّف الحركة غير صالح' }, { status: 400 });
  const now = new Date().toISOString();

  try {
    const result = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(officeMovementsV2)
        .where(eq(officeMovementsV2.id, id)).limit(1);
      if (!current) return { error: 'أمر الحركة غير موجود', status: 404 as const };
      if (!canTransitionMovement(current.status, 'cancelled')) {
        return { error: 'لا يمكن إلغاء حركة وصلت أو انتهت بالفعل', status: 409 as const };
      }

      const [cancelled] = await tx.update(officeMovementsV2)
        .set({ status: 'cancelled', cancelledAt: now })
        .where(and(eq(officeMovementsV2.id, id), eq(officeMovementsV2.status, current.status)))
        .returning();
      if (!cancelled) return { error: 'تغيرت حالة الحركة بالتزامن؛ أعد تحميل الحالة', status: 409 as const };

      await tx.update(officeMovementReservationsV2).set({
        status: 'released',
        releasedAt: now,
      }).where(and(
        eq(officeMovementReservationsV2.movementId, current.id),
        eq(officeMovementReservationsV2.status, 'active'),
      ));

      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: current.agentId,
        eventType: 'office_movement_cancelled',
        zone: current.sourceZone,
        summary: 'تم إلغاء أمر حركة الموظف',
        payloadJson: JSON.stringify({ movementId: id, actorId: auth.session!.userId }),
        correlationId: current.correlationId,
        createdAt: now,
      });
      return { ok: true, movement: cancelled };
    });

    if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Office movement cancellation failed:', error);
    return NextResponse.json({ error: 'تعذر إلغاء أمر الحركة' }, { status: 500 });
  }
}
