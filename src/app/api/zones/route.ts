import { NextResponse } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import { agents, desks, activityEvents } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';

const VALID_ZONES = ['desk', 'boardroom', 'cafeteria', 'lazy_room'] as const;
const VALID_STATUSES = ['working', 'discussing', 'chilling', 'idle', 'offline', 'waiting'] as const;

export async function PATCH(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/zones'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      agentId?: string;
      zone?: string;
      status?: string;
      x?: number;
      y?: number;
    };

    if (!body.agentId?.trim() || !body.zone?.trim()) {
      return NextResponse.json({ error: 'agentId و zone مطلوبان' }, { status: 400 });
    }
    if (!VALID_ZONES.includes(body.zone as (typeof VALID_ZONES)[number])) {
      return NextResponse.json({ error: 'منطقة غير صالحة' }, { status: 400 });
    }
    if (body.status && !VALID_STATUSES.includes(body.status as (typeof VALID_STATUSES)[number])) {
      return NextResponse.json({ error: 'حالة موظف غير صالحة' }, { status: 400 });
    }
    const hasX = body.x !== undefined;
    const hasY = body.y !== undefined;
    if (hasX !== hasY || (hasX && (!Number.isFinite(body.x) || !Number.isFinite(body.y)))) {
      return NextResponse.json({ error: 'إحداثيات المكتب غير مكتملة أو غير صالحة' }, { status: 400 });
    }
    if (hasX && body.zone !== 'desk') {
      return NextResponse.json({ error: 'يمكن تغيير إحداثيات المكتب فقط داخل منطقة المكاتب' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const status = body.status ?? (body.zone === 'desk' ? 'working' : 'idle');
    const x = hasX ? Math.round(body.x!) : undefined;
    const y = hasY ? Math.round(body.y!) : undefined;

    const outcome = await db.transaction(async (tx) => {
      const [agent] = await tx.select().from(agents).where(eq(agents.id, body.agentId!)).limit(1);
      if (!agent) return { error: 'الموظف غير موجود', status: 404 };

      const [desk] = await tx.select().from(desks).where(eq(desks.agentId, agent.id)).limit(1);

      if (hasX && x !== undefined && y !== undefined) {
        const minX = 50;
        const maxX = 192;
        const minY = 160;
        const maxY = 356;
        if (x < minX || x > maxX || y < minY || y > maxY) {
          return { error: 'الموقع خارج حدود منطقة المكاتب', status: 400 };
        }

        const otherDesks = await tx.select().from(desks).where(ne(desks.agentId, agent.id));
        const collision = otherDesks.some((other) =>
          Math.abs(other.x - x) < 60 && Math.abs(other.y - y) < 42
        );
        if (collision) return { error: 'المكتب مشغول؛ اختر مساحة قريبة أخرى', status: 409 };
      }

      if (desk) {
        await tx.update(desks).set({
          ...(hasX && x !== undefined && y !== undefined ? { x, y } : {}),
          isOccupied: body.zone === 'desk',
        }).where(eq(desks.id, desk.id));
      } else if (body.zone === 'desk') {
        const existingDesks = await tx.select().from(desks);
        let slotIndex = 0;
        let slotX = 50;
        let slotY = 160;
        while (slotIndex < 15 && existingDesks.some((item) => Math.abs(item.x - slotX) < 60 && Math.abs(item.y - slotY) < 42)) {
          slotIndex += 1;
          slotX = 50 + (slotIndex % 3) * 70;
          slotY = 160 + Math.floor(slotIndex / 3) * 42;
        }
        if (slotIndex >= 15) return { error: 'تم الوصول إلى السعة الحالية للمكتب (15 مكتبًا)', status: 409 };
        await tx.insert(desks).values({
          id: generateId('desk'),
          label: `DESK-${String(existingDesks.length + 1).padStart(2, '0')}`,
          agentId: agent.id,
          x: x ?? slotX,
          y: y ?? slotY,
          isOccupied: true,
          createdAt: now,
        });
      }

      await tx.update(agents).set({ zone: body.zone, status, updatedAt: now }).where(eq(agents.id, agent.id));
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: agent.id,
        eventType: 'zone_move',
        zone: body.zone,
        summary: `نقل ${agent.name} إلى ${body.zone}`,
        payloadJson: JSON.stringify({ zone: body.zone, status, ...(x !== undefined && y !== undefined ? { x, y } : {}) }),
        createdAt: now,
      });

      return { ok: true };
    });

    if ('error' in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Zone move error:', error);
    return NextResponse.json({ error: 'فشل نقل الموظف', details: String(error) }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const allAgents = await db.select().from(agents);
    const allDesks = await db.select().from(desks);
    return NextResponse.json({ agents: allAgents, desks: allDesks });
  } catch (error) {
    return NextResponse.json({ error: 'فشل جلب بيانات المناطق', details: String(error) }, { status: 500 });
  }
}
