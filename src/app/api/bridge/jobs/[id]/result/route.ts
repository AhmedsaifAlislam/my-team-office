import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { completeBridgeJob, getBridgeJobById } from "@/db";
import { handleInjectionResult, handleMaintenanceResult } from "@/lib/pipeline/process";
import { authorizeBridgeJobAccess } from "@/lib/governance/bridgeAccess";

export const dynamic = "force-dynamic";

async function pOSTHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getBridgeJobById(id);
  if (!job) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  const denied = await authorizeBridgeJobAccess(req, "write", job.type);
  if (denied) return denied;
  if (job.status !== "claimed") return NextResponse.json({ ok: false, error: "BRIDGE_JOB_NOT_CLAIMED" }, { status: 409 });

  const body = await req.json().catch(() => null) as { result?: Record<string, unknown>; error?: string | null } | null;
  if (!body || (body.result !== undefined && (typeof body.result !== "object" || body.result === null || Array.isArray(body.result)))) {
    return NextResponse.json({ ok: false, error: "INVALID_BRIDGE_RESULT" }, { status: 400 });
  }
  if (body.error !== undefined && body.error !== null && typeof body.error !== "string") {
    return NextResponse.json({ ok: false, error: "INVALID_BRIDGE_ERROR" }, { status: 400 });
  }

  const result = body.result ?? {};
  const error = body.error ?? null;
  const completed = await completeBridgeJob(id, result, error);
  if (!completed) return NextResponse.json({ ok: false, error: "BRIDGE_JOB_ALREADY_COMPLETED" }, { status: 409 });

  if (job.type === "erp_inject") {
    await handleInjectionResult(id, result as Parameters<typeof handleInjectionResult>[1]);
  } else if (job.type === "maintenance_analyze") {
    await handleMaintenanceResult(id, result as Parameters<typeof handleMaintenanceResult>[1]);
  }
  return NextResponse.json({ ok: true });
}


export const POST = withApiMetrics(pOSTHandler);
