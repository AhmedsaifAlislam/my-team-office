import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents } from "@/db/schema/events";
import { requirePermission, Permission, sessionHasPermission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  let agentId: string | null = null;

  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "25");
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 25;

  try {
    const session = auth.session!;
    const isManager = session.userType === 'owner' || session.userType === 'system' || sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
    const requestedAgentId = req.nextUrl.searchParams.get("agentId");
    if (!isManager) {
      if (session.userType !== 'agent') return NextResponse.json({ ok: false, error: 'ACTIVITY_SCOPE_FORBIDDEN' }, { status: 403 });
      const ownAgentId = await requireCanonicalAgentId(session.userId);
      if (requestedAgentId && await requireCanonicalAgentId(requestedAgentId) !== ownAgentId) {
        return NextResponse.json({ ok: false, error: 'ACTIVITY_SCOPE_FORBIDDEN' }, { status: 403 });
      }
      agentId = ownAgentId;
    } else if (requestedAgentId) {
      agentId = await requireCanonicalAgentId(requestedAgentId);
    }
    const events = await db
      .select()
      .from(activityEvents)
      .where(agentId ? eq(activityEvents.agentId, agentId) : undefined)
      .orderBy(desc(activityEvents.createdAt))
      .limit(limit);


    return NextResponse.json({
      ok: true,
      activities: events,
      events,
    });
  } catch (error) {
    console.error("GET /api/agents/activities error:", error);
    return NextResponse.json({ ok: false, error: "Failed to load activities" }, { status: 500 });
  }
}