import { and, asc, eq, lte } from 'drizzle-orm';
import { db } from '@/db';
import { agents, activityEvents, desks, officeMovementsV2, officeMovementReservationsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { canTransitionMovement } from '@/lib/office/movement-planner';

export interface OfficeMovementReconcileResult {
  movementId: string;
  agentId: string;
  status: 'arrived';
}

/**
 * Advance only persisted movements whose server-calculated ETA has elapsed.
 * All canonical state and activity writes commit atomically.
 */
export async function reconcileDueOfficeMovements(limit = 50): Promise<OfficeMovementReconcileResult[]> {
  const now = new Date().toISOString();

  return db.transaction(async (tx) => {
    const due = await tx.select().from(officeMovementsV2)
      .where(and(
        eq(officeMovementsV2.status, 'moving'),
        lte(officeMovementsV2.estimatedArrivalAt, now),
      ))
      .orderBy(asc(officeMovementsV2.estimatedArrivalAt))
      .limit(Math.max(1, Math.min(100, Math.floor(limit))));

    const results: OfficeMovementReconcileResult[] = [];
    const statusByZone: Record<string, string> = {
      desk: 'working',
      boardroom: 'discussing',
      cafeteria: 'chilling',
      lazy_room: 'chilling',
    };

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

      await tx.update(officeMovementReservationsV2).set({
        status: 'released',
        releasedAt: now,
      }).where(and(
        eq(officeMovementReservationsV2.movementId, movement.id),
        eq(officeMovementReservationsV2.status, 'active'),
      ));

      await tx.update(agents).set({
        zone: movement.targetZone,
        status: statusByZone[movement.targetZone] ?? 'idle',
        updatedAt: now,
      }).where(eq(agents.id, movement.agentId));

      const [desk] = await tx.select().from(desks)
        .where(eq(desks.agentId, movement.agentId)).limit(1);
      if (desk) {
        await tx.update(desks).set({
          isOccupied: movement.targetZone === 'desk',
        }).where(eq(desks.id, desk.id));
      }

      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: movement.agentId,
        eventType: 'office_movement_arrived',
        zone: movement.targetZone,
        summary: `وصل الموظف إلى ${movement.targetZone}`,
        payloadJson: JSON.stringify({
          movementId: movement.id,
          targetZone: movement.targetZone,
          actorId: movement.actorId,
        }),
        correlationId: movement.correlationId,
        createdAt: now,
      });

      results.push({ movementId: movement.id, agentId: movement.agentId, status: 'arrived' });
    }

    return results;
  });
}
