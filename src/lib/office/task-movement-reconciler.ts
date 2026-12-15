import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, desks, officeMovementsV2, officeMovementReservationsV2, tasksV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { getAgentZoneAnchor, isOfficeZone, planOfficeMovementWithTraffic, type OfficeZone } from '@/lib/office/movement-planner';
import { getMovementReservationKeys, parseReservedMovementRoutes } from '@/lib/office/movement-traffic';
import { getWorkstationLayout } from '@/lib/office/workstations';
import {
  isManualMovementOverride,
  selectTaskMovementIntent,
  taskMovementIdempotencyKey,
} from '@/lib/office/task-movement-policy';

export type TaskMovementReconciliationResult = {
  movementId: string;
  agentId: string;
  taskId: string;
  targetZone: OfficeZone;
};

/**
 * Deterministic task-to-office movement reconciliation.
 * This service never changes canonical agent presence; the arrival reconciler owns that write.
 */
export async function reconcileTaskDrivenOfficeMovements(limit = 25): Promise<TaskMovementReconciliationResult[]> {
  const tasks = await db.select().from(tasksV2)
    .where(inArray(tasksV2.status, ['ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'REVIEW']))
    .orderBy(desc(tasksV2.updatedAt))
    .limit(500);

  const byAgent = new Map<string, typeof tasks>();
  for (const task of tasks) {
    if (!task.assigneeId) continue;
    const current = byAgent.get(task.assigneeId) ?? [];
    current.push(task);
    byAgent.set(task.assigneeId, current);
  }

  const created: TaskMovementReconciliationResult[] = [];
  for (const [agentId, agentTasks] of byAgent) {
    if (created.length >= Math.max(1, limit)) break;
    const intent = selectTaskMovementIntent(agentTasks);
    if (!intent) continue;

    try {
      const movement = await db.transaction(async (tx) => {
        const idempotencyKey = taskMovementIdempotencyKey(intent.task);
        const [existing] = await tx.select({ id: officeMovementsV2.id })
          .from(officeMovementsV2)
          .where(eq(officeMovementsV2.idempotencyKey, idempotencyKey))
          .limit(1);
        if (existing) return null;

        const [active] = await tx.select({ id: officeMovementsV2.id })
          .from(officeMovementsV2)
          .where(and(
            eq(officeMovementsV2.agentId, agentId),
            inArray(officeMovementsV2.status, ['queued', 'moving']),
          ))
          .limit(1);
        if (active) return null;

        const [latestManual] = await tx.select({ createdAt: officeMovementsV2.createdAt })
          .from(officeMovementsV2)
          .where(and(
            eq(officeMovementsV2.agentId, agentId),
            eq(officeMovementsV2.source, 'manual'),
          ))
          .orderBy(desc(officeMovementsV2.createdAt))
          .limit(1);
        if (isManualMovementOverride(intent.task.updatedAt, latestManual?.createdAt)) return null;

        const [currentTask] = await tx.select().from(tasksV2)
          .where(and(
            eq(tasksV2.id, intent.task.id),
            eq(tasksV2.status, intent.task.status),
            eq(tasksV2.updatedAt, intent.task.updatedAt),
            eq(tasksV2.assigneeId, agentId),
          ))
          .limit(1);
        if (!currentTask) return null;

        const [agent] = await tx.select().from(agents).where(eq(agents.id, agentId)).limit(1);
        if (!agent || agent.id === 'saif-user' || !isOfficeZone(agent.zone)) return null;
        if (agent.zone === intent.targetZone) return null;

        const staff = await tx.select().from(agents).where(ne(agents.id, 'saif-user')).orderBy(asc(agents.createdAt));
        const agentIndex = staff.findIndex((item) => item.id === agentId);
        const [workstationRecord] = await tx.select().from(desks).where(eq(desks.agentId, agentId)).limit(1);
        const workstation = workstationRecord ? getWorkstationLayout(workstationRecord.workstationSlot) : null;
        if (intent.targetZone === 'desk' && !workstation) return null;
        const activeRoutes = await tx.select({
          agentId: officeMovementsV2.agentId,
          targetZone: officeMovementsV2.targetZone,
          waypointsJson: officeMovementsV2.waypointsJson,
        }).from(officeMovementsV2)
          .where(inArray(officeMovementsV2.status, ['queued', 'moving']));
        const originZoneIndex = staff.filter((item) => item.zone === agent.zone).findIndex((item) => item.id === agentId);
        const destinationZoneIndex = staff.filter((item) => item.zone === intent.targetZone && item.id !== agentId).length +
          activeRoutes.filter((item) => item.targetZone === intent.targetZone && item.agentId !== agentId).length;
        const origin = agent.zone === 'desk' && workstation
          ? workstation.seatPoint
          : getAgentZoneAnchor(agent.zone as OfficeZone, Math.max(0, originZoneIndex));
        const destination = intent.targetZone === 'desk'
          ? workstation?.seatPoint
          : getAgentZoneAnchor(intent.targetZone, destinationZoneIndex);
        if (!origin || !destination) return null;
        const occupiedAgents = [];
        for (const item of staff.filter((candidate) => candidate.id !== agentId && isOfficeZone(candidate.zone) && candidate.zone !== 'desk')) {
          const zoneIndex = staff.filter((candidate) => candidate.zone === item.zone).findIndex((candidate) => candidate.id === item.id);
          const point = getAgentZoneAnchor(item.zone as OfficeZone, Math.max(0, zoneIndex));
          if (!point) return null;
          occupiedAgents.push({ id: item.id, x: point.x, y: point.y, radius: 30 });
        }
        const route = planOfficeMovementWithTraffic(
          agent.zone as OfficeZone, intent.targetZone, origin, parseReservedMovementRoutes(activeRoutes),
          occupiedAgents, agentId, destination, workstation ? [workstation.collisionId] : [],
        );
        const now = new Date();
        const nowIso = now.toISOString();
        const eta = new Date(now.getTime() + route.durationMs).toISOString();
        const movementId = generateId('move');
        const correlationId = `task-movement:${currentTask.id}`;

        await tx.insert(officeMovementsV2).values({
          id: movementId,
          agentId,
          source: 'task',
          sourceZone: agent.zone,
          targetZone: intent.targetZone,
          originX: route.origin.x,
          originY: route.origin.y,
          destinationX: route.destination.x,
          destinationY: route.destination.y,
          waypointsJson: JSON.stringify(route.waypoints),
          durationMs: route.durationMs,
          status: 'moving',
          actorId: 'runtime-worker',
          taskId: currentTask.id,
          idempotencyKey,
          correlationId,
          failureCode: null,
          failureMessage: null,
          createdAt: nowIso,
          startedAt: nowIso,
          estimatedArrivalAt: eta,
          arrivedAt: null,
          cancelledAt: null,
        });
        const reservationKeys = getMovementReservationKeys(route.waypoints);
        if (reservationKeys.length === 0) throw new Error('OFFICE_ROUTE_RESERVATION_EMPTY');
        await tx.insert(officeMovementReservationsV2).values(reservationKeys.map((reservationKey) => ({
          id: generateId('mres'),
          movementId,
          reservationKey,
          status: 'active',
          expiresAt: new Date(Date.parse(eta) + 120_000).toISOString(),
          createdAt: nowIso,
          releasedAt: null,
        })));
        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId,
          eventType: 'office_movement_started',
          zone: intent.targetZone,
          kind: 'autonomous_movement',
          summary: `تحرك ${agent.name} تلقائيًا لمتابعة المهمة: ${currentTask.title}`,
          payloadJson: JSON.stringify({
            movementId,
            source: 'task',
            taskId: currentTask.id,
            taskStatus: intent.status,
            priority: intent.priority,
            targetZone: intent.targetZone,
          }),
          correlationId,
          createdAt: nowIso,
        });
        return { movementId, agentId, taskId: currentTask.id, targetZone: intent.targetZone };
      });
      if (movement) created.push(movement);
    } catch (error) {
      console.warn('[TaskMovementReconciler] Agent movement skipped safely:', { agentId, taskId: intent.task.id, error });
    }
  }

  return created;
}
