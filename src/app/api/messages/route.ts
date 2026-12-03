import { NextRequest, NextResponse } from "next/server";
import { getMessages } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const channelId = req.nextUrl.searchParams.get("channelId") || "team";
  const requested = Number(req.nextUrl.searchParams.get("limit") || 60);
  const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, requested)) : 60;
  return NextResponse.json({ ok: true, messages: getMessages(channelId, limit) });
}
