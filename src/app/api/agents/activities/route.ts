import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agentActivitiesV2 } from "@/db/schema/activities";

export async function GET(req: NextRequest) {
  const agentId = req.nextUrl.searchParams.get("agentId");
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "25");
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 25;

  try {
    const baseQuery = db
      .select()
      .from(agentActivitiesV2)
      .orderBy(desc(agentActivitiesV2.createdAt))
      .limit(limit);

    const rows = agentId
      ? await baseQuery.where(eq(agentActivitiesV2.agentId, agentId))
      : await baseQuery;

    const events = rows.map((row) => ({
      id: row.id,
      agentId: row.agentId,
      eventType: row.kind,
      kind: row.kind,
      zone: row.zone,
      summary: row.summary,
      riskLevel: row.riskLevel,
      payloadJson: JSON.stringify({ riskLevel: row.riskLevel }),
      createdAt: row.createdAt,
    }));

    return NextResponse.json({
      ok: true,
      activities: rows,
      events,
    });
  } catch (error) {
    console.error("GET /api/agents/activities error:", error);
    return NextResponse.json({ ok: false, error: "Failed to load activities" }, { status: 500 });
  }
}
