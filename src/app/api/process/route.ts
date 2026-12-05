import { NextRequest, NextResponse } from "next/server";
import { processAllNewInbox, processInboxItem } from "@/lib/pipeline/process";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'runtime.trigger', 'runtime/process-inbox'))) {
    return NextResponse.json({ ok: false, error: 'RUNTIME_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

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