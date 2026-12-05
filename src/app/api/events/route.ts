import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { db } from '@/db';
import { activityEvents } from '@/db/schema';
import { requirePermission, Permission } from '@/lib/auth/permissions';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const url = new URL(req.url);
    const session = auth.session!;
    const manager = session.userType === 'owner' || session.userType === 'system' || sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
    const requestedAgentId = url.searchParams.get('agentId');
    let agentId = requestedAgentId;
    if (!manager) {
      if (session.userType !== 'agent') return NextResponse.json({ ok: false, error: 'EVENT_SCOPE_FORBIDDEN' }, { status: 403 });
      const ownId = await requireCanonicalAgentId(session.userId);
      if (requestedAgentId && await requireCanonicalAgentId(requestedAgentId) !== ownId) {
        return NextResponse.json({ ok: false, error: 'EVENT_SCOPE_FORBIDDEN' }, { status: 403 });
      }
      agentId = ownId;
    } else if (requestedAgentId) {
      agentId = await requireCanonicalAgentId(requestedAgentId);
    }
    const requestedLimit = Number(url.searchParams.get('limit') || '100');
    const limit = Number.isFinite(requestedLimit) ? Math.min(200, Math.max(1, Math.floor(requestedLimit))) : 100;

    const baseQuery = db.select().from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(limit);

    const rows = agentId
      ? await baseQuery.where(eq(activityEvents.agentId, agentId))
      : await baseQuery;

    return NextResponse.json({ events: rows });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب سجل الأحداث', details: String(error) },
      { status: 500 }
    );
  }
}