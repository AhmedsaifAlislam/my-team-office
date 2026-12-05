import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { getBridgeJobs, getPendingBridgeJobs } from "@/db";
import { authorizeBridgeJobAccess } from "@/lib/governance/bridgeAccess";

export const dynamic = "force-dynamic";

const BRIDGE_JOB_TYPES = ["erp_inject", "maintenance_analyze"] as const;

async function gETHandler(req: NextRequest) {
  const requestedType = req.nextUrl.searchParams.get("type");
  if (requestedType && !BRIDGE_JOB_TYPES.includes(requestedType as typeof BRIDGE_JOB_TYPES[number])) {
    return NextResponse.json({ ok: false, error: "UNSUPPORTED_BRIDGE_JOB_TYPE" }, { status: 400 });
  }
  const jobs = await (requestedType ? getBridgeJobs(requestedType, 20) : getPendingBridgeJobs(20));
  const authorized = [];
  for (const job of jobs) {
    const denied = await authorizeBridgeJobAccess(req, "read", job.type);
    if (!denied) authorized.push(job);
  }
  return NextResponse.json({ ok: true, jobs: authorized });
}


export const GET = withApiMetrics(gETHandler);
