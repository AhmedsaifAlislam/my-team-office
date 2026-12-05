import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { completeBridgeJob, getBridgeJobById, getBridgeToken } from "@/db";
import { handleInjectionResult, handleMaintenanceResult } from "@/lib/pipeline/process";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

async function postBridgeJobResult(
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
  const job = await getBridgeJobById(id);
  if (!job) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    result?: Record<string, unknown>;
    error?: string | null;
  };
  const result = body.result ?? {};
  const error = body.error ?? null;

  await completeBridgeJob(id, result, error);

  if (job.type === "erp_inject") {
    await handleInjectionResult(id, result as Parameters<typeof handleInjectionResult>[1]);
  } else if (job.type === "maintenance_analyze") {
    await handleMaintenanceResult(id, result as Parameters<typeof handleMaintenanceResult>[1]);
  }

  return NextResponse.json({ ok: true });
}
export const POST = withApiMetrics(postBridgeJobResult);
