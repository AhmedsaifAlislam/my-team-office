import { NextResponse } from "next/server";
import { getBridgeToken, getSetting, setSetting } from "@/db";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

/**
 * Bridge configuration endpoint.
 * Protected: requires canManageSettings permission.
 * Returns bridge token ONLY to authorized users (owner/admin).
 */
export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return auth.response!;
  if (auth.session!.userType !== 'owner' && auth.session!.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'BRIDGE_CONFIG_OWNER_ONLY' }, { status: 403 });
  }

  const token = await getBridgeToken();
  const extensionId = (await getSetting("elaraby_extension_id")) ?? "";

  return NextResponse.json({
    ok: true,
    token,
    elarabyExtensionId: extensionId,
  });
}

/**
 * Update bridge configuration (extension ID).
 * Protected: requires canManageSettings permission.
 */
export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return auth.response!;
  if (auth.session!.userType !== 'owner' && auth.session!.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'BRIDGE_CONFIG_OWNER_ONLY' }, { status: 403 });
  }

  try {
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
  } catch (error) {
    console.error('[bridge/config] POST error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to update bridge config' },
      { status: 500 }
    );
  }
}