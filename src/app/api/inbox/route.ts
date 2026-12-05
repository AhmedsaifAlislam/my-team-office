import { NextRequest, NextResponse } from "next/server";
import { addInboxItem, getBridgeToken, getInboxItems } from "@/db";
import type { InboxItem, StructuredMessage } from "@/lib/types";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_INBOX);
  if (!auth.authorized) return auth.response!;

  const items = await getInboxItems(40);
  return NextResponse.json({ ok: true, items });
}

export async function POST(req: NextRequest) {
  // Bridge token verification (replaces the insecure localhost check)
  const bridgeResult = await verifyBridgeTokenHeader(req);
  
  if (!bridgeResult.valid) {
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
    if (!(await hasSessionCapability(auth.session!, "inbox.write", "inbox/items"))) {
      return NextResponse.json({ ok: false, error: "INBOX_CAPABILITY_NOT_GRANTED" }, { status: 403 });
    }
  } else {
    if (!(await hasSessionCapability({ userType: "agent", userId: "ops" }, "inbox.write", "inbox/items"))) {
      return NextResponse.json({ ok: false, error: "INBOX_CAPABILITY_NOT_GRANTED" }, { status: 403 });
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
  return NextResponse.json({ ok: true, item });
}