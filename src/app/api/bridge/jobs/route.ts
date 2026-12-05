import { NextRequest, NextResponse } from "next/server";
import { getBridgeJobs, getPendingBridgeJobs } from "@/db";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Bridge token authentication
  const bridgeResult = await verifyBridgeTokenHeader(req);
  if (!bridgeResult.valid) {
    // Also allow authenticated agents with bridge permissions
    const auth = requirePermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
  }

  const type = req.nextUrl.searchParams.get("type");
  const jobs = await (
    type === "erp_inject" || type === "maintenance_analyze"
      ? getBridgeJobs(type, 20)
      : getPendingBridgeJobs(20)
  );

  const safeJobs = jobs.map(({ claimTokenHash: _claimTokenHash, ...job }) => job);
  return NextResponse.json({ ok: true, jobs: safeJobs });
}