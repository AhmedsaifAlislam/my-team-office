import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { agents, desks, activityEvents } from '@/db/schema';
import { generateId } from '@/lib/utils';

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      agentId?: string;
      zone?: string;
      status?: string;
    };

    if (!body.agentId?.trim() || !body.zone?.trim()) {
      return NextResponse.json(
        { error: 'agentId و zone مطلوبان' },
        { status: 400 }
      );
    }

    const agentExists = await db.select().from(agents).where(eq(agents.id, body.agentId));
    if (!agentExists.length) {
      return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const validZones = ['desk', 'boardroom', 'cafeteria', 'lazy_room'];
    if (!validZones.includes(body.zone)) {
      return NextResponse.json({ error: 'منطقة غير صالحة' }, { status: 400 });
    }

    await db
      .update(agents)
      .set({
        zone: body.zone,
        status: body.status ?? (body.zone === 'desk' ? 'working' : 'idle'),
        updatedAt: now,
      })
      .where(eq(agents.id, body.agentId));

    await db.insert(activityEvents).values({
      id: generateId('evt'),
      agentId: body.agentId,
      eventType: 'zone_move',
      zone: body.zone,
      summary: `نقل ${body.agentId} إلى ${body.zone}`,
      payloadJson: JSON.stringify({ zone: body.zone, status: body.status ?? 'idle' }),
      createdAt: now,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Zone move error:', error);
    return NextResponse.json(
      { error: 'فشل نقل الموظف', details: String(error) },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const allAgents = await db.select().from(agents);
    const allDesks = await db.select().from(desks);

    return NextResponse.json({
      agents: allAgents,
      desks: allDesks,
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب بيانات المناطق', details: String(error) },
      { status: 500 }
    );
  }
}