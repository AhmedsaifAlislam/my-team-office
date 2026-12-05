import { NextRequest, NextResponse } from "next/server";
import { getMessagesByChannel } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  const channelId = req.nextUrl.searchParams.get("channelId") || "team";
  const requested = Number(req.nextUrl.searchParams.get("limit") || 60);
  const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, requested)) : 60;
  const messages = await getMessagesByChannel(channelId, limit);
  return NextResponse.json({ ok: true, messages });
}