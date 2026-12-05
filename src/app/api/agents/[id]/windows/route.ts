import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { agents, agentWindowPreferences } from '@/db/schema';
import { requireFreshPermission, Permission, sessionHasFreshPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { getAgentWindowRegistry } from '@/components/agent/windowRegistry';

type WindowPreferenceInput = {
  windowId: string;
  visible: boolean;
  order: number;
  collapsed: boolean;
};

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id: agentId } = await context.params;
    const session = auth.session!;
    if (session.userType === 'agent') {
      const ownAgentId = await requireCanonicalAgentId(session.userId);
      if (ownAgentId !== agentId) {
        const canManageOthers = await sessionHasFreshPermission(session, Permission.CAN_MANAGE_AGENTS);
        const canManageWindows = await hasSessionCapability(session, 'windows.manage', `agents/${agentId}/windows`);
        if (!canManageOthers || !canManageWindows) {
          return NextResponse.json({ ok: false, error: 'WINDOW_PREFERENCES_FORBIDDEN' }, { status: 403 });
        }
      }
    }
    if (!(await hasSessionCapability(session, 'windows.read', `agents/${agentId}/windows`))) {
      return NextResponse.json({ ok: false, error: 'WINDOW_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: 'الموظف غير موجود' }, { status: 404 });
    const rows = await db.select().from(agentWindowPreferences)
      .where(eq(agentWindowPreferences.agentId, agentId))
      .orderBy(asc(agentWindowPreferences.sortOrder));
    return NextResponse.json({ ok: true, preferences: rows.map((row) => ({
      windowId: row.windowId, visible: row.visible, order: row.sortOrder, collapsed: row.collapsed,
    })) });
  } catch (error) {
    console.error('GET agent windows failed:', error);
    return NextResponse.json({ ok: false, error: 'تعذر تحميل إعدادات النوافذ' }, { status: 500 });
  }
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id: agentId } = await context.params;
    const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: 'الموظف غير موجود' }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    if (!Array.isArray(body.preferences) || body.preferences.length > 40) {
      return NextResponse.json({ ok: false, error: 'قائمة إعدادات النوافذ غير صالحة' }, { status: 400 });
    }
    const input = body.preferences as WindowPreferenceInput[];
    const seen = new Set<string>();
    for (const item of input) {
      if (!item || typeof item.windowId !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(item.windowId) ||
          !getAgentWindowRegistry().some((definition) => definition.id === item.windowId) ||
          seen.has(item.windowId) || typeof item.visible !== 'boolean' ||
          typeof item.collapsed !== 'boolean' || !Number.isInteger(item.order) || item.order < 0 || item.order > 100) {
        return NextResponse.json({ ok: false, error: 'إحدى إعدادات النوافذ غير صالحة' }, { status: 400 });
      }
      seen.add(item.windowId);
    }
    if (!(await hasSessionCapability(auth.session!, 'windows.manage', `agents/${agentId}/windows`))) {
      return NextResponse.json({ ok: false, error: 'WINDOW_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      for (const item of input) {
        await tx.insert(agentWindowPreferences).values({
          id: agentId + ':' + item.windowId, agentId, windowId: item.windowId,
          visible: item.visible, sortOrder: item.order, collapsed: item.collapsed, updatedAt: now,
        }).onConflictDoUpdate({
          target: agentWindowPreferences.id,
          set: { visible: item.visible, sortOrder: item.order, collapsed: item.collapsed, updatedAt: now },
        });
      }
    });
    return NextResponse.json({ ok: true, saved: input.length });
  } catch (error) {
    console.error('PUT agent windows failed:', error);
    return NextResponse.json({ ok: false, error: 'تعذر حفظ إعدادات النوافذ' }, { status: 500 });
  }
}