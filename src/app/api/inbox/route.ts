import { NextRequest, NextResponse } from "next/server";
import { addInboxItem, getBridgeToken, getInboxItems } from "@/lib/db";
import type { InboxItem, StructuredMessage } from "@/lib/types";

export const dynamic = "force-dynamic";

function isLocalRequest(req: NextRequest): boolean {
  const host = req.headers.get("host") ?? "";
  return host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
}

export async function GET() {
  return NextResponse.json({ ok: true, items: getInboxItems(40) });
}

export async function POST(req: NextRequest) {
  const token = req.headers.get("x-bridge-token");
  const authorized = Boolean(token && token === getBridgeToken()) || isLocalRequest(req);
  if (!authorized) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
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

  const item = addInboxItem({ source, rawText, attachments, structured, bestSerialImage });
  return NextResponse.json({ ok: true, item });
}
