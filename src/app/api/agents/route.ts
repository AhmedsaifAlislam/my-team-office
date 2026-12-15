import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextResponse } from 'next/server';
import { asc, ne } from 'drizzle-orm';
import { db } from '@/db';
import { generateId } from '@/lib/utils';
import { agents, desks, activityEvents } from '@/db/schema';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';

async function gETHandler(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const allAgents = await db
      .select()
      .from(agents)
      .where(ne(agents.id, 'saif-user'))
      .orderBy(asc(agents.createdAt));
    const allDesks = await db.select().from(desks).orderBy(asc(desks.workstationSlot));

    return NextResponse.json({
      agents: allAgents,
      desks: allDesks,
      totalDesks: allDesks.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل في جلب بيانات الموظفين والمكاتب', details: String(error) },
      { status: 500 }
    );
  }
}

async function pOSTHandler(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/*'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      roleTitle?: string;
      roleCode?: string;
      personaPrompt?: string;
      criticalLens?: string;
      modelId?: string;
      fallbackModelId?: string;
      canMutateApps?: boolean;
    };

    if (!body.name?.trim() || !body.roleTitle?.trim()) {
      return NextResponse.json(
        { error: 'اسم الموظف والمسمى الوظيفي مطلوبان' },
        { status: 400 }
      );
    }

    const existingDesks = await db.select().from(desks);
    const deskNumber = existingDesks.length + 1;
    const occupiedSlots = new Set(existingDesks.map((desk) => desk.workstationSlot));
    const workstationSlot = Array.from({ length: 8 }, (_, index) => index).find((index) => !occupiedSlots.has(index));
    if (workstationSlot === undefined) {
      return NextResponse.json({ error: 'لا توجد محطة عمل ثلاثية الأبعاد متاحة؛ الحد الحالي 8 مكاتب' }, { status: 409 });
    }
    let slotIndex = 0;
    let x = 50;
    let y = 160;
    while (slotIndex < 15 && existingDesks.some((desk) => Math.abs(desk.x - x) < 60 && Math.abs(desk.y - y) < 42)) {
      slotIndex += 1;
      x = 50 + (slotIndex % 3) * 70;
      y = 160 + Math.floor(slotIndex / 3) * 42;
    }
    if (slotIndex >= 15) {
      return NextResponse.json({ error: 'تم الوصول إلى السعة الحالية للمكتب (15 مكتبًا)' }, { status: 409 });
    }
    const now = new Date().toISOString();
    const agentId = generateId('agent');
    const deskId = generateId('desk');
    const deskLabel = `DESK-${String(deskNumber).padStart(2, '0')}`;

    const newAgent = {
      id: agentId,
      name: body.name.trim(),
      roleTitle: body.roleTitle.trim(),
      roleCode: body.roleCode?.trim() || 'custom_agent',
      personaPrompt:
        body.personaPrompt?.trim() ||
        `تعمل كـ ${body.roleTitle.trim()} وتقدم تحليلاً عملياً ونقدياً واضحاً يخدم أعمال سيف.`,
      criticalLens:
        body.criticalLens?.trim() ||
        'رصد المخاطر، الفجوات التنفيذية، والفرص العملية قبل اعتماد أي خطوة.',
      modelId: body.modelId?.trim() || 'auto',
      fallbackModelId: body.fallbackModelId?.trim() || 'auto',
      zone: 'desk',
      status: 'working',
      energy: 90,
      morale: 90,
      canMutateApps: Boolean(body.canMutateApps),
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(agents).values(newAgent);
      await tx.insert(desks).values({
        id: deskId,
        label: deskLabel,
        agentId,
        x,
        y,
        workstationSlot,
        isOccupied: true,
        createdAt: now,
      });
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId,
        eventType: 'desk_added',
        zone: 'desk',
        summary: `تم تعيين ${newAgent.name} وتخصيص مكتب جديد (${deskLabel}) على الخريطة`,
        payloadJson: JSON.stringify({ deskId, deskLabel, modelId: newAgent.modelId }),
        createdAt: now,
      });
    });

    return NextResponse.json({ agent: newAgent, deskLabel }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: 'تعذر إضافة الموظف والمكتب الجديد', details: String(error) },
      { status: 500 }
    );
  }
}

export const GET = withApiMetrics(gETHandler);
export const POST = withApiMetrics(pOSTHandler);
