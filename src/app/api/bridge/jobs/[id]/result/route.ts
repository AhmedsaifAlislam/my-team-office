import { NextRequest, NextResponse } from "next/server";
import { completeBridgeJob, getBridgeJob, getBridgeToken } from "@/lib/db";
import { handleInjectionResult, handleMaintenanceResult } from "@/lib/pipeline/process";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = req.headers.get("x-bridge-token");
  if (!token || token !== getBridgeToken()) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await params;
  const job = getBridgeJob(id);
  if (!job) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    result?: Record<string, unknown>;
    error?: string | null;
  };
  const result = body.result ?? {};
  const error = body.error ?? null;

  completeBridgeJob(id, result, error);

  if (job.type === "erp_inject") {
    handleInjectionResult(id, result as Parameters<typeof handleInjectionResult>[1]);
  } else if (job.type === "maintenance_analyze") {
    handleMaintenanceResult(id, result as Parameters<typeof handleMaintenanceResult>[1]);
  }

  return NextResponse.json({ ok: true });
}
