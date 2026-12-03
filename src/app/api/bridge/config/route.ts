import { NextResponse } from "next/server";
import { getBridgeToken, getSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Bootstrap endpoint for the browser extension.
 * Localhost-only in practice. The token is what protects every other bridge call.
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    token: getBridgeToken(),
    elarabyExtensionId: getSetting("elaraby_extension_id") ?? "",
  });
}
