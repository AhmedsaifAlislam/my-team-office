import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents } from '@/db/schema';
import { requireFreshPermission, requirePermission, Permission, sessionHasFreshPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const url = new URL(req.url);
    const session = auth.session!;
    const requestedAgentId = url.searchParams.get('agentId');
    const requestedLimit = Number(url.searchParams.get('limit') || '100');
    const limit = Number.isFinite(requestedLimit) ? Math.min(200, Math.max(1, Math.floor(requestedLimit))) : 100;
    let scopedAgentId = requestedAgentId;

    if (session.userType === 'agent') {
      const ownAgentId = await requireCanonicalAgentId(session.userId);
      const canManageOthers = await sessionHasFreshPermission(session, Permission.CAN_MANAGE_AGENTS);
      if (requestedAgentId && requestedAgentId !== ownAgentId && !canManageOthers) {
        return NextResponse.json({ ok: false, error: 'ACTIVITY_SCOPE_FORBIDDEN' }, { status: 403 });
      }
      if (!requestedAgentId && !canManageOthers) scopedAgentId = ownAgentId;
    }

    const baseQuery = db.select().from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(limit);
    const rows = scopedAgentId ? await baseQuery.where(eq(activityEvents.agentId, scopedAgentId)) : await baseQuery;

    return NextResponse.json({ events: rows });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب سجل الأحداث', details: String(error) },
      { status: 500 }
    );
  }
}