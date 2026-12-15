import { NextResponse } from 'next/server';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import { agents, activityEvents, desks, officeMovementsV2, officeMovementReservationsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { generateId } from '@/lib/utils';
import { getAgentZoneAnchor, isOfficeZone, OfficeRouteUnavailableError, planOfficeMovementWithTraffic, type OfficeZone } from '@/lib/office/movement-planner';
import { getMovementReservationKeys, parseReservedMovementRoutes } from '@/lib/office/movement-traffic';
import { getWorkstationLayout } from '@/lib/office/workstations';

export const dynamic = 'force-dynamic';

/**
 * Serialize movement command transactions within this Node.js process.
 * SQLite remains the cross-process authority through the unique active-agent
 * and idempotency indexes; this queue prevents same-process connection-level
 * SQLITE_BUSY failures when several HTTP requests arrive together.
 */
let movementWriteTail: Promise<void> = Promise.resolve();

async function withMovementWriteLock<T>(operation: () => Promise<T>): Promise<T> {
  const previous = movementWriteTail;
  let release!: () => void;
  movementWriteTail = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;
  try {
    const url = new URL(req.url);
    const agentId = url.searchParams.get('agentId');
    const rows = await db.select().from(officeMovementsV2)
      .where(agentId ? eq(officeMovementsV2.agentId, agentId) : undefined)
      .orderBy(desc(officeMovementsV2.createdAt))
      .limit(100);
    return NextResponse.json({ movements: rows, snapshotAt: new Date().toISOString() }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('Office movement history failed:', error);
    return NextResponse.json({ error: 'تعذر تحميل سجل الحركة' }, { status: 500 });
  }
}

async function handleMovementPost(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/movements'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  let body: { agentId?: unknown; targetZone?: unknown; idempotencyKey?: unknown };
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'جسم الطلب يجب أن يكون كائن JSON' }, { status: 400 });
    }
    body = parsed as { agentId?: unknown; targetZone?: unknown; idempotencyKey?: unknown };
  } catch {
    return NextResponse.json({ error: 'صيغة JSON غير صالحة' }, { status: 400 });
  }

  const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
  const targetZone = body.targetZone;
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (!agentId || agentId.length > 128 || !isOfficeZone(targetZone) ||
      idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return NextResponse.json({
      error: 'agentId و targetZone صالحان و idempotencyKey بطول 8 إلى 128 حرفًا مطلوبة',
    }, { status: 400 });
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const movementId = generateId('move');
  const correlationId = generateId('corr');

  try {
    const outcome = await db.transaction(async (tx) => {
      const [replayed] = await tx.select().from(officeMovementsV2)
        .where(eq(officeMovementsV2.idempotencyKey, idempotencyKey)).limit(1);
      if (replayed) {
        if (replayed.agentId !== agentId || replayed.targetZone !== targetZone || replayed.actorId !== auth.session!.userId) {
          return { error: 'مفتاح Idempotency مستخدم مسبقًا لطلب مختلف', status: 409 as const, code: 'IDEMPOTENCY_KEY_REUSED' };
        }
        return { movement: replayed, replayed: true as const };
      }

      const [agent] = await tx.select().from(agents).where(eq(agents.id, agentId)).limit(1);
      if (!agent || agent.id === 'saif-user') return { error: 'الموظف غير موجود', status: 404 as const };
      if (!isOfficeZone(agent.zone)) return { error: 'منطقة الموظف الحالية غير مدعومة', status: 409 as const };
      if (agent.zone === targetZone) return { error: 'الموظف موجود بالفعل في المنطقة المطلوبة', status: 409 as const };

      const [active] = await tx.select({ id: officeMovementsV2.id })
        .from(officeMovementsV2)
        .where(and(
          eq(officeMovementsV2.agentId, agent.id),
          inArray(officeMovementsV2.status, ['queued', 'moving']),
        )).limit(1);
      if (active) return { error: 'لدى الموظف أمر حركة نشط بالفعل', status: 409 as const, activeMovementId: active.id };

      const staff = await tx.select().from(agents).where(ne(agents.id, 'saif-user')).orderBy(asc(agents.createdAt));
      const agentIndex = staff.findIndex((item) => item.id === agent.id);
      const [workstationRecord] = await tx.select().from(desks).where(eq(desks.agentId, agent.id)).limit(1);
      const workstation = workstationRecord ? getWorkstationLayout(workstationRecord.workstationSlot) : null;
      if (targetZone === 'desk' && !workstation) return { error: 'لا توجد محطة عمل مرئية مخصصة لهذا الموظف', status: 409 as const };
      const activeRoutes = await tx.select({
        agentId: officeMovementsV2.agentId,
        targetZone: officeMovementsV2.targetZone,
        waypointsJson: officeMovementsV2.waypointsJson,
      }).from(officeMovementsV2)
        .where(inArray(officeMovementsV2.status, ['queued', 'moving']));
      const originZoneIndex = staff.filter((item) => item.zone === agent.zone).findIndex((item) => item.id === agent.id);
      const destinationZoneIndex = staff.filter((item) => item.zone === targetZone && item.id !== agent.id).length +
        activeRoutes.filter((item) => item.targetZone === targetZone && item.agentId !== agent.id).length;
      const origin = agent.zone === 'desk' && workstation
        ? workstation.seatPoint
        : getAgentZoneAnchor(agent.zone as OfficeZone, Math.max(0, originZoneIndex));
      const destination = targetZone === 'desk'
        ? workstation?.seatPoint
        : getAgentZoneAnchor(targetZone, destinationZoneIndex);
      if (!origin || !destination) {
        return { error: 'لا توجد نقطة وقوف آمنة ومتاحة في المنطقة المطلوبة؛ لن يتم تكديس الموظفين', status: 409 as const, code: 'ZONE_NO_SAFE_SLOT' };
      }
      const occupiedAgents = [];
      for (const item of staff.filter((candidate) => candidate.id !== agent.id && isOfficeZone(candidate.zone) && candidate.zone !== 'desk')) {
        const zoneIndex = staff.filter((candidate) => candidate.zone === item.zone).findIndex((candidate) => candidate.id === item.id);
        const point = getAgentZoneAnchor(item.zone as OfficeZone, Math.max(0, zoneIndex));
        if (!point) return { error: 'توجد شخصية في منطقة بلا نقطة وقوف آمنة؛ أعد توزيع الفريق أولًا', status: 409 as const, code: 'ZONE_OCCUPANCY_UNRESOLVED' };
        occupiedAgents.push({ id: item.id, x: point.x, y: point.y, radius: 30 });
      }
      const route = planOfficeMovementWithTraffic(
        agent.zone as OfficeZone, targetZone, origin, parseReservedMovementRoutes(activeRoutes),
        occupiedAgents, agent.id, destination, workstation ? [workstation.collisionId] : [],
      );
      const eta = new Date(now.getTime() + route.durationMs).toISOString();
      const movement = {
        id: movementId,
        agentId: agent.id,
        source: 'manual',
        sourceZone: agent.zone,
        targetZone,
        originX: route.origin.x,
        originY: route.origin.y,
        destinationX: route.destination.x,
        destinationY: route.destination.y,
        waypointsJson: JSON.stringify(route.waypoints),
        durationMs: route.durationMs,
        status: 'moving',
        actorId: auth.session!.userId,
        taskId: null,
        idempotencyKey,
        correlationId,
        failureCode: null,
        failureMessage: null,
        createdAt: nowIso,
        startedAt: nowIso,
        estimatedArrivalAt: eta,
        arrivedAt: null,
        cancelledAt: null,
      };
      const [created] = await tx.insert(officeMovementsV2).values(movement).returning();
      const reservationKeys = getMovementReservationKeys(route.waypoints);
      if (reservationKeys.length === 0) {
        throw new Error('OFFICE_ROUTE_RESERVATION_EMPTY');
      }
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
        agentId: agent.id,
        eventType: 'office_movement_started',
        zone: targetZone,
        summary: `بدأ ${agent.name} الانتقال إلى ${targetZone}`,
        payloadJson: JSON.stringify({ movementId, sourceZone: agent.zone, targetZone, durationMs: route.durationMs, actorId: auth.session!.userId }),
        correlationId,
        createdAt: nowIso,
      });
      return { movement: created, replayed: false as const };
    });

    if ('error' in outcome) {
      return NextResponse.json(outcome, { status: outcome.status });
    }
    return NextResponse.json({ ok: true, replayed: outcome.replayed, movement: outcome.movement }, {
      status: outcome.replayed ? 200 : 201,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    const message = String(error);
    if (/uq_office_movements_active_agent|uq_office_movements_idempotency|uq_office_movement_reservations_active_key|UNIQUE constraint failed/i.test(message)) {
      const [existing] = await db.select().from(officeMovementsV2)
        .where(eq(officeMovementsV2.idempotencyKey, idempotencyKey)).limit(1);
      if (existing && existing.agentId === agentId && existing.targetZone === targetZone && existing.actorId === auth.session!.userId) {
        return NextResponse.json({ ok: true, replayed: true, movement: existing }, { status: 200 });
      }
      if (existing) return NextResponse.json({ error: 'مفتاح Idempotency مستخدم مسبقًا لطلب مختلف', code: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
      return NextResponse.json({ error: 'تعارض حجز مسار أو حركة متزامنة؛ أعد تحميل الحالة قبل المحاولة', code: 'MOVEMENT_CONFLICT' }, { status: 409 });
    }
    console.error('Office movement command failed:', error);
    return NextResponse.json({ error: 'تعذر إنشاء أمر الحركة' }, { status: 500 });
  }
}


/** Serialize the full command path, including fresh permission/capability reads. */
export async function POST(req: Request) {
  return withMovementWriteLock(() => handleMovementPost(req));
}
