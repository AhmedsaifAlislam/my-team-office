import { NextRequest, NextResponse } from "next/server";
import { claimBridgeJob } from "@/db";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Bridge token authentication
  const bridgeResult = await verifyBridgeTokenHeader(req);
  if (!bridgeResult.valid) {
    // Also allow authenticated agents with bridge permissions
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
  }

  const { id } = await params;
  const job = await claimBridgeJob(id);
  if (!job) {
    return NextResponse.json(
      { ok: false, error: "ALREADY_CLAIMED_OR_NOT_FOUND" },
      { status: 409 },
    );
  }

  return NextResponse.json({ ok: true, job });
}