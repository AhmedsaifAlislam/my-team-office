import { NextResponse } from 'next/server';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import { agents, activityEvents, desks, officeMovementsV2, officeMovementReservationsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { generateId } from '@/lib/utils';
import { getAgentZoneAnchor, isOfficeZone, planOfficeMovementWithTraffic, type OfficeZone } from '@/lib/office/movement-planner';
import { getMovementReservationKeys, parseReservedMovementRoutes } from '@/lib/office/movement-traffic';
import { getWorkstationLayout } from '@/lib/office/workstations';

export const dynamic = 'force-dynamic';

let batchWriteTail: Promise<void> = Promise.resolve();
async function withBatchWriteLock<T>(operation: () => Promise<T>): Promise<T> {
  const previous = batchWriteTail;
  let release!: () => void;
  batchWriteTail = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try { return await operation(); } finally { release(); }
}

/**
 * Atomically plans and reserves a whole team return to its persistent desks.
 * No movement rows or activity events are committed unless every requested
 * agent has a valid origin, workstation, collision-free route and free slot.
 */
async function handleBatchReturn(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/movements'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  let body: { agentIds?: unknown; idempotencyKey?: unknown };
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'جسم الطلب يجب أن يكون كائن JSON' }, { status: 400 });
    }
    body = parsed as { agentIds?: unknown; idempotencyKey?: unknown };
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const rawAgentIds = Array.isArray(body.agentIds) ? body.agentIds : [];
  const agentIds = [...new Set(rawAgentIds.filter((id): id is string => typeof id === 'string').map((id) => id.trim()).filter(Boolean))];
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (agentIds.length < 1 || agentIds.length > 8 || agentIds.length !== rawAgentIds.length ||
      agentIds.some((id) => id.length > 128) || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return NextResponse.json({
      error: 'يلزم تحديد من موظف واحد إلى 8 موظفين ومفتاح Idempotency صالح',
      code: 'INVALID_BATCH_REQUEST',
    }, { status: 400 });
  }

  try {
    const outcome = await db.transaction(async (tx) => {
      const staff = await tx.select().from(agents)
        .where(ne(agents.id, 'saif-user')).orderBy(asc(agents.createdAt));
      const selected = agentIds.map((id) => staff.find((agent) => agent.id === id));
      if (selected.some((agent) => !agent)) {
        return { error: 'أحد الموظفين المحددين غير موجود', status: 404 as const, code: 'AGENT_NOT_FOUND' };
      }
      const team = selected as typeof staff;
      const alreadyAtDesk = team.filter((agent) => agent.zone === 'desk').map((agent) => agent.id);
      const movingTeam = team.filter((agent) => agent.zone !== 'desk');
      if (!movingTeam.length) return { movements: [], alreadyAtDesk, replayed: false as const };

      if (movingTeam.some((agent) => !isOfficeZone(agent.zone))) {
        return { error: 'توجد حالة موقع غير مدعومة ضمن المجموعة', status: 409 as const, code: 'UNSUPPORTED_AGENT_ZONE' };
      }

      const existingKeys = await tx.select().from(officeMovementsV2)
        .where(inArray(officeMovementsV2.idempotencyKey, movingTeam.map((agent) => `${idempotencyKey}:${agent.id}`)));
      if (existingKeys.length) {
        const allMatch = existingKeys.length === movingTeam.length &&
          existingKeys.every((row) => row.actorId === auth.session!.userId && row.agentId === row.idempotencyKey.slice(idempotencyKey.length + 1) && row.targetZone === 'desk');
        if (allMatch) return { movements: existingKeys, alreadyAtDesk, replayed: true as const };
        return { error: 'مفتاح Idempotency مستخدم مسبقًا لعملية مختلفة', status: 409 as const, code: 'IDEMPOTENCY_KEY_REUSED' };
      }

      const active = await tx.select({ agentId: officeMovementsV2.agentId, id: officeMovementsV2.id })
        .from(officeMovementsV2)
        .where(and(inArray(officeMovementsV2.agentId, movingTeam.map((agent) => agent.id)),
          inArray(officeMovementsV2.status, ['queued', 'moving'])));
      if (active.length) {
        return { error: 'لا يمكن بدء التوزيع الجماعي؛ يوجد موظف لديه حركة نشطة بالفعل',
          status: 409 as const, code: 'BATCH_AGENT_ALREADY_MOVING', conflicts: active };
      }

      const activeRoutes = await tx.select({
        agentId: officeMovementsV2.agentId,
        targetZone: officeMovementsV2.targetZone,
        waypointsJson: officeMovementsV2.waypointsJson,
      }).from(officeMovementsV2).where(inArray(officeMovementsV2.status, ['queued', 'moving']));
      const reservedRoutes = parseReservedMovementRoutes(activeRoutes);
      const occupiedAgents = [];
      for (const item of staff.filter((candidate) => isOfficeZone(candidate.zone) && candidate.zone !== 'desk')) {
        const zoneIndex = staff.filter((candidate) => candidate.zone === item.zone).findIndex((candidate) => candidate.id === item.id);
        const point = getAgentZoneAnchor(item.zone as OfficeZone, Math.max(0, zoneIndex));
        if (!point) return { error: 'تعذر تحديد موضع آمن لأحد الموظفين الموجودين حاليًا', status: 409 as const, code: 'ZONE_OCCUPANCY_UNRESOLVED' };
        occupiedAgents.push({ id: item.id, x: point.x, y: point.y, radius: 30 });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const correlationId = generateId('corr');
      const planned: Array<{ movement: typeof officeMovementsV2.$inferInsert; event: typeof activityEvents.$inferInsert; reservationKeys: string[] }> = [];

      for (const agent of movingTeam) {
        const [desk] = await tx.select().from(desks).where(eq(desks.agentId, agent.id)).limit(1);
        const workstation = desk ? getWorkstationLayout(desk.workstationSlot) : null;
        if (!workstation) return { error: `لا توجد محطة عمل صالحة مخصصة للموظف ${agent.name}`, status: 409 as const, code: 'WORKSTATION_UNAVAILABLE' };

        const originIndex = staff.filter((candidate) => candidate.zone === agent.zone)
          .findIndex((candidate) => candidate.id === agent.id);
        const origin = getAgentZoneAnchor(agent.zone as OfficeZone, Math.max(0, originIndex));
        if (!origin) return { error: `لا توجد نقطة انطلاق آمنة للموظف ${agent.name}`, status: 409 as const, code: 'ORIGIN_SLOT_UNAVAILABLE' };

        let route;
        try {
          route = planOfficeMovementWithTraffic(
            agent.zone as OfficeZone, 'desk', origin, reservedRoutes, occupiedAgents, agent.id,
            workstation.seatPoint, [workstation.collisionId],
          );
        } catch {
          return { error: `لا يوجد مسار آمن متاح للموظف ${agent.name}`, status: 409 as const, code: 'BATCH_ROUTE_UNAVAILABLE' };
        }

        const movementId = generateId('move');
        const eta = new Date(now.getTime() + route.durationMs).toISOString();
        const movement = {
          id: movementId, agentId: agent.id, source: 'manual', sourceZone: agent.zone, targetZone: 'desk',
          originX: route.origin.x, originY: route.origin.y,
          destinationX: route.destination.x, destinationY: route.destination.y,
          waypointsJson: JSON.stringify(route.waypoints), durationMs: route.durationMs,
          status: 'moving', actorId: auth.session!.userId, taskId: null,
          idempotencyKey: `${idempotencyKey}:${agent.id}`, correlationId,
          failureCode: null, failureMessage: null, createdAt: nowIso, startedAt: nowIso,
          estimatedArrivalAt: eta, arrivedAt: null, cancelledAt: null,
        };
        planned.push({
          movement,
          reservationKeys: getMovementReservationKeys(route.waypoints),
          event: {
            id: generateId('evt'), agentId: agent.id, eventType: 'office_movement_started',
            zone: 'desk', summary: `بدأ ${agent.name} العودة إلى مكتبه المخصص`,
            payloadJson: JSON.stringify({ movementId, sourceZone: agent.zone, targetZone: 'desk',
              durationMs: route.durationMs, actorId: auth.session!.userId, correlationId, batch: true }),
            correlationId, createdAt: nowIso,
          },
        });
        // The next route must avoid this route; all current agent positions were reserved above.
        reservedRoutes.push(route.waypoints);
      }

      const created = [];
      for (const item of planned) {
        if (item.reservationKeys.length === 0) {
          return { error: 'تعذر إنشاء حجز مكاني آمن لأحد المسارات', status: 409 as const, code: 'BATCH_RESERVATION_EMPTY' };
        }
        const [row] = await tx.insert(officeMovementsV2).values(item.movement).returning();
        await tx.insert(officeMovementReservationsV2).values(item.reservationKeys.map((reservationKey) => ({
          id: generateId('mres'),
          movementId: item.movement.id!,
          reservationKey,
          status: 'active',
          expiresAt: new Date(Date.parse(item.movement.estimatedArrivalAt!) + 120_000).toISOString(),
          createdAt: nowIso,
          releasedAt: null,
        })));
        await tx.insert(activityEvents).values(item.event);
        created.push(row);
      }
      return { movements: created, alreadyAtDesk, replayed: false as const };
    });

    if ('error' in outcome) return NextResponse.json(outcome, { status: outcome.status });
    return NextResponse.json({ ok: true, ...outcome }, {
      status: outcome.replayed ? 200 : 201,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    const message = String(error);
    if (/uq_office_movements_active_agent|uq_office_movements_active_destination|uq_office_movements_idempotency|uq_office_movement_reservations_active_key|UNIQUE constraint failed/i.test(message)) {
      return NextResponse.json({ error: 'تعارض في حجز أحد المقاعد أو المسارات؛ لم يتم اعتماد التوزيع الجماعي', code: 'BATCH_RESERVATION_CONFLICT' }, { status: 409 });
    }
    console.error('Office batch movement failed:', error);
    return NextResponse.json({ error: 'تعذر تنفيذ التوزيع الجماعي للفريق' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return withBatchWriteLock(() => handleBatchReturn(req));
}
