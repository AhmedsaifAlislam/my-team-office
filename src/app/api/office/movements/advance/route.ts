import { NextResponse } from 'next/server';
import { and, asc, eq, lte } from 'drizzle-orm';
import { db } from '@/db';
import { agents, activityEvents, desks, officeMovementsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { generateId } from '@/lib/utils';
import { canTransitionMovement } from '@/lib/office/movement-planner';

export const dynamic = 'force-dynamic';

/**
 * Server-owned movement reconciler. The caller cannot submit a position or
 * claim arrival: only commands whose persisted ETA has elapsed are advanced.
 * Safe to retry; the conditional status update is the concurrency gate.
 */
export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/movements'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  const now = new Date().toISOString();
  try {
    const completed = await db.transaction(async (tx) => {
      const due = await tx.select().from(officeMovementsV2)
        .where(and(
          eq(officeMovementsV2.status, 'moving'),
          lte(officeMovementsV2.estimatedArrivalAt, now),
        ))
        .orderBy(asc(officeMovementsV2.estimatedArrivalAt))
        .limit(50);

      const results: Array<{ movementId: string; agentId: string; status: string }> = [];
      for (const candidate of due) {
        if (!canTransitionMovement(candidate.status, 'arrived')) continue;
        const [movement] = await tx.update(officeMovementsV2)
          .set({ status: 'arrived', arrivedAt: now })
          .where(and(
            eq(officeMovementsV2.id, candidate.id),
            eq(officeMovementsV2.status, 'moving'),
            lte(officeMovementsV2.estimatedArrivalAt, now),
          ))
          .returning();
        if (!movement) continue;

        const statusByZone: Record<string, string> = {
          desk: 'working',
          boardroom: 'discussing',
          cafeteria: 'chilling',
          lazy_room: 'chilling',
        };
        await tx.update(agents).set({
          zone: movement.targetZone,
          status: statusByZone[movement.targetZone] ?? 'idle',
          updatedAt: now,
        }).where(eq(agents.id, movement.agentId));

        const [desk] = await tx.select().from(desks).where(eq(desks.agentId, movement.agentId)).limit(1);
        if (desk) {
          await tx.update(desks).set({ isOccupied: movement.targetZone === 'desk' }).where(eq(desks.id, desk.id));
        }

        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId: movement.agentId,
          eventType: 'office_movement_arrived',
          zone: movement.targetZone,
          summary: `وصل الموظف إلى ${movement.targetZone}`,
          payloadJson: JSON.stringify({ movementId: movement.id, targetZone: movement.targetZone, actorId: movement.actorId }),
          correlationId: movement.correlationId,
          createdAt: now,
        });
        results.push({ movementId: movement.id, agentId: movement.agentId, status: 'arrived' });
      }
      return results;
    });

    return NextResponse.json({ ok: true, processed: completed.length, movements: completed, processedAt: now }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('Office movement reconciliation failed:', error);
    return NextResponse.json({ error: 'تعذر تحديث حالات الحركة المستحقة' }, { status: 500 });
  }
}
