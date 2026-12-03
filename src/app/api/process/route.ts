import { NextRequest, NextResponse } from "next/server";
import { processAllNewInbox, processInboxItem } from "@/lib/pipeline/process";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { itemId?: string };
  const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";

  if (itemId) {
    const result = await processInboxItem(itemId);
    return NextResponse.json({
      ok: !result.error,
      orders: result.orders,
      error: result.error ?? null,
    });
  }

  const processed = await processAllNewInbox();
  return NextResponse.json({ ok: true, processed });
}
