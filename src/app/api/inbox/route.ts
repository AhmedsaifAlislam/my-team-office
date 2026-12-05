import { NextRequest, NextResponse } from "next/server";
import { addInboxItem, getBridgeToken, getInboxItems } from "@/db";
import type { InboxItem, StructuredMessage } from "@/lib/types";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_INBOX);
  if (!auth.authorized) return auth.response!;

  const items = await getInboxItems(40);
  return NextResponse.json({ ok: true, items });
}

export async function POST(req: NextRequest) {
  // Bridge token verification (replaces the insecure localhost check)
  const bridgeResult = await verifyBridgeTokenHeader(req);
  
  if (!bridgeResult.valid) {
    // Also check for regular authenticated session
    const sessionResult = await import('@/lib/auth/session').then(m => m.verifyRequestSession(req));
    if (!sessionResult.valid) {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
  }

  const body = (await req.json().catch(() => ({}))) as {
    source?: string;
    rawText?: string;
    attachments?: InboxItem["attachments"];
    structured?: StructuredMessage[];
    bestSerialImage?: InboxItem["bestSerialImage"];
  };

  const rawText = typeof body.rawText === "string" ? body.rawText : null;
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  const structured = Array.isArray(body.structured) ? body.structured : [];
  const bestSerialImage = body.bestSerialImage;
  if (!rawText?.trim() && attachments.length === 0) {
    return NextResponse.json({ ok: false, error: "EMPTY_INPUT" }, { status: 400 });
  }

  const allowedSources: InboxItem["source"][] = ["paste", "upload", "capture", "api", "demo"];
  const source = allowedSources.includes(body.source as InboxItem["source"])
    ? (body.source as InboxItem["source"])
    : "paste";

  const item = await addInboxItem({ source, rawText, attachments, structured, bestSerialImage });
  await emitAutonomousEvent('inbox_item_new', { inboxId: item.id, source, attachmentCount: attachments.length }, `inbox:${item.id}`).catch((error) => console.error('[inbox] event enqueue failed', error));
  return NextResponse.json({ ok: true, item });
}