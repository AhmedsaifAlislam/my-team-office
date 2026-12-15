import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents } from "@/db/schema/events";
import { requirePermission, requireFreshPermission, Permission, sessionHasFreshPermission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  const session = auth.session!;
  const requestedAgentId = req.nextUrl.searchParams.get("agentId");
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "25");
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 100) : 25;
  let scopedAgentId = requestedAgentId;
  if (session.userType === 'agent') {
    const ownAgentId = await requireCanonicalAgentId(session.userId);
    const canManageOthers = await sessionHasFreshPermission(session, Permission.CAN_MANAGE_AGENTS);
    if (requestedAgentId && requestedAgentId !== ownAgentId && !canManageOthers) {
      return NextResponse.json({ ok: false, error: 'ACTIVITY_SCOPE_FORBIDDEN' }, { status: 403 });
    }
    if (!requestedAgentId && !canManageOthers) scopedAgentId = ownAgentId;
  }

  try {
    const events = await db
      .select()
      .from(activityEvents)
      .where(scopedAgentId ? eq(activityEvents.agentId, scopedAgentId) : undefined)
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