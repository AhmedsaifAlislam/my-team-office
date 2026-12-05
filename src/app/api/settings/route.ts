import { NextRequest, NextResponse } from "next/server";
import { getBridgeToken, getSetting, setSetting } from "@/db";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return auth.response!;
  if (auth.session!.userType !== 'owner' && auth.session!.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'SETTINGS_SECRET_OWNER_ONLY' }, { status: 403 });
  }

  const extensionId = (await getSetting("elaraby_extension_id")) ?? "";
  const bridgeToken = await getBridgeToken();

  return NextResponse.json({
    ok: true,
    elarabyExtensionId: extensionId,
    bridgeToken,
    officeUrl: process.env.OFFICE_URL || "http://localhost:3000",
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'settings.manage', 'settings/*'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { elarabyExtensionId?: string };
  const id = typeof body.elarabyExtensionId === "string" ? body.elarabyExtensionId.trim() : "";

  if (id && !/^[a-p]{32}$/.test(id)) {
    return NextResponse.json(
      { ok: false, error: "INVALID_EXTENSION_ID" },
      { status: 400 },
    );
  }

  await setSetting("elaraby_extension_id", id);
  return NextResponse.json({ ok: true });
}