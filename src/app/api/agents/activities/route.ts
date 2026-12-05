import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents } from "@/db/schema/events";
import { requirePermission, Permission } from "@/lib/auth/permissions";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  const agentId = req.nextUrl.searchParams.get("agentId");
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "25");
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 25;

  try {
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