import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { getBridgeJobs, getPendingBridgeJobs } from "@/db";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

async function getBridgeJobsRoute(req: NextRequest) {
  // Bridge token authentication
  const bridgeResult = await verifyBridgeTokenHeader(req);
  if (!bridgeResult.valid) {
    // Also allow authenticated agents with bridge permissions
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
  }

  const type = req.nextUrl.searchParams.get("type");
  const jobs = await (
    type === "erp_inject" || type === "maintenance_analyze"
      ? getBridgeJobs(type, 20)
      : getPendingBridgeJobs(20)
  );

  return NextResponse.json({ ok: true, jobs });
}
export const GET = withApiMetrics(getBridgeJobsRoute);
