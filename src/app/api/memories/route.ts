import { NextRequest, NextResponse } from "next/server";
import { getMemories } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  const agentId = req.nextUrl.searchParams.get("agentId") || "ops";
  const requested = Number(req.nextUrl.searchParams.get("limit") || 12);
  const limit = Number.isFinite(requested) ? Math.min(50, Math.max(1, requested)) : 12;
  const memories = await getMemories(agentId, limit);
  return NextResponse.json({ ok: true, memories });
}