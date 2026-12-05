import { NextResponse } from 'next/server';
import { asc, ne } from 'drizzle-orm';
import { db } from '@/db';
import { agents, desks, activityEvents } from '@/db/schema';
import { requirePermission, Permission } from '@/lib/auth/permissions';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const allAgents = await db
      .select()
      .from(agents)
      .where(ne(agents.id, 'saif-user'))
      .orderBy(asc(agents.createdAt));
    const allDesks = await db.select().from(desks).orderBy(asc(desks.createdAt));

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

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;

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
    const deskIndex = existingDesks.length;
    const now = new Date().toISOString();
    const agentId = `agent-${Date.now()}`;
    const deskId = `desk-${Date.now()}`;
    const deskLabel = `DESK-${String(deskIndex + 1).padStart(2, '0')}`;

    // حساب إحداثيات المكتب الجديد تلقائياً في شبكة المكاتب
    const col = deskIndex % 2;
    const row = Math.floor(deskIndex / 2);
    const x = 180 + col * 130;
    const y = 210 + row * 100;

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

    await db.insert(agents).values(newAgent);

    await db.insert(desks).values({
      id: deskId,
      label: deskLabel,
      agentId,
      x,
      y,
      isOccupied: true,
      createdAt: now,
    });

    await db.insert(activityEvents).values({
      id: `evt-${Date.now()}`,
      agentId,
      eventType: 'desk_added',
      zone: 'desk',
      summary: `تم تعيين ${newAgent.name} وتخصيص مكتب جديد (${deskLabel}) على الخريطة`,
      payloadJson: JSON.stringify({ deskId, deskLabel, modelId: newAgent.modelId }),
      createdAt: now,
    });

    return NextResponse.json({ agent: newAgent, deskLabel }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: 'تعذر إضافة الموظف والمكتب الجديد', details: String(error) },
      { status: 500 }
    );
  }
}