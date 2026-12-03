import { NextRequest, NextResponse } from "next/server";
import { getMemories } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const agentId = req.nextUrl.searchParams.get("agentId") || "ops";
  const requested = Number(req.nextUrl.searchParams.get("limit") || 12);
  const limit = Number.isFinite(requested) ? Math.min(50, Math.max(1, requested)) : 12;
  return NextResponse.json({ ok: true, memories: getMemories(agentId, limit) });
}
