import { NextRequest, NextResponse } from "next/server";
import { getBridgeToken, getSetting, setSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    elarabyExtensionId: getSetting("elaraby_extension_id") ?? "",
    bridgeToken: getBridgeToken(),
    officeUrl: process.env.OFFICE_URL || "http://localhost:3000",
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { elarabyExtensionId?: string };
  const id = typeof body.elarabyExtensionId === "string" ? body.elarabyExtensionId.trim() : "";

  if (id && !/^[a-p]{32}$/.test(id)) {
    return NextResponse.json(
      { ok: false, error: "INVALID_EXTENSION_ID" },
      { status: 400 },
    );
  }

  setSetting("elaraby_extension_id", id);
  return NextResponse.json({ ok: true });
}
